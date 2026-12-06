// 영어판(content/en/*.js)이 한국어 원본과 구조가 같은지 검사합니다.
//   node tools/verify-en.mjs                        모든 영어판 파일 + 빠진 레슨 목록
//   node tools/verify-en.mjs --file t1-analyst-1    파일 하나만
//   node tools/verify-en.mjs --file t1-analyst-1 --lessons a01-window-rank,a02-lag-lead   이 레슨들이 모두 들어 있는지도 확인
import { readdirSync, readFileSync } from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const imp = (rel) => import(pathToFileURL(path.join(root, rel)).href);
const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf('--' + name); return i < 0 ? null : (args[i + 1] ?? true); };
const figures = await imp('app/figures.js');

// 한국어 원본 색인
const KO = new Map();
for (const f of readdirSync(path.join(root, 'content')).filter((x) => /^t\d.*\.js$/.test(x))) {
  const track = (await imp('content/' + f)).default;
  for (const L of track.lessons) KO.set(L.id, L);
}
const { EASY_GROUPS } = await imp('content/easy.js');
const EASY = new Map(EASY_GROUPS.flatMap((g) => g.problems.map((p) => [p.id, p])));

let fails = 0, warns = 0, lessons = 0;
const fail = (where, msg) => { fails++; console.log(`  ✗ ${where}: ${msg}`); };
const warn = (where, msg) => { warns++; console.log(`  · ${where}: ${msg}`); };

const fences = (text, lang) => {
  const out = [];
  const re = /^~~~([a-z]*)[^\n]*\n([\s\S]*?)\n~~~\s*$/gm;
  let m;
  while ((m = re.exec(String(text ?? '')))) if (m[1] === lang) out.push(m[2]);
  return out;
};
const inlineCodes = (text) => (String(text ?? '').match(/\[\[(.+?)\]\](?!\])/g) || []).sort();
const links = (text) => (String(text ?? '').match(/\]\((#\/[^)\s]*|https?:[^)\s]+)\)/g) || []).sort();
const hasHangul = (s) => /[가-힣]/.test(s);
/** 그림 명세에서 사람이 읽는 글자만 지운 뼈대 */
const figShape = (v, key = '') => {
  if (Array.isArray(v)) return v.map((x) => figShape(x));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, figShape(x, k)]));
  if (typeof v === 'string' && ['caption', 't', 'sub', 'label', 'note'].includes(key)) return '';
  return v;
};
/** 코드·인용을 뺀 본문에 한글이 얼마나 남았나 */
function hangulLeft(text) {
  const prose = String(text ?? '')
    .replace(/^~~~[\s\S]*?^~~~\s*$/gm, ' ')
    .replace(/\[\[.+?\]\](?!\])/g, ' ')
    .replace(/'[^'\n]*'|"[^"\n]*"|“[^”\n]*”/g, ' ');
  return (prose.match(/[가-힣]/g) || []).length;
}

