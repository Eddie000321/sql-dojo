// SQL 작업대: 편집기 + 실행/채점 + 결과 표 + 스키마 서랍
import { engine } from './engine.js';
import { store } from './store.js';
import { esc, highlightSql, highlightPlan } from './text.js';
import { T, errText, pl } from './i18n.js';
import { TABLE_NOTES } from '../content/seed.js';

// 자주 만나는 오류에 붙이는 한국어 길잡이 (영어 원문은 그대로 보여 줍니다)
const ERROR_TIPS = {
  '42601': '문법 오류입니다. 화살표(^)가 가리키는 곳 바로 앞을 보세요. 쉼표·괄호·키워드 철자가 흔한 원인입니다.',
  '42703': '그런 컬럼이 없습니다. 철자와 테이블 별칭을 확인하세요. SELECT에서 만든 별칭을 WHERE / GROUP BY 조건에서 쓰지는 않았나요?',
  '42P01': '그런 테이블이 없습니다. 스키마 버튼으로 테이블 이름을 확인하세요.',
  '42803': 'GROUP BY 규칙 위반입니다. SELECT의 컬럼은 GROUP BY에 있거나 집계 함수 안에 있어야 합니다. (WHERE에 집계 함수를 쓴 경우에도 이 오류가 납니다 → HAVING)',
  '42883': '그런 함수나 연산자가 없습니다. 인자의 타입이 맞는지 확인하세요 (예: 문자열 + 숫자).',
  '42804': '타입이 맞지 않습니다. 명시적 형변환(::type 또는 CAST)을 고려하세요.',
  '42702': '컬럼 이름이 모호합니다. 여러 테이블에 같은 이름이 있으니 별칭.컬럼 형태로 쓰세요.',
  '42P07': '같은 이름의 객체가 이미 있습니다. 이전 실습에서 만든 것이라면 DB 초기화를 누르세요.',
  '42710': '같은 이름의 객체가 이미 있습니다. 이전 실습에서 만든 것이라면 DB 초기화를 누르세요.',
  '42501': '권한이 없습니다. 현재 역할(SELECT current_user)에 필요한 GRANT가 있는지 확인하세요.',
  '23505': 'UNIQUE / PRIMARY KEY 제약 위반: 같은 키가 이미 있습니다.',
  '23503': 'FOREIGN KEY 제약 위반: 참조하는 부모 행이 없거나, 자식 행이 남아 있는 부모를 지우려 했습니다.',
  '23502': 'NOT NULL 제약 위반: NULL을 넣을 수 없는 컬럼입니다.',
  '23514': 'CHECK 제약 위반: 값이 허용 조건을 만족하지 않습니다.',
  '22012': '0으로 나누었습니다. 분모를 NULLIF(분모, 0)으로 감싸세요.',
  '22P02': '문자열을 해당 타입으로 바꿀 수 없습니다. 값의 형식을 확인하세요.',
  '22007': '날짜/시간 형식이 올바르지 않습니다.',
  '22008': '날짜/시간 값이 범위를 벗어났습니다.',
  '21000': '값 하나가 필요한 자리에 서브쿼리가 여러 행을 돌려주었습니다. 집계하거나 LIMIT 1 또는 IN을 고려하세요.',
  '25P02': '앞 문장의 오류로 트랜잭션이 중단된 상태입니다. ROLLBACK을 실행해야 다음 명령을 받을 수 있습니다.',
  '25001': '이 명령은 트랜잭션 블록 안에서 실행할 수 없습니다.',
  '40001': '직렬화 실패입니다. SERIALIZABLE / REPEATABLE READ에서는 정상적인 상황이며, 애플리케이션이 트랜잭션을 처음부터 다시 시도해야 합니다.',
  '40P01': '교착 상태(deadlock)가 감지되어 한쪽 트랜잭션이 취소되었습니다.',
  '55P03': '잠금을 얻지 못했습니다 (lock_timeout 또는 NOWAIT).',
};

