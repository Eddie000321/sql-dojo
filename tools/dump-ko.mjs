// 번역용: 한국어 원본에서 "영어판에 들어갈 글"만 영어판과 같은 모양으로 뽑아 줍니다. 이 출력의 한국어를 영어로 바꾸면 영어판이 됩니다.
//   node tools/dump-ko.mjs f01-select-order      레슨 하나
//   node tools/dump-ko.mjs --track t1            트랙 머리말(title · blurb · goal)
//   node tools/dump-ko.mjs --easy                쉬운 문제 전체
import { readdirSync } from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';
import path from 'node:path';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const imp = (rel) => import(pathToFileURL(path.join(root, rel)).href);
const args = process.argv.slice(2);
const q = (s) => '`' + String(s) + '`';
const tracks = [];
for (const f of readdirSync(path.join(root, 'content')).filter((x) => /^t\d.*\.js$/.test(x)).sort()) tracks.push((await imp('content/' + f)).default);

if (args[0] === '--track') {
  const t = tracks.find((x) => x.id === args[1]);
  console.log(`  track: { id: '${t.id}', title: ${q(t.en)}, blurb: ${q(t.blurb)}, goal: ${q(t.goal)} },`);
  console.log(`  // title은 이미 영어 제목(${t.en})을 그대로 씁니다. blurb와 goal만 번역하세요.`);
} else if (args[0] === '--easy') {
  const { EASY_GROUPS } = await imp('content/easy.js');
  console.log('export default {\n  groups: {');
  for (const g of EASY_GROUPS) console.log(`    ${g.id}: { tip: ${q(g.tip)} },   // ${g.title} / ${g.en}`);
  console.log('  },\n  problems: {');
  for (const g of EASY_GROUPS) for (const p of g.problems) {
    console.log(`    ${p.id}: {   // ${p.title} / ${p.en}\n      prompt: ${q(p.prompt)},\n      hints: [${p.hints.map(q).join(', ')}],\n      explain: ${q(p.explain)},\n    },`);
  }
  console.log('  },\n};');
} else {
  const L = tracks.flatMap((t) => t.lessons).find((x) => x.id === args[0]);
  if (!L) { console.error('레슨을 찾을 수 없습니다: ' + args[0]); process.exit(2); }
  const out = [];
  out.push(`    '${L.id}': {   // ${L.title} / ${L.en}`);
  out.push(`      read: ${q(L.read)},`);
  out.push('      steps: [');
  for (const s of L.follow.steps) out.push(`        { say: ${q(s.say)}${s.note ? `, note: ${q(s.note)}` : ''} },`);
  out.push('      ],');
  out.push('      problems: {');
  for (const p of L.problems) {
    const parts = [`prompt: ${q(p.prompt)}`];
    if (p.kind === 'choice') parts.push(`choices: [${p.choices.map(q).join(', ')}]`);
    if (p.unit) parts.push(`unit: ${q(p.unit)}`);
    if (p.hints?.length) parts.push(`hints: [${p.hints.map(q).join(', ')}]`);
    parts.push(`explain: ${q(p.explain)}`);
    if (p.expect?.message) parts.push(`expectMessage: ${q(p.expect.message)}`);
    out.push(`        '${p.id}': {\n          ${parts.join(',\n          ')},\n        },`);
  }
  out.push('      },');
  out.push(`      paper: { task: ${q(L.paper.task)}${L.paper.answer ? `, answer: ${q(L.paper.answer)}` : ''} },`);
  if (L.cards) out.push(`      cards: [\n${L.cards.map((c) => `        { q: ${q(c.q)}, a: ${q(c.a)} },`).join('\n')}\n      ],`);
  out.push('    },');
  console.log(out.join('\n'));
}
