// SQL 실행·채점 핵심 로직. 브라우저 워커와 Node 검증기(tools/verify.mjs)가 함께 씁니다.
// db는 PGlite 인스턴스입니다.
import { T, pl } from './i18n.js';

// 결과를 PostgreSQL 텍스트 그대로 받기 위한 파서 (날짜·시각·JSON·bigint는 문자열 유지)
const raw = (v) => v;
export const RAW_PARSERS = { 20: raw, 114: raw, 3802: raw, 1082: raw, 1083: raw, 1114: raw, 1184: raw, 1266: raw };

const READ_ONLY = new Set(['select', 'explain', 'show', 'values', 'table', 'with']);
const SESSION_ONLY = new Set(['set', 'reset', 'begin', 'start', 'commit', 'end', 'rollback', 'abort', 'savepoint', 'release']);
const TXN_CONTROL = new Set(['begin', 'start', 'commit', 'end', 'rollback', 'abort']);

/** SQL 문자열을 문장 단위로 나눕니다. 따옴표·달러 인용·주석 안의 세미콜론은 무시합니다. */
export function splitStatements(sql) {
  const out = [];
  const n = sql.length;
  let i = 0, start = 0, hasContent = false;
  while (i < n) {
    const c = sql[i], d = sql[i + 1];
    if (c === '-' && d === '-') {
      const nl = sql.indexOf('\n', i);
      i = nl < 0 ? n : nl;
      continue;
    }
    if (c === '/' && d === '*') {
      let depth = 1;
      i += 2;
      while (i < n && depth) {
        if (sql[i] === '/' && sql[i + 1] === '*') { depth++; i += 2; }
        else if (sql[i] === '*' && sql[i + 1] === '/') { depth--; i += 2; }
        else i++;
      }
      continue;
    }
    if (c === "'") {
      const esc = i > 0 && /[eE]/.test(sql[i - 1]) && (i < 2 || !/[A-Za-z0-9_]/.test(sql[i - 2]));
      i++;
      while (i < n) {
        if (esc && sql[i] === '\\') { i += 2; continue; }
        if (sql[i] === "'") {
          if (sql[i + 1] === "'") { i += 2; continue; }
          i++;
          break;
        }
        i++;
      }
      hasContent = true;
      continue;
    }
    if (c === '"') {
      i++;
      while (i < n) {
        if (sql[i] === '"') {
          if (sql[i + 1] === '"') { i += 2; continue; }
          i++;
          break;
        }
        i++;
      }
      hasContent = true;
      continue;
    }
    if (c === '$' && !(i > 0 && /[A-Za-z0-9_]/.test(sql[i - 1]))) {
      const m = /^\$([A-Za-z_][A-Za-z0-9_]*)?\$/.exec(sql.slice(i, i + 70));
      if (m) {
        const end = sql.indexOf(m[0], i + m[0].length);
        i = end < 0 ? n : end + m[0].length;
        hasContent = true;
        continue;
      }
    }
    if (c === ';') {
      if (hasContent) out.push(sql.slice(start, i).trim());
      start = i + 1;
      hasContent = false;
      i++;
      continue;
    }
    if (!/\s/.test(c)) hasContent = true;
    i++;
  }
  if (hasContent) {
    const t = sql.slice(start).trim();
    if (t) out.push(t);
  }
  return out;
}