const ERROR_TIPS_EN = {
  '42601': 'Syntax error. Look just before the place the caret (^) points to. Commas, parentheses and misspelled keywords are the usual causes.',
  '42703': 'No such column. Check the spelling and the table alias. Did you use an alias from SELECT inside WHERE or GROUP BY?',
  '42P01': 'No such table. Use the Schema button to check the table name.',
  '42803': 'GROUP BY rule broken. Every column in SELECT must be in GROUP BY or inside an aggregate function. (An aggregate in WHERE raises this too → use HAVING.)',
  '42883': 'No such function or operator. Check the argument types (for example text + number).',
  '42804': 'The types do not match. Consider an explicit cast (::type or CAST).',
  '42702': 'The column name is ambiguous. Several tables have it, so write alias.column.',
  '42P07': 'An object with that name already exists. If an earlier exercise made it, press Reset DB.',
  '42710': 'An object with that name already exists. If an earlier exercise made it, press Reset DB.',
  '42501': 'Permission denied. Check that the current role (SELECT current_user) has the GRANT it needs.',
  '23505': 'UNIQUE / PRIMARY KEY violation: that key already exists.',
  '23503': 'FOREIGN KEY violation: the parent row does not exist, or you tried to delete a parent that still has child rows.',
  '23502': 'NOT NULL violation: this column cannot hold NULL.',
  '23514': 'CHECK violation: the value does not satisfy the allowed condition.',
  '22012': 'Division by zero. Wrap the divisor in NULLIF(divisor, 0).',
  '22P02': 'The text cannot be converted to that type. Check the format of the value.',
  '22007': 'Invalid date/time format.',
  '22008': 'The date/time value is out of range.',
  '21000': 'A subquery returned more than one row where a single value is needed. Aggregate it, or consider LIMIT 1 or IN.',
  '25P02': 'The transaction is aborted because of an earlier error. Run ROLLBACK before the next command.',
  '25001': 'This command cannot run inside a transaction block.',
  '40001': 'Serialization failure. This is normal under SERIALIZABLE / REPEATABLE READ; the application must retry the transaction from the start.',
  '40P01': 'A deadlock was detected and one of the transactions was cancelled.',
  '55P03': 'Could not obtain the lock (lock_timeout or NOWAIT).',
};

const MOD = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent) ? '⌘' : 'Ctrl+';
const isNum = (s) => typeof s === 'string' && s.length < 40 && /^-?\d+(\.\d+)?$/.test(s);
const nf = new Intl.NumberFormat('ko-KR');

export function tableHtml(fields, rows, { rowCount, truncated } = {}) {
  if (fields.length === 1 && fields[0] === 'QUERY PLAN') {
    return `<pre class="plan">${highlightPlan(rows.map((r) => r[0] ?? '').join('\n'))}</pre>`;
  }
  const numeric = fields.map((_, c) => rows.length > 0 && rows.every((r) => r[c] === null || isNum(r[c])));
  let h = '<div class="grid-wrap"><table class="grid"><thead><tr><th class="rn"></th>';
  h += fields.map((f, c) => `<th class="${numeric[c] ? 'num' : ''}">${esc(f)}</th>`).join('') + '</tr></thead><tbody>';
  rows.forEach((r, i) => {
    h += `<tr><td class="rn">${i + 1}</td>` + r.map((v, c) => (v === null ? '<td class="null">NULL</td>' : `<td class="${numeric[c] ? 'num' : ''}">${esc(v)}</td>`)).join('') + '</tr>';
  });
  h += '</tbody></table></div>';
  if (!rows.length) h += T('<div class="res-empty">(0행)</div>', '<div class="res-empty">(0 rows)</div>');
  if (truncated) h += T(`<div class="res-empty">전체 ${nf.format(rowCount)}행 중 앞의 ${nf.format(rows.length)}행만 표시했습니다.</div>`, `<div class="res-empty">Showing the first ${nf.format(rows.length)} of ${nf.format(rowCount)} rows.</div>`);
  return h;
}

