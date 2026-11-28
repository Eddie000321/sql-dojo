// 레슨 콘텐츠 검증기: 모든 예제·모범 답안·확인 쿼리를 실제 엔진에서 실행합니다.
//   node tools/verify.mjs            전체
//   node tools/verify.mjs --track t1 파일 이름이 t1로 시작하는 트랙만 (--track easy 는 쉬운 문제만)
//   node tools/verify.mjs --lesson a03-frames
//   node tools/verify.mjs --part internals-1   원리 트랙의 조각 파일 하나만 (content/internals-1.js)
//   node tools/verify.mjs --stats    실습 데이터 요약만 출력
import { readdirSync } from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const imp = (rel) => import(pathToFileURL(path.join(root, rel)).href);
const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf('--' + name); return i < 0 ? null : (args[i + 1] ?? true); };

const { PGlite } = await imp('vendor/pglite/index.js');
const core = await imp('app/engine-core.js');
const { SEED } = await imp('content/seed.js');
const extensions = {};
for (const name of ['pageinspect', 'pg_stat_statements', 'pg_buffercache']) {
  extensions[name] = (await imp(`vendor/pglite/contrib/${name}.js`))[name];
}

async function freshDb() {
  const db = new PGlite({ parsers: core.RAW_PARSERS, extensions });
  await db.waitReady;
  await core.seedDatabase(db, SEED);
  return db;
}

let t0 = Date.now();
let db = await freshDb();
console.log(`실습 DB 준비: ${Date.now() - t0} ms`);

if (opt('stats')) {
  const show = async (label, sql) => {
    const r = await db.exec(sql, { rowMode: 'array' });
    console.log(label.padEnd(34), JSON.stringify(r[0].rows).slice(0, 400));
  };
  await show('version', `select split_part(version(), ' on ', 1)`);
  await show('row counts', `select relname, reltuples::int from pg_class c join pg_namespace n on n.oid=c.relnamespace where nspname='public' and relkind='r' order by 1`);
  await show('customers without orders', `select count(*) from customers c where not exists (select 1 from orders o where o.customer_id=c.customer_id)`);
  await show('products never sold', `select array_agg(product_id order by 1) from products p where not exists (select 1 from order_items i where i.product_id=p.product_id)`);
  await show('orders by status', `select status, count(*) from orders group by 1 order by 2 desc`);
  await show('orders by year-quarter', `select to_char(order_ts,'YYYY"Q"Q'), count(*) from orders group by 1 order by 1`);
  await show('order ts range', `select min(order_ts), max(order_ts) from orders`);
  await show('lines per order', `select n, count(*) from (select count(*) n from order_items group by order_id) s group by 1 order by 1`);
  await show('split payments', `select count(*) from (select order_id from payments group by 1 having count(*)>1) s`);
  await show('events by type', `select event_type, count(*) from events group by 1 order by 2 desc`);
  await show('events range', `select min(event_time), max(event_time), count(distinct user_id) from events`);
  await show('null emails / referred', `select count(*) filter (where email is null), count(referred_by) from customers`);
  await show('country mix', `select country, count(*) from customers group by 1 order by 2 desc`);
  await show('top customers', `select customer_id, count(*) from orders group by 1 order by 2 desc limit 5`);
  await show('api_logs sample', `select payload from api_logs order by log_id limit 2`);
  await show('utm present', `select count(*) filter (where payload ? 'utm') from api_logs`);
  await show('db size', `select pg_size_pretty(pg_database_size(current_database()))`);
  process.exit(0);
}

const files = readdirSync(path.join(root, 'content')).filter((f) => /^t\d.*\.js$/.test(f)).sort();
const trackFilter = opt('track'), lessonFilter = opt('lesson');
const seen = new Set();
let fails = 0, lessons = 0, problems = 0, steps = 0;
const fail = (where, msg) => { fails++; console.log(`  ✗ ${where}: ${msg}`); };
const need = (obj, keys, where) => { for (const k of keys) if (obj?.[k] === undefined || obj?.[k] === null || obj?.[k] === '') fail(where, `필수 항목 누락: ${k}`); };
const uniq = (id, where) => { if (!id) return; if (seen.has(id)) fail(where, `중복 id: ${id}`); seen.add(id); };

const figures = await imp('app/figures.js');
const { enSql } = await imp('content/en/index.js');
let quiz = 0, cards = 0, figs = 0;

/** 글 속의 ~~~fig 블록이 전부 그려지는지 */
function checkFigures(where, ...texts) {
  for (const text of texts) {
    for (const block of figures.figureBlocks(text)) {
      figs++;
      try { figures.figureHtml(JSON.parse(block)); } catch (e) { fail(where, e.message.replace(/\s+/g, ' ').slice(0, 160)); }
    }
  }
}