/** 문장의 첫 키워드(소문자). 앞쪽 주석과 괄호는 건너뜁니다. */
export function firstKeyword(stmt) {
  let s = stmt;
  for (;;) {
    const before = s;
    s = s.replace(/^\s+/, '');
    if (s.startsWith('--')) { const nl = s.indexOf('\n'); s = nl < 0 ? '' : s.slice(nl + 1); }
    if (s.startsWith('/*')) { const e = s.indexOf('*/'); s = e < 0 ? '' : s.slice(e + 2); }
    s = s.replace(/^\(+/, '');
    if (s === before) break;
  }
  const m = /^[A-Za-z]+/.exec(s);
  return m ? m[0].toLowerCase() : '';
}

/** 화면 표시용 문자열. NULL은 null 그대로 둡니다. */
export function fmt(v) {
  if (v === null || v === undefined) return null;
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (Array.isArray(v)) return '{' + v.map((x) => (x === null ? 'NULL' : fmt(x))).join(',') + '}';
  if (v instanceof Date) return v.toISOString();
  if (v instanceof Uint8Array) return '\\x' + Array.from(v, (b) => b.toString(16).padStart(2, '0')).join('');
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}

/** 채점 비교용 정규화: 숫자는 소수 6자리까지 반올림해 표기 차이를 흡수합니다. */
export function norm(v) {
  const s = fmt(v);
  if (s === null) return '\u0000NULL';
  if (s.length < 40 && /^-?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(s)) {
    const x = Number(s);
    if (Number.isFinite(x)) return String(Math.round(x * 1e6) / 1e6);
  }
  return s;
}

function pgError(e, stmt, index) {
  const pos = e && e.position ? Number(e.position) : null;
  let line = null, col = null, lineText = null;
  if (pos && stmt) {
    const before = stmt.slice(0, pos - 1);
    line = before.split('\n').length;
    col = pos - 1 - (before.lastIndexOf('\n') + 1);
    lineText = stmt.split('\n')[line - 1] ?? null;
  }
  return {
    message: (e && e.message) || String(e),
    severity: (e && e.severity) || 'ERROR',
    code: (e && e.code) || null,
    detail: (e && e.detail) || null,
    hint: (e && e.hint) || null,
    statementIndex: index,
    sql: stmt,
    line, col, lineText,
  };
}

async function execOne(db, stmt, maxRows) {
  const notices = [];
  const t0 = performance.now();
  const res = await db.exec(stmt, {
    rowMode: 'array',
    onNotice: (nt) => notices.push(((nt.severity || 'NOTICE') + ': ' + (nt.message || '')).trim()),
  });
  const ms = performance.now() - t0;
  const r = res[res.length - 1] || { rows: [], fields: [] };
  const fields = (r.fields || []).map((f) => f.name);
  const all = r.rows || [];
  const rows = (maxRows && all.length > maxRows ? all.slice(0, maxRows) : all).map((row) => row.map(fmt));
  return {
    sql: stmt,
    kind: firstKeyword(stmt),
    fields,
    rows,
    rowCount: all.length,
    truncated: !!maxRows && all.length > maxRows,
    affected: r.affectedRows ?? 0,
    ms,
    notices,
    _rawRows: all,
  };
}

const strip = (r) => { const { _rawRows, ...rest } = r; return rest; };

/**
 * 자유 실행: 문장을 차례로 실행하고 결과를 그대로 남깁니다(롤백하지 않음).
 * session = { txn: 'idle' | 'open' | 'failed', dirty: boolean } 를 갱신합니다.
 */
export async function runFree(db, sql, session, { maxRows = 300 } = {}) {
  const stmts = splitStatements(sql);
  const results = [];
  let error = null;
  for (let i = 0; i < stmts.length; i++) {
    const kw = firstKeyword(stmts[i]);
    try {
      const r = await execOne(db, stmts[i], maxRows);
      results.push(strip(r));
      if (kw === 'begin' || kw === 'start') session.txn = 'open';
      else if (kw === 'commit' || kw === 'end' || kw === 'abort') session.txn = 'idle';
      else if (kw === 'rollback' && !/\bto\b/i.test(stmts[i])) session.txn = 'idle';
      else if (kw === 'rollback' && session.txn === 'failed') session.txn = 'open';
      if (!READ_ONLY.has(kw) && !SESSION_ONLY.has(kw)) session.dirty = true;
      if (kw === 'explain' && /\banalyze\b/i.test(stmts[i]) && /\b(insert|update|delete|merge)\b/i.test(stmts[i])) session.dirty = true;
      if (kw === 'with' && /\b(insert|update|delete|merge)\b/i.test(stmts[i])) session.dirty = true;
    } catch (e) {
      error = pgError(e, stmts[i], i);
      if (session.txn === 'open') session.txn = 'failed';
      if (!READ_ONLY.has(kw) && !SESSION_ONLY.has(kw)) session.dirty = true;
      break;
    }
    // 통계 뷰(pg_stat_*)가 바로 갱신되도록 강제 플러시
    if (session.txn === 'idle') { try { await db.exec('select pg_stat_force_next_flush()'); } catch { /* 무시 */ } }
  }
  return { results, error, statements: stmts.length, txn: session.txn, dirty: session.dirty };
}

async function cleanSession(db, session) {
  try { await db.exec('rollback'); } catch { /* 진행 중인 트랜잭션이 없으면 무시 */ }
  await db.exec('reset role');
  await db.exec('reset all');
  session.txn = 'idle';
}

/**
 * 샌드박스 실행: BEGIN → (setup) → 사용자 SQL → (check) → ROLLBACK.
 * 데이터를 바꾸는 연습도 몇 번이든 다시 할 수 있습니다.
 */
export async function runSandbox(db, problem, sql, session, { maxRows = 300 } = {}) {
  const stmts = splitStatements(sql);
  if (!stmts.length) return { results: [], error: { message: T('SQL을 입력하세요.', 'Type some SQL.'), sql: '', statementIndex: 0 }, target: null };
  for (let i = 0; i < stmts.length; i++) {
    if (TXN_CONTROL.has(firstKeyword(stmts[i]))) {
      return {
        results: [], target: null,
        error: { message: T('이 문제는 자동으로 트랜잭션 안에서 실행되고 끝나면 되돌려집니다. BEGIN / COMMIT / ROLLBACK 문은 빼고 실행하세요.', 'This problem already runs inside a transaction that is rolled back at the end. Leave out BEGIN / COMMIT / ROLLBACK.'), sql: stmts[i], statementIndex: i, friendly: true },
      };
    }
  }
  await cleanSession(db, session);
  const results = [];
  let error = null, target = null, check = null;
  await db.exec('begin');
  try {
    for (const s of splitStatements(problem.setup || '')) await db.exec(s);
    for (let i = 0; i < stmts.length; i++) {
      try {
        const r = await execOne(db, stmts[i], 0);
        results.push(r);
      } catch (e) {
        error = pgError(e, stmts[i], i);
        break;
      }
    }
    if (!error) {
      if (problem.check) {
        try {
          check = await execOne(db, problem.check, 0);
          target = check;
        } catch (e) {
          error = pgError(e, problem.check, stmts.length);
          error.inCheck = true;
        }
      } else {
        for (let i = results.length - 1; i >= 0; i--) if (results[i].fields.length) { target = results[i]; break; }
      }
    }
  } finally {
    try { await db.exec('rollback'); } catch { /* 무시 */ }
  }
  const clip = (r) => {
    if (!r) return null;
    const out = strip(r);
    if (maxRows && out.rows.length > maxRows) { out.rows = out.rows.slice(0, maxRows); out.truncated = true; }
    return out;
  };
  return {
    results: results.map(clip),
    check: clip(check),
    error,
    target: target ? { fields: target.fields, rows: target._rawRows } : null,
  };
}

function compareTargets(problem, exp, act) {
  if (!act) return { pass: false, reason: 'no-result', message: T('결과 행을 돌려주는 문장이 없습니다. 마지막 문장이 SELECT인지 확인하세요.', 'No statement returned rows. Make sure the last statement is a SELECT.') };
  if (problem.expect) {
    const text = act.rows.map((r) => r.map((v) => fmt(v) ?? 'NULL').join(' | ')).join('\n');
    for (const re of problem.expect.match || []) {
      if (!new RegExp(re, 'i').test(text)) return { pass: false, reason: 'expect', message: problem.expect.message || T(`확인 결과에 "${re}" 패턴이 보여야 합니다.`, `The check result should contain the pattern "${re}".`) };
    }
    for (const re of problem.expect.notMatch || []) {
      if (new RegExp(re, 'i').test(text)) return { pass: false, reason: 'expect', message: problem.expect.message || T(`확인 결과에 "${re}" 패턴이 남아 있으면 안 됩니다.`, `The check result must not contain the pattern "${re}".`) };
    }
    return { pass: true };
  }
  if (act.fields.length !== exp.fields.length) {
    return { pass: false, reason: 'columns', message: T(`컬럼 수가 다릅니다. 기대: ${exp.fields.length}개 (${exp.fields.join(', ')}) · 내 결과: ${act.fields.length}개 (${act.fields.join(', ')})`, `Different number of columns. Expected: ${exp.fields.length} (${exp.fields.join(', ')}) · yours: ${act.fields.length} (${act.fields.join(', ')})`) };
  }
  const key = (row) => row.map(norm).join('\u0001');
  const e = exp.rows.map(key), a = act.rows.map(key);
  const sameMultiset = () => {
    if (e.length !== a.length) return false;
    const es = [...e].sort(), as = [...a].sort();
    return es.every((x, i) => x === as[i]);
  };
  if (problem.ordered) {
    if (e.length === a.length && e.every((x, i) => x === a[i])) return { pass: true };
    if (sameMultiset()) return { pass: false, reason: 'order', message: T('값은 모두 맞습니다. 정렬 순서만 다릅니다 — ORDER BY를 확인하세요.', 'All the values are right. Only the order differs — check ORDER BY.') };
  } else if (sameMultiset()) return { pass: true };
  if (e.length !== a.length) return { pass: false, reason: 'rowcount', message: T(`행 수가 다릅니다. 기대: ${e.length}행 · 내 결과: ${a.length}행`, `Different number of rows. Expected: ${e.length} · yours: ${a.length}`) };
  const es = problem.ordered ? e : [...e].sort(), as = problem.ordered ? a : [...a].sort();
  let diff = 0;
  for (let i = 0; i < es.length; i++) if (es[i] !== as[i]) diff++;
  return { pass: false, reason: 'values', message: T(`행 수는 맞지만 값이 다른 행이 ${diff}개 있습니다. 아래 기대 결과와 비교해 보세요.`, `The row count is right, but ${pl(diff, 'row')} ${diff === 1 ? 'has' : 'have'} different values. Compare with the expected result below.`) };
}

/** 채점: 모범 답안과 사용자 답안을 같은 조건의 샌드박스에서 실행해 결과를 비교합니다. */
export async function grade(db, problem, sql, session, { maxRows = 200 } = {}) {
  const ref = await runSandbox(db, problem, problem.solution, session, { maxRows });
  if (ref.error) return { pass: false, internal: true, message: T('모범 답안 실행에 실패했습니다: ', 'The reference solution failed to run: ') + ref.error.message, user: null, expected: null };
  const user = await runSandbox(db, problem, sql, session, { maxRows });
  const clipT = (t) => t && ({ fields: t.fields, rows: t.rows.slice(0, maxRows).map((r) => r.map(fmt)), rowCount: t.rows.length });
  const expected = problem.expect ? null : clipT(ref.target);
  if (user.error) return { pass: false, error: user.error, user: { results: user.results, check: user.check }, expected, message: null };
  const verdict = compareTargets(problem, ref.target, user.target);
  return {
    pass: verdict.pass,
    reason: verdict.reason || null,
    message: verdict.message || null,
    user: { results: user.results, check: user.check },
    actual: clipT(user.target),
    expected,
  };
}

/** 스키마 패널용: 테이블·컬럼·키·행 수 */
export async function describeSchema(db) {
  const cols = await db.query(`
    select c.table_name, c.column_name, c.data_type, c.is_nullable,
           exists (select 1 from information_schema.key_column_usage k
                   join information_schema.table_constraints t using (constraint_name, table_schema)
                   where t.constraint_type = 'PRIMARY KEY' and k.table_name = c.table_name and k.column_name = c.column_name) as is_pk,
           (select ccu.table_name || '.' || ccu.column_name
              from information_schema.key_column_usage k
              join information_schema.referential_constraints rc on rc.constraint_name = k.constraint_name
              join information_schema.constraint_column_usage ccu on ccu.constraint_name = rc.constraint_name
             where k.table_name = c.table_name and k.column_name = c.column_name limit 1) as fk_to
    from information_schema.columns c
    join information_schema.tables t on t.table_name = c.table_name and t.table_schema = c.table_schema
    where c.table_schema = 'public' and t.table_type = 'BASE TABLE'
    order by c.table_name, c.ordinal_position`);
  const counts = await db.query(`
    select c.relname as table_name, c.reltuples::bigint as est_rows
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r','p')`);
  const est = Object.fromEntries(counts.rows.map((r) => [r.table_name, Number(r.est_rows)]));
  const tables = {};
  for (const r of cols.rows) {
    (tables[r.table_name] ||= { name: r.table_name, rows: est[r.table_name] ?? null, columns: [] }).columns.push({
      name: r.column_name, type: r.data_type, nullable: r.is_nullable === 'YES', pk: r.is_pk === true || r.is_pk === 't', fk: r.fk_to || null,
    });
  }
  return Object.values(tables);
}

/** 새 데이터베이스에 실습 데이터를 채웁니다. */
export async function seedDatabase(db, SEED, onProgress) {
  for (let i = 0; i < SEED.length; i++) {
    await db.exec(SEED[i]);
    if (onProgress) onProgress(i + 1, SEED.length);
  }
}
