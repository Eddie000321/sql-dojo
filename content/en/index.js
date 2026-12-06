// 영어판을 한데 모읍니다. 형식은 FORMAT.md 참고. 아직 없거나 불러오지 못한 파일은 건너뛰고, 그 부분은 한국어로 보입니다.
const FILES = ['t0-1', 't0-2', 't1-1', 't1-2', 't2-1', 't2-2', 't2-3', 't3-1', 't3-2', 't4-1', 't4-2', 't5-1', 't5-2', 't5-3', 'easy', 'misc', 'sql'];

export const EN = { lessons: {}, tracks: {}, easy: { groups: {}, problems: {}, patterns: {} }, guide: null, tableNotes: {}, sqlText: {} };

for (const f of FILES) {
  try {
    const m = (await import(`./${f}.js`)).default;
    if (m.track?.id) EN.tracks[m.track.id] = m.track;
    Object.assign(EN.lessons, m.lessons || {});
    if (m.groups) Object.assign(EN.easy.groups, m.groups);
    if (m.patterns) Object.assign(EN.easy.patterns, m.patterns);
    if (m.problems && !m.lessons) Object.assign(EN.easy.problems, m.problems);
    if (typeof m.guide === 'string') EN.guide = m.guide;
    if (m.tableNotes) Object.assign(EN.tableNotes, m.tableNotes);
    if (m.sqlText) Object.assign(EN.sqlText, m.sqlText);
  } catch {
    /* 영어판 조각이 아직 없음 */
  }
}

/** SQL 안의 한국어 조각(주석 · 답 확인 표의 글자)을 영어로 바꿉니다. 한글이 없는 SQL은 그대로 돌려줍니다. */
const SQL_TEXT = Object.entries(EN.sqlText).sort((a, b) => b[0].length - a[0].length);
export function enSql(sql) {
  if (typeof sql !== 'string' || !/[가-힣]/.test(sql)) return sql;
  let out = sql;
  for (const [ko, en] of SQL_TEXT) out = out.split(ko).join(en);
  return out;
}