/** 레슨 하나를 검증합니다. theory = 원리 트랙(개념 문제·카드·종이 정답이 필수) */
async function verifyLesson(L, { theory = false } = {}) {
  lessons++;
  const before = fails;
  uniq(L.id, L.id);
  need(L, ['id', 'title', 'en', 'minutes', 'read', 'follow', 'problems', 'paper', 'speak'], L.id);
  need(L.paper, ['task'], L.id + ' paper');
  need(L.speak, ['q', 'vocab', 'frames', 'model', 'ko'], L.id + ' speak');
  if (!Array.isArray(L.follow?.steps) || !L.follow.steps.length) fail(L.id, 'follow.steps가 비어 있음');
  if (!Array.isArray(L.problems) || !L.problems.length) fail(L.id, 'problems가 비어 있음');
  checkFigures(L.id, L.read, L.paper?.task, L.paper?.answer);

  if (theory) {
    if (!L.paper?.answer) fail(L.id, '원리 레슨에는 paper.answer(종이 과제의 정답·풀이)가 필요함');
    if (!Array.isArray(L.cards) || L.cards.length < 4) fail(L.id, '원리 레슨에는 cards가 4장 이상 필요함');
    if ((L.problems || []).filter((p) => p.kind === 'choice' || p.kind === 'number').length < 2) fail(L.id, '원리 레슨에는 개념 문제(choice/number)가 2개 이상 필요함');
  }
  for (const [i, c] of (L.cards || []).entries()) {
    cards++;
    need(c, ['q', 'a'], `${L.id} card ${i + 1}`);
    checkFigures(`${L.id} card ${i + 1}`, c.a);
  }

  const session = { txn: 'idle', dirty: false };
  for (const [i, st] of (L.follow?.steps || []).entries()) {
    need(st, ['say'], `${L.id} step ${i + 1}`);
    if (st.terminal || !st.sql) continue;
    steps++;
    const r = await core.runFree(db, st.sql, session);
    if (st.expectError && !r.error) fail(`${L.id} step ${i + 1}`, '오류가 나야 하는데 성공함');
    if (!st.expectError && r.error) fail(`${L.id} step ${i + 1}`, r.error.message + ' ← ' + r.error.sql.slice(0, 90).replace(/\s+/g, ' '));
  }
  if (L.paper?.verify) {
    const r = await core.runFree(db, L.paper.verify, session);
    if (r.error) fail(`${L.id} paper.verify`, r.error.message);
    // 영어 모드에서는 답 확인 표의 글자를 바꿔 끼웁니다(content/en/sql.js). 바꾼 쿼리도 같은 모양의 결과를 내야 합니다.
    const enVerify = enSql(L.paper.verify);
    if (enVerify !== L.paper.verify && !r.error) {
      const e = await core.runFree(db, enVerify, session);
      const shape = (x) => (x.results || []).map((t) => `${t.fields.length}x${t.rowCount}`).join(',');
      if (e.error) fail(`${L.id} paper.verify (영어)`, e.error.message);
      else if (shape(e) !== shape(r)) fail(`${L.id} paper.verify (영어)`, `결과 모양이 다름: ${shape(r)} → ${shape(e)}`);
    }
  }
  if (session.dirty || session.txn !== 'idle') { await db.close(); db = await freshDb(); }

  for (const p of L.problems || []) {
    uniq(p.id, p.id);
    checkFigures(p.id || L.id, p.prompt, p.explain);
    if (p.kind === 'choice') {
      quiz++;
      need(p, ['id', 'prompt', 'choices', 'explain'], p.id || L.id + ' problem');
      if (!Array.isArray(p.choices) || p.choices.length < 3) fail(p.id, 'choices는 3개 이상이어야 함');
      else if (!Number.isInteger(p.answer) || p.answer < 0 || p.answer >= p.choices.length) fail(p.id, 'answer는 choices의 위치(0부터)여야 함');
      else if (new Set(p.choices).size !== p.choices.length) fail(p.id, '같은 보기가 두 번 있음');
      continue;
    }
    if (p.kind === 'number') {
      quiz++;
      need(p, ['id', 'prompt', 'explain'], p.id || L.id + ' problem');
      if (typeof p.answer !== 'number' || !Number.isFinite(p.answer)) fail(p.id, 'answer는 숫자여야 함');
      if (p.tolerance !== undefined && !(typeof p.tolerance === 'number' && p.tolerance >= 0)) fail(p.id, 'tolerance는 0 이상의 숫자여야 함');
      continue;
    }
    if (p.kind) { fail(p.id, '알 수 없는 kind: ' + p.kind); continue; }
    problems++;
    need(p, ['id', 'prompt', 'solution', 'hints', 'explain'], p.id || L.id + ' problem');
    const s2 = { txn: 'idle', dirty: false };
    const ok = await core.grade(db, p, p.solution, s2);
    if (!ok.pass) fail(p.id, '모범 답안이 통과하지 못함: ' + (ok.message || ok.error?.message));
    else if (!p.expect && !ok.expected?.rowCount) fail(p.id, '기대 결과가 0행 — 문제가 무의미할 수 있음');
    for (const w of ['select 1', ...(p.wrong || [])]) {
      const bad = await core.grade(db, p, w, s2);
      if (bad.pass) fail(p.id, '오답이 통과함: ' + w.slice(0, 80).replace(/\s+/g, ' '));
    }
  }
  console.log(`  ${fails === before ? '✓' : '✗'} ${L.id}  (${L.follow?.steps?.length || 0} steps, ${L.problems?.length || 0} problems${L.cards ? ', ' + L.cards.length + ' cards' : ''})`);
}

