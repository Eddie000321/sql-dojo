// 웹 워커: PostgreSQL(PGlite)을 화면과 분리된 스레드에서 돌립니다.
// 쿼리가 오래 걸려도 화면이 멈추지 않고, 필요하면 워커째 종료해 초기화할 수 있습니다.
import { PGlite } from '../vendor/pglite/index.js';
import { pageinspect } from '../vendor/pglite/contrib/pageinspect.js';
import { pg_stat_statements } from '../vendor/pglite/contrib/pg_stat_statements.js';
import { pg_buffercache } from '../vendor/pglite/contrib/pg_buffercache.js';
import * as core from './engine-core.js';
import { lang } from './i18n.js';
import { SEED } from '../content/seed.js';

let db = null;
const session = { txn: 'idle', dirty: false };

const ready = (async () => {
  const t0 = performance.now();
  postMessage({ type: 'status', phase: 'boot' });
  db = new PGlite({ parsers: core.RAW_PARSERS, extensions: { pageinspect, pg_stat_statements, pg_buffercache } });
  await db.waitReady;
  const initMs = Math.round(performance.now() - t0);
  await core.seedDatabase(db, SEED, (done, total) => postMessage({ type: 'status', phase: 'seed', done, total }));
  const v = await db.query(`select split_part(version(), ' on ', 1) as v`);
  postMessage({ type: 'ready', version: v.rows[0].v, ms: Math.round(performance.now() - t0), initMs });
})().catch((e) => {
  postMessage({ type: 'fatal', message: String((e && e.message) || e) });
  throw e;
});

const shapeTarget = (t, maxRows = 200) =>
  t && { fields: t.fields, rows: t.rows.slice(0, maxRows).map((r) => r.map(core.fmt)), rowCount: t.rows.length, truncated: t.rows.length > maxRows };

async function handle(op, a) {
  switch (op) {
    case 'run':
      return core.runFree(db, a.sql, session, { maxRows: a.maxRows ?? 300 });
    case 'sandbox': {
      const r = await core.runSandbox(db, a.problem, a.sql, session, { maxRows: a.maxRows ?? 300 });
      return { results: r.results, check: r.check, error: r.error };
    }
    case 'grade':
      return core.grade(db, a.problem, a.sql, session);
    case 'expected': {
      const r = await core.runSandbox(db, a.problem, a.problem.solution, session, { maxRows: 200 });
      if (r.error) return { error: r.error };
      return { target: shapeTarget(r.target), isCheck: !!a.problem.check };
    }
    case 'schema':
      return core.describeSchema(db);
    default:
      throw new Error('알 수 없는 요청: ' + op);
  }
}

let chain = Promise.resolve();
onmessage = (e) => {
  const { id, op, args } = e.data;
  chain = chain.then(async () => {
    try {
      await ready;
      lang.code = e.data.lang === 'en' ? 'en' : 'ko'; // 채점 메시지를 화면과 같은 언어로
      const result = await handle(op, args || {});
      postMessage({ id, ok: true, result, dirty: session.dirty, txn: session.txn });
    } catch (err) {
      postMessage({ id, ok: false, error: String((err && err.message) || err), dirty: session.dirty, txn: session.txn });
    }
  });
};
