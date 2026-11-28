// 시뮬레이터 검증: 기본값과 예제를 전부 돌려 보고, 레슨에서 손으로 구한 답과 같은 결과가 나오는지 확인합니다.
//   node tools/verify-sims.mjs
import { pathToFileURL, fileURLToPath } from 'node:url';
import path from 'node:path';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const imp = (rel) => import(pathToFileURL(path.join(root, rel)).href);
const { SIMS } = await imp('app/sims.js');
const { figureHtml } = await imp('app/figures.js');
let fails = 0, frames = 0, figs = 0;
const fail = (where, msg) => { fails++; console.log(`  ✗ ${where}: ${msg}`); };
const KO = (ko) => ko, EN = (_, en) => en;
const sim = (id) => SIMS.find((s) => s.id === id);
const defaults = (s) => Object.fromEntries(s.fields.map((f) => [f.key, f.value]));
const run = (id, values = {}, L = KO) => sim(id).run({ ...defaults(sim(id)), ...values }, L);
const last = (fr) => fr[fr.length - 1];
const stat = (fr, i) => last(fr).stats?.[i]?.[1];

// 1) 모든 시뮬레이터 × 모든 예제 × 두 언어: 오류 없이 돌고, 그림이 전부 그려지고, 의사코드 줄 번호가 범위 안에 있는지
for (const s of SIMS) {
  const sets = [defaults(s), ...(s.presets || []).map((p) => ({ ...defaults(s), ...p.values }))];
  for (const [i, values] of sets.entries()) for (const L of [KO, EN]) {
    const where = `${s.id} #${i}`;
    let fr;
    try { fr = s.run(values, L); } catch (e) { fail(where, e.message); continue; }
    const code = s.code(values);
    if (!fr.length) fail(where, '장면이 없음');
    for (const f of fr) {
      frames++;
      if (typeof f.note !== 'string' || !f.note) fail(where, '설명이 비어 있음');
      if (L === EN && /[가-힣]/.test(f.note)) fail(where, '영어 설명에 한글이 남음: ' + f.note.slice(0, 50));
      for (const ln of [].concat(f.line ?? [])) if (ln < 0 || ln >= code.length) fail(where, `의사코드 줄 번호 ${ln}가 범위를 벗어남`);
      for (const spec of f.figs || []) { figs++; try { figureHtml(spec); } catch (e) { fail(where, e.message); } }
    }
  }
}

// 2) 레슨에서 손으로 구한 답과 비교
const eq = (where, got, want) => { if (JSON.stringify(got) !== JSON.stringify(want)) fail(where, `기대 ${JSON.stringify(want)}, 실제 ${JSON.stringify(got)}`); };
{ // r06 종이 과제의 마지막 트리
  const fr = run('btree', { find: '' });
  eq('btree 마지막 트리', last(fr).figs[0].levels.map((lv) => lv.map((n) => n.keys)), [[[22]], [[8, 15], [27]], [[1, 3], [8, 10], [15, 18], [22, 25], [27, 30]]]);
  eq('btree 높이', stat(fr, 0), 3);
}
eq('buffer LRU miss (r04 종이 과제)', stat(run('buffer', { policy: 'lru' }), 1), 7);
eq('buffer Clock miss (r04 종이 과제)', stat(run('buffer', { policy: 'clock' }), 1), 6);
eq('buffer LRU miss (r04-p2)', stat(run('buffer', { policy: 'lru', seq: '1 2 3 1 4 2' }), 1), 5);
eq('sort N=50 B=4', [stat(run('sort'), 0), stat(run('sort'), 1)], [4, '400']);
eq('sort N=50 B=8', [stat(run('sort', { b: '8' }), 0), stat(run('sort', { b: '8' }), 1)], [2, '200']);
eq('sort N=1000 B=11', [stat(run('sort', { n: '1000', b: '11' }), 0), stat(run('sort', { n: '1000', b: '11' }), 1)], [3, '6,000']);
eq('sort N=8 B=3', stat(run('sort', { n: '8', b: '3' }), 1), '48');
eq('schedule lost update', stat(run('schedule'), 1), '직렬 가능하지 않음');
eq('schedule 직렬 가능한 예', stat(run('schedule', { schedule: 'R1(A) W1(A) R2(A) W2(A) R1(B) W1(B) R2(B) W2(B)' }), 1), '충돌 직렬 가능');
eq('schedule r11-p3 간선 수', stat(run('schedule', { schedule: 'R1(A) W2(A) R2(B) W3(B) R3(C) W1(C)' }), 0), 3);
eq('schedule r11 종이 (가)', [stat(run('schedule', { schedule: 'R1(A) R2(B) W1(A) R3(A) W2(B) W3(B)' }), 0), stat(run('schedule', { schedule: 'R1(A) R2(B) W1(A) R3(A) W2(B) W3(B)' }), 1)], [2, '충돌 직렬 가능']);
eq('schedule r11 종이 (나)', stat(run('schedule', { schedule: 'R1(A) R2(B) W1(A) R3(A) W2(B) W3(B) W1(B)' }), 1), '직렬 가능하지 않음');
{ // r13 종이 과제: A = 9, B = 1, C = 8
  const fr = run('aries', { preset: 'a' });
  eq('aries 예 1 마지막 값', last(fr).figs[0].rows[3].cells.map((c) => c.t), ['A = 9', 'B = 1', 'C = 8']);
  eq('aries 예 1 redo 시작 · undo 수', [stat(fr, 0), stat(fr, 1)], [10, 2]);
  const fb = run('aries', { preset: 'b' });
  eq('aries 예 2 (r13-p3, p4)', [stat(fb, 0), stat(fb, 1)], [20, 2]);
  eq('aries 예 2 마지막 값', last(fb).figs[0].rows[3].cells.map((c) => c.t), ['X = 3', 'Y = 5', 'Z = 9']);
}
{ // r08 본문과 종이 과제
  const fr = run('join');
  eq('join 비용 일곱 가지', fr.slice(1, 8).map((f) => f.figs[0].rows[f.figs[0].rows.length - 1].cells[0].t), ['1,000,400', '800,050', '2,400', '2,050', '60,400', '3,050', '1,350']);
  eq('join B=52 블록 (S outer)', run('join', { B: '52' })[4].figs[0].rows[3].cells[0].t, '450');
}
{ // r05 본문 그림의 상태를 만드는 키 순서
  const fr = run('hash', { cap: '3', keys: '4 12 6 5 9 3 7' });
  const fig = last(fr).figs[0];
  if (!/전역 깊이 2/.test(fig.rows[0].label)) fail('hash', '전역 깊이가 2가 아님: ' + fig.rows[0].label);
}
console.log(`\n시뮬레이터 ${SIMS.length}개 · 장면 ${frames} · 그림 ${figs} · 실패 ${fails}`);
process.exit(fails ? 1 : 0);
