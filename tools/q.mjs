// 개발용: 실습 DB에 임의의 SQL을 실행해 결과를 봅니다.  node tools/q.mjs "select 1; select 2"
import { pathToFileURL, fileURLToPath } from 'node:url';
import path from 'node:path';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const imp = (rel) => import(pathToFileURL(path.join(root, rel)).href);
const { PGlite } = await imp('vendor/pglite/index.js');
const core = await imp('app/engine-core.js');
const { SEED } = await imp('content/seed.js');
const extensions = {};
for (const name of ['pageinspect', 'pg_stat_statements', 'pg_buffercache']) extensions[name] = (await imp(`vendor/pglite/contrib/${name}.js`))[name];
const db = new PGlite({ parsers: core.RAW_PARSERS, extensions });
await db.waitReady;
await core.seedDatabase(db, SEED);
const session = { txn: 'idle', dirty: false };
for (const sql of process.argv.slice(2)) {
  const r = await core.runFree(db, sql, session, { maxRows: 40 });
  for (const x of r.results) {
    console.log(`-- ${x.sql.replace(/\s+/g, ' ').slice(0, 110)}  [${x.rowCount} rows, ${x.ms.toFixed(1)} ms${x.affected ? ', affected ' + x.affected : ''}]`);
    if (x.fields.length) { console.log(x.fields.join(' | ')); for (const row of x.rows) console.log(row.map((v) => v ?? 'NULL').join(' | ')); }
    for (const n of x.notices) console.log('  ' + n);
  }
  if (r.error) console.log('ERROR:', r.error.message, r.error.hint ? '| HINT: ' + r.error.hint : '', r.error.line ? `| line ${r.error.line}` : '');
}
await db.close();
