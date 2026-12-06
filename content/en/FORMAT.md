# English overlays for SQL Dojo lessons

Each file in this folder holds the English version of the *text* of some lessons. Code, SQL, ids, answers and grading
stay in the Korean source files (`content/t*.js`, `content/internals-*.js`, `content/easy.js`); an overlay only replaces
what a learner reads. Missing pieces fall back to Korean, so an overlay must mirror the source exactly.

## File shape (lesson overlays)

```js
// content/en/<name>.js
export default {
  // optional, only in the file that holds a track's first lesson:
  track: { id: 't1', title: 'Data analyst', blurb: '…', goal: '…' },
  lessons: {
    'a01-window-rank': {
      cmu: `…`,                                    // only if the source `cmu` contains Korean (two DBA lessons do); a plain "L02 Modern SQL" needs nothing
      read: `…`,                                  // same sections, tables, callouts, figures and code blocks as the source
      steps: [ { say: '…', note: '…' }, … ],       // one entry per follow.steps entry, same order; `note` only where the source has one
      problems: {
        'a01-p1': { prompt: '…', hints: ['…', '…'], explain: '…' },                 // SQL problem
        'r06-p1': { prompt: '…', choices: ['…', '…', '…', '…'], explain: '…' },     // kind: 'choice' — same order as the source (the answer is an index)
        'r06-p2': { prompt: '…', unit: 'pages', explain: '…' },                     // kind: 'number' — `unit` only if the source has one
        'p02-p1': { prompt: '…', hints: ['…'], explain: '…', expectMessage: '…' },  // only if the source problem has expect.message
      },
      paper: { task: `…`, answer: `…` },           // `answer` only if the source has paper.answer
      cards: [ { q: '…', a: '…' }, … ],            // only if the source lesson has cards; same count and order
    },
  },
};
```

Do NOT translate or include: ids, `sql`, `solution`, `setup`, `check`, `columns`, `answer`, `wrong`, `speak` (already English),
`title`/`en` (the lesson already has an English title in `en`).

## Other overlay keys

- `patterns` (in `easy.js`): `{ '<Korean pattern badge>': 'English badge' }` for the small badge on each easy problem. Every Korean badge needs an entry.
- `guide`, `tableNotes`, `sqlText`: see `misc.js` and `sql.js`.

## Text rules

- **Backslashes.** The text sits in JavaScript template literals, where `\` starts an escape. Write `\\` for one backslash
  (psql's `\\q`, the `\\` arm of an ASCII tree), or it silently disappears. `verify-en` compares the backslash count with the Korean.
- **Plain `~~~` blocks (ASCII diagrams, timelines)** must keep the same number of lines as the source. Translate the labels and comments inside them; do not leave Korean prose in a code block.
- Placeholders inside `[[inline code]]` are translated too (`(그 서브쿼리)` → `(that subquery)`). Only data values in quotes (`'라떼'`) stay Korean.

- Markup is the same mini-markdown as the source: `**bold**`, `[[inline code]]`, `~~~sql` / `~~~fig` / `~~~` fenced blocks,
  `| tables |`, `> callout`, `###` headings, `- ` and `1. ` lists, `[text](#/route)` and `[text](https://…)` links.
- Never use backticks or a dollar sign followed by `{` inside the template literals.
- Every `~~~sql` block and every plain `~~~` code block must be copied **unchanged** (comments inside SQL may be translated
  only if they are Korean prose; never change the SQL itself).
- Every `~~~fig` block keeps the same JSON structure; translate only the human-readable strings
  (`caption`, `t`, `sub`, `label`, `note`). Node/key values such as numbers, table names and SQL stay as they are.
- Keep every `[[inline code]]` token and every link target. Keep numbers and worked examples exactly.
- Data values that exist in the practice database stay as they are, including Korean ones (for example '미등록', '강남').

## Style

The reader is a Korean learner who is practising how to explain databases in English. Write the way a clear senior
engineer explains to a colleague: short sentences, one idea per sentence, plain words, active voice, precise terms.
Use the standard English term for every concept (the Korean source usually gives it in parentheses). Do not add or drop
content. Do not keep the Korean term in parentheses unless the source sentence is about the Korean word itself.

## Check

`node tools/verify-en.mjs --file <name> --lessons id1,id2,…` must end with `실패 0`.