function checkText(where, ko, en, { required = true } = {}) {
  if (ko === undefined || ko === null || ko === '') {
    if (en !== undefined && en !== '') warn(where, '원본에 없는 항목이 영어판에 있음');
    return;
  }
  if (typeof en !== 'string' || !en.trim()) { if (required) fail(where, '영어판이 비어 있음'); return; }
  if (en.includes('`')) fail(where, '백틱이 들어 있음');
  if (en.includes('${')) fail(where, '달러-중괄호가 들어 있음');
  for (const lang of ['sql', '']) {
    const a = fences(ko, lang), b = fences(en, lang);
    if (a.length !== b.length) fail(where, `~~~${lang} 블록 수가 다름: 원본 ${a.length}, 영어판 ${b.length}`);
    else if (lang === 'sql') a.forEach((x, i) => { if (!hasHangul(x) && x.trim() !== b[i].trim()) fail(where, `~~~sql 블록 ${i + 1}의 내용이 원본과 다름`); });
  }
  const fa = fences(ko, 'fig'), fb = fences(en, 'fig');
  if (fa.length !== fb.length) fail(where, `그림 수가 다름: 원본 ${fa.length}, 영어판 ${fb.length}`);
  else fb.forEach((block, i) => {
    try {
      const spec = JSON.parse(block);
      figures.figureHtml(spec);
      if (JSON.stringify(figShape(spec)) !== JSON.stringify(figShape(JSON.parse(fa[i])))) fail(where, `그림 ${i + 1}의 구조가 원본과 다름`);
    } catch (e) { fail(where, `그림 ${i + 1}: ${e.message.slice(0, 120)}`); }
  });
  const ca = inlineCodes(ko).filter((x) => !hasHangul(x)), cb = inlineCodes(en);
  const missing = ca.filter((x) => !cb.includes(x));
  if (missing.length) warn(where, `원본의 [[코드]] 중 빠진 것: ${[...new Set(missing)].slice(0, 4).join(' ')}`);
  if (JSON.stringify(links(ko)) !== JSON.stringify(links(en))) fail(where, '링크 대상이 원본과 다름');
  // 템플릿 문자열에서 \ 는 이스케이프라서, 영어판에 \\ 로 쓰지 않으면 조용히 사라집니다 (예: psql의 \q, ASCII 그림의 \).
  const bs = (t) => (String(t).match(/\\/g) || []).length;
  if (bs(ko) !== bs(en)) fail(where, `역슬래시 수가 다름: 원본 ${bs(ko)}, 영어판 ${bs(en)} (영어판 소스에서는 \\\\ 로 써야 함)`);
  // ASCII 그림(일반 ~~~ 블록)은 줄 수가 같아야 합니다.
  { const a = fences(ko, ''), b = fences(en, ''); if (a.length === b.length) a.forEach((x, i) => { if (x.split('\n').length !== b[i].split('\n').length) fail(where, `~~~ 블록 ${i + 1}의 줄 수가 다름: 원본 ${x.split('\n').length}, 영어판 ${b[i].split('\n').length}`); }); }
  // 코드 블록·인라인 코드 안의 한국어 설명(따옴표 안의 데이터 값은 제외)도 번역되어야 합니다.
  const unquoted = (t) => String(t).replace(/'[^'\n]*'|"[^"\n]*"/g, ' ');
  const codeBits = [...fences(en, ''), ...(String(en).match(/\[\[.+?\]\](?!\])/g) || [])].filter((b) => hasHangul(unquoted(b)));
  if (codeBits.length) fail(where, `코드 안에 번역되지 않은 한글: ${codeBits[0].replace(/\s+/g, ' ').slice(0, 60)}`);
  const left = hangulLeft(en);
  if (left > 20) fail(where, `번역되지 않은 한글이 ${left}자 남음`);
  else if (left > 0) warn(where, `한글 ${left}자 (데이터 값이면 괜찮음)`);
}