// --part internals-1 : 원리 트랙의 조각 파일 하나만 검증 (content/internals-1.js, 레슨 배열을 default export)
const partFilter = opt('part');
if (partFilter) {
  const part = (await imp(`content/${partFilter}.js`)).default;
  console.log(`\n■ ${partFilter}.js — 원리 트랙 조각 (${part.length} lessons)`);
  for (const L of part) if (!lessonFilter || L.id === lessonFilter) await verifyLesson(L, { theory: true });
}

for (const file of partFilter ? [] : files) {
  if (trackFilter && !file.startsWith(String(trackFilter))) continue;
  const track = (await imp('content/' + file)).default;
  console.log(`\n■ ${file} — ${track.title} (${track.lessons.length} lessons)`);
  need(track, ['id', 'title', 'en', 'blurb', 'goal', 'lessons'], file);
  for (const L of track.lessons) {
    if (lessonFilter && L.id !== lessonFilter) continue;
    await verifyLesson(L, { theory: !!track.theory });
  }
}
// ── 쉬운 문제 (content/easy.js): 작은 표 문제도 같은 방식으로 전부 실행해 본다 ──
let easy = 0;
if (!lessonFilter && !partFilter && (!trackFilter || trackFilter === 'easy')) {
  const { EASY_GROUPS } = await imp('content/easy.js');
  console.log(`\n■ easy.js — 쉬운 문제 (${EASY_GROUPS.length} groups)`);
  for (const g of EASY_GROUPS) {
    const before = fails;
    uniq(g.id, g.id);
    need(g, ['id', 'title', 'en', 'tip', 'problems'], g.id);
    for (const p of g.problems || []) {
      easy++;
      uniq(p.id, p.id);
      need(p, ['id', 'title', 'en', 'pattern', 'tables', 'prompt', 'columns', 'hints', 'solution', 'explain', 'say', 'sayKo', 'setup'], p.id || g.id + ' problem');
      for (const tb of p.tables || []) {
        if (tb.rows.some((r) => r.length !== tb.cols.length)) fail(p.id, `표 ${tb.name}: 값의 개수가 컬럼 수와 다른 행이 있음`);
      }
      const s2 = { txn: 'idle', dirty: false };
      let ok;
      try { ok = await core.grade(db, p, p.solution, s2); } catch (e) { fail(p.id, '준비 SQL(표 만들기)이 실패함: ' + e.message); continue; }
      if (!ok.pass) fail(p.id, '모범 답안이 통과하지 못함: ' + (ok.message || ok.error?.message));
      else if (!ok.expected?.rowCount) fail(p.id, '기대 결과가 0행 — 문제가 무의미할 수 있음');
      else if (ok.expected.fields.join(', ') !== p.columns) fail(p.id, `출력 컬럼이 문제에 적힌 것과 다름: ${ok.expected.fields.join(', ')} ≠ ${p.columns}`);
      for (const w of ['select 1', ...(p.wrong || [])]) {
        const bad = await core.grade(db, p, w, s2);
        if (bad.pass) fail(p.id, '오답이 통과함: ' + w.slice(0, 80).replace(/\s+/g, ' '));
      }
      if (s2.dirty) fail(p.id, '채점 뒤에 실습 DB가 바뀐 상태로 남음');
    }
    console.log(`  ${fails === before ? '✓' : '✗'} ${g.id} ${g.title}  (${g.problems?.length || 0} problems)`);
  }
  const left = await db.query(`select count(*)::int as n from pg_namespace where nspname = 'easy'`);
  if (left.rows[0].n !== 0 && left.rows[0][0] !== 0) fail('easy', '임시 스키마 easy가 지워지지 않고 남음');
}
console.log(`\n레슨 ${lessons} · 따라하기 단계 ${steps} · SQL 문제 ${problems} · 개념 문제 ${quiz} · 카드 ${cards} · 그림 ${figs} · 쉬운 문제 ${easy} · 실패 ${fails} · ${((Date.now() - t0) / 1000).toFixed(1)}s`);
await db.close();
process.exit(fails ? 1 : 0);
