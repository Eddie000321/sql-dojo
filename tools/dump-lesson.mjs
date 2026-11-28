// 검토용: 원리 트랙 조각의 내용을 사람이 읽기 좋게 출력합니다.  node tools/dump-lesson.mjs internals-3 [레슨 id] [--read]
import { pathToFileURL, fileURLToPath } from 'node:url';
import path from 'node:path';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const part = (await import(pathToFileURL(path.join(root, 'content', args[0] + '.js')).href)).default;
const only = args.find((a, i) => i > 0 && !a.startsWith('--'));
const withRead = args.includes('--read');
for (const L of part) {
  if (only && L.id !== only) continue;
  console.log(`\n################ ${L.id} — ${L.title} (${L.minutes}분, ${L.cmu})`);
  if (withRead) console.log(L.read.trim());
  console.log('\n--- 문제');
  for (const p of L.problems) {
    if (p.kind === 'choice') console.log(`[${p.id}] 선택: ${p.prompt}\n` + p.choices.map((c, i) => `   ${i === p.answer ? '◉' : '○'} ${c}`).join('\n') + `\n   해설: ${p.explain}`);
    else if (p.kind === 'number') console.log(`[${p.id}] 숫자: ${p.prompt}\n   답: ${p.answer}${p.unit ? ' ' + p.unit : ''}${p.tolerance ? ' ±' + p.tolerance : ''}\n   해설: ${p.explain}`);
    else console.log(`[${p.id}] SQL: ${p.prompt}\n   ${p.solution.replace(/\n/g, '\n   ')}\n   해설: ${p.explain}`);
  }
  console.log('\n--- 종이\n과제: ' + L.paper.task + '\n정답: ' + L.paper.answer);
  console.log('\n--- 카드');
  for (const c of L.cards) console.log(`Q ${c.q}\nA ${c.a}`);
  console.log('\n--- 영어\nQ ' + L.speak.q + '\n' + L.speak.model);
}