function checkLesson(id, E) {
  const L = KO.get(id);
  if (!L) return fail(id, '한국어 원본에 없는 레슨 id');
  lessons++;
  if (L.cmu && hasHangul(L.cmu)) checkText(`${id} cmu`, L.cmu, E.cmu);
  else if (E.cmu) warn(`${id} cmu`, '원본의 cmu에 한글이 없는데 영어판에 cmu가 있음');
  checkText(`${id} read`, L.read, E.read);
  const steps = L.follow.steps;
  if (!Array.isArray(E.steps) || E.steps.length !== steps.length) fail(`${id} steps`, `단계 수가 다름: 원본 ${steps.length}, 영어판 ${E.steps?.length}`);
  else steps.forEach((s, i) => {
    checkText(`${id} step ${i + 1} say`, s.say, E.steps[i]?.say);
    checkText(`${id} step ${i + 1} note`, s.note, E.steps[i]?.note);
  });
  for (const p of L.problems) {
    const e = E.problems?.[p.id];
    if (!e) { fail(p.id, '영어판에 없음'); continue; }
    checkText(`${p.id} prompt`, p.prompt, e.prompt);
    checkText(`${p.id} explain`, p.explain, e.explain);
    if ((p.hints || []).length !== (e.hints || []).length) fail(p.id, `힌트 수가 다름: 원본 ${(p.hints || []).length}, 영어판 ${(e.hints || []).length}`);
    else (p.hints || []).forEach((h, i) => checkText(`${p.id} hint ${i + 1}`, h, e.hints[i]));
    if (p.kind === 'choice') {
      if (!Array.isArray(e.choices) || e.choices.length !== p.choices.length) fail(p.id, '보기 수가 다름');
      else p.choices.forEach((c, i) => checkText(`${p.id} choice ${i + 1}`, c, e.choices[i]));
    } else if (e.choices) fail(p.id, '원본에 없는 choices가 있음');
    if (p.unit) checkText(`${p.id} unit`, p.unit, e.unit);
    if (p.expect?.message) checkText(`${p.id} expectMessage`, p.expect.message, e.expectMessage);
    for (const k of ['solution', 'setup', 'check', 'answer', 'columns', 'wrong', 'sql']) if (k in e) fail(p.id, `영어판에 넣으면 안 되는 항목: ${k}`);
  }
  for (const pid of Object.keys(E.problems || {})) if (!L.problems.some((p) => p.id === pid)) fail(pid, '원본에 없는 문제 id');
  checkText(`${id} paper.task`, L.paper.task, E.paper?.task);
  checkText(`${id} paper.answer`, L.paper.answer, E.paper?.answer);
  if (L.cards) {
    if (!Array.isArray(E.cards) || E.cards.length !== L.cards.length) fail(`${id} cards`, '카드 수가 다름');
    else L.cards.forEach((c, i) => { checkText(`${id} card ${i + 1} q`, c.q, E.cards[i]?.q); checkText(`${id} card ${i + 1} a`, c.a, E.cards[i]?.a); });
  }
}

function checkEasy(E) {
  for (const [gid, g] of Object.entries(E.groups || {})) {
    const src = EASY_GROUPS.find((x) => x.id === gid);
    if (!src) fail(gid, '원본에 없는 묶음 id'); else checkText(`${gid} tip`, src.tip, g.tip);
  }
  for (const [pid, e] of Object.entries(E.problems || {})) {
    const p = EASY.get(pid);
    if (!p) { fail(pid, '원본에 없는 쉬운 문제 id'); continue; }
    lessons++;
    checkText(`${pid} prompt`, p.prompt, e.prompt);
    checkText(`${pid} explain`, p.explain, e.explain);
    if ((p.hints || []).length !== (e.hints || []).length) fail(pid, '힌트 수가 다름');
    else p.hints.forEach((h, i) => checkText(`${pid} hint ${i + 1}`, h, e.hints[i]));
  }
}

