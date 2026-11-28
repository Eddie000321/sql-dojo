// 두 세션 콘솔: 진짜 PostgreSQL(Docker)에 세션 A · B를 붙여 나란히 실행합니다.
// Mac 앱 안에서만 동작합니다(앱이 docker와 psql을 대신 실행해 줍니다 — macos/Sources/SQLDojo/PgBridge.swift).
import { esc, mdInline, highlightSql } from './text.js';

// ── 앱과 주고받기 ─────────────────────────────────────────────
const waiting = new Map();
const listeners = new Set();
let seq = 0;
if (typeof window !== 'undefined') {
  window.__dojoPg = (m) => {
    if (m.event) for (const fn of listeners) fn(m);
    else if (waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); }
  };
}
export const twinAvailable = () => typeof window !== 'undefined' && !!(window.__dojoApp?.twin && window.webkit?.messageHandlers?.dojo);
const call = (op, extra = {}) =>
  new Promise((resolve) => {
    const id = ++seq;
    waiting.set(id, resolve);
    window.webkit.messageHandlers.dojo.postMessage({ type: 'pg', id, op, ...extra });
  });

/** 터미널 단계가 있는 레슨 = 이 콘솔에서 실행할 수 있는 실습 */
export const twinLessons = (lessons) => lessons.filter((L) => L.follow.steps.some((s) => s.terminal));

