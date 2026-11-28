// 실험실: 알고리즘을 한 단계씩 돌려 보는 화면. 계산은 sims.js가 하고, 여기서는 장면을 보여 주기만 합니다.
import { SIMS } from './sims.js';
import { figureHtml } from './figures.js';
import { esc } from './text.js';

export const simForLesson = (lessonId) => SIMS.find((s) => s.lesson === lessonId) || null;

/** ctx = { T(ko, en), lessonTitle(id), twin: 두 세션 콘솔을 쓸 수 있는지 } */
export function mountLab(root, parts, ctx) {
  const { T } = ctx;
  const sim = SIMS.find((s) => s.id === parts[1]);
  if (!sim) return mountList(root, ctx);

  const values = Object.fromEntries(sim.fields.map((f) => [f.key, f.value]));
  const st = { frames: [], idx: 0, predict: false, asking: false };

  root.innerHTML = `
    <div class="lesson nostep">
      <div class="lesson-head">
        <a class="crumb" href="#/lab">← ${T('실험실', 'Lab')}</a>
        <h1>${esc(T(...sim.title))}</h1>
        <p class="sub">${esc(T(...sim.blurb))} · <a href="#/l/${sim.lesson}/read">${T('관련 레슨', 'Related lesson')}: ${esc(ctx.lessonTitle(sim.lesson) || sim.lesson)}</a></p>
      </div>
      <div class="sim">
        <section class="sim-main">
          <form class="card soft sim-form" data-ref="form">
            <div class="sim-fields">
              ${sim.fields
                .map((f) => `<label class="sim-field ${f.narrow ? 'narrow' : ''}"><span>${esc(T(...f.label))}</span>${
                  f.kind === 'select'
                    ? `<select name="${f.key}">${f.options.map((o) => `<option value="${esc(o[0])}">${esc(o.length > 2 ? T(o[1], o[2]) : o[1])}</option>`).join('')}</select>`
                    : `<input name="${f.key}" type="text" ${f.kind === 'number' ? 'inputmode="numeric"' : ''} autocomplete="off" spellcheck="false">`
                }</label>`)
                .join('')}
            </div>
            <div class="row">
              <button type="submit" class="btn primary small">${T('이 값으로 처음부터', 'Run from the start')}</button>
              ${(sim.presets || []).map((p, i) => `<button type="button" class="btn quiet small" data-preset="${i}">${esc(T(...p.label))}</button>`).join('')}
            </div>
            <p class="err-msg" data-ref="err" hidden></p>
          </form>
          <div class="sim-bar">
            <button class="btn small" data-act="first" title="${T('처음으로', 'First step')}">⏮</button>
            <button class="btn small" data-act="prev" title="${T('이전 (←)', 'Previous (←)')}">◀</button>
            <span class="sim-pos" data-ref="pos"></span>
            <button class="btn primary small" data-act="next" title="${T('다음 (→)', 'Next (→)')}">${T('다음', 'Next')} ▶</button>
            <button class="btn small" data-act="last" title="${T('끝으로', 'Last step')}">⏭</button>
            <label class="check"><input type="checkbox" data-act="predict"> ${T('다음 단계를 먼저 예측하기', 'Predict the next step first')}</label>
          </div>
          <div class="sim-note" data-ref="note"></div>
          <div class="sim-figs" data-ref="figs"></div>
          <div class="sim-stats" data-ref="stats"></div>
        </section>
        <aside class="card sim-code">
          <h4>${T('의사코드', 'Pseudocode')} <small>${T('지금 실행 중인 줄', 'the line running now')}</small></h4>
          <ol class="code-lines" data-ref="code"></ol>
        </aside>
      </div>
    </div>`;
  const ref = {};
  root.querySelectorAll('[data-ref]').forEach((n) => (ref[n.dataset.ref] = n));
  const fillForm = () => { for (const f of sim.fields) ref.form.elements[f.key].value = values[f.key]; };

  function show() {
    const f = st.frames[st.idx];
    const lines = [].concat(f?.line ?? []);
    ref.code.innerHTML = sim.code(values).map((c, i) => `<li class="${lines.includes(i) ? 'on' : ''}"><code>${esc(c)}</code></li>`).join('');
    ref.pos.textContent = st.frames.length ? `${st.idx + 1} / ${st.frames.length}` : '';
    root.querySelector('[data-act="first"]').disabled = root.querySelector('[data-act="prev"]').disabled = st.idx === 0;
    root.querySelector('[data-act="next"]').disabled = root.querySelector('[data-act="last"]').disabled = st.idx >= st.frames.length - 1;
    if (!f) { ref.note.innerHTML = ref.figs.innerHTML = ref.stats.innerHTML = ''; return; }
    ref.note.innerHTML = st.asking
      ? `<b>${T('멈춤.', 'Pause.')}</b> ${T('다음에 무슨 일이 일어날까요? 소리 내어 말한 뒤 "다음"을 한 번 더 누르세요.', 'What happens next? Say it out loud, then press Next again.')}`
      : esc(f.note);
    ref.note.classList.toggle('asking', st.asking);
    ref.figs.innerHTML = (f.figs || []).map((spec) => { try { return figureHtml(spec); } catch (e) { return `<pre class="code"><code>${esc(e.message)}</code></pre>`; } }).join('');
    ref.stats.innerHTML = (f.stats || []).map(([k, v]) => `<span><b>${esc(String(v))}</b>${esc(k)}</span>`).join('');
  }

  function run() {
    for (const f of sim.fields) values[f.key] = ref.form.elements[f.key].value;
    ref.err.hidden = true;
    try {
      st.frames = sim.run(values, T);
    } catch (e) {
      st.frames = [];
      ref.err.hidden = false;
      ref.err.textContent = e.ko ? T(e.ko, e.en) : e.message;
    }
    st.idx = 0;
    st.asking = false;
    show();
  }

  const move = (to) => {
    if (!st.frames.length) return;
    if (to === 'next') {
      if (st.idx >= st.frames.length - 1) return;
      if (st.predict && !st.asking) { st.asking = true; return show(); }
      st.idx++;
    } else if (to === 'prev') st.idx = Math.max(0, st.idx - 1);
    else if (to === 'first') st.idx = 0;
    else if (to === 'last') st.idx = st.frames.length - 1;
    st.asking = false;
    show();
  };

  ref.form.addEventListener('submit', (e) => { e.preventDefault(); run(); });
  root.addEventListener('click', (e) => {
    const p = e.target.closest('[data-preset]');
    if (p) { Object.assign(values, sim.presets[Number(p.dataset.preset)].values); fillForm(); return run(); }
    const b = e.target.closest('[data-act]');
    if (b && b.dataset.act !== 'predict') move(b.dataset.act);
  });
  root.addEventListener('change', (e) => {
    if (e.target.dataset?.act === 'predict') { st.predict = e.target.checked; st.asking = false; show(); }
    else if (e.target.tagName === 'SELECT' && ref.form.contains(e.target)) run();
  });
  const onKey = (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName || '')) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); move('next'); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); move('prev'); }
  };
  document.addEventListener('keydown', onKey);

  fillForm();
  run();
  return { destroy() { document.removeEventListener('keydown', onKey); } };
}