const dir = path.join(root, 'content', 'en');
const only = opt('file');
const files = readdirSync(dir).filter((f) => f.endsWith('.js') && f !== 'index.js' && (!only || f === only + '.js')).sort();
if (only && !files.length) { console.error('파일이 없습니다: content/en/' + only + '.js'); process.exit(2); }
const covered = new Set();
for (const f of files) {
  const src = readFileSync(path.join(dir, f), 'utf8');
  console.log(`\n■ en/${f}  (${Math.round(src.length / 1024)} kB)`);
  let mod;
  try { mod = (await imp('content/en/' + f)).default; } catch (e) { fail(f, '불러오지 못함: ' + e.message.slice(0, 160)); continue; }
  if (!mod || typeof mod !== 'object') { fail(f, 'default export가 객체가 아님'); continue; }
  if (mod.track) for (const k of ['id', 'title', 'blurb', 'goal']) if (!mod.track[k]) fail(f, 'track.' + k + ' 누락');
  for (const [id, E] of Object.entries(mod.lessons || {})) { covered.add(id); checkLesson(id, E); }
  if (mod.groups || (mod.problems && !mod.lessons)) { checkEasy(mod); for (const pid of Object.keys(mod.problems || {})) covered.add(pid); }
  if (mod.guide !== undefined && (typeof mod.guide !== 'string' || mod.guide.length < 500)) fail(f, 'guide가 너무 짧음');
}
const want = opt('lessons');
if (typeof want === 'string') for (const id of want.split(',').map((x) => x.trim()).filter(Boolean)) if (!covered.has(id)) fail(id, '이 파일에 들어 있어야 하는데 없음');
if (!only) {
  const missing = [...KO.keys()].filter((id) => !covered.has(id));
  const missingEasy = [...EASY.keys()].filter((id) => !covered.has(id));
  console.log(`\n영어판이 없는 레슨 ${missing.length}개${missing.length ? ': ' + missing.join(', ') : ''}`);
  console.log(`영어판이 없는 쉬운 문제 ${missingEasy.length}개`);
}
// 쉬운 문제의 패턴 배지: 한글이 든 원본마다 영어가 있어야 하고, 쓰이지 않는 항목이 없어야 합니다.
if (!only) {
  const { EN } = await imp('content/en/index.js');
  const pats = new Set(EASY_GROUPS.flatMap((g) => g.problems).map((p) => p.pattern).filter((x) => hasHangul(x)));
  for (const k of pats) if (!EN.easy.patterns[k]) fail('en/easy.js patterns', `패턴 배지의 영어가 없음: ${k}`);
  for (const k of Object.keys(EN.easy.patterns)) { if (!pats.has(k)) fail('en/easy.js patterns', `쓰이지 않는 패턴: ${k}`); if (hasHangul(EN.easy.patterns[k])) fail('en/easy.js patterns', `영어에 한글이 있음: ${k}`); }
  console.log(`\n■ 쉬운 문제 패턴 배지 ${pats.size}개`);
}
// SQL 안의 한국어 조각 표(content/en/sql.js): 단계 SQL은 주석만 달라져야 하고, 쓰이지 않는 조각이 없어야 합니다.
if (!only) {
  const { EN, enSql } = await imp('content/en/index.js');
  const { sqlKey } = await imp('app/text.js');
  console.log('\n■ en/sql.js 적용 검사');
  const used = new Set();
  const note = (sql) => { for (const k of Object.keys(EN.sqlText)) if (sql.includes(k)) used.add(k); };
  let changed = 0;
  for (const L of KO.values()) {
    L.follow.steps.forEach((s, i) => {
      if (!s.sql || !hasHangul(s.sql)) return;
      note(s.sql);
      const e = enSql(s.sql);
      if (e === s.sql) return;
      changed++;
      if (sqlKey(e) !== sqlKey(s.sql)) fail(`${L.id} step ${i + 1} sql`, '영어로 바꾸면 주석 말고도 달라짐');
      const left = e.split('\n').filter((l) => l.includes('--') && hasHangul(l.slice(l.indexOf('--')))).length;
      if (left) warn(`${L.id} step ${i + 1} sql`, `한국어 주석 ${left}줄이 남음`);
    });
    if (L.paper?.verify && hasHangul(L.paper.verify)) {
      note(L.paper.verify);
      const e = enSql(L.paper.verify);
      if (e !== L.paper.verify) changed++;
      if (hasHangul(e)) warn(`${L.id} paper.verify`, '영어로 바꾼 뒤에도 한글이 남음');
    }
  }
  for (const k of Object.keys(EN.sqlText)) if (!used.has(k)) fail('en/sql.js', `쓰이지 않는 조각: ${k}`);
  console.log(`  영어로 바뀌는 SQL ${changed}개 · 조각 ${Object.keys(EN.sqlText).length}개`);
}
console.log(`\n검사한 항목 ${lessons} · 주의 ${warns} · 실패 ${fails}`);
process.exit(fails ? 1 : 0);