/** ctx = { T, lessons, toast, onStepDone(lessonId, index), stepDone(lessonId, index) } */
export function mountTwin(root, parts, ctx) {
  const { T } = ctx;
  const labs = twinLessons(ctx.lessons);

  if (!twinAvailable()) {
    root.innerHTML = `
      <section class="page-head">
        <h1>${T('두 세션 콘솔', 'Two-session console')}</h1>
        <p class="lede">${T(
          '락 대기, 데드락, 격리 수준은 접속이 <b>둘</b>이어야 볼 수 있습니다. 이 화면은 <b>Mac 앱</b>에서 열면 Docker의 진짜 PostgreSQL에 세션 두 개를 붙여 여기서 바로 실행합니다.',
          'Lock waits, deadlocks and isolation levels need <b>two</b> connections. Open this screen in the <b>Mac app</b> and it attaches two sessions to a real PostgreSQL in Docker and runs them right here.',
        )}</p>
      </section>
      <div class="empty">
        <h3>${T('지금은 브라우저에서 열려 있습니다', 'You are in the browser right now')}</h3>
        <p class="muted">${T('브라우저는 내 컴퓨터의 프로그램을 실행할 수 없습니다. SQL Dojo 앱에서 "실험실 → 두 세션 콘솔"을 여세요. 브라우저에서는 아래 레슨의 안내대로 터미널 창 두 개를 쓰면 됩니다.', 'A browser cannot run programs on your computer. Open "Lab → Two-session console" in the SQL Dojo app. In the browser, follow the lessons below with two terminal windows.')}</p>
        <div class="row" style="justify-content:center">${labs.map((L) => `<a class="btn small" href="#/l/${L.id}/follow">${esc(L.title)}</a>`).join('')}</div>
      </div>`;
    return {};
  }

  const lab = labs.find((L) => L.id === parts[1]) || labs[0];
  const steps = lab ? lab.follow.steps.map((s, i) => ({ ...s, i })).filter((s) => s.terminal) : [];
  const S = { A: { n: 0, busy: false, open: false, raw: '' }, B: { n: 0, busy: false, open: false, raw: '' } };
  const st = { status: null, working: '', alive: true };

  root.innerHTML = `
    <section class="page-head">
      <h1>${T('두 세션 콘솔', 'Two-session console')}</h1>
      <p class="lede">${T(
        '진짜 PostgreSQL 18에 세션 <b>A</b>와 <b>B</b>를 붙였습니다. 한쪽이 락을 기다리면 그 세션은 "대기 중"으로 멈추고, 다른 세션에서 풀어 주면 다시 움직입니다. 왼쪽의 단계를 순서대로 누르거나, 아래 입력칸에 직접 쓰세요.',
        'Sessions <b>A</b> and <b>B</b> are attached to a real PostgreSQL 18. When one waits for a lock it stops at "waiting", and it moves again when the other session releases the lock. Press the steps on the left in order, or type your own SQL below.',
      )}</p>
    </section>
    <div class="card twin-status" data-ref="status"></div>
    <div class="twin">
      <aside class="twin-steps">
        <label class="sim-field"><span>${T('실습', 'Lab')}</span>
          <select data-ref="pick">${labs.map((L) => `<option value="${L.id}" ${L === lab ? 'selected' : ''}>${esc(L.title)}</option>`).join('')}</select>
        </label>
        <ol class="tsteps" data-ref="steps"></ol>
      </aside>
      <div class="twin-panes">
        ${['A', 'B']
          .map(
            (n) => `<section class="tpane" data-s="${n}">
              <div class="tpane-head"><b>${T('세션', 'Session')} ${n}</b><span class="tstate" data-ref="state${n}"></span></div>
              <pre class="tlog" data-ref="log${n}"></pre>
              <div class="tpane-in">
                <textarea rows="2" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" data-ref="in${n}" placeholder="${T(`세션 ${n}에서 실행할 SQL  (⌘↵)`, `SQL to run in session ${n}  (⌘↵)`)}"></textarea>
                <button class="btn small primary" data-act="run" data-s="${n}">${T('실행', 'Run')}</button>
              </div>
            </section>`,
          )
          .join('')}
        <section class="tpane shell">
          <div class="tpane-head"><b>${T('셸 — docker 명령의 출력', 'Shell — output of docker commands')}</b></div>
          <pre class="tlog" data-ref="logS"></pre>
        </section>
      </div>
    </div>`;
  const ref = {};
  root.querySelectorAll('[data-ref]').forEach((n) => (ref[n.dataset.ref] = n));
  const log = (name, text, cls = '') => {
    const el = ref['log' + name];
    const span = document.createElement('span');
    if (cls) span.className = cls;
    span.textContent = text;
    el.append(span);
    el.scrollTop = el.scrollHeight;
  };
  const running = () => st.status?.daemon && st.status.container === 'running';

  // ── 상태 줄 ──
  function renderStatus() {
    const s = st.status;
    let msg, btn = '';
    if (st.working) msg = `<span class="dot wait"></span>${esc(st.working)}`;
    else if (!s) msg = `<span class="dot wait"></span>${T('Docker 상태를 확인하는 중…', 'Checking Docker…')}`;
    else if (!s.installed) msg = `<span class="dot bad"></span>${T('Docker가 설치되어 있지 않습니다. Docker Desktop을 설치한 뒤 다시 여세요.', 'Docker is not installed. Install Docker Desktop and open this screen again.')}`;
    else if (!s.daemon) { msg = `<span class="dot bad"></span>${T('Docker가 꺼져 있습니다.', 'Docker is not running.')}`; btn = `<button class="btn primary small" data-act="docker">${T('Docker 켜기', 'Start Docker')}</button>`; }
    else if (s.container !== 'running') {
      msg = `<span class="dot wait"></span>${T('실습 서버가 꺼져 있습니다.', 'The lab server is off.')}${s.image ? '' : ' ' + T('처음 켤 때 PostgreSQL 이미지(약 150 MB)를 내려받습니다.', 'The first start downloads the PostgreSQL image (about 150 MB).')}`;
      btn = `<button class="btn primary small" data-act="start">${T('실습 서버 켜기', 'Start the lab server')}</button>`;
    } else {
      msg = `<span class="dot ok"></span>${T('실습 서버가 켜져 있습니다 — PostgreSQL 18 (Docker 컨테이너 pg-dojo). 연습용이라 지우면 안의 데이터도 사라집니다.', 'The lab server is running — PostgreSQL 18 (Docker container pg-dojo). It is disposable: removing it deletes its data.')}`;
      btn = `<button class="btn quiet small" data-act="reset">${T('처음 상태로', 'Reset')}</button><button class="btn quiet small" data-act="stop">${T('끄고 지우기', 'Stop and remove')}</button>`;
    }
    ref.status.innerHTML = `<span class="twin-msg">${msg}</span><span class="spacer"></span>${btn}`;
    root.querySelectorAll('[data-act="run"], [data-act="step"]').forEach((b) => (b.disabled = !running() || !!st.working));
  }
  async function refresh() { st.status = await call('status'); if (st.alive) renderStatus(); }
  async function work(label, fn) {
    st.working = label;
    renderStatus();
    try { return await fn(); } finally { st.working = ''; await refresh(); }
  }
  const startServer = () =>
    work(T('실습 서버를 켜는 중… (처음에는 1~2분 걸릴 수 있습니다)', 'Starting the lab server… (the first time can take a minute or two)'), async () => {
      const r = await call('start');
      if (!r.ok) { log('S', (r.error || 'error') + '\n', 'terr'); return false; }
      S.A.open = S.B.open = false;
      log('S', T('실습 서버가 준비됐습니다.\n', 'The lab server is ready.\n'), 'tok');
      return true;
    });
  const stopServer = () =>
    work(T('실습 서버를 끄는 중…', 'Stopping the lab server…'), async () => {
      await call('stop');
      S.A.open = S.B.open = S.A.busy = S.B.busy = false;
      renderState('A'); renderState('B');
      log('S', T('컨테이너와 데이터를 지웠습니다.\n', 'Removed the container and its data.\n'), 'tok');
    });

  // ── 세션 ──
  function renderState(name) {
    const s = S[name];
    ref['state' + name].innerHTML = s.busy ? `<span class="badge warn">${T('대기 중 — 프롬프트가 돌아오지 않았습니다', 'waiting — the prompt has not come back')}</span>` : s.open ? `<span class="badge good">${T('준비됨', 'ready')}</span>` : '';
    root.querySelector(`.tpane[data-s="${name}"]`).classList.toggle('busy', s.busy);
  }
  const onEvent = (m) => {
    const s = S[m.session];
    if (!s) return;
    if (m.event === 'exit') { s.open = false; s.busy = false; if (st.alive) { log(m.session, T('(세션이 끊겼습니다)\n', '(the session was closed)\n'), 'tdim'); renderState(m.session); } return;
    }
    s.raw += m.chunk;
    const cut = s.raw.lastIndexOf('\n');
    if (cut < 0) return;
    const lines = s.raw.slice(0, cut).split('\n');
    s.raw = s.raw.slice(cut + 1);
    for (const line of lines) {
      const done = /^__DOJO_DONE_(\d+)__\r?$/.exec(line);
      if (done) { if (Number(done[1]) === s.n) s.busy = false; continue; }
      log(m.session, line + '\n', /^(ERROR|FATAL|DETAIL|HINT|CONTEXT)/.test(line) ? 'terr' : '');
    }
    if (st.alive) renderState(m.session);
  };
  listeners.add(onEvent);

  async function runIn(name, sql) {
    const s = S[name];
    const text = String(sql || '').trim();
    if (!text || !running()) return false;
    if (s.busy) { ctx.toast(T(`세션 ${name}는 아직 앞 문장이 끝나지 않았습니다. 다른 세션에서 락을 풀어 주세요.`, `Session ${name} is still waiting on its previous statement. Release the lock from the other session.`), 'bad'); return false; }
    if (!s.open) {
      const r = await call('open', { session: name });
      if (!r.ok) { log(name, (r.error || 'error') + '\n', 'terr'); return false; }
      s.open = true;
      s.raw = '';
    }
    log(name, text.split('\n').map((l, i) => (i ? '   ' : `${name}=# `) + l).join('\n') + '\n', 'tcmd');
    // 세미콜론으로 끝나지 않으면 psql이 다음 줄을 기다리므로 하나 붙여 줍니다.
    const bare = text.replace(/--[^\n]*/g, '').trim();
    s.n++;
    s.busy = true;
    renderState(name);
    await call('send', { session: name, sql: /;$/.test(bare) || /^\\/.test(bare) ? text : text + '\n;', n: s.n });
    return true;
  }

  async function runShell(text) {
    for (const line of text.split('\n').map((l) => l.trim()).filter(Boolean)) {
      if (/^docker run /.test(line)) { log('S', `$ ${line}\n`, 'tcmd'); if (!running()) await startServer(); else log('S', T('(이미 켜져 있습니다)\n', '(already running)\n'), 'tdim'); continue; }
      if (/^docker exec -it /.test(line)) { log('S', `$ ${line}\n`, 'tcmd'); log('S', T('(세션 A · B 창이 이 접속을 대신합니다)\n', '(the session A and B panes take the place of this connection)\n'), 'tdim'); continue; }
      if (/^docker rm /.test(line)) { log('S', `$ ${line}\n`, 'tcmd'); await stopServer(); continue; }
      if (!running() && !/^docker start /.test(line)) return false;
      log('S', `$ ${line}\n`, 'tcmd');
      const r = await call('shell', { cmd: line });
      log('S', (r.ok ? r.out || '' : r.error || 'error') + (r.ok && r.code ? `(exit ${r.code})\n` : ''), r.ok && !r.code ? '' : 'terr');
      if (/^docker (kill|start) /.test(line)) {
        S.A.open = S.B.open = S.A.busy = S.B.busy = false;
        renderState('A'); renderState('B');
        if (/^docker start /.test(line)) { await call('start'); await refresh(); }
      }
    }
    return true;
  }

  // ── 실습 단계 ──
  function renderSteps() {
    ref.steps.innerHTML = steps
      .map((s, k) => {
        const who = s.terminal === 'shell' ? T('셸', 'Shell') : `${T('세션', 'Session')} ${s.terminal}`;
        return `<li class="tstep ${ctx.stepDone(lab.id, s.i) ? 'done' : ''}">
          <p>${mdInline(s.say)}</p>
          <pre class="code"><code>${s.terminal === 'shell' ? esc(s.sql) : highlightSql(s.sql)}</code></pre>
          <div class="row"><button class="btn small ${s.terminal === 'A' ? 'primary' : s.terminal === 'B' ? 'ok' : ''}" data-act="step" data-k="${k}">${T(`${who}에서 실행`, `Run in ${who}`)}</button>${ctx.stepDone(lab.id, s.i) ? '<span class="badge good">✓</span>' : ''}</div>
          ${s.note ? `<div class="fstep-note">${mdInline(s.note)}</div>` : ''}
        </li>`;
      })
      .join('');
    renderStatus();
  }

  root.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]');
    if (!b || b.disabled) return;
    const act = b.dataset.act;
    if (act === 'docker') {
      await work(T('Docker를 켜는 중… (30초쯤 걸립니다)', 'Starting Docker… (about 30 seconds)'), async () => {
        await call('launchDocker');
        for (let i = 0; i < 60 && st.alive; i++) { await new Promise((r) => setTimeout(r, 2000)); if ((await call('status')).daemon) break; }
      });
    } else if (act === 'start') await startServer();
    else if (act === 'stop') { if (confirm(T('실습 서버를 끄고 컨테이너를 지울까요? 안에서 만든 테이블도 함께 사라집니다.', 'Stop the lab server and remove the container? Tables created in it are deleted too.'))) await stopServer(); }
    else if (act === 'reset') { if (confirm(T('실습 서버를 지우고 새로 켤까요?', 'Remove the lab server and start a fresh one?'))) { await stopServer(); await startServer(); } }
    else if (act === 'run') { const ta = ref['in' + b.dataset.s]; if (await runIn(b.dataset.s, ta.value)) ta.value = ''; }
    else if (act === 'step') {
      // 셸 단계는 명령 여러 줄을 차례로 실행합니다. 끝나기 전에 다른 단계를 시작하면 명령이 서로 겹치므로 막습니다.
      if (st.shellBusy) return void ctx.toast(T('앞의 셸 명령이 아직 실행 중입니다. 끝난 뒤에 누르세요.', 'The previous shell command is still running. Press again when it has finished.'));
      const s = steps[Number(b.dataset.k)];
      const isShell = s.terminal === 'shell';
      const shellPane = root.querySelector('.tpane.shell');
      let ok = false;
      if (isShell) { st.shellBusy = true; shellPane?.classList.add('busy'); }
      try {
        ok = isShell ? await runShell(s.sql) : await runIn(s.terminal, s.sql);
      } finally {
        if (isShell) { st.shellBusy = false; shellPane?.classList.remove('busy'); }
      }
      if (ok) { ctx.onStepDone(lab.id, s.i); renderSteps(); }
    }
  });
  root.addEventListener('keydown', (e) => {
    const name = e.target.dataset?.ref === 'inA' ? 'A' : e.target.dataset?.ref === 'inB' ? 'B' : null;
    if (name && (e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); root.querySelector(`[data-act="run"][data-s="${name}"]`).click(); }
  });
  ref.pick.addEventListener('change', () => { location.hash = '#/twin/' + ref.pick.value; });

  renderSteps();
  refresh();
  return { destroy() { st.alive = false; listeners.delete(onEvent); } };
}