export function errorHtml(e) {
  if (!e) return '';
  if (e.friendly) return `<div class="err"><div class="err-tip">${esc(e.message)}</div></div>`;
  let h = `<div class="err"><div class="err-msg"><b>${esc(e.severity || 'ERROR')}:</b> ${esc(e.message)}</div>`;
  if (e.lineText != null && e.line) {
    const prefix = `LINE ${e.line}: `;
    h += `<pre class="err-line">${esc(prefix + e.lineText)}\n${' '.repeat(prefix.length + (e.col || 0))}^</pre>`;
  }
  if (e.detail) h += `<div class="err-extra"><b>DETAIL:</b> ${esc(e.detail)}</div>`;
  if (e.hint) h += `<div class="err-extra"><b>HINT:</b> ${esc(e.hint)}</div>`;
  const tip = e.inCheck ? T('확인 쿼리를 실행하지 못했습니다. 문제에서 요구한 이름(테이블·인덱스·컬럼)으로 만들었는지 확인하세요.', 'The check query could not run. Make sure you used the names the problem asks for (table, index, column).') : T(ERROR_TIPS[e.code], ERROR_TIPS_EN[e.code]);
  if (tip) h += `<div class="err-tip">${esc(tip)}</div>`;
  return h + '</div>';
}

const KIND_LABEL = { select: 'SELECT', with: 'SELECT', values: 'VALUES', table: 'TABLE', explain: 'EXPLAIN', show: 'SHOW' };

function resultHtml(r, showSql) {
  const tag = KIND_LABEL[r.kind] || (r.kind || '').toUpperCase();
  const meta = r.fields.length ? T(`${nf.format(r.rowCount)}행`, pl(r.rowCount, 'row', nf.format(r.rowCount))) : r.affected ? T(`${nf.format(r.affected)}행 반영`, `${pl(r.affected, 'row', nf.format(r.affected))} affected`) : T('완료', 'done');
  let h = `<div class="res"><div class="res-head"><span class="res-tag">${esc(tag)}</span><span>${meta} · ${r.ms < 10 ? r.ms.toFixed(1) : Math.round(r.ms)} ms</span>`;
  if (showSql) h += `<code class="res-sql">${esc(r.sql.replace(/\s+/g, ' ').slice(0, 90))}</code>`;
  h += '</div>';
  if (r.fields.length) h += tableHtml(r.fields, r.rows, r);
  if (r.notices?.length) h += `<pre class="notices">${esc(r.notices.join('\n'))}</pre>`;
  return h + '</div>';
}