function mountList(root, ctx) {
  const { T } = ctx;
  root.innerHTML = `
    <section class="page-head">
      <h1>${T('실험실', 'Lab')}</h1>
      <p class="lede">${T(
        '데이터베이스 안에서 일어나는 일을 <b>한 단계씩</b> 돌려 보는 곳입니다. 코드를 짜지 않아도 됩니다. 단계마다 의사코드의 어느 줄이 실행되는지 보여 주므로, 구현을 읽는 눈이 생깁니다.',
        'Run what happens inside a database <b>one step at a time</b>. You do not write code. Each step highlights the line of pseudocode that is running, so you learn to read an implementation.',
      )}</p>
    </section>
    <div class="lab-grid">
      ${SIMS.map(
        (s) => `<a class="card lab-card" href="#/lab/${s.id}">
          <span class="card-k">${esc(ctx.lessonTitle(s.lesson) || '')}</span>
          <h3>${esc(T(...s.title))}</h3>
          <p>${esc(T(...s.blurb))}</p>
        </a>`,
      ).join('')}
      <a class="card lab-card twin" href="#/twin">
        <span class="card-k">${T('진짜 PostgreSQL · 세션 두 개', 'Real PostgreSQL · two sessions')}</span>
        <h3>${T('두 세션 콘솔', 'Two-session console')}</h3>
        <p>${T('락 대기, 데드락, 격리 수준처럼 접속이 둘이어야 보이는 것을 앱 안에서 나란히 실행합니다. Mac 앱과 Docker가 필요합니다.', 'Run side by side what needs two connections: lock waits, deadlocks, isolation levels. Needs the Mac app and Docker.')}</p>
      </a>
    </div>
    <section class="card soft">
      <h3>${T('이렇게 쓰세요', 'How to use it')}</h3>
      <ol class="tips">
        <li>${T('<b>"다음 단계를 먼저 예측하기"</b>를 켜세요. 다음을 누르면 한 번 멈춥니다. 무슨 일이 일어날지 말한 뒤에 확인합니다.', 'Turn on <b>"Predict the next step first"</b>. Next will pause once. Say what will happen, then check.')}</li>
        <li>${T('값을 바꿔 다시 돌리세요. "언제 쪼개지나", "버퍼를 늘리면 패스가 어떻게 줄어드나"를 직접 찾아봅니다.', 'Change the values and run again. Find out for yourself when a node splits, or how more buffer pages reduce the passes.')}</li>
        <li>${T('끝까지 본 뒤에는 화면을 가리고 같은 입력을 <b>종이에</b> 따라가 보세요. 그다음 영어로 설명합니다.', 'After the last step, hide the screen and trace the same input <b>on paper</b>. Then explain it in English.')}</li>
      </ol>
    </section>`;
  return {};
}
