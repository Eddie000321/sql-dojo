// 진도 저장소 검증: 탭 여러 개를 열어 두어도 서로의 진도를 덮어쓰지 않는지 확인합니다.
//   node tools/verify-store.mjs
import { pathToFileURL, fileURLToPath } from 'node:url';
import path from 'node:path';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const url = pathToFileURL(path.join(root, 'app/store.js')).href;
let fails = 0, checks = 0;
const eq = (where, got, want) => {
  checks++;
  if (JSON.stringify(got) !== JSON.stringify(want)) { fails++; console.log(`  ✗ ${where}: 기대 ${JSON.stringify(want)}, 실제 ${JSON.stringify(got)}`); }
};

// 브라우저 대신 쓰는 것: 탭끼리 나눠 쓰는 localStorage, 서버의 progress.json, 탭마다 따로인 focus 이벤트
const KEY = 'sql-dojo-progress-v1';
let disk, server, full;
const clean = () => { disk = new Map(); server = undefined; full = false; };
globalThis.localStorage = {
  getItem: (k) => disk.get(k) ?? null,
  setItem: (k, v) => { if (full) throw new Error('QuotaExceededError'); disk.set(k, v); },
};
globalThis.fetch = async (_, { method = 'GET', body } = {}) => {
  if (server === undefined) throw new TypeError('no server');
  if (method === 'PUT') { server = body; return { ok: true }; }
  return server ? { ok: true, status: 200, json: async () => JSON.parse(server) } : { ok: false, status: 404, headers: { get: () => '1' } };
};
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const nextTick = () => wait(2); // 저장 시각은 1/1000초 단위입니다
let tabs = 0;
/** 새 탭: 모듈을 따로 불러와 메모리도 따로 갖습니다. */
async function openTab() {
  let onFocus;
  globalThis.addEventListener = (type, fn) => { if (type === 'focus') onFocus = fn; };
  const { store } = await import(`${url}?tab=${tabs++}`);
  await store.load();
  await nextTick();
  return { store, focus: () => onFocus?.() };
}
const saved = () => JSON.parse(disk.get(KEY));

// 1) 오래 열어 둔 탭에서 무엇을 바꾸든, 다른 탭에서 푼 문제가 남아야 합니다.
const changes = {
  markStep: (s) => s.markStep('L1', 'read'),
  setFollow: (s) => s.setFollow('L1', 0, 'typed'),
  recordAttempt: (s) => s.recordAttempt('p2', { pass: true, sql: 'select 2' }),
  useHint: (s) => s.useHint('p2', 1),
  sawSolution: (s) => s.sawSolution('p2'),
  schedule: (s) => s.schedule('p:p2', 'good'),
  introduce: (s) => s.introduce('c:L1:0'),
  setDraft: (s) => s.setDraft('p2', 'select 1'),
  setNote: (s) => s.setNote('sum:L1', '메모'),
  setPlan: (s) => s.setPlan({ goal: 'all' }),
  setSetting: (s) => s.setSetting('ttsRate', 1),
  logSpoke: (s) => s.logSpoke(),
};
for (const [name, change] of Object.entries(changes)) {
  clean();
  const old = await openTab();
  const other = await openTab();
  other.store.recordAttempt('p1', { pass: true, sql: 'select 1' });
  other.store.schedule('p:p1', 'good');
  await nextTick();
  change(old.store);
  eq(`${name}: 다른 탭에서 푼 문제`, !!saved().problems.p1?.solvedAt, true);
  eq(`${name}: 다른 탭의 복습 일정`, saved().reviews['p:p1']?.level, 0);
}
// 진도를 바꾸는 메서드를 새로 만들면 위 목록에도 넣어야 합니다.
const { store: any } = await openTab();
const writers = Object.getOwnPropertyNames(Object.getPrototypeOf(any)).filter((m) => m !== 'constructor' && /this\.save\(\)/.test(any[m].toString()));
eq('검사하는 메서드 목록', writers.filter((m) => !['importJson', 'resetAll'].includes(m)).sort(), Object.keys(changes).sort());

// 2) 같은 날 두 탭에서 푼 문제 수가 모두 기록에 남습니다.
{
  clean();
  const a = await openTab(), b = await openTab();
  for (const [t, id] of [[a, 'p1'], [b, 'p2'], [a, 'p3'], [b, 'p4']]) { t.store.recordAttempt(id, { pass: true, sql: '' }); await nextTick(); }
  eq('번갈아 푼 문제', Object.keys(saved().problems).sort(), ['p1', 'p2', 'p3', 'p4']);
  eq('오늘 푼 문제 수', Object.values(saved().log)[0].solved, 4);
}

// 3) 다른 탭에서 초기화했다면 옛 진도가 되살아나지 않습니다.
{
  clean();
  const a = await openTab(), b = await openTab();
  a.store.recordAttempt('p1', { pass: true, sql: '' }); await nextTick();
  b.store.resetAll(); await nextTick();
  a.store.recordAttempt('p2', { pass: true, sql: '' });
  eq('초기화한 뒤의 진도', Object.keys(saved().problems), ['p2']);
}

// 4) 저장 공간이 가득 차면 이 탭의 진도를 옛 저장본으로 되돌리지 않습니다.
{
  clean();
  const a = await openTab();
  a.store.recordAttempt('p1', { pass: true, sql: '' }); await nextTick();
  full = true;
  a.store.recordAttempt('p2', { pass: true, sql: '' }); await nextTick();
  a.store.useHint('p3', 1);
  eq('저장하지 못한 진도', a.store.solved('p2'), true);
}

// 5) 다른 브라우저가 서버 파일에 저장한 진도는 탭으로 돌아올 때 받아들입니다.
{
  clean(); server = '';
  const a = await openTab();
  a.store.recordAttempt('p1', { pass: true, sql: '' });
  await wait(850); // 서버에 보내는 데 걸리는 시간
  eq('서버 파일', Object.keys(JSON.parse(server).problems), ['p1']);
  const mine = disk; disk = new Map(); // 다른 브라우저의 localStorage
  const b = await openTab();
  b.store.recordAttempt('p2', { pass: true, sql: '' });
  await wait(850);
  disk = mine;
  await a.focus(); await nextTick();
  a.store.recordAttempt('p3', { pass: true, sql: '' });
  await wait(850);
  eq('두 브라우저에서 푼 문제', Object.keys(JSON.parse(server).problems).sort(), ['p1', 'p2', 'p3']);
}
console.log(`\n진도 저장소 · 확인 ${checks} · 실패 ${fails}`);
process.exit(fails ? 1 : 0);