export class Workspace {
  constructor(el) {
    this.el = el;
    this.ctx = { mode: 'free', draftKey: null };
    this.busy = false;
    el.innerHTML = `
      <div class="ws">
        <div class="ws-bar">
          <span class="ws-title" data-ref="title">${T('SQL 작업대', 'SQL workbench')}</span>
          <span class="ws-status" data-ref="status"></span>
        </div>
        <div class="editor">
          <pre aria-hidden="true"><code data-ref="hl"></code></pre>
          <textarea data-ref="ta" rows="7" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off"
            aria-label="${T('SQL 편집기', 'SQL editor')}" placeholder="${T(`여기에 SQL을 직접 입력하세요.  ${MOD}Enter 실행`, `Type your SQL here.  ${MOD}Enter to run`)}"></textarea>
        </div>
        <div class="ws-actions">
          <button class="btn primary" data-act="run">${T('실행', 'Run')} <kbd>${MOD}↵</kbd></button>
          <button class="btn ok" data-act="grade" hidden>${T('채점', 'Grade')} <kbd>${MOD}⇧↵</kbd></button>
          <span class="spacer"></span>
          <button class="btn quiet" data-act="schema" aria-expanded="false">${T('스키마', 'Schema')}</button>
          <button class="btn quiet" data-act="reset" title="${T('실습 DB를 처음 상태로 되돌립니다', 'Put the practice database back to its initial state')}">${T('DB 초기화', 'Reset DB')}</button>
        </div>
        <div class="ws-note" data-ref="note" hidden></div>
        <div class="ws-out" data-ref="out" aria-live="polite"></div>
        <div class="drawer" data-ref="drawer" hidden></div>
      </div>`;
    this.ref = {};
    el.querySelectorAll('[data-ref]').forEach((n) => (this.ref[n.dataset.ref] = n));
    this.ta = this.ref.ta;

    this.ta.addEventListener('input', () => { this.loaded = false; this.sync(); this.queueDraft(); });
    this.ta.addEventListener('scroll', () => this.syncScroll());
    this.ta.addEventListener('keydown', (e) => this.onKey(e));
    el.addEventListener('click', (e) => this.onClick(e));
    this.off = engine.onStatus((s) => this.renderStatus(s));
    this.sync();
  }

  destroy() {
    this.flushDraft();
    this.off?.();
  }

  // ── 편집기 ───────────────────────────────────────────────
  get sql() { return this.ta.value; }

  sync() {
    this.ref.hl.innerHTML = highlightSql(this.ta.value) + '\n ';
    const lines = this.ta.value.split('\n').length;
    this.ta.rows = Math.max(7, Math.min(24, lines + 1));
    this.syncScroll();
  }

  syncScroll() {
    const pre = this.ref.hl.parentElement;
    pre.scrollTop = this.ta.scrollTop;
    pre.scrollLeft = this.ta.scrollLeft;
  }

  insert(text) {
    this.ta.focus();
    if (!document.execCommand || !document.execCommand('insertText', false, text)) {
      this.ta.setRangeText(text, this.ta.selectionStart, this.ta.selectionEnd, 'end');
      this.ta.dispatchEvent(new Event('input'));
    }
  }

  onKey(e) {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      if (e.shiftKey && this.ctx.mode === 'problem') this.grade();
      else this.run();
      return;
    }
    if (e.key === 'Tab' && !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      this.insert('  ');
      return;
    }
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      const before = this.ta.value.slice(0, this.ta.selectionStart);
      const indent = /(^|\n)([ \t]*)[^\n]*$/.exec(before)?.[2] || '';
      if (indent) {
        e.preventDefault();
        this.insert('\n' + indent);
      }
    }
  }

  setSql(sql, { loaded = false } = {}) {
    this.ta.value = sql || '';
    this.loaded = loaded;
    this.sync();
    this.queueDraft();
  }

  queueDraft() {
    clearTimeout(this.draftTimer);
    this.draftTimer = setTimeout(() => this.flushDraft(), 700);
  }

  flushDraft() {
    clearTimeout(this.draftTimer);
    if (this.ctx.draftKey && (store.draft(this.ctx.draftKey) ?? '') !== this.ta.value) store.setDraft(this.ctx.draftKey, this.ta.value);
  }

  /** ctx = { mode: 'free' | 'problem', problem, draftKey, title, onRun, onGrade, blank, noSchema } */
  setContext(ctx) {
    this.flushDraft();
    const keyChanged = ctx.draftKey !== this.ctx.draftKey;
    this.ctx = ctx;
    this.ref.title.textContent = ctx.title || T('SQL 작업대', 'SQL workbench');
    this.el.querySelector('[data-act="grade"]').hidden = ctx.mode !== 'problem';
    // 작은 표만 쓰는 문제에서는 Hanbit Mart 스키마 서랍이 오히려 헷갈리므로 숨깁니다.
    this.el.querySelector('[data-act="schema"]').hidden = !!ctx.noSchema;
    if (ctx.noSchema) this.closeSchema();
    if (keyChanged) {
      this.ta.value = ctx.blank ? '' : store.draft(ctx.draftKey) ?? '';
      this.loaded = false;
      this.sync();
      this.ref.out.innerHTML = '';
    }
    this.note(ctx.note || '');
  }

  note(html) {
    this.ref.note.hidden = !html;
    this.ref.note.innerHTML = html || '';
  }

  // ── 실행 ─────────────────────────────────────────────────
  setBusy(b) {
    this.busy = b;
    this.el.querySelectorAll('[data-act="run"],[data-act="grade"]').forEach((n) => (n.disabled = b));
    this.el.querySelector('.ws').classList.toggle('busy', b);
  }

  async run() {
    const sql = this.ta.value;
    if (this.busy) return;
    if (!sql.trim()) { this.ref.out.innerHTML = T('<div class="res-empty">먼저 SQL을 입력하세요.</div>', '<div class="res-empty">Type some SQL first.</div>'); return; }
    this.flushDraft();
    this.setBusy(true);
    try {
      if (this.ctx.mode === 'problem') {
        const r = await engine.sandbox(this.ctx.problem, sql);
        this.renderSandbox(r);
        this.ctx.onRun?.(sql, r, this);
      } else {
        const r = await engine.run(sql);
        this.renderFree(r);
        this.ctx.onRun?.(sql, r, this);
      }
    } catch (e) {
      this.renderFatal(e);
    } finally {
      this.setBusy(false);
    }
  }

  async grade() {
    const sql = this.ta.value;
    if (this.busy || this.ctx.mode !== 'problem') return;
    if (!sql.trim()) { this.ref.out.innerHTML = T('<div class="res-empty">먼저 SQL을 입력하세요.</div>', '<div class="res-empty">Type some SQL first.</div>'); return; }
    this.flushDraft();
    this.setBusy(true);
    try {
      const r = await engine.grade(this.ctx.problem, sql);
      this.renderGrade(r);
      this.ctx.onGrade?.(sql, r, this);
    } catch (e) {
      this.renderFatal(e);
    } finally {
      this.setBusy(false);
    }
  }

  /** 편집기를 건드리지 않고 SQL을 실행해 결과만 보여 줍니다(미리보기·손 계산 확인). */
  async peek(sql, label) {
    if (this.busy) return;
    this.setBusy(true);
    try {
      const r = await engine.run(sql);
      this.ref.out.innerHTML = (label ? `<div class="res-label">${esc(label)}</div>` : '') + r.results.map((x) => resultHtml(x, r.results.length > 1)).join('') + errorHtml(r.error);
    } catch (e) {
      this.renderFatal(e);
    } finally {
      this.setBusy(false);
    }
  }

  renderFree(r) {
    const many = r.results.length > 1;
    let h = r.results.map((x) => resultHtml(x, many)).join('');
    h += errorHtml(r.error);
    if (!h) h = T('<div class="res-empty">실행할 문장이 없습니다.</div>', '<div class="res-empty">There is no statement to run.</div>');
    this.ref.out.innerHTML = h;
  }

  renderSandbox(r) {
    const many = r.results.length > 1;
    let h = r.didReset ? T('<div class="res-info">실습 DB를 처음 상태로 되돌린 뒤 실행했습니다.</div>', '<div class="res-info">The practice database was reset before this ran.</div>') : '';
    h += r.results.map((x) => resultHtml(x, many)).join('');
    h += errorHtml(r.error);
    if (r.check) h += `<div class="res-label">${T('확인 쿼리 결과 (채점 기준)', 'Check query result (what grading looks at)')}</div>${resultHtml(r.check, false)}`;
    if (!r.error) h += T('<div class="res-info">문제 풀이 실행은 끝나면 자동으로 되돌려집니다(ROLLBACK). 몇 번이든 다시 실행해도 됩니다.</div>', '<div class="res-info">Runs on a problem are rolled back automatically (ROLLBACK). Run it as many times as you like.</div>');
    this.ref.out.innerHTML = h;
  }

  renderGrade(r) {
    let h = '';
    if (r.internal) h += `<div class="verdict bad">${esc(r.message)}</div>`;
    else if (r.pass) h += T('<div class="verdict good"><b>정답입니다.</b> 왼쪽에서 해설과 모범 답안을 확인하세요.</div>', '<div class="verdict good"><b>Correct.</b> See the explanation and the solution on the left.</div>');
    else if (r.error) h += T('<div class="verdict bad"><b>실행 중 오류가 났습니다.</b> 오류 메시지를 영어 그대로 읽어 보세요.</div>', '<div class="verdict bad"><b>The query raised an error.</b> Read the error message exactly as it is written.</div>');
    else h += `<div class="verdict bad"><b>${T('아직 아닙니다.', 'Not yet.')}</b> ${esc(r.message || '')}</div>`;
    if (r.error) h += errorHtml(r.error);
    if (r.user?.check) h += `<div class="res-label">${T('확인 쿼리 결과 (내 SQL 실행 후)', 'Check query result (after your SQL)')}</div>${resultHtml(r.user.check, false)}`;
    else if (r.actual) h += `<div class="res-label">${T(`내 결과 · ${nf.format(r.actual.rowCount)}행`, `Your result · ${pl(r.actual.rowCount, 'row', nf.format(r.actual.rowCount))}`)}</div>${tableHtml(r.actual.fields, r.actual.rows, { rowCount: r.actual.rowCount, truncated: r.actual.rowCount > r.actual.rows.length })}`;
    if (!r.pass && r.expected) h += `<div class="res-label">${T(`기대 결과 · ${nf.format(r.expected.rowCount)}행`, `Expected result · ${pl(r.expected.rowCount, 'row', nf.format(r.expected.rowCount))}`)}</div>${tableHtml(r.expected.fields, r.expected.rows, { rowCount: r.expected.rowCount, truncated: r.expected.rowCount > r.expected.rows.length })}`;
    this.ref.out.innerHTML = h;
  }

  renderFatal(e) {
    this.ref.out.innerHTML = `<div class="err"><div class="err-msg">${esc(errText(e))}</div></div>`;
  }

  renderStatus(s) {
    let h;
    if (s.phase === 'error') h = `<span class="dot bad"></span>${esc(T(s.message, s.messageEn || s.message))}`;
    else if (!s.ready) h = `<span class="dot wait"></span>${esc(T(s.message, s.messageEn || s.message) || T('준비 중…', 'Starting…'))}`;
    else {
      h = `<span class="dot ok"></span>${esc(s.version || 'PostgreSQL')}`;
      if (s.txn === 'open') h += T(' <span class="badge warn">트랜잭션 열림</span>', ' <span class="badge warn">transaction open</span>');
      if (s.txn === 'failed') h += T(' <span class="badge bad">트랜잭션 중단됨 · ROLLBACK 필요</span>', ' <span class="badge bad">transaction aborted · ROLLBACK needed</span>');
      if (s.dirty) h += T(' <span class="badge" title="자유 실행으로 데이터가 바뀌었습니다. 문제 풀이를 실행하면 자동으로 처음 상태로 돌아갑니다.">데이터 변경됨</span>', ' <span class="badge" title="Free runs have changed the data. Running a problem puts it back automatically.">data changed</span>');
    }
    this.ref.status.innerHTML = h;
  }

  // ── 스키마 서랍 ───────────────────────────────────────────
  async onClick(e) {
    const b = e.target.closest('[data-act]');
    if (!b || !this.el.contains(b)) return;
    const act = b.dataset.act;
    if (act === 'run') this.run();
    else if (act === 'grade') this.grade();
    else if (act === 'reset') {
      if (!confirm(T('실습 DB를 처음 상태로 되돌릴까요?\n직접 만든 테이블·인덱스와 바꾼 데이터가 모두 사라집니다. (학습 진도와 작성한 SQL은 그대로입니다)', 'Reset the practice database?\nTables and indexes you created and data you changed will be lost. (Your progress and your saved SQL stay.)'))) return;
      this.ref.out.innerHTML = T('<div class="res-info">실습 DB를 다시 만드는 중…</div>', '<div class="res-info">Rebuilding the practice database…</div>');
      await engine.restart();
      this.ref.out.innerHTML = T('<div class="res-info">실습 DB를 처음 상태로 되돌렸습니다.</div>', '<div class="res-info">The practice database is back to its initial state.</div>');
      if (!this.ref.drawer.hidden) this.openSchema();
    } else if (act === 'schema') {
      if (this.ref.drawer.hidden) this.openSchema();
      else this.closeSchema();
    } else if (act === 'schema-close') this.closeSchema();
    else if (act === 'peek') this.peek(`SELECT * FROM ${b.dataset.t} LIMIT 8;`, T(`${b.dataset.t} 미리보기 (8행)`, `${b.dataset.t} preview (8 rows)`));
    else if (act === 'insert-name') this.insert(b.dataset.t);
  }

  closeSchema() {
    this.ref.drawer.hidden = true;
    this.el.querySelector('[data-act="schema"]').setAttribute('aria-expanded', 'false');
  }

  async openSchema() {
    const d = this.ref.drawer;
    d.hidden = false;
    this.el.querySelector('[data-act="schema"]').setAttribute('aria-expanded', 'true');
    d.innerHTML = T('<div class="drawer-head"><b>스키마</b><button class="btn quiet small" data-act="schema-close">닫기</button></div><div class="res-info">불러오는 중…</div>', '<div class="drawer-head"><b>Schema</b><button class="btn quiet small" data-act="schema-close">Close</button></div><div class="res-info">Loading…</div>');
    try {
      const tables = await engine.schema();
      d.innerHTML =
        T('<div class="drawer-head"><b>스키마 — Hanbit Mart</b><button class="btn quiet small" data-act="schema-close">닫기</button></div>', '<div class="drawer-head"><b>Schema — Hanbit Mart</b><button class="btn quiet small" data-act="schema-close">Close</button></div>') +
        tables
          .map(
            (t) => `<details class="tb"><summary><code>${esc(t.name)}</code><span>${t.rows != null && t.rows >= 0 ? T('약 ', 'about ') + nf.format(t.rows) + T('행', ' rows') : ''}</span></summary>
              ${TABLE_NOTES[t.name] ? `<p class="tb-note">${esc(TABLE_NOTES[t.name])}</p>` : ''}
              <ul>${t.columns
                .map((c) => `<li><code>${esc(c.name)}</code><i>${esc(c.type)}</i>${c.pk ? '<span class="key pk">PK</span>' : ''}${c.fk ? `<span class="key fk" title="${T('참조', 'references')}: ${esc(c.fk)}">FK → ${esc(c.fk)}</span>` : ''}${c.nullable ? '' : '<span class="key nn">NOT NULL</span>'}</li>`)
                .join('')}</ul>
              <div class="tb-actions"><button class="btn quiet small" data-act="peek" data-t="${esc(t.name)}">${T('미리보기', 'Preview')}</button><button class="btn quiet small" data-act="insert-name" data-t="${esc(t.name)}">${T('이름 넣기', 'Insert name')}</button></div>
            </details>`,
          )
          .join('');
    } catch (e) {
      d.innerHTML = `<div class="drawer-head"><b>${T('스키마', 'Schema')}</b><button class="btn quiet small" data-act="schema-close">${T('닫기', 'Close')}</button></div><div class="err"><div class="err-msg">${esc(errText(e))}</div></div>`;
    }
  }
}
