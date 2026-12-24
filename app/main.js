// SQL Dojo — 화면 전체 (홈 · 쉬운 문제 · 스키마 지도 · 레슨 5단계 · 복습 · 영어 드릴 · 놀이터 · 학습법 · 인쇄용 워크시트)
import { TRACKS, GUIDE, PHRASEBOOK, PRONOUNCE } from '../content/index.js';
import { EASY_GROUPS, easyDdl } from '../content/easy.js';
import { TABLE_NOTES } from '../content/seed.js';
import { EN, enSql } from '../content/en/index.js';
import { lang, T, errText, pl } from './i18n.js';
import { mountLab, simForLesson } from './lab.js';
import { mountTwin, twinAvailable } from './twin.js';
import { engine } from './engine.js';
import { store, today, STEP_KEYS } from './store.js';
import { md, mdInline, esc, highlightSql, sqlKey } from './text.js';
import { Workspace, tableHtml, errorHtml } from './workspace.js';
import { speech, Recorder, canRecord, sentences } from './speech.js';

// ── 콘텐츠 색인 ──────────────────────────────────────────────
const LESSONS = [];
const LESSON = new Map();
const PROBLEM = new Map();
for (const t of TRACKS) {
  t.lessons.forEach((L, i) => {
    L.track = t;
    L.no = i + 1;
    LESSONS.push(L);
    LESSON.set(L.id, L);
    L.problems.forEach((p, j) => {
      p.lesson = L;
      p.no = j + 1;
      PROBLEM.set(p.id, p);
    });
  });
}

// 개념 카드: 'c:<레슨 id>:<번호>' 로 복습 큐에 들어갑니다.
const cardIds = (L) => (L.cards || []).map((_, i) => `c:${L.id}:${i}`);

// 쉬운 문제: 묶음을 풀어 1번부터 번호를 매깁니다.
const EASY = [];
const EASYP = new Map();
for (const g of EASY_GROUPS) {
  for (const p of g.problems) {
    p.group = g;
    p.no = EASY.length + 1;
    EASY.push(p);
    EASYP.set(p.id, p);
  }
}

// ── 한국어 ↔ 영어 ────────────────────────────────────────────
// 레슨 객체의 "읽는 글"만 바꿔 끼웁니다. SQL · 정답 · 채점 기준은 언어와 상관없이 같습니다.
let LANG = 'ko';
const KO_NOTES = { ...TABLE_NOTES };
const keep = (o, keys) => Object.fromEntries(keys.map((k) => [k, Array.isArray(o[k]) ? [...o[k]] : o[k]]));
for (const t of TRACKS) t._ko = keep(t, ['title', 'en', 'blurb', 'goal']);
for (const L of LESSONS) {
  L._ko = { title: L.title, en: L.en, cmu: L.cmu, read: L.read, task: L.paper.task, answer: L.paper.answer, verify: L.paper.verify, steps: L.follow.steps.map((s) => ({ say: s.say, note: s.note, sql: s.sql })), cards: L.cards?.map((c) => ({ ...c })) };
  for (const p of L.problems) p._ko = { ...keep(p, ['prompt', 'hints', 'explain', 'choices', 'unit']), message: p.expect?.message };
}
for (const g of EASY_GROUPS) {
  g._ko = keep(g, ['title', 'en', 'tip']);
  for (const p of g.problems) p._ko = keep(p, ['title', 'en', 'prompt', 'hints', 'explain', 'pattern']);
}

const setCode = (code) => { lang.code = code; };

function applyLang(lang) {
  LANG = lang === 'en' ? 'en' : 'ko';
  setCode(LANG);
  const en = LANG === 'en';
  document.documentElement.lang = LANG;
  document.title = T('SQL Dojo — PostgreSQL 실전 훈련', 'SQL Dojo — PostgreSQL practice');
  const brand = document.querySelector('.brand small');
  if (brand) brand.textContent = T('PostgreSQL 실전 훈련', 'PostgreSQL practice');
  document.getElementById('nav')?.setAttribute('aria-label', T('주 메뉴', 'Main menu'));
  for (const t of TRACKS) {
    const e = en ? EN.tracks[t.id] : null;
    t.title = en ? t._ko.en : t._ko.title;
    t.en = en ? t._ko.title : t._ko.en;
    t.blurb = e?.blurb || t._ko.blurb;
    t.goal = e?.goal || t._ko.goal;
  }
  for (const L of LESSONS) {
    const e = en ? EN.lessons[L.id] : null;
    L.noEnglish = en && !e;
    L.title = en ? L._ko.en : L._ko.title;
    L.en = en ? L._ko.title : L._ko.en;
    if (L._ko.cmu) L.cmu = e?.cmu || L._ko.cmu;
    L.read = e?.read || L._ko.read;
    L.paper.task = e?.paper?.task || L._ko.task;
    if (L._ko.answer) L.paper.answer = e?.paper?.answer || L._ko.answer;
    if (L._ko.verify) L.paper.verify = en ? enSql(L._ko.verify) : L._ko.verify;
    L.follow.steps.forEach((s, i) => {
      s.say = e?.steps?.[i]?.say || L._ko.steps[i].say;
      if (L._ko.steps[i].note) s.note = e?.steps?.[i]?.note || L._ko.steps[i].note;
      if (L._ko.steps[i].sql) s.sql = en ? enSql(L._ko.steps[i].sql) : L._ko.steps[i].sql; // 주석만 영어로 (실행 내용은 같음)
    });
    if (L.cards) L.cards.forEach((c, i) => { c.q = e?.cards?.[i]?.q || L._ko.cards[i].q; c.a = e?.cards?.[i]?.a || L._ko.cards[i].a; });
    for (const p of L.problems) {
      const pe = e?.problems?.[p.id];
      p.prompt = pe?.prompt || p._ko.prompt;
      p.explain = pe?.explain || p._ko.explain;
      if (p._ko.hints) p.hints = pe?.hints?.length === p._ko.hints.length ? pe.hints : p._ko.hints;
      if (p._ko.choices) p.choices = pe?.choices?.length === p._ko.choices.length ? pe.choices : p._ko.choices;
      if (p._ko.unit) p.unit = pe?.unit || p._ko.unit;
      if (p.expect && p._ko.message) p.expect.message = pe?.expectMessage || p._ko.message;
    }
  }
  for (const g of EASY_GROUPS) {
    g.title = en ? g._ko.en : g._ko.title;
    g.en = en ? g._ko.title : g._ko.en;
    g.tip = (en && EN.easy.groups[g.id]?.tip) || g._ko.tip;
    for (const p of g.problems) {
      const pe = en ? EN.easy.problems[p.id] : null;
      p.title = en ? p._ko.en : p._ko.title;
      p.en = en ? p._ko.title : p._ko.en;
      p.pattern = (en && EN.easy.patterns[p._ko.pattern]) || p._ko.pattern;
      p.prompt = pe?.prompt || p._ko.prompt;
      p.explain = pe?.explain || p._ko.explain;
      p.hints = pe?.hints?.length === p._ko.hints.length ? pe.hints : p._ko.hints;
    }
  }
  for (const k of Object.keys(KO_NOTES)) TABLE_NOTES[k] = (en && EN.tableNotes[k]) || KO_NOTES[k];
}

/** 언어를 바꾸고 지금 화면을 그 자리에서 다시 그립니다. */
function setLang(lang) {
  if (lang === LANG) return;
  applyLang(lang);
  store.setSetting('lang', LANG);
  const y = window.scrollY;
  current?.destroy?.();
  current = null;
  route();
  engine.set({}); // 엔진 상태 글자도 새 언어로 다시 그립니다
  window.scrollTo(0, y);
  toast(T('한국어로 바꿨습니다. ⌥L 로 다시 전환', 'Switched to English. Press ⌥L to switch back.'));
}

const STEPS = [
  { key: 'read', ko: '읽기', en: 'Read' },
  { key: 'follow', ko: '따라하기', en: 'Type along' },
  { key: 'do', ko: '풀기', en: 'Solve' },
  { key: 'paper', ko: '종이', en: 'On paper' },
  { key: 'speak', ko: '영어', en: 'Explain' },
];

const view = document.getElementById('view');
const $ = (sel, root = document) => root.querySelector(sel);
const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

let toastTimer = null;
function toast(msg, kind = '') {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.className = 'show ' + kind;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.className = ''), 4200);
}

const fmtDate = (d) => {
  if (!d) return '';
  const diff = Math.round((new Date(d + 'T00:00') - new Date(today() + 'T00:00')) / 86400000);
  if (diff === 0) return T('오늘', 'today');
  if (diff === 1) return T('내일', 'tomorrow');
  if (diff === -1) return T('어제', 'yesterday');
  return diff > 0 ? T(`${diff}일 뒤`, `in ${diff} days`) : T(`${-diff}일 전`, `${-diff} days ago`);
};

const reviewLabel = (id) => {
  if (id.startsWith('c:')) {
    const [, lessonId, n] = id.split(':');
    const L = LESSON.get(lessonId);
    const card = L?.cards?.[Number(n)];
    return card ? { kind: '개념', title: card.q, sub: L.title, href: `#/review/c/${L.id}/${n}` } : null;
  }
  if (id.startsWith('p:')) {
    const z = EASYP.get(id.slice(2));
    if (z) return { kind: 'SQL', title: z.title, sub: T(`쉬운 문제 ${z.no} · ${z.pattern}`, `Easy ${z.no} · ${z.pattern}`), href: `#/easy/${z.id}/r` };
    const p = PROBLEM.get(id.slice(2));
    return p ? { kind: p.kind ? '개념' : 'SQL', title: p.lesson.title, sub: T(`문제 ${p.no}`, `Problem ${p.no}`), href: `#/review/p/${p.id}` } : null;
  }
  const L = LESSON.get(id.slice(2));
  return L ? { kind: 'EN', title: L.title, sub: L.speak.q, href: `#/review/s/${L.id}` } : null;
};
const liveDue = () => store.dueItems().filter((d) => reviewLabel(d.id));

// ── 상단 메뉴 ────────────────────────────────────────────────
function renderNav(name) {
  const due = liveDue().length;
  const streak = store.streak();
  $('#nav').innerHTML = [
    ['home', '#/', T('홈', 'Home')],
    ['plan', '#/plan', T('플랜', 'Plan')],
    ['easy', '#/easy', T('쉬운 문제', 'Easy')],
    ['schema', '#/schema', T('스키마', 'Schema')],
    ['lab', '#/lab', T('실험실', 'Lab')],
    ['review', '#/review', `${T('복습', 'Review')}${due ? ` <span class="pill">${due}</span>` : ''}`],
    ['speak', '#/speak', T('영어', 'Speak')],
    ['play', '#/play', T('놀이터', 'Playground')],
    ['method', '#/method', T('학습법', 'Guide')],
  ]
    .map(([k, href, label]) => `<a href="${href}" class="${name === k || (k === 'home' && name === 'l') || (k === 'lab' && name === 'twin') ? 'on' : ''}">${label}</a>`)
    .join('');
  $('#streak').innerHTML = streak ? T(`연속 <b>${streak}</b>일`, `<b>${streak}</b>-day streak`) : '';
  const lang = $('#lang');
  if (lang) lang.innerHTML = `<span class="${LANG === 'ko' ? 'on' : ''}">한</span><span class="${LANG === 'en' ? 'on' : ''}">EN</span>`;
}

// ── 라우터 ───────────────────────────────────────────────────
let current = null;
function route() {
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  const name = parts[0] || 'home';
  const key = name === 'l' ? 'l/' + parts[1] : parts.join('/') || 'home';
  if (current && current.key === key && current.update) {
    current.update(parts);
    renderNav(name);
    return;
  }
  current?.destroy?.();
  speech.stop();
  const host = document.createElement('div');
  host.className = 'view-host';
  view.replaceChildren(host);
  window.scrollTo(0, 0);
  const mount = { home: mountHome, plan: mountPlan, lab: (root, parts) => mountLab(root, parts, { T, lessonTitle: (id) => LESSON.get(id)?.title }),
    twin: (root, parts) => mountTwin(root, parts, {
      T, toast, lessons: LESSONS,
      stepDone: (id, i) => !!store.lesson(id).follow[i],
      onStepDone(id, i) {
        const L = LESSON.get(id);
        if (!store.lesson(id).follow[i]) store.setFollow(id, i, 'ack');
        if (L.follow.steps.every((_, j) => store.lesson(id).follow[j])) store.markStep(id, 'follow');
      },
    }), easy: mountEasy, schema: mountSchema, l: mountLesson, review: mountReview, speak: mountSpeakDrill, play: mountPlay, method: mountMethod, sheet: mountSheet }[name] || mountHome;
  current = mount(host, parts) || {};
  current.key = key;
  renderNav(name);
}

// ── 홈 ───────────────────────────────────────────────────────
function dots(L) {
  return `<span class="dots" aria-label="${T(`5단계 중 ${store.stepsDone(L.id)}단계 완료`, `${store.stepsDone(L.id)} of 5 steps done`)}">${STEPS.map((s) => `<i class="${store.stepDone(L.id, s.key) ? 'on' : ''}" title="${T(s.ko, s.en)}"></i>`).join('')}</span>`;
}

function mountHome(root) {
  const doneLessons = LESSONS.filter((L) => store.lessonDone(L.id)).length;
  const solved = [...PROBLEM.keys()].filter((id) => store.solved(id)).length;
  const spoken = LESSONS.filter((L) => store.stepDone(L.id, 'speak')).length;
  const due = liveDue();
  const next = LESSONS.find((L) => !store.lessonDone(L.id));
  const started = next && store.stepsDone(next.id) > 0;
  const easySolved = EASY.filter((p) => store.solved(p.id)).length;
  const ps = store.data.plan ? planStatus(store.data.plan) : null;

  root.innerHTML = `
    <section class="hero">
      <p class="eyebrow">${T('PostgreSQL 실전 훈련 · 한국어로 배우고 영어로 설명한다', 'PostgreSQL practice · learn it, then explain it in English')}</p>
      <h1>${T('읽고, 치고, 풀고, 쓰고, 말한다.', 'Read, type, solve, write, speak.')}</h1>
      <p class="lede">${T('개념 하나를 다섯 가지 방법으로 통과시키고, 잊을 만할 때 다시 꺼냅니다. 진짜 PostgreSQL이 이 화면 안에서 돌아가므로 설치 없이 바로 실행하고 채점받습니다.', 'Each concept goes through five kinds of practice and comes back just before you would forget it. A real PostgreSQL runs inside this page, so you can run and grade your SQL with nothing to install.')}</p>
    </section>

    <section class="home-today">
      <div class="card">
        <span class="card-k">${T('① 복습', '① Review')}</span>
        <h3>${due.length ? T(`${due.length}개가 기다립니다`, `${due.length} waiting for you`) : T('오늘은 비어 있습니다', 'Nothing due today')}</h3>
        <p>${due.length ? T('어제 배운 것을 빈 편집기에서 다시 꺼냅니다. 새 레슨보다 먼저 하세요.', 'Recall what you learned earlier, starting from an empty editor. Do this before a new lesson.') : T('문제를 풀거나 영어 설명을 평가하면 복습 일정이 자동으로 잡힙니다.', 'Solve a problem or rate an English explanation, and reviews are scheduled automatically.')}</p>
        ${due.length ? T('<a class="btn primary" href="#/review">복습 시작</a>', '<a class="btn primary" href="#/review">Start review</a>') : T('<a class="btn quiet" href="#/review">복습 일정 보기</a>', '<a class="btn quiet" href="#/review">See the review schedule</a>')}
      </div>
      ${
        ps
          ? `<div class="card">
              <span class="card-k">${T('② 오늘의 플랜', '② Today\'s plan')}</span>
              <h3>${ps.now.length ? esc(ps.now[0].title) : ps.upcoming.length ? T('오늘 분량을 마쳤습니다', 'Done for today') : T('플랜을 모두 마쳤습니다', 'The plan is complete')}</h3>
              <p>${ps.now.length ? T(`${esc(ps.now[0].tag)} · 약 ${ps.now[0].est}분 · ${esc(ps.now[0].progress)}`, `${esc(ps.now[0].tag)} · about ${ps.now[0].est} min · ${esc(ps.now[0].progress)}`) : ps.upcoming.length ? T(`다음: ${esc(ps.upcoming[0].title)} (${shortDay(ps.upcoming[0].start)})`, `Next: ${esc(ps.upcoming[0].title)} (${shortDay(ps.upcoming[0].start)})`) : T('복습 큐와 영어 드릴로 실력을 유지하세요.', 'Keep your skills fresh with the review queue and the speaking drill.')}
                ${ps.overdue.length ? T(`<br><span class="badge bad">약 ${ps.behindDays}일치 밀림</span>`, `<br><span class="badge bad">about ${ps.behindDays} days behind</span>`) : ps.now.length > 1 ? T(`<br><span class="muted small">오늘 ${ps.now.length}개 단위</span>`, `<br><span class="muted small">${ps.now.length} units today</span>`) : ''}</p>
              ${ps.now.length ? `<a class="btn primary" href="${ps.now[0].href}">${ps.now[0].progress.startsWith('0/') ? T('시작하기', 'Start') : T('이어서 하기', 'Continue')}</a>` : ''}
              <a class="btn quiet" href="#/plan">${T('플랜 보기', 'View plan')} · ${ps.done}/${ps.total}</a>
            </div>`
          : `<div class="card">
              <span class="card-k">${T('② 새 레슨', '② New lesson')}</span>
              <h3>${next ? esc(next.title) : T('모든 레슨을 마쳤습니다', 'All lessons complete')}</h3>
              <p>${next ? T(`${esc(next.track.title)} · 약 ${next.minutes}분 ${dots(next)}`, `${esc(next.track.title)} · about ${next.minutes} min ${dots(next)}`) : T('복습 큐와 영어 드릴로 실력을 유지하세요.', 'Keep your skills fresh with the review queue and the speaking drill.')}</p>
              ${next ? `<a class="btn primary" href="#/l/${next.id}">${started ? T('이어서 하기', 'Continue') : T('시작하기', 'Start')}</a>` : ''}
              <a class="btn quiet" href="#/plan">${T('날짜별 플랜 만들기', 'Make a dated study plan')}</a>
            </div>`
      }
      <div class="card">
        <span class="card-k">${T('③ 영어 60초', '③ 60 seconds of English')}</span>
        <h3>${T('면접 질문에 소리 내어 답하기', 'Answer an interview question out loud')}</h3>
        <p>${T('질문 하나를 뽑아 60초 동안 영어로 설명하고, 모범 답을 문장 단위로 따라 말합니다.', 'Draw one question, explain it in English for 60 seconds, then shadow the model answer sentence by sentence.')}</p>
        <a class="btn" href="#/speak">${T('드릴 시작', 'Start the drill')}</a>
      </div>
    </section>

    <section class="starter">
      <a class="card" href="#/easy">
        <span class="card-k">${T('처음이라면 여기부터', 'New here? Start with this')}</span>
        <h3>${T(`쉬운 문제 ${EASY.length}개 — 작은 표를 보고 푼다`, `${EASY.length} easy problems — solve them on small tables`)}</h3>
        <p>${T('5~8행짜리 표와 기대 결과가 화면에 그대로 보입니다. 이해하고, 쿼리를 쓰고, 영어 한 문장으로 설명합니다.', 'Tables of 5 to 8 rows and the expected result are right on the screen. Understand it, write the query, and explain it in one English sentence.')}</p>
        <div class="starter-foot"><div class="bar"><span style="width:${(100 * easySolved) / EASY.length}%"></span></div><small>${easySolved} / ${EASY.length} ${T('해결', 'solved')}</small></div>
      </a>
      <a class="card" href="#/schema">
        <span class="card-k">${T('길을 잃으면', 'When you feel lost')}</span>
        <h3>${T('스키마 지도 — 표가 어떻게 이어져 있나', 'Schema map — how the tables connect')}</h3>
        <p>${T('실습 데이터베이스의 테이블, 키(PK · FK), 관계를 그림과 실제 행으로 봅니다. 영어로 설명하는 문장도 함께 있습니다.', 'See the practice database\'s tables, keys (PK · FK) and relationships as a diagram and as real rows, with English sentences for describing them.')}</p>
        <div class="starter-foot"><small>${T('테이블 13개 · 관계 10개', '13 tables · 10 relationships')}</small></div>
      </a>
    </section>

    <section class="stats">
      <div><b>${doneLessons}<small>/${LESSONS.length}</small></b><span>${T('완료한 레슨', 'lessons completed')}</span></div>
      <div><b>${solved}<small>/${PROBLEM.size}</small></b><span>${T('혼자 푼 문제', 'problems solved on your own')}</span></div>
      <div><b>${spoken}<small>/${LESSONS.length}</small></b><span>${T('영어로 설명한 주제', 'topics explained in English')}</span></div>
      <div><b>${store.streak()}<small>${T('일', ' days')}</small></b><span>${T('연속 학습', 'in a row')}</span></div>
    </section>

    <section class="loop">
      ${[
        [T('읽기', 'Read'), T('개념과 함정을 읽고 내 말로 한 줄 요약', 'Read the concept and its traps, then sum it up in one line')],
        [T('따라하기', 'Type along'), T('예제를 복사하지 않고 직접 타이핑해 실행', 'Type each example yourself and run it, no copying')],
        [T('풀기', 'Solve'), T('혼자 풀고 실제 결과로 자동 채점', 'Solve alone, graded against real results')],
        [T('종이', 'On paper'), T('화면 없이 손으로 쓰고 추적', 'Write and trace by hand, away from the screen')],
        [T('영어', 'Explain'), T('60초 설명 후 모범 답 따라 말하기', 'Explain for 60 seconds, then shadow the model answer')],
      ]
        .map(([a, b], i) => `<div><b><span>${i + 1}</span>${a}</b><p>${b}</p></div>`)
        .join('')}
    </section>

    ${TRACKS.map((t, ti) => {
      const done = t.lessons.filter((L) => store.lessonDone(L.id)).length;
      return `
      <section class="track">
        <div class="track-head">
          <div>
            <p class="eyebrow">${T('트랙', 'Track')} ${ti} · ${esc(t.en)}</p>
            <h2>${esc(t.title)}</h2>
            <p class="muted">${esc(t.blurb)}</p>
          </div>
          <div class="track-side">
            <div class="bar"><span style="width:${(100 * done) / t.lessons.length}%"></span></div>
            <small>${done} / ${t.lessons.length} ${T('레슨', 'lessons')} · <a href="#/sheet/${t.id}">${T('종이 워크시트 인쇄', 'Print paper worksheets')}</a></small>
          </div>
        </div>
        <p class="goal">${esc(t.goal)}</p>
        <div class="lrows">
          ${t.lessons
            .map(
              (L) => `<a class="lrow ${store.lessonDone(L.id) ? 'done' : ''}" href="#/l/${L.id}">
                <span class="lrow-n">${String(L.no).padStart(2, '0')}</span>
                <span class="lrow-t">${esc(L.title)}<small>${esc(L.en)}</small></span>
                ${dots(L)}
                <span class="lrow-m">${L.minutes}${T('분', ' min')}</span>
              </a>`,
            )
            .join('')}
        </div>
      </section>`;
    }).join('')}
    ${TRACKS.length < 6 ? T('<p class="muted">일부 트랙 파일을 불러오지 못했습니다. content/ 폴더를 확인하세요.</p>', '<p class="muted">Some track files failed to load. Check the content/ folder.</p>') : ''}
  `;
  return {};
}

// ── 문제 패널 (레슨의 풀기 단계와 복습에서 함께 사용) ───────────────────
function problemHtml(p, ui) {
  if (isQuiz(p)) return quizHtml(p, ui);
  const rec = store.data.problems[p.id] || {};
  const hints = p.hints || [];
  return `
    <div class="problem">
      <div class="prompt">${md(p.prompt)}</div>
      <div class="p-meta">
        ${p.columns ? `<span>${T('출력 컬럼:', 'Output columns:')} <code>${esc(p.columns)}</code></span>` : ''}
        ${p.check ? T('<span class="badge">실행 후 상태를 확인해 채점</span>', '<span class="badge">Graded by checking the state afterwards</span>') : `<span class="badge">${p.ordered ? T('행 순서까지 채점', 'Row order is graded') : T('행 순서는 무관', 'Row order does not matter')}</span>`}
        ${rec.solvedAt ? `<span class="badge good">${T('해결', 'Solved')} ${esc(rec.solvedAt)}</span>` : ''}
      </div>
      ${p.setup ? `<details class="fold"><summary>${T('준비된 상태 보기 — 내 SQL보다 먼저 자동 실행됩니다', 'Show the setup — it runs automatically before your SQL')}</summary><pre class="code"><code>${highlightSql(p.setup.trim())}</code></pre></details>` : ''}
      ${p.check ? `<details class="fold"><summary>${T('채점에 쓰는 확인 쿼리 보기', 'Show the check query used for grading')}</summary><pre class="code"><code>${highlightSql(p.check.trim())}</code></pre>${p.expect?.message ? `<p class="muted small">${esc(p.expect.message)}</p>` : ''}</details>` : ''}
      <div class="p-actions">
        <button class="btn quiet small" data-act="hint" ${ui.hints >= hints.length ? 'disabled' : ''}>${T('힌트', 'Hint')} ${Math.min(ui.hints + 1, hints.length)}/${hints.length}</button>
        ${p.expect ? '' : T('<button class="btn quiet small" data-act="expected">기대 결과 보기</button>', '<button class="btn quiet small" data-act="expected">Show expected result</button>')}
        <button class="btn quiet small" data-act="solution">${T('모범 답안', 'Solution')}</button>
      </div>
      ${ui.hints ? `<ol class="hints">${hints.slice(0, ui.hints).map((h) => `<li>${mdInline(h)}</li>`).join('')}</ol>` : ''}
      ${ui.expected || ''}
      ${ui.passed ? `<div class="verdict good"><b>${T('정답입니다.', 'Correct.')}</b> ${ui.passNote || ''}</div>` : ''}
      ${ui.fails >= 2 && !ui.passed && ui.hints < hints.length ? T('<p class="muted small">두 번 틀렸다면 힌트를 하나 열어 보세요. 혼자 끙끙대는 시간은 5분이면 충분합니다.</p>', '<p class="muted small">Two misses? Open one hint. Five minutes of struggling alone is enough.</p>') : ''}
      ${ui.solution || ui.passed ? `<div class="solution"><h4>${T('모범 답안', 'Solution')}</h4><pre class="code"><code>${highlightSql(p.solution.trim())}</code></pre><div class="explain"><b>${T('해설', 'Explanation')}</b> ${mdInline(p.explain)}</div></div>` : ''}
    </div>`;
}

/** 문제 패널의 버튼 처리. 변화가 있으면 true를 돌려줍니다. */
async function problemAction(act, p, ui) {
  if (act === 'hint') {
    ui.hints = Math.min((p.hints || []).length, ui.hints + 1);
    store.useHint(p.id, ui.hints);
    return true;
  }
  if (act === 'expected') {
    if (ui.expected) { ui.expected = ''; return true; }
    try {
      const r = await engine.expected(p);
      ui.expected = r.error
        ? errorHtml(r.error)
        : `<div class="expected"><div class="res-label">${r.isCheck ? T('확인 쿼리의 기대 결과', 'Expected result of the check query') : T('기대 결과', 'Expected result')} · ${r.target.rowCount}${T('행', ' rows')}</div>${tableHtml(r.target.fields, r.target.rows, r.target)}</div>`;
    } catch (e) {
      ui.expected = `<div class="err"><div class="err-msg">${esc(e.message)}</div></div>`;
    }
    return true;
  }
  if (act === 'solution') {
    if (ui.solution) { ui.solution = false; return true; }
    if (!ui.passed && !ui.revealed) {
      if (!confirm(isQuiz(p) ? T('정답을 보면 이 문제는 내일 복습 큐에 다시 나옵니다.\n먼저 스스로 답을 정해 보는 것을 권합니다. 그래도 볼까요?', 'If you look at the answer, this question comes back in the review queue tomorrow.\nTry to commit to an answer first. Show it anyway?') : T('모범 답안을 보면 이 문제는 내일 복습 큐에 다시 나옵니다.\n힌트를 먼저 써 보는 것을 권합니다. 그래도 볼까요?', 'If you look at the solution, this problem comes back in the review queue tomorrow.\nTry a hint first. Show it anyway?'))) return false;
      store.sawSolution(p.id);
      store.schedule('p:' + p.id, 'again');
      ui.revealed = true;
    }
    ui.solution = true;
    return true;
  }
  return false;
}

const newUi = () => ({ hints: 0, expected: '', solution: false, revealed: false, passed: false, fails: 0, passNote: '' });

/** 채점 결과를 기록하고 복습 일정을 잡습니다. */
function recordGrade(p, ui, sql, r, { review = false } = {}) {
  if (r.internal) return;
  const before = store.data.problems[p.id] || {};
  const firstSolve = r.pass && !before.solvedAt;
  store.recordAttempt(p.id, { pass: r.pass, sql });
  if (!r.pass) { ui.fails++; return; }
  ui.passed = true;
  if (ui.revealed) {
    ui.passNote = T('모범 답안을 본 문제라 <b>내일</b> 빈 편집기에서 다시 풉니다.', 'You looked at the solution, so you will solve it again <b>tomorrow</b> from an empty editor.');
  } else if (firstSolve || review) {
    const q = ui.hints > 0 || ui.fails > (isQuiz(p) ? 0 : 1) ? 'hard' : 'good'; // 개념 문제는 한 번이라도 틀리면 일찍 다시
    const s = store.schedule('p:' + p.id, q);
    ui.passNote = `${q === 'good' ? (isQuiz(p) ? T('한 번에 맞혔습니다.', 'Right on the first try.') : T('힌트 없이 풀었습니다.', 'Solved without a hint.')) : T('힌트를 쓰거나 여러 번 시도했으니 조금 일찍 다시 봅니다.', 'You used a hint or needed several tries, so it comes back a little sooner.')} ${T('다음 복습', 'Next review')}: <b>${fmtDate(s.due)}</b>.`;
  } else ui.passNote = T('이미 해결한 문제입니다. 복습 일정은 그대로입니다.', 'Already solved. The review schedule is unchanged.');
}

// ── 개념 문제 (보기 고르기 · 숫자로 답하기) ──────────────────────────
const isQuiz = (p) => p.kind === 'choice' || p.kind === 'number';
const quizAnswerText = (p) => (p.kind === 'choice' ? mdInline(p.choices[p.answer]) : `<b>${esc(String(p.answer))}</b>${p.unit ? ' ' + esc(p.unit) : ''}`);

function quizHtml(p, ui) {
  const rec = store.data.problems[p.id] || {};
  const hints = p.hints || [];
  const open = ui.solution || ui.passed;
  const body =
    p.kind === 'choice'
      ? `<div class="choices">${p.choices
          .map((c, i) => {
            const cls = open && i === p.answer ? 'right' : (ui.tried || []).includes(i) ? 'wrong' : '';
            return `<label class="choice ${cls}"><input type="radio" name="q-${esc(p.id)}" data-quiz="pick" value="${i}" ${ui.pick === i ? 'checked' : ''} ${ui.passed ? 'disabled' : ''}><span>${mdInline(c)}</span></label>`;
          })
          .join('')}</div>`
      : `<div class="numrow"><input type="text" inputmode="decimal" class="num-in" data-quiz="num" value="${esc(ui.num ?? '')}" ${ui.passed ? 'disabled' : ''} placeholder="${T('숫자', 'number')}" aria-label="${T('답', 'answer')}">${p.unit ? `<span>${esc(p.unit)}</span>` : ''}</div>`;
  return `
    <div class="problem quiz">
      <div class="prompt">${md(p.prompt)}</div>
      <div class="p-meta">
        <span class="badge">${T('개념 문제', 'Concept question')} · ${p.kind === 'choice' ? T('하나 고르기', 'pick one') : T('숫자로 답하기', 'answer with a number')}</span>
        ${rec.solvedAt ? `<span class="badge good">${T('해결', 'Solved')} ${esc(rec.solvedAt)}</span>` : ''}
      </div>
      ${body}
      <div class="p-actions">
        <button class="btn primary small" data-act="quiz-submit" ${ui.passed ? 'disabled' : ''}>${T('제출', 'Submit')}</button>
        ${hints.length ? `<button class="btn quiet small" data-act="hint" ${ui.hints >= hints.length ? 'disabled' : ''}>${T('힌트', 'Hint')} ${Math.min(ui.hints + 1, hints.length)}/${hints.length}</button>` : ''}
        <button class="btn quiet small" data-act="solution">${T('정답과 해설', 'Answer and explanation')}</button>
      </div>
      ${ui.hints ? `<ol class="hints">${hints.slice(0, ui.hints).map((h) => `<li>${mdInline(h)}</li>`).join('')}</ol>` : ''}
      ${ui.wrong && !ui.passed ? `<div class="verdict bad"><b>${T('아직 아닙니다.', 'Not yet.')}</b> ${p.kind === 'choice' ? T('틀린 보기에 줄을 그었습니다. 왜 틀렸는지 먼저 말해 본 뒤 다시 고르세요.', 'The wrong choice is struck through. Say why it is wrong, then pick again.') : T('계산 과정을 종이에 적어 한 줄씩 다시 확인해 보세요.', 'Write the calculation on paper and check it line by line.')}</div>` : ''}
      ${ui.passed ? `<div class="verdict good"><b>${T('정답입니다.', 'Correct.')}</b> ${ui.passNote || ''}</div>` : ''}
      ${open ? `<div class="solution"><div class="explain"><b>${T('정답', 'Answer')}</b> ${quizAnswerText(p)}</div><div class="explain quiz-explain"><b>${T('해설', 'Explanation')}</b>${md(p.explain)}</div></div>` : ''}
    </div>`;
}

/** 보기 선택 · 숫자 입력을 화면 상태에 담아 둡니다. */
function quizInput(e, ui) {
  const t = e.target;
  if (t?.dataset?.quiz === 'pick') ui.pick = Number(t.value);
  else if (t?.dataset?.quiz === 'num') ui.num = t.value;
}

/** 제출한 답을 채점합니다. 화면을 다시 그려야 하면 true. */
function quizSubmit(p, ui, { review = false } = {}) {
  let pass, given;
  if (p.kind === 'choice') {
    if (ui.pick == null) { toast(T('보기를 하나 고르세요.', 'Pick one choice.')); return false; }
    pass = ui.pick === p.answer;
    given = String(ui.pick);
    if (!pass && !(ui.tried ||= []).includes(ui.pick)) ui.tried.push(ui.pick);
  } else {
    const raw = String(ui.num ?? '').replace(/[,\s]/g, '');
    const v = Number(raw);
    if (!raw || !Number.isFinite(v)) { toast(T('숫자로 답하세요.', 'Answer with a number.')); return false; }
    pass = Math.abs(v - p.answer) <= (p.tolerance || 0) + 1e-9;
    given = raw;
  }
  ui.wrong = !pass;
  recordGrade(p, ui, given, { pass }, { review });
  return true;
}

// ── 영어 말하기 카드 ─────────────────────────────────────────
function mountSpeakCard(el, L, { onRated } = {}) {
  const sp = L.speak;
  const sents = sentences(sp.model);
  const st = { revealed: false, timer: null, left: 0, rec: null, rated: null };
  const rate = () => Number(store.setting('ttsRate')) || 0.9;

  function render() {
    const typing = el.querySelector('textarea[data-note]');
    if (typing && typing.value !== store.note(typing.dataset.note)) store.setNote(typing.dataset.note, typing.value);
    el.innerHTML = `
      <div class="speak">
        <div class="speak-q">
          <span class="card-k">Interview question</span>
          <p>${esc(sp.q)}</p>
          ${speech.supported ? T('<button class="btn quiet small" data-act="say-q">질문 듣기</button>', '<button class="btn quiet small" data-act="say-q">Listen to the question</button>') : ''}
        </div>

        <h4>${T('핵심 표현', 'Key terms')} <small>${T('눌러서 발음 듣기', 'tap to hear')}</small></h4>
        <div class="vocab">${sp.vocab.map(([en, ko]) => `<button class="chip" data-act="say" data-text="${esc(en.split(' / ')[0])}"><b>${esc(en)}</b><span>${esc(ko)}</span></button>`).join('')}</div>

        <h4>${T('문장 틀 <small>Sentence frames</small>', 'Sentence frames')}</h4>
        <ul class="frames">${sp.frames.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>

        <div class="speak-try">
          <h4>${T('1. 먼저 말해 보세요', '1. Say it first')} <small>${T('틀려도 끝까지', 'keep going even if it comes out wrong')}</small></h4>
          <p class="muted">${T('한국어로 요점을 잠깐 정리한 뒤, 위의 문장 틀에 끼워 영어로 소리 내어 답하세요. 모범 답은 그다음에 봅니다.', 'Sort out the main points in your head, then answer out loud in English using the frames above. Look at the model answer only after that.')}</p>
          <div class="row">
            <button class="btn" data-act="timer">${st.timer ? T(`남은 시간 ${st.left}초 · 멈춤`, `${st.left}s left · stop`) : T('60초 타이머 시작', 'Start the 60-second timer')}</button>
            ${canRecord() ? `<button class="btn ${st.rec ? 'danger' : ''}" data-act="rec">${st.rec ? T('■ 녹음 끝내기', '■ Stop recording') : T('● 내 목소리 녹음', '● Record my voice')}</button>` : ''}
          </div>
          <audio controls data-ref="audio" ${st.audioUrl ? `src="${st.audioUrl}"` : 'hidden'}></audio>
          <label class="field" for="en-${L.id}">${T('(선택) 영어로 직접 써 보기', '(Optional) Write it in English')}</label>
          <textarea id="en-${L.id}" class="note" rows="3" data-note="en:${L.id}" spellcheck="true" lang="en" placeholder="Write your own answer in simple English.">${esc(store.note('en:' + L.id))}</textarea>
        </div>

        ${
          st.revealed
            ? `<div class="speak-model">
                <h4>${T('2. 모범 답', '2. Model answer')} <small>${T('문장을 눌러 듣고 바로 따라 말하세요 (shadowing) · 3번', 'tap a sentence, listen, and repeat it right away (shadowing) · 3 times')}</small></h4>
                <ol class="sents">${sents.map((s, i) => `<li><button class="sent" data-act="say-sent" data-i="${i}">${esc(s)}</button></li>`).join('')}</ol>
                <div class="row">
                  ${speech.supported ? T('<button class="btn small" data-act="say-all">전체 듣기</button><button class="btn quiet small" data-act="say-stop">정지</button>', '<button class="btn small" data-act="say-all">Play all</button><button class="btn quiet small" data-act="say-stop">Stop</button>') : T('<span class="muted small">이 브라우저는 음성 합성을 지원하지 않습니다.</span>', '<span class="muted small">This browser does not support speech synthesis.</span>')}
                  <label class="inline">${T('속도', 'Speed')}
                    <select data-act="rate">${[0.7, 0.8, 0.9, 1].map((r) => `<option value="${r}" ${rate() === r ? 'selected' : ''}>${r}×</option>`).join('')}</select>
                  </label>
                </div>
                <details class="fold"><summary>${T('한국어 해석', 'Korean translation')}</summary><p>${esc(sp.ko)}</p></details>
              </div>
              <div class="speak-rate">
                <h4>${T('3. 스스로 평가', '3. Rate yourself')} <small>${T('복습 간격이 정해집니다', 'this sets the review interval')}</small></h4>
                <div class="ratings">
                  <button class="btn ${st.rated === 'again' ? 'on' : ''}" data-act="rate-it" data-q="again"><b>${T('막혔다', 'Got stuck')}</b><span>${T('내일 다시', 'again tomorrow')}</span></button>
                  <button class="btn ${st.rated === 'hard' ? 'on' : ''}" data-act="rate-it" data-q="hard"><b>${T('더듬었다', 'Hesitated')}</b><span>${T('곧 다시', 'again soon')}</span></button>
                  <button class="btn ${st.rated === 'good' ? 'on' : ''}" data-act="rate-it" data-q="good"><b>${T('막힘 없이 말했다', 'Said it smoothly')}</b><span>${T('간격을 늘림', 'longer interval')}</span></button>
                </div>
              </div>`
            : T('<div class="row"><button class="btn primary" data-act="reveal">말해 봤습니다 → 모범 답 보기</button></div>', '<div class="row"><button class="btn primary" data-act="reveal">I said it → show the model answer</button></div>')
        }
      </div>`;
  }

  const stopTimer = () => { clearInterval(st.timer); st.timer = null; };

  async function onClick(e) {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const act = b.dataset.act;
    if (act === 'say-q') speech.speak(sp.q, rate());
    else if (act === 'say') speech.speak(b.dataset.text, rate());
    else if (act === 'say-sent') {
      el.querySelectorAll('.sent').forEach((n) => n.classList.remove('playing'));
      b.classList.add('playing');
      await speech.speak(sents[Number(b.dataset.i)], rate());
      b.classList.remove('playing');
    } else if (act === 'say-all') speech.speak(sp.model, rate());
    else if (act === 'say-stop') speech.stop();
    else if (act === 'reveal') { stopTimer(); st.revealed = true; render(); }
    else if (act === 'timer') {
      if (st.timer) { stopTimer(); render(); return; }
      st.left = 60;
      st.timer = setInterval(() => {
        st.left--;
        const btn = el.querySelector('[data-act="timer"]');
        if (st.left <= 0) { stopTimer(); if (btn) btn.textContent = T('시간 종료 · 다시 시작', 'Time is up · start again'); toast(T('60초가 지났습니다. 모범 답을 확인하세요.', '60 seconds are up. Check the model answer.')); }
        else if (btn) btn.textContent = T(`남은 시간 ${st.left}초 · 멈춤`, `${st.left}s left · stop`);
      }, 1000);
      render();
    } else if (act === 'rec') {
      if (st.rec) {
        const url = await st.rec.stop();
        st.rec = null;
        if (st.audioUrl) URL.revokeObjectURL(st.audioUrl);
        st.audioUrl = url;
        render();
      } else {
        try {
          const r = new Recorder();
          await r.start();
          st.rec = r;
          render();
        } catch {
          toast(T('마이크를 사용할 수 없습니다. 브라우저의 마이크 권한을 확인하세요.', 'The microphone is not available. Check the microphone permission.'), 'bad');
        }
      }
    } else if (act === 'rate-it') {
      st.rated = b.dataset.q;
      const s = store.schedule('s:' + L.id, st.rated);
      store.logSpoke();
      render();
      toast(T(`다음 영어 복습: ${fmtDate(s.due)}`, `Next speaking review: ${fmtDate(s.due)}`));
      onRated?.(st.rated);
    }
  }
  const onChange = (e) => { if (e.target.dataset.act === 'rate') store.setSetting('ttsRate', Number(e.target.value)); };
  el.addEventListener('click', onClick);
  el.addEventListener('change', onChange);
  render();
  return {
    destroy() {
      stopTimer();
      speech.stop();
      st.rec?.stop();
      if (st.audioUrl) URL.revokeObjectURL(st.audioUrl);
      el.removeEventListener('click', onClick);
      el.removeEventListener('change', onChange);
    },
  };
}

// 메모 입력란(data-note)은 어디서든 자동 저장
let noteTimer = null;
document.addEventListener('input', (e) => {
  const key = e.target?.dataset?.note;
  if (!key) return;
  clearTimeout(noteTimer);
  noteTimer = setTimeout(() => store.setNote(key, e.target.value), 600);
});

// ── 레슨 ─────────────────────────────────────────────────────
function mountLesson(root, parts) {
  const L = LESSON.get(parts[1]);
  if (!L) {
    root.innerHTML = T('<div class="empty"><h2>레슨을 찾을 수 없습니다</h2><a class="btn" href="#/">홈으로</a></div>', '<div class="empty"><h2>Lesson not found</h2><a class="btn" href="#/">Home</a></div>');
    return {};
  }
  const idx = LESSONS.indexOf(L);
  const nextLesson = LESSONS[idx + 1];
  root.innerHTML = `
    <div class="lesson">
      <div class="lesson-head">
        <a class="crumb" href="#/">← ${esc(L.track.title)}</a>
        <h1>${esc(L.title)}</h1>
        <p class="sub">${esc(L.en)} · ${T(`약 ${L.minutes}분`, `about ${L.minutes} min`)}${L.cmu ? ` · <span class="cmu" title="${T('CMU Study Lab에서 이 강의를 함께 보세요', 'Watch this lecture in CMU Study Lab alongside')}">${T('이론', 'Theory')}: ${/^L\d/.test(L.cmu) ? 'CMU 15-445 ' : ''}${esc(L.cmu)}</span>` : ''}</p>
        ${simForLesson(L.id) ? `<p class="sim-link"><a class="btn small" href="#/lab/${simForLesson(L.id).id}">▶ ${T('시뮬레이터로 한 단계씩 돌려 보기', 'Step through it in the simulator')}</a></p>` : ''}
      </div>
      <nav class="stepper" data-ref="stepper" aria-label="${T('학습 단계', 'Study steps')}"></nav>
      <div class="lesson-body">
        <section class="pane" data-ref="pane"></section>
        <aside class="work" data-ref="work"></aside>
      </div>
    </div>`;
  const pane = $('[data-ref="pane"]', root);
  const stepper = $('[data-ref="stepper"]', root);
  const ws = new Workspace($('[data-ref="work"]', root));
  const st = { step: null, probIdx: 0, ui: {}, followActive: null, followGen: null };
  let speakCard = null;
  // 다른 화면에서 바꾼 데이터(직접 만든 테이블·인덱스)를 레슨에 들고 들어오지 않습니다.
  if (engine.status.dirty) engine.restart();

  /** 따라하기를 중간까지 한 뒤 DB가 새로 만들어졌다면, 마친 단계를 다시 실행해 실습 상태를 복원합니다. */
  async function restoreFollowState() {
    if (st.followGen === engine.gen) return;
    st.followGen = engine.gen;
    const state = store.lesson(L.id).follow;
    const runnable = L.follow.steps.map((s, i) => ({ s, i })).filter(({ s }) => s.sql && !s.terminal);
    const done = runnable.filter(({ i }) => state[i]);
    if (!done.length || done.length === runnable.length) return;
    const upto = Math.max(...done.map((d) => d.i));
    const gen = engine.gen;
    let n = 0;
    for (const { s, i } of runnable) {
      if (i > upto || gen !== engine.gen) break;
      try { await engine.run(s.sql); n++; } catch { /* 일부러 오류를 내는 단계도 있습니다 */ }
    }
    if (n && gen === engine.gen) toast(T(`이전에 마친 ${n}개 단계를 다시 실행해 실습 상태를 복원했습니다.`, `Re-ran the ${pl(n, 'step')} you had finished to restore the practice state.`));
  }

  const uiFor = (p) => (st.ui[p.id] ||= newUi());
  const defaultStep = () => STEP_KEYS.find((s) => !store.stepDone(L.id, s)) || 'read';
  const go = (step) => (location.hash = `#/l/${L.id}/${step}`);

  function renderStepper() {
    stepper.innerHTML = STEPS.map((s, i) => {
      const done = store.stepDone(L.id, s.key);
      return `<a href="#/l/${L.id}/${s.key}" class="step ${st.step === s.key ? 'on' : ''} ${done ? 'done' : ''}" ${st.step === s.key ? 'aria-current="step"' : ''}>
        <span class="step-n">${done ? '✓' : i + 1}</span><span class="step-t">${T(s.ko, s.en)}<small>${T(s.en, s.ko)}</small></span></a>`;
    }).join('');
  }

  function complete(step) {
    if (store.markStep(L.id, step)) {
      renderStepper();
      if (store.lessonDone(L.id)) toast(T('레슨 완료! 문제와 영어 설명이 복습 큐에 들어갔습니다.', 'Lesson complete! Its problems and English explanation are now in the review queue.'), 'good');
    }
  }

  const foot = (html) => `<div class="pane-foot">${html}</div>`;
  const nextBtn = (step, label) => `<button class="btn primary" data-act="go" data-step="${step}">${label}</button>`;

  // 1. 읽기
  function renderRead() {
    pane.innerHTML = `
      ${L.noEnglish ? '<p class="verdict bad">English version of this lesson is not available yet. Showing the Korean text.</p>' : ''}
      <article class="prose">${md(L.read)}</article>
      <div class="card soft">
        <label class="field" for="sum">${T('내 말로 한 줄 요약', 'One-line summary in your own words')} <small>${T('본문을 보지 않고 적어 보세요. 꺼내 쓰는 행위가 기억을 만듭니다.', 'Write it without looking at the text. Retrieving is what builds memory.')}</small></label>
        <textarea id="sum" class="note" rows="2" data-note="sum:${L.id}" placeholder="${T('예: WHERE는 그룹핑 전에 행을, HAVING은 그룹핑 후에 그룹을 거른다.', 'e.g. WHERE filters rows before grouping; HAVING filters groups after grouping.')}">${esc(store.note('sum:' + L.id))}</textarea>
      </div>
      ${L.cards?.length ? T(`<p class="muted small">읽기를 마치면 이 레슨의 <b>개념 카드 ${L.cards.length}장</b>이 복습 큐에 들어가 내일부터 나옵니다.</p>`, `<p class="muted small">When you finish reading, the <b>${L.cards.length} concept cards</b> of this lesson join the review queue and start appearing tomorrow.</p>`) : ''}
      ${foot(T('<button class="btn primary" data-act="done-read">읽었습니다 → 따라하기</button>', '<button class="btn primary" data-act="done-read">I have read it → Type along</button>'))}`;
    ws.setContext({ mode: 'free', draftKey: 's:' + L.id, title: T('SQL 작업대 · 자유 실험', 'SQL workbench · free play'), note: T('읽다가 궁금한 것은 바로 실행해 보세요. 스키마 버튼으로 테이블을 볼 수 있습니다.', 'If something makes you curious while reading, run it right away. The Schema button shows the tables.') });
  }

  // 2. 따라하기
  function renderFollow() {
    const steps = L.follow.steps;
    const state = store.lesson(L.id).follow;
    const firstUndone = steps.findIndex((_, i) => !state[i]);
    if (st.followActive == null || state[st.followActive]) st.followActive = firstUndone;
    const allDone = firstUndone < 0;
    const typed = state.filter((x) => x === 'typed').length;
    const typable = steps.filter((s) => s.sql && !s.terminal).length;
    const termNames = { shell: T('터미널 (셸)', 'Terminal (shell)'), A: T('터미널 A (psql 세션 1)', 'Terminal A (psql session 1)'), B: T('터미널 B (psql 세션 2)', 'Terminal B (psql session 2)') };
    const twinNote = steps.some((s) => s.terminal)
      ? `<div class="card soft twin-hint">${
          twinAvailable()
            ? `<b>${T('터미널 단계는 앱 안에서 실행할 수 있습니다.', 'You can run the terminal steps inside the app.')}</b> ${T('세션 A와 B가 나란히 보이는 두 세션 콘솔에서 단계를 누르기만 하면 됩니다.', 'In the two-session console, sessions A and B sit side by side and you just press each step.')} <a class="btn small primary" href="#/twin/${L.id}">${T('두 세션 콘솔 열기', 'Open the two-session console')}</a>`
            : T('터미널 단계는 터미널 창 두 개에서 직접 실행합니다. Mac 앱에서는 "두 세션 콘솔"로 앱 안에서 실행할 수 있습니다.', 'Run the terminal steps in two terminal windows. In the Mac app you can run them inside the app with the two-session console.')
        }</div>`
      : '';

    pane.innerHTML = `
      <div class="pane-intro">
        <h2>${T('따라하기', 'Type along')}</h2>
        <p>${T('예제를 <b>복사하지 말고 직접 타이핑</b>해 오른쪽 작업대에서 실행하세요. 손이 구문을 기억합니다. 실행하기 전에 결과를 먼저 예측하세요.', '<b>Type each example yourself instead of copying it</b>, and run it in the workbench on the right. Your hands learn the syntax. Predict the result before you run it.')}</p>
      </div>
      ${twinNote}
      <ol class="fsteps">
        ${steps
          .map((s, i) => {
            const done = !!state[i];
            return `<li class="fstep ${done ? 'done' : ''} ${i === st.followActive ? 'active' : ''}" data-i="${i}">
              <div class="fstep-n">${done ? '✓' : i + 1}</div>
              <div class="fstep-b">
                <p>${mdInline(s.say)}</p>
                ${s.sql ? `<pre class="code ${s.terminal ? 'term' : 'nosel'}"><code>${s.terminal ? esc(s.sql) : highlightSql(s.sql)}</code></pre>` : ''}
                <div class="fstep-a">
                  ${
                    s.terminal
                      ? `<span class="badge term">${termNames[s.terminal] || T('터미널', 'Terminal')}</span>
                         <button class="btn quiet small" data-act="copy-step" data-i="${i}">${T('복사', 'Copy')}</button>
                         <label class="check"><input type="checkbox" data-act="ack-step" data-i="${i}" ${done ? 'checked disabled' : ''}> ${T('터미널에서 실행했습니다', 'I ran it in the terminal')}</label>`
                      : s.sql
                        ? `<span class="muted small">${s.expectError ? T('오류가 나는 것이 정상입니다 · ', 'An error is expected here · ') : ''}${T('직접 입력한 뒤', 'Type it, then')} ${isMac ? '⌘' : 'Ctrl'}+Enter</span>
                           <button class="btn quiet small" data-act="load-step" data-i="${i}">${T('편집기에 불러오기', 'Load into the editor')}</button>`
                        : `<label class="check"><input type="checkbox" data-act="ack-step" data-i="${i}" ${done ? 'checked disabled' : ''}> ${T('확인했습니다', 'Got it')}</label>`
                  }
                </div>
                ${s.note ? `<div class="fstep-note" ${done || s.terminal ? '' : 'hidden'}>${mdInline(s.note)}</div>` : ''}
              </div>
            </li>`;
          })
          .join('')}
      </ol>
      ${foot(`<span class="muted small">${T('직접 타이핑한 단계', 'Steps you typed yourself')} ${typed}/${typable}</span>${allDone ? nextBtn('do', T('다음 → 풀기', 'Next → Solve')) : ''}`)}`;

    restoreFollowState();
    ws.setContext({
      mode: 'free',
      draftKey: 'f:' + L.id,
      title: T('SQL 작업대 · 따라하기', 'SQL workbench · type along'),
      onRun(sql, r) {
        const key = sqlKey(sql);
        let i = steps.findIndex((s, j) => s.sql && !s.terminal && j === st.followActive && sqlKey(s.sql) === key);
        if (i < 0) i = steps.findIndex((s) => s.sql && !s.terminal && sqlKey(s.sql) === key);
        if (i < 0) {
          toast(T('예제와 다른 쿼리입니다. 실험은 얼마든지 좋습니다 — 단계를 완료하려면 예제를 그대로 실행하세요.', 'That is not the example query. Experimenting is welcome — to complete the step, run the example as written.'));
          return;
        }
        const s = steps[i];
        if (s.expectError ? !r.error : !!r.error) {
          if (!s.expectError) toast(T('오류가 났습니다. 예제와 한 글자씩 비교해 보세요.', 'That raised an error. Compare it with the example character by character.'), 'bad');
          return;
        }
        if (!store.lesson(L.id).follow[i]) store.setFollow(L.id, i, ws.loaded ? 'loaded' : 'typed');
        st.followActive = null;
        if (steps.every((_, j) => store.lesson(L.id).follow[j])) complete('follow');
        renderFollow();
        pane.querySelector(`.fstep[data-i="${i}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      },
    });
  }

  // 3. 풀기
  function renderDo() {
    const ps = L.problems;
    const p = ps[st.probIdx];
    const ui = uiFor(p);
    const allSolved = ps.every((q) => store.solved(q.id));
    const nextUnsolved = ps.findIndex((q, i) => i !== st.probIdx && !store.solved(q.id));
    pane.innerHTML = `
      <div class="ptabs">${ps.map((q, i) => `<button class="ptab ${i === st.probIdx ? 'on' : ''} ${store.solved(q.id) ? 'done' : ''}" data-act="prob" data-i="${i}">${T('문제', 'Problem')} ${i + 1}${store.solved(q.id) ? ' ✓' : ''}</button>`).join('')}</div>
      ${problemHtml(p, ui)}
      ${foot(
        (ui.passed && nextUnsolved >= 0 ? `<button class="btn primary" data-act="prob" data-i="${nextUnsolved}">${T('다음 문제', 'Next problem')}</button>` : '') +
          (allSolved ? nextBtn('paper', T('다음 → 종이에 쓰기', 'Next → Write on paper')) : T('<span class="muted small">모든 문제를 풀면 다음 단계가 열립니다. 막히면 힌트 → 기대 결과 → 모범 답안 순으로 여세요.</span>', '<span class="muted small">Solve every problem to unlock the next step. If you are stuck, open the hint, then the expected result, then the solution.</span>')),
      )}`;
    if (isQuiz(p)) {
      ws.setContext({ mode: 'free', draftKey: 's:' + L.id, title: T('SQL 작업대 · 자유 실험', 'SQL workbench · free play'), note: T('개념 문제는 왼쪽에서 답합니다. 확인하고 싶은 것이 있으면 여기서 직접 실행해 보세요.', 'Answer concept questions on the left. If you want to check something, run it here.') });
      return;
    }
    ws.setContext({
      mode: 'problem',
      problem: p,
      draftKey: 'p:' + p.id,
      title: T(`SQL 작업대 · 문제 ${st.probIdx + 1}`, `SQL workbench · problem ${st.probIdx + 1}`),
      note: T(`<b>실행</b>은 결과만 보고, <b>채점</b>은 모범 답안의 결과와 비교합니다. 둘 다 끝나면 자동으로 되돌려지므로 데이터를 바꾸는 SQL도 안심하고 반복하세요.`, `<b>Run</b> only shows the result; <b>Grade</b> compares it with the result of the solution. Both are rolled back afterwards, so you can safely repeat SQL that changes data.`),
      onGrade(sql, r) {
        recordGrade(p, ui, sql, r);
        if (L.problems.every((q) => store.solved(q.id))) complete('do');
        renderDo();
      },
    });
  }

  // 4. 종이
  function renderPaper() {
    const done = store.stepDone(L.id, 'paper');
    pane.innerHTML = `
      <div class="pane-intro">
        <h2>${T('종이에 쓰기', 'Write on paper')}</h2>
        <p>${T('키보드에서 손을 떼세요. 자동완성도 실행 버튼도 없는 상태에서 쓸 수 있어야 정말 아는 것입니다. 화이트보드 면접과 같은 조건입니다.', 'Hands off the keyboard. You really know it when you can write it with no autocomplete and no Run button. These are whiteboard-interview conditions.')}</p>
      </div>
      <div class="sheet prose">
        <p class="sheet-title">${esc(L.title)} — ${esc(L.en)}</p>
        ${md(L.paper.task)}
      </div>
      <div class="p-actions">
        ${L.paper.verify ? T('<button class="btn" data-act="paper-verify">손으로 푼 답 확인하기</button>', '<button class="btn" data-act="paper-verify">Check your handwritten answer</button>') : ''}
        <button class="btn quiet" data-act="print">${T('이 과제 인쇄', 'Print this task')}</button>
      </div>
      ${L.paper.answer ? `<details class="fold noprint"><summary>${T('정답과 풀이 — 다 쓴 뒤에 여세요', 'Answer and working — open it after you have written yours')}</summary><div class="prose answer">${md(L.paper.answer)}</div></details>` : ''}
      <label class="check big"><input type="checkbox" data-act="paper-done" ${done ? 'checked disabled' : ''}> ${T('종이에 직접 썼습니다', 'I wrote it on paper')}</label>
      ${foot(done ? nextBtn('speak', T('다음 → 영어로 설명하기', 'Next → Explain in English')) : T('<span class="muted small">다 쓴 뒤 위 상자에 표시하세요.</span>', '<span class="muted small">Tick the box above when you have written it.</span>'))}`;
    ws.setContext({ mode: 'free', draftKey: 's:' + L.id, title: T('SQL 작업대 · 자유 실험', 'SQL workbench · free play'), note: T('종이에 먼저 쓴 다음에만 여기서 확인하세요.', 'Check here only after you have written it on paper.') });
  }

  // 5. 영어
  function renderSpeak() {
    const done = store.stepDone(L.id, 'speak');
    pane.innerHTML = `
      <div class="pane-intro">
        <h2>${T('영어로 설명하기', 'Explain in English')}</h2>
        <p>${T('면접관이나 동료에게 설명한다고 생각하고 <b>소리 내어</b> 말하세요. 짧은 문장, 한 문장에 생각 하나면 충분합니다.', 'Imagine explaining it to an interviewer or a colleague, and say it <b>out loud</b>. Short sentences with one idea each are enough.')}</p>
      </div>
      <div data-ref="speak"></div>
      ${foot(done ? (nextLesson ? `<a class="btn primary" href="#/l/${nextLesson.id}">${T('다음 레슨', 'Next lesson')} → ${esc(nextLesson.title)}</a>` : T('<a class="btn primary" href="#/">홈으로</a>', '<a class="btn primary" href="#/">Home</a>')) : T('<span class="muted small">스스로 평가를 누르면 이 단계가 완료됩니다.</span>', '<span class="muted small">Rate yourself to complete this step.</span>'))}`;
    speakCard = mountSpeakCard($('[data-ref="speak"]', pane), L, {
      onRated() {
        complete('speak');
        const f = pane.querySelector('.pane-foot');
        if (f) f.innerHTML = nextLesson ? `<a class="btn primary" href="#/l/${nextLesson.id}">${T('다음 레슨', 'Next lesson')} → ${esc(nextLesson.title)}</a>` : T('<a class="btn primary" href="#/">홈으로</a>', '<a class="btn primary" href="#/">Home</a>');
      },
    });
    ws.setContext({ mode: 'free', draftKey: 's:' + L.id, title: T('SQL 작업대 · 자유 실험', 'SQL workbench · free play') });
  }

  function show(step) {
    if (!STEP_KEYS.includes(step)) step = defaultStep();
    speakCard?.destroy();
    speakCard = null;
    st.step = step;
    renderStepper();
    ({ read: renderRead, follow: renderFollow, do: renderDo, paper: renderPaper, speak: renderSpeak })[step]();
    pane.scrollTop = 0;
  }

  async function onClick(e) {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const act = b.dataset.act;
    const i = Number(b.dataset.i);
    if (act === 'go') go(b.dataset.step);
    else if (act === 'done-read') {
      complete('read');
      const added = cardIds(L).filter((id) => store.introduce(id)).length;
      if (added) toast(T(`개념 카드 ${added}장이 복습 큐에 들어갔습니다. 내일부터 나옵니다.`, `${added} concept cards joined the review queue. They start appearing tomorrow.`), 'good');
      go('follow');
    } else if (act === 'quiz-submit') {
      const p = L.problems[st.probIdx];
      if (quizSubmit(p, uiFor(p))) {
        if (L.problems.every((q) => store.solved(q.id))) complete('do');
        renderDo();
      }
    }
    else if (act === 'load-step') {
      st.followActive = i;
      ws.setSql(L.follow.steps[i].sql, { loaded: true });
      pane.querySelectorAll('.fstep').forEach((n) => n.classList.toggle('active', Number(n.dataset.i) === i));
      ws.ta.focus();
    } else if (act === 'copy-step') {
      try { await navigator.clipboard.writeText(L.follow.steps[i].sql); toast(T('복사했습니다.', 'Copied.')); } catch { toast(T('복사하지 못했습니다. 직접 선택해 복사하세요.', 'Could not copy. Select the text and copy it yourself.'), 'bad'); }
    } else if (act === 'ack-step') {
      store.setFollow(L.id, i, 'ack');
      if (L.follow.steps.every((_, j) => store.lesson(L.id).follow[j])) complete('follow');
      st.followActive = null;
      renderFollow();
    } else if (act === 'prob') { st.probIdx = i; renderDo(); }
    else if (act === 'hint' || act === 'expected' || act === 'solution') {
      const p = L.problems[st.probIdx];
      if (await problemAction(act, p, uiFor(p))) renderDo();
    } else if (act === 'paper-verify') ws.peek(L.paper.verify, T('손으로 푼 답 확인', 'Check of your handwritten answer'));
    else if (act === 'print') window.print();
    else if (act === 'paper-done') { complete('paper'); renderPaper(); }
  }
  pane.addEventListener('click', onClick);
  const onQuizInput = (e) => { if (st.step === 'do') quizInput(e, uiFor(L.problems[st.probIdx])); };
  pane.addEventListener('change', onQuizInput);
  pane.addEventListener('input', onQuizInput);
  pane.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.dataset?.quiz === 'num') pane.querySelector('[data-act="quiz-submit"]')?.click(); });
  pane.addEventListener('click', (e) => {
    const li = e.target.closest('.fstep');
    if (li && st.step === 'follow' && !e.target.closest('[data-act]')) {
      st.followActive = Number(li.dataset.i);
      pane.querySelectorAll('.fstep').forEach((n) => n.classList.toggle('active', n === li));
    }
  });

  show(parts[2] || defaultStep());
  return {
    update(p) { show(p[2] || defaultStep()); },
    destroy() { speakCard?.destroy(); ws.destroy(); },
  };
}

// ── 복습 ─────────────────────────────────────────────────────
function mountReview(root, parts) {
  if (parts[1] === 'p' && PROBLEM.has(parts[2])) return mountReviewProblem(root, PROBLEM.get(parts[2]));
  if (parts[1] === 's' && LESSON.has(parts[2])) return mountReviewSpeak(root, LESSON.get(parts[2]));
  if (parts[1] === 'c' && LESSON.get(parts[2])?.cards?.[Number(parts[3])]) return mountReviewCard(root, LESSON.get(parts[2]), Number(parts[3]));

  const due = liveDue();
  const upcoming = Object.entries(store.data.reviews)
    .filter(([id, r]) => r.due > today() && reviewLabel(id))
    .sort((a, b) => a[1].due.localeCompare(b[1].due));
  const byDay = {};
  for (const [, r] of upcoming) byDay[r.due] = (byDay[r.due] || 0) + 1;
  root.innerHTML = `
    <section class="page-head">
      <h1>${T('복습', 'Review')}</h1>
      <p class="lede">${T('잊을 만할 때 다시 꺼내야 장기 기억이 됩니다. SQL 문제는 <b>빈 편집기</b>에서 다시 풀고, 영어는 <b>아무것도 보지 않고</b> 다시 말하고, 개념 카드는 <b>답을 말한 뒤에</b> 확인합니다.', 'Recalling something just as you are about to forget it turns it into long-term memory. Solve SQL problems again from an <b>empty editor</b>, say the English again <b>without looking</b>, and check concept cards only <b>after saying the answer</b>.')}</p>
    </section>
    ${
      due.length
        ? `<div class="rlist">${due
            .map((d) => {
              const l = reviewLabel(d.id);
              return `<a class="rrow" href="${l.href}"><span class="badge ${l.kind === 'EN' ? 'en' : l.kind === '개념' ? 'warn' : ''}">${l.kind === '개념' ? T('개념', 'Concept') : l.kind}</span><span class="rrow-t">${esc(l.title)}<small>${esc(l.sub)}</small></span><span class="muted small">${T(`${fmtDate(d.due)} 예정`, `due ${fmtDate(d.due)}`)}${d.lapses ? ` · ${T('틀린 횟수', 'misses')} ${d.lapses}` : ''}</span><span class="btn small">${T('시작', 'Start')}</span></a>`;
            })
            .join('')}</div>`
        : `<div class="empty"><h3>${T('오늘 복습할 것이 없습니다', 'Nothing to review today')}</h3><p class="muted">${upcoming.length ? T(`다음 복습은 ${fmtDate(upcoming[0][1].due)}입니다.`, `The next review is ${fmtDate(upcoming[0][1].due)}.`) : T('레슨에서 문제를 풀거나 영어 설명을 평가하면 여기에 일정이 잡힙니다.', 'Solve a problem or rate an English explanation in a lesson, and it will be scheduled here.')}</p><a class="btn primary" href="#/">${T('레슨으로', 'Go to lessons')}</a></div>`
    }
    ${
      upcoming.length
        ? `<section class="card soft"><h3>${T('예정된 복습', 'Upcoming reviews')}</h3><div class="upcoming">${Object.entries(byDay).slice(0, 10).map(([d, n]) => `<span><b>${n}</b>${fmtDate(d)}</span>`).join('')}</div><p class="muted small">${T('간격: 1 → 3 → 7 → 16 → 35 → 75 → 150일. 틀리면 처음으로 돌아갑니다.', 'Intervals: 1 → 3 → 7 → 16 → 35 → 75 → 150 days. A miss sends it back to the start.')}</p></section>`
        : ''
    }`;
  return {};
}

function nextReviewHref(exceptId) {
  const n = liveDue().find((d) => d.id !== exceptId);
  return n ? reviewLabel(n.id).href : '#/review';
}

function mountReviewProblem(root, p) {
  const L = p.lesson;
  root.innerHTML = `
    <div class="lesson">
      <div class="lesson-head">
        <a class="crumb" href="#/review">← ${T('복습 목록', 'Review list')}</a>
        <h1>${esc(L.title)} <small>${T('문제', 'Problem')} ${p.no}</small></h1>
        <p class="sub">${T('복습', 'Review')} · ${p.kind ? T('보기를 읽기 전에 답을 먼저 떠올려 보세요.', 'Recall the answer before you read the choices.') : T('이전 답을 보지 않고 빈 편집기에서 다시 풉니다.', 'Solve it again from an empty editor, without your earlier answer.')} <a href="#/l/${L.id}/read">${T('레슨 다시 보기', 'Reread the lesson')}</a></p>
      </div>
      <div class="lesson-body">
        <section class="pane" data-ref="pane"></section>
        <aside class="work" data-ref="work"></aside>
      </div>
    </div>`;
  const pane = $('[data-ref="pane"]', root);
  const ws = new Workspace($('[data-ref="work"]', root));
  const ui = newUi();
  const render = () => {
    pane.innerHTML = problemHtml(p, ui) + `<div class="pane-foot">${ui.passed ? `<a class="btn primary" href="${nextReviewHref('p:' + p.id)}">${T('다음 복습', 'Next review')}</a>` : T('<span class="muted small">채점을 통과하면 다음 복습 간격이 정해집니다.</span>', '<span class="muted small">Pass the grading to set the next review interval.</span>')}</div>`;
  };
  pane.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    if (b.dataset.act === 'quiz-submit') { if (quizSubmit(p, ui, { review: true })) render(); }
    else if (await problemAction(b.dataset.act, p, ui)) render();
  });
  pane.addEventListener('change', (e) => quizInput(e, ui));
  pane.addEventListener('input', (e) => quizInput(e, ui));
  pane.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.dataset?.quiz === 'num') pane.querySelector('[data-act="quiz-submit"]')?.click(); });
  render();
  if (isQuiz(p)) ws.setContext({ mode: 'free', draftKey: 'r:' + p.id, blank: true, title: T('SQL 작업대 · 자유 실험', 'SQL workbench · free play'), note: T('개념 문제는 왼쪽에서 답합니다.', 'Answer concept questions on the left.') });
  else ws.setContext({
    mode: 'problem', problem: p, draftKey: 'r:' + p.id, blank: true, title: T('SQL 작업대 · 복습', 'SQL workbench · review'),
    onGrade(sql, r) { recordGrade(p, ui, sql, r, { review: true }); render(); },
  });
  return { destroy() { ws.destroy(); store.setDraft('r:' + p.id, ''); } };
}

function mountReviewSpeak(root, L) {
  root.innerHTML = `
    <div class="narrow">
      <div class="lesson-head">
        <a class="crumb" href="#/review">← ${T('복습 목록', 'Review list')}</a>
        <h1>${esc(L.title)}</h1>
        <p class="sub">${T('영어 복습 · 아무것도 보지 않고 먼저 말하세요.', 'Speaking review · say it first without looking at anything.')} <a href="#/l/${L.id}/read">${T('레슨 다시 보기', 'Reread the lesson')}</a></p>
      </div>
      <div data-ref="speak"></div>
      <div class="pane-foot" data-ref="foot"></div>
    </div>`;
  const card = mountSpeakCard($('[data-ref="speak"]', root), L, {
    onRated() { $('[data-ref="foot"]', root).innerHTML = `<a class="btn primary" href="${nextReviewHref('s:' + L.id)}">${T('다음 복습', 'Next review')}</a>`; },
  });
  return { destroy() { card.destroy(); } };
}

// ── 영어 드릴 ────────────────────────────────────────────────
function mountSpeakDrill(root) {
  const seen = LESSONS.filter((L) => store.stepsDone(L.id) > 0);
  const pool = seen.length >= 3 ? seen : LESSONS;
  let card = null;
  let L = null;
  root.innerHTML = `
    <section class="page-head">
      <h1>${T('영어 드릴', 'Speaking drill')}</h1>
      <p class="lede">${T('질문 하나에 60초. 목표는 유창함이 아니라 <b>정확하고 끊기지 않는 설명</b>입니다.', 'One question, 60 seconds. The goal is not fluency but an <b>accurate explanation without long stops</b>.')} ${seen.length >= 3 ? T('시작한 레슨에서 질문을 뽑습니다.', 'Questions come from the lessons you have started.') : T('아직 시작한 레슨이 적어 전체에서 질문을 뽑습니다.', 'You have started only a few lessons, so questions come from all of them.')}</p>
    </section>
    <div class="drill">
      <div>
        <div class="row between"><span class="muted small" data-ref="from"></span><button class="btn small" data-act="another">${T('다른 질문', 'Another question')}</button></div>
        <div data-ref="speak"></div>
      </div>
      <aside>
        <div class="card soft">
          <h3>${T('설명할 때 쓰는 문장 틀', 'Sentence frames for explaining')}</h3>
          ${PHRASEBOOK.map((g) => `<h4>${T(`${esc(g.title)} <small>${esc(g.en)}</small>`, esc(g.en))}</h4><ul class="phrases">${g.items.map(([en, ko]) => `<li><button class="sent" data-act="say" data-text="${esc(en.replace(/…/g, ' '))}">${esc(en)}</button><span>${esc(ko)}</span></li>`).join('')}</ul>`).join('')}
        </div>
        <div class="card soft">
          <h3>${T('발음이 헷갈리는 용어', 'Terms that are easy to mispronounce')}</h3>
          <p class="muted small">${T('눌러서 듣고 세 번 따라 말하세요.', 'Tap to listen, then repeat three times.')}</p>
          <div class="vocab">${PRONOUNCE.map((w) => `<button class="chip" data-act="say" data-text="${esc(w)}"><b>${esc(w)}</b></button>`).join('')}</div>
        </div>
      </aside>
    </div>`;
  const pick = () => {
    card?.destroy();
    let n;
    do n = pool[Math.floor(Math.random() * pool.length)]; while (pool.length > 1 && n === L);
    L = n;
    $('[data-ref="from"]', root).innerHTML = `${esc(L.track.title)} · <a href="#/l/${L.id}/read">${esc(L.title)}</a>`;
    card = mountSpeakCard($('[data-ref="speak"]', root), L, {});
  };
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    if (b.dataset.act === 'another') pick();
    else if (b.dataset.act === 'say' && !b.closest('.speak')) speech.speak(b.dataset.text, Number(store.setting('ttsRate')) || 0.9);
  });
  if (LESSONS.length) pick();
  return { destroy() { card?.destroy(); } };
}

// ── 놀이터 ───────────────────────────────────────────────────
const PLAY_EXAMPLES = [
  [['테이블 훑어보기', 'Browse a table'], `SELECT * FROM orders ORDER BY order_ts DESC LIMIT 10;`],
  [['월별 매출', 'Monthly revenue'], `SELECT date_trunc('month', o.order_ts)::date AS month,
       round(sum(i.quantity * i.unit_price * (1 - i.discount_pct)), 2) AS revenue
FROM orders o
JOIN order_items i ON i.order_id = o.order_id
WHERE o.status = 'completed'
GROUP BY 1
ORDER BY 1;`],
  [['실행 계획 보기', 'See a query plan'], `EXPLAIN ANALYZE
SELECT * FROM events WHERE user_id = 42;`],
  [['트랜잭션 실험', 'Try a transaction'], `BEGIN;
UPDATE accounts SET balance = balance - 100 WHERE account_id = 1;
SELECT * FROM accounts ORDER BY account_id;
ROLLBACK;`],
];

function mountPlay(root) {
  root.innerHTML = `
    <section class="page-head">
      <h1>${T('놀이터', 'Playground')}</h1>
      <p class="lede">${T('채점 없는 자유 실행 공간입니다. 여기서 실행한 것은 <b>되돌려지지 않습니다</b> — 테이블을 만들고, 인덱스를 걸고, 망가뜨려 보세요. "DB 초기화"를 누르면 언제든 처음으로 돌아갑니다.', 'A free space with no grading. What you run here is <b>not rolled back</b> — create tables, add indexes, break things. Press "Reset DB" at any time to start over.')}</p>
    </section>
    <div class="play">
      <aside>
        <div class="card soft">
          <h3>${T('시작 예제', 'Starter examples')}</h3>
          ${PLAY_EXAMPLES.map(([t], i) => `<button class="btn quiet block" data-act="ex" data-i="${i}">${esc(T(...t))}</button>`).join('')}
        </div>
        <div class="card soft">
          <h3>${T('습관', 'Habits')}</h3>
          <ul class="tips">
            <li>${T('실행 전에 <b>몇 행이 나올지</b> 먼저 말해 보기', 'Before you run it, say <b>how many rows</b> you expect')}</li>
            <li>${T('조인을 추가할 때마다 <b>행 수</b> 확인하기', 'Check the <b>row count</b> every time you add a join')}</li>
            <li>${T('느리면 <code>EXPLAIN ANALYZE</code> 붙여 보기', 'If it is slow, put <code>EXPLAIN ANALYZE</code> in front')}</li>
            <li>${T('오류 메시지는 <b>영어 그대로</b> 소리 내어 읽기', 'Read error messages out loud, <b>exactly as written</b>')}</li>
          </ul>
        </div>
      </aside>
      <div class="work" data-ref="work"></div>
    </div>`;
  const ws = new Workspace($('[data-ref="work"]', root));
  ws.setContext({ mode: 'free', draftKey: 'play', title: T('SQL 작업대 · 놀이터', 'SQL workbench · playground') });
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act="ex"]');
    if (b) { ws.setSql(PLAY_EXAMPLES[Number(b.dataset.i)][1]); ws.ta.focus(); }
  });
  return { destroy() { ws.destroy(); } };
}

// ── 쉬운 문제 (작은 표를 보고 푸는 연습) ──────────────────────────
function easyTableHtml(tb) {
  const numeric = tb.cols.map((_, c) => tb.rows.every((r) => r[c] === null || typeof r[c] === 'number'));
  const cell = (v, c) => (v === null ? '<td class="null">NULL</td>' : `<td class="${numeric[c] ? 'num' : ''}">${esc(String(v))}</td>`);
  return `
    <div class="etable">
      <div class="etable-name"><code>${esc(tb.name)}</code><span class="muted small">${tb.rows.length}${T('행', ' rows')}</span></div>
      <div class="grid-wrap"><table class="grid etbl">
        <thead><tr>${tb.cols
          .map((c, i) => `<th class="${numeric[i] ? 'num' : ''}">${esc(c.name)}${c.pk ? '<span class="key pk">PK</span>' : ''}<small>${esc(c.type)}${c.fk ? ` <span class="key fk" title="${T(`${esc(c.fk)} 를 가리키는 외래 키`, `foreign key to ${esc(c.fk)}`)}">FK → ${esc(c.fk)}</span>` : ''}</small></th>`)
          .join('')}</tr></thead>
        <tbody>${tb.rows.map((r) => `<tr>${r.map(cell).join('')}</tr>`).join('')}</tbody>
      </table></div>
    </div>`;
}

function mountEasy(root, parts) {
  if (parts[1] && EASYP.has(parts[1])) return mountEasyProblem(root, EASYP.get(parts[1]), parts[2] === 'r');
  const solved = EASY.filter((p) => store.solved(p.id)).length;
  const next = EASY.find((p) => !store.solved(p.id));
  root.innerHTML = `
    <section class="page-head">
      <h1>${T('쉬운 문제', 'Easy problems')}</h1>
      <p class="lede">${T(`작은 표를 <b>눈으로 보고</b> 푸는 ${EASY.length}문제입니다. 표도, 기대 결과도 처음부터 화면에 있습니다. 왜 그 결과가 나오는지 이해한 다음 쿼리를 쓰고, 마지막에 <b>영어 한 문장</b>으로 설명합니다.`, `${EASY.length} problems that you solve by <b>looking at</b> small tables. The tables and the expected result are on the screen from the start. Understand why the result comes out that way, write the query, then explain it in <b>one English sentence</b>.`)}</p>
    </section>
    <section class="card soft easy-how">
      <ol class="how">
        <li><b>${T('표를 읽는다', 'Read the tables')}</b><span>${T('한 행이 무엇인지, 어느 컬럼이 다른 표를 가리키는지(FK) 찾습니다.', 'Find what one row is, and which column points to another table (FK).')}</span></li>
        <li><b>${T('기대 결과를 짚어 본다', 'Trace the expected result')}</b><span>${T('왜 이 행들이 나오는지 손가락으로 표에서 따라가 봅니다.', 'Follow with your finger why these rows come out.')}</span></li>
        <li><b>${T('쿼리를 쓰고 채점한다', 'Write the query and grade it')}</b><span>${T('막히면 힌트를 하나씩 엽니다. 5분 넘게 붙잡지 않습니다.', 'If you are stuck, open hints one at a time. Do not struggle for more than five minutes.')}</span></li>
        <li><b>${T('영어로 한 문장', 'One sentence in English')}</b><span>${T('풀고 나면 나오는 문장을 듣고, 보지 않고 소리 내어 말합니다.', 'After solving, listen to the sentence, then say it out loud without looking.')}</span></li>
      </ol>
      <div class="easy-progress">
        <div class="bar"><span style="width:${(100 * solved) / EASY.length}%"></span></div>
        <small><b>${solved}</b> / ${EASY.length} ${T('해결', 'solved')}</small>
        ${next ? `<a class="btn primary" href="#/easy/${next.id}">${solved ? T('이어서 풀기', 'Continue') : T('1번부터 시작', 'Start from no. 1')}</a>` : T('<span class="badge good">모두 해결</span>', '<span class="badge good">All solved</span>')}
      </div>
    </section>
    ${EASY_GROUPS.map((g) => {
      const done = g.problems.filter((p) => store.solved(p.id)).length;
      return `
      <section class="track">
        <div class="track-head">
          <div>
            <p class="eyebrow">${esc(g.en)}</p>
            <h2>${esc(g.title)}</h2>
            <p class="muted">${esc(g.tip)}</p>
          </div>
          <div class="track-side"><small>${done} / ${g.problems.length}</small></div>
        </div>
        <div class="lrows">
          ${g.problems
            .map((p) => {
              const rec = store.data.problems[p.id] || {};
              return `<a class="erow ${rec.solvedAt ? 'done' : ''}" href="#/easy/${p.id}">
                <span class="lrow-n">${rec.solvedAt ? '✓' : String(p.no).padStart(2, '0')}</span>
                <span class="lrow-t">${esc(p.title)}<small>${esc(p.en)}</small></span>
                <span class="badge">${esc(p.pattern)}</span>
                <span class="erow-m">${p.tables.map((tb) => esc(tb.name)).join(' · ')}</span>
              </a>`;
            })
            .join('')}
        </div>
      </section>`;
    }).join('')}
    <section class="card soft">
      <h3>${T('다 풀었다면', 'When you have solved them all')}</h3>
      <p>${T('같은 패턴을 진짜 크기의 데이터(주문 9,000건)에서 다시 만납니다. <a href="#/">홈</a>의 트랙 0 "기초 체력"부터 이어 가세요. 표들이 어떻게 이어져 있는지는 <a href="#/schema">스키마 지도</a>에 있습니다.', 'You will meet the same patterns again on real-sized data (9,000 orders). Continue with Track 0 on the <a href="#/">home</a> screen. The <a href="#/schema">schema map</a> shows how the tables connect.')}</p>
    </section>`;
  return {};
}

function mountEasyProblem(root, p, review) {
  const prev = EASY[p.no - 2];
  const next = EASY[p.no];
  root.innerHTML = `
    <div class="lesson nostep">
      <div class="lesson-head">
        <a class="crumb" href="${review ? '#/review' : '#/easy'}">← ${review ? T('복습 목록', 'Review list') : T('쉬운 문제 목록', 'Easy problems')}</a>
        <h1><span class="e-no">${p.no}.</span> ${esc(p.title)}</h1>
        <p class="sub">${esc(p.en)} · <span class="badge">${esc(p.pattern)}</span> · ${esc(p.group.title)}${review ? T(' · 복습: 빈 편집기에서 다시 풉니다', ' · Review: solve it again from an empty editor') : ''}</p>
      </div>
      <div class="lesson-body">
        <section class="pane" data-ref="pane"></section>
        <aside class="work" data-ref="work"></aside>
      </div>
    </div>`;
  const pane = $('[data-ref="pane"]', root);
  const ws = new Workspace($('[data-ref="work"]', root));
  const ui = newUi();
  const st = { expected: '', alive: true };
  const hints = p.hints || [];

  const render = () => {
    const rec = store.data.problems[p.id] || {};
    const open = ui.solution || ui.passed;
    pane.innerHTML = `
      <div class="problem">
        <div class="prompt">${md(p.prompt)}</div>
        <div class="p-meta">
          <span>${T('출력 컬럼:', 'Output columns:')} <code>${esc(p.columns)}</code></span>
          <span class="badge">${p.ordered ? T('행 순서까지 채점', 'Row order is graded') : T('행 순서는 무관', 'Row order does not matter')}</span>
          ${rec.solvedAt ? `<span class="badge good">${T('해결', 'Solved')} ${esc(rec.solvedAt)}</span>` : ''}
        </div>

        <h4 class="e-h">${T('표', 'Tables')} <small>${T('이 문제에서는 아래 표만 쓸 수 있습니다', 'only the tables below exist in this problem')}</small></h4>
        ${p.tables.map(easyTableHtml).join('')}
        <details class="fold"><summary>${T('이 표를 만드는 SQL 보기', 'Show the SQL that builds these tables')} — CREATE TABLE · INSERT</summary><pre class="code"><code>${highlightSql(easyDdl(p.tables))}</code></pre></details>

        <h4 class="e-h">${T('기대 결과', 'Expected result')} <small>${T('내 쿼리가 돌려줘야 하는 것', 'what your query must return')}</small></h4>
        ${st.expected || T('<div class="res-info">PostgreSQL이 준비되면 표시됩니다…</div>', '<div class="res-info">Shown as soon as PostgreSQL is ready…</div>')}

        <div class="p-actions">
          <button class="btn quiet small" data-act="hint" ${ui.hints >= hints.length ? 'disabled' : ''}>${T('힌트', 'Hint')} ${Math.min(ui.hints + 1, hints.length)}/${hints.length}</button>
          <button class="btn quiet small" data-act="solution">${T('모범 답안', 'Solution')}</button>
        </div>
        ${ui.hints ? `<ol class="hints">${hints.slice(0, ui.hints).map((h) => `<li>${mdInline(h)}</li>`).join('')}</ol>` : ''}
        ${ui.passed ? `<div class="verdict good"><b>${T('정답입니다.', 'Correct.')}</b> ${ui.passNote || ''}</div>` : ''}
        ${ui.fails >= 2 && !ui.passed && ui.hints < hints.length ? T('<p class="muted small">두 번 틀렸다면 힌트를 하나 열어 보세요.</p>', '<p class="muted small">Two misses? Open one hint.</p>') : ''}
        ${open ? `<div class="solution"><h4>${T('모범 답안', 'Solution')}</h4><pre class="code"><code>${highlightSql(p.solution.trim())}</code></pre><div class="explain"><b>${T('해설', 'Explanation')}</b> ${mdInline(p.explain)}</div></div>` : ''}
        ${
          open
            ? `<div class="sayit">
                <span class="card-k">${T('영어로 한 문장 · Say it', 'Say it in one sentence')}</span>
                <p class="say-en">${esc(p.say)}</p>
                <p class="muted small">${esc(p.sayKo)}</p>
                <div class="row">${speech.supported ? T('<button class="btn small" data-act="say-it">듣기</button>', '<button class="btn small" data-act="say-it">Listen</button>') : ''}<span class="muted small">${T('듣고, 화면을 보지 않고 소리 내어 세 번 말하세요.', 'Listen, then say it out loud three times without looking at the screen.')}</span></div>
              </div>`
            : ''
        }
      </div>
      <div class="pane-foot">
        ${review ? (ui.passed ? `<a class="btn primary" href="${nextReviewHref('p:' + p.id)}">${T('다음 복습', 'Next review')}</a>` : T('<span class="muted small">채점을 통과하면 다음 복습 간격이 정해집니다.</span>', '<span class="muted small">Pass the grading to set the next review interval.</span>')) : `${prev ? `<a class="btn quiet" href="#/easy/${prev.id}">← ${T('이전 문제', 'Previous')}</a>` : '<span></span>'}${next ? `<a class="btn ${ui.passed ? 'primary' : ''}" href="#/easy/${next.id}">${T('다음 문제', 'Next problem')} →</a>` : `<a class="btn ${ui.passed ? 'primary' : ''}" href="#/easy">${T('목록으로', 'Back to the list')}</a>`}`}
      </div>`;
  };

  pane.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    if (b.dataset.act === 'say-it') speech.speak(p.say, Number(store.setting('ttsRate')) || 0.9);
    else if (await problemAction(b.dataset.act, p, ui)) render();
  });
  render();

  // 기대 결과는 모범 답안을 실제로 실행해서 보여 줍니다(표와 항상 일치).
  engine
    .expected(p)
    .then((r) => {
      st.expected = r.error ? errorHtml(r.error) : `<div class="expected">${tableHtml(r.target.fields, r.target.rows, r.target)}</div>`;
    })
    .catch((e) => { st.expected = `<div class="err"><div class="err-msg">${esc(e.message)}</div></div>`; })
    .finally(() => { if (st.alive) render(); });

  const draftKey = (review ? 'r:' : 'p:') + p.id;
  ws.setContext({
    mode: 'problem', problem: p, draftKey, blank: review, noSchema: true,
    title: T(`SQL 작업대 · 쉬운 문제 ${p.no}`, `SQL workbench · easy ${p.no}`),
    note: T(`왼쪽 표만 들어 있는 작은 연습장에서 실행됩니다. <b>실행</b>으로 결과를 보고, <b>채점</b>으로 기대 결과와 비교하세요.`, `This runs in a small scratch database that holds only the tables on the left. Use <b>Run</b> to see the result and <b>Grade</b> to compare it with the expected result.`),
    onGrade(sql, r) { recordGrade(p, ui, sql, r, { review }); render(); },
  });
  return { destroy() { st.alive = false; ws.destroy(); if (review) store.setDraft(draftKey, ''); } };
}

// ── 스키마 지도 ───────────────────────────────────────────────
const GRAIN = {
  customers: ['고객 한 명', 'One row is one customer.'],
  orders: ['주문 한 건', 'One row is one order.'],
  order_items: ['주문 안의 상품 한 줄', 'One row is one product line within an order.'],
  products: ['상품 하나', 'One row is one product.'],
  categories: ['카테고리 하나', 'One row is one category.'],
  payments: ['결제 한 건', 'One row is one payment.'],
  events: ['고객의 행동 하나 (조회 · 장바구니 · 결제)', 'One row is one user action.'],
  employees: ['직원 한 명', 'One row is one employee.'],
  api_logs: ['API 요청 로그 한 건', 'One row is one API request.'],
  raw_orders_feed: ['외부에서 받은 원본 주문 한 줄 (정제 전)', 'One row is one raw order record.'],
  dim_customer: ['고객의 한 시기 — 같은 고객이 여러 행일 수 있음', 'One row is one version of a customer.'],
  stg_customer_changes: ['고객 정보 변경 한 건', 'One row is one change to a customer.'],
  accounts: ['계좌 하나', 'One row is one account.'],
};

// [자식 테이블, FK 컬럼, 부모 테이블, 한국어, 영어]
const RELATIONS = [
  ['orders', 'customer_id', 'customers', '고객 한 명은 주문을 여러 건 할 수 있고, 주문 한 건은 고객 한 명의 것입니다.', 'One customer can have many orders, and each order belongs to exactly one customer.'],
  ['order_items', 'order_id', 'orders', '주문 한 건에는 상품 줄이 여러 개 들어 있습니다.', 'One order has many order items.'],
  ['order_items', 'product_id', 'products', '상품 하나는 여러 주문 줄에 나타납니다. 그래서 주문과 상품은 order_items를 사이에 둔 다대다 관계입니다.', 'One product can appear in many order items, so orders and products have a many-to-many relationship through order_items.'],
  ['payments', 'order_id', 'orders', '주문 한 건에 결제가 두 건 있을 수 있고(분할 결제), 결제가 없는 주문도 있습니다.', 'One order can have more than one payment, and some orders have no payment at all.'],
  ['products', 'category_id', 'categories', '카테고리 하나에 상품이 여러 개 속합니다.', 'Each product belongs to one category, and a category can contain many products.'],
  ['events', 'user_id', 'customers', '고객 한 명이 행동 로그를 여러 건 남깁니다.', 'One customer generates many events.'],
  ['events', 'product_id', 'products', '상품 하나에 대한 행동 로그가 여러 건 있습니다.', 'One product can have many events.'],
  ['categories', 'parent_id', 'categories', '카테고리가 자기 상위 카테고리를 가리킵니다. 같은 테이블 안의 계층 구조입니다.', 'A category refers to its parent category, which forms a hierarchy.'],
  ['employees', 'manager_id', 'employees', '직원이 자기 매니저(같은 테이블의 다른 행)를 가리킵니다.', 'Each employee refers to a manager, who is another row in the same table.'],
  ['customers', 'referred_by', 'customers', '고객이 자기를 추천한 다른 고객을 가리킵니다.', 'A customer can refer to the customer who referred them.'],
];

const SCHEMA_PHRASES = [
  ['One row in the orders table is one order.', 'orders 테이블의 한 행은 주문 한 건입니다.'],
  ['The primary key of orders is order_id.', 'orders의 기본 키는 order_id입니다.'],
  ['customer_id is a foreign key that refers to the customers table.', 'customer_id는 customers 테이블을 가리키는 외래 키입니다.'],
  ['One customer can have many orders.', '고객 한 명은 주문을 여러 건 가질 수 있습니다.'],
  ['Orders and products have a many-to-many relationship through order_items.', '주문과 상품은 order_items를 통한 다대다 관계입니다.'],
  ['If I join orders to order_items, the number of rows increases.', 'orders를 order_items와 조인하면 행 수가 늘어납니다.'],
];

// 그림에 넣을 테이블의 자리 (x, y). 나머지 테이블은 그림 아래 목록에만 나옵니다.
const ERD_POS = {
  customers: [30, 24], orders: [400, 24], payments: [770, 24],
  events: [30, 236], order_items: [400, 236], employees: [770, 236],
  categories: [30, 452], products: [400, 452],
};
const ERD_W = 200;
const nfKo = new Intl.NumberFormat('ko-KR');

function erdSvg(tables) {
  const byName = new Map(tables.map((t) => [t.name, t]));
  const boxes = {};
  for (const [name, [x, y]] of Object.entries(ERD_POS)) {
    const t = byName.get(name);
    if (!t) continue;
    const keys = t.columns.filter((c) => c.pk || c.fk);
    boxes[name] = { name, x, y, w: ERD_W, h: 36 + keys.length * 21 + 26, t, keys, rest: t.columns.length - keys.length };
  }
  // 상자 중심에서 상대 쪽으로 가는 선이 상자 테두리와 만나는 점
  const edgePoint = (b, tx, ty) => {
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    const dx = tx - cx, dy = ty - cy;
    const k = Math.min(Math.abs(dx) > 0 ? b.w / 2 / Math.abs(dx) : Infinity, Math.abs(dy) > 0 ? b.h / 2 / Math.abs(dy) : Infinity);
    return [cx + dx * k, cy + dy * k];
  };
  let lines = '';
  for (const b of Object.values(boxes)) {
    for (const c of b.keys) {
      if (!c.fk) continue;
      const parent = boxes[c.fk.split('.')[0]];
      if (!parent) continue;
      if (parent === b) {
        // 자기 참조: 상자 오른쪽 위에 작은 고리
        const x = b.x + b.w, y = b.y + 14;
        lines += `<path class="rel" d="M ${x} ${y} h 22 a 12 12 0 0 1 0 24 h -22" /><text class="rel-n" x="${x + 40}" y="${y + 16}">${T('자기 참조', 'self-reference')}</text>`;
        continue;
      }
      const pc = [parent.x + parent.w / 2, parent.y + parent.h / 2];
      const cc = [b.x + b.w / 2, b.y + b.h / 2];
      const [x1, y1] = edgePoint(b, pc[0], pc[1]);
      const [x2, y2] = edgePoint(parent, cc[0], cc[1]);
      const len = Math.hypot(x2 - x1, y2 - y1) || 1;
      const ux = (x2 - x1) / len, uy = (y2 - y1) / len;
      const lab = (x, y, d, text) => `<circle class="rel-dot" cx="${x + ux * d}" cy="${y + uy * d}" r="10" /><text class="rel-l" x="${x + ux * d}" y="${y + uy * d + 4}">${text}</text>`;
      lines += `<line class="rel" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" />${lab(x1, y1, 18, 'N')}${lab(x2, y2, -18, '1')}`;
    }
  }
  const rects = Object.values(boxes)
    .map((b) => {
      const rows = b.keys
        .map((c, i) => `<text class="col" x="${b.x + 12}" y="${b.y + 58 + i * 21}">${esc(c.name)}<tspan class="tag" dx="8">${[c.pk ? 'PK' : '', c.fk ? 'FK' : ''].filter(Boolean).join(' · ')}</tspan></text>`)
        .join('');
      return `<g class="tbox" data-t="${esc(b.name)}" tabindex="0" role="button" aria-label="${esc(b.name)}${T(' 테이블 자세히 보기', ' table details')}">
        <rect class="box" x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="9" />
        <path class="box-h" d="M ${b.x} ${b.y + 34} v -25 a 9 9 0 0 1 9 -9 h ${b.w - 18} a 9 9 0 0 1 9 9 v 25 z" />
        <text class="tname" x="${b.x + 12}" y="${b.y + 22}">${esc(b.name)}</text>
        <text class="tcount" x="${b.x + b.w - 12}" y="${b.y + 22}">${b.t.rows != null && b.t.rows >= 0 ? nfKo.format(b.t.rows) + T('행', ' rows') : ''}</text>
        ${rows}
        <text class="more" x="${b.x + 12}" y="${b.y + 58 + b.keys.length * 21}">${T(`+ 다른 컬럼 ${b.rest}개`, `+ ${b.rest} more columns`)}</text>
      </g>`;
    })
    .join('');
  return `<svg class="erd" viewBox="0 0 1080 590" role="img" aria-label="${T('Hanbit Mart 테이블 관계도', 'Hanbit Mart table relationship diagram')}">${lines}${rects}</svg>`;
}

function mountSchema(root) {
  let alive = true;
  root.innerHTML = `
    <section class="page-head">
      <h1>${T('스키마 지도', 'Schema map')}</h1>
      <p class="lede">${T('실습 데이터베이스 <b>Hanbit Mart</b>(가상의 온라인 쇼핑몰)의 테이블이 어떻게 이어져 있는지 보는 곳입니다. 쿼리를 쓰기 전에 여기서 "어느 표에서 출발해 어느 화살표를 따라갈지"를 먼저 정하세요.', 'See how the tables of the practice database <b>Hanbit Mart</b> (a fictional online store) connect. Before you write a query, decide here which table you start from and which arrows you follow.')}</p>
    </section>
    <section class="card erd-card">
      <div class="row between"><h3>${T('핵심 테이블 8개', 'The 8 core tables')}</h3><span class="muted small">${T('상자를 누르면 아래에서 컬럼과 실제 행을 봅니다', 'click a box to see its columns and real rows below')}</span></div>
      <div class="erd-wrap" data-ref="erd"><div class="res-info">${T('PostgreSQL에서 스키마를 읽는 중…', 'Reading the schema from PostgreSQL…')}</div></div>
      <p class="muted small">${T('선의 <b>N</b> 쪽 테이블에 FK 컬럼이 있고, 그 컬럼이 <b>1</b> 쪽 테이블의 PK를 가리킵니다. "1" 쪽에서 "N" 쪽으로 조인하면 행이 늘어납니다. 그림에는 키 컬럼(PK · FK)만 적었습니다.', 'The table on the <b>N</b> side of a line holds the FK column, which points to the PK of the table on the <b>1</b> side. Joining from the "1" side to the "N" side adds rows. The diagram lists key columns (PK · FK) only.')}</p>
    </section>
    <div class="schema-cols">
      <section class="card soft">
        <h3>${T('스키마를 읽는 4단계', 'Four steps to read a schema')}</h3>
        <ol class="tips">
          <li>${T('테이블마다 <b>"한 행이 무엇인가"</b>를 말한다.', 'For each table, say <b>what one row is</b>.')}</li>
          <li>${T('<b>PK</b>를 찾는다 — 행 하나를 집어내는 컬럼.', 'Find the <b>PK</b> — the column that picks out one row.')}</li>
          <li>${T('<b>FK 화살표</b>를 따라 그린다 — 다른 테이블을 가리키는 컬럼.', 'Draw the <b>FK arrows</b> — columns that point to another table.')}</li>
          <li>${T('화살표마다 <b>1과 N</b>을 적는다 — FK가 있는 쪽이 N.', 'Label each arrow with <b>1 and N</b> — the side that holds the FK is N.')}</li>
        </ol>
        <a class="btn primary" href="#/l/f00-tables-keys">${T('레슨으로 직접 만들어 보기', 'Build one yourself in the lesson')}</a>
      </section>
      <section class="card soft">
        <h3>${T('영어로 스키마 설명하기', 'Describing a schema in English')} <small>${T('눌러서 듣기', 'tap to hear')}</small></h3>
        <ul class="phrases">${SCHEMA_PHRASES.map(([en, ko]) => `<li><button class="sent" data-act="say" data-text="${esc(en)}">${esc(en)}</button><span>${esc(ko)}</span></li>`).join('')}</ul>
      </section>
    </div>
    <section class="card soft">
      <h3>${T('관계를 문장으로', 'Relationships as sentences')} <small>${T('화살표 하나 = 문장 하나', 'one arrow = one sentence')}</small></h3>
      <div class="rels">${RELATIONS.map(
        ([child, col, parent, ko, en]) => `<div class="rel-row">
          <code>${esc(child)}.${esc(col)}</code><span class="rel-arrow">→</span><code>${esc(parent)}</code>
          <p>${esc(ko)}</p>
          <button class="sent" data-act="say" data-text="${esc(en)}">${esc(en)}</button>
        </div>`,
      ).join('')}</div>
    </section>
    <section>
      <h2 class="schema-h">${T('테이블 하나씩 보기', 'The tables, one by one')}</h2>
      <div data-ref="tables"><div class="res-info">${T('불러오는 중…', 'Loading…')}</div></div>
    </section>`;

  const tablesEl = $('[data-ref="tables"]', root);
  const loadSample = async (det) => {
    const box = det.querySelector('[data-ref="sample"]');
    if (!box || box.dataset.loaded) return;
    box.dataset.loaded = '1';
    try {
      const r = await engine.run(`SELECT * FROM ${det.dataset.t} LIMIT 5;`);
      const x = r.results?.[0];
      box.innerHTML = r.error ? errorHtml(r.error) : `<div class="res-label">${T('실제 행 5개', '5 real rows')} · SELECT * FROM ${esc(det.dataset.t)} LIMIT 5</div>${tableHtml(x.fields, x.rows, x)}`;
    } catch (e) {
      box.innerHTML = `<div class="err"><div class="err-msg">${esc(e.message)}</div></div>`;
    }
  };

  engine
    .schema()
    .then((tables) => {
      if (!alive) return;
      $('[data-ref="erd"]', root).innerHTML = erdSvg(tables);
      const order = [...Object.keys(GRAIN).filter((n) => tables.some((t) => t.name === n)), ...tables.map((t) => t.name).filter((n) => !GRAIN[n])];
      tablesEl.innerHTML = order
        .map((name) => {
          const t = tables.find((x) => x.name === name);
          const g = GRAIN[name];
          return `<details class="tcard" data-t="${esc(name)}" id="t-${esc(name)}">
            <summary><code>${esc(name)}</code>${g ? `<span class="tcard-g">${esc(T('한 행 = ' + g[0], g[1]))}</span>` : ''}<span class="muted small">${t.rows != null && t.rows >= 0 ? T('약 ', 'about ') + nfKo.format(t.rows) + T('행 · ', ' rows · ') : ''}${T(`컬럼 ${t.columns.length}개`, `${t.columns.length} columns`)}</span></summary>
            <div class="tcard-b">
              ${TABLE_NOTES[name] ? `<p>${esc(TABLE_NOTES[name])}</p>` : ''}
              ${g ? `<p><button class="sent" data-act="say" data-text="${esc(g[1])}">${esc(g[1])}</button></p>` : ''}
              <div class="grid-wrap"><table class="grid etbl"><thead><tr><th>${T('컬럼', 'Column')}</th><th>${T('타입', 'Type')}</th><th>${T('키', 'Key')}</th><th>${T('NULL 허용', 'Nullable')}</th></tr></thead><tbody>
                ${t.columns.map((c) => `<tr><td><code>${esc(c.name)}</code></td><td>${esc(c.type)}</td><td>${c.pk ? '<span class="key pk">PK</span>' : ''}${c.fk ? `<span class="key fk">FK → ${esc(c.fk)}</span>` : ''}</td><td>${c.nullable ? T('허용', 'yes') : '<b>NOT NULL</b>'}</td></tr>`).join('')}
              </tbody></table></div>
              <div data-ref="sample"><div class="res-info">${T('실제 행을 불러오는 중…', 'Loading real rows…')}</div></div>
            </div>
          </details>`;
        })
        .join('');
    })
    .catch((e) => {
      if (alive) $('[data-ref="erd"]', root).innerHTML = `<div class="err"><div class="err-msg">${esc(e.message)}</div></div>`;
    });

  const openTable = (name) => {
    const det = tablesEl.querySelector(`details[data-t="${name}"]`);
    if (!det) return;
    det.open = true;
    loadSample(det);
    det.scrollIntoView({ block: 'start', behavior: 'smooth' });
  };
  root.addEventListener('click', (e) => {
    const say = e.target.closest('[data-act="say"]');
    if (say) return void speech.speak(say.dataset.text, Number(store.setting('ttsRate')) || 0.9);
    const box = e.target.closest('.tbox');
    if (box) openTable(box.dataset.t);
  });
  root.addEventListener('keydown', (e) => {
    const box = e.target.closest?.('.tbox');
    if (box && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openTable(box.dataset.t); }
  });
  root.addEventListener('toggle', (e) => { if (e.target.matches?.('details.tcard') && e.target.open) loadSample(e.target); }, true);
  return { destroy() { alive = false; } };
}

// ── 개념 카드 복습 ────────────────────────────────────────────
function mountReviewCard(root, L, i) {
  const card = L.cards[i];
  const id = `c:${L.id}:${i}`;
  let shown = false;
  let rated = null;
  const render = () => {
    root.innerHTML = `
      <div class="narrow">
        <div class="lesson-head">
          <a class="crumb" href="#/review">← ${T('복습 목록', 'Review list')}</a>
          <h1>${T('개념 카드', 'Concept card')} <small>${esc(L.title)}</small></h1>
          <p class="sub">${T('답을 소리 내어 말한 뒤에 확인하세요. 머릿속으로만 "안다"고 넘기지 않습니다.', 'Say the answer out loud, then check. Do not let a silent "I know this" count.')} <a href="#/l/${L.id}/read">${T('레슨 다시 보기', 'Reread the lesson')}</a></p>
        </div>
        <div class="flash">
          <span class="card-k">${T('질문', 'Question')} ${i + 1} / ${L.cards.length}</span>
          <p class="flash-q">${mdInline(card.q)}</p>
          ${shown ? `<div class="flash-a prose">${md(card.a)}</div>` : T('<button class="btn primary" data-act="show">답 보기 <kbd>Space</kbd></button>', '<button class="btn primary" data-act="show">Show answer <kbd>Space</kbd></button>')}
        </div>
        ${
          shown && !rated
            ? `<div class="ratings">
                <button class="btn" data-act="rate" data-q="again">${T('다시', 'Again')} <kbd>1</kbd><span>${T('기억나지 않았다', 'could not recall')}</span></button>
                <button class="btn" data-act="rate" data-q="hard">${T('애매', 'Partly')} <kbd>2</kbd><span>${T('일부만 맞았다', 'only partly right')}</span></button>
                <button class="btn" data-act="rate" data-q="good">${T('알았다', 'Knew it')} <kbd>3</kbd><span>${T('정확히 말했다', 'said it correctly')}</span></button>
              </div>`
            : ''
        }
        <div class="pane-foot">${rated ? `<span class="muted small">${T('다음 복습', 'Next review')}: <b>${fmtDate(rated.due)}</b></span><a class="btn primary" href="${nextReviewHref(id)}">${T('다음 복습', 'Next review')} <kbd>↵</kbd></a>` : ''}</div>
      </div>`;
  };
  const act = (name, q) => {
    if (name === 'show' && !shown) { shown = true; render(); }
    else if (name === 'rate' && shown && !rated) { rated = store.schedule(id, q); render(); }
  };
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (b) act(b.dataset.act, b.dataset.q);
  });
  const onKey = (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName || '')) return;
    if (e.key === ' ' && !shown) { e.preventDefault(); act('show'); }
    else if (shown && !rated && ['1', '2', '3'].includes(e.key)) act('rate', ['again', 'hard', 'good'][Number(e.key) - 1]);
    else if (rated && e.key === 'Enter') location.hash = nextReviewHref(id);
  };
  document.addEventListener('keydown', onKey);
  render();
  return { destroy() { document.removeEventListener('keydown', onKey); } };
}

// ── 날짜별 학습 플랜 ───────────────────────────────────────────
const trackIds = (id) => (TRACKS.find((x) => x.id === id)?.lessons || []).map((L) => L.id);
const GOALS = [
  {
    id: 'analyst', title: '데이터 분석가', en: 'Data analyst',
    blurb: 'SQL로 질문에 답하는 힘. 윈도우 함수와 분석 패턴이 중심이고, 성능과 모델링은 꼭 필요한 만큼만 봅니다.', blurbEn: 'Answering questions with SQL. Window functions and analysis patterns are the core; performance and modeling only as far as you need them.',
    path: () => [...trackIds('t0'), 'r01-relational-algebra', ...trackIds('t1'), 'p01-explain', 'p02-btree-index', 'r06-bplus-tree', 'p05-join-algorithms', 'r08-join-costs', 'e02-normalization', 'e03-star-schema'],
  },
  {
    id: 'engineer', title: '데이터 엔지니어', en: 'Data engineer',
    blurb: '모델링, 정제, 멱등 적재. 저장 구조와 조인 비용의 원리, 트랜잭션의 기본까지 갑니다.', blurbEn: 'Modeling, cleaning and idempotent loads. Goes as far as storage layout, join costs and the basics of transactions.',
    path: () => [...trackIds('t0'), 'r01-relational-algebra', 'a01-window-rank', 'a02-lag-lead', 'a04-dates-series', 'a09-dedup-latest', 'a10-metric-traps', ...trackIds('t2'), 'r02-pages-slotted', 'r03-row-vs-column', 'p01-explain', 'p02-btree-index', 'p03-composite-covering', 'r06-bplus-tree', 'p05-join-algorithms', 'r07-external-sort', 'r08-join-costs', 'p06-statistics', 'r10-optimizer', 'd01-transactions-acid', 'd02-isolation-levels', 'r11-serializability', 'r14-distributed'],
  },
  {
    id: 'dba', title: 'DBA', en: 'Database administrator',
    blurb: '성능, 트랜잭션, 복구, 운영. 원리 레슨을 대응하는 실습 바로 앞뒤에 끼워 넣습니다.', blurbEn: 'Performance, transactions, recovery and operations. Each internals lesson sits right next to the matching hands-on lesson.',
    path: () => [...trackIds('t0'), 'r01-relational-algebra', 'r02-pages-slotted', 'r04-buffer-pool', 'p01-explain', 'p02-btree-index', 'p03-composite-covering', 'p04-partial-expression', 'r05-hash-tables', 'r06-bplus-tree', 'p05-join-algorithms', 'r07-external-sort', 'r08-join-costs', 'r09-execution-models', 'p06-statistics', 'r10-optimizer', 'p07-tuning-rewrites', 'd01-transactions-acid', 'r11-serializability', 'd02-isolation-levels', 'r12-2pl-occ', 'd03-mvcc-vacuum', 'd04-locks-deadlocks', 'r13-wal-aries', 'd05-wal-recovery', 'd06-backup-replication', 'r14-distributed', 'd07-roles-security', 'd08-monitoring', 'e01-ddl-constraints', 'e11-partition-matview'],
  },
  {
    id: 'all', title: '전부', en: 'Everything',
    blurb: '모든 트랙과 원리 레슨. 이론을 대응하는 실습 옆에 배치한 순서로 처음부터 끝까지 갑니다.', blurbEn: 'Every track and every internals lesson, start to finish, with theory placed next to the matching practice.',
    path: () => {
      const ids = [...trackIds('t0'), 'r01-relational-algebra', ...trackIds('t1'), ...trackIds('t2'), 'r02-pages-slotted', 'r03-row-vs-column', 'r04-buffer-pool', 'r05-hash-tables', 'p01-explain', 'p02-btree-index', 'p03-composite-covering', 'r06-bplus-tree', 'p04-partial-expression', 'p05-join-algorithms', 'r07-external-sort', 'r08-join-costs', 'r09-execution-models', 'p06-statistics', 'r10-optimizer', 'p07-tuning-rewrites', 'd01-transactions-acid', 'r11-serializability', 'd02-isolation-levels', 'r12-2pl-occ', 'd03-mvcc-vacuum', 'd04-locks-deadlocks', 'r13-wal-aries', 'd05-wal-recovery', 'd06-backup-replication', 'r14-distributed', 'd07-roles-security', 'd08-monitoring'];
      return [...ids, ...LESSONS.map((L) => L.id).filter((id) => !ids.includes(id))]; // 빠진 레슨이 없도록
    },
  },
];
const WEEKDAYS = { 5: [1, 2, 3, 4, 5], 6: [1, 2, 3, 4, 5, 6], 7: [0, 1, 2, 3, 4, 5, 6] };
const DAY_KO = ['일', '월', '화', '수', '목', '금', '토'];
const DAY_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const dayName = (d) => T(DAY_KO[d.getDay()], DAY_EN[d.getDay()]);
const parseDay = (s) => new Date(s + 'T00:00');
const shortDay = (s) => { const d = parseDay(s); return `${d.getMonth() + 1}/${d.getDate()} (${dayName(d)})`; };

/** 플랜의 한 단위: 레슨 하나('l:…') 또는 쉬운 문제 묶음 하나('e:…') */
function planUnit(id) {
  if (id.startsWith('e:')) {
    const g = EASY_GROUPS.find((x) => x.id === id.slice(2));
    if (!g) return null;
    const left = g.problems.filter((p) => !store.solved(p.id));
    return { id, title: g.title, tag: T('쉬운 문제', 'Easy problems'), est: g.problems.length * 6, done: !left.length, href: '#/easy/' + (left[0] || g.problems[0]).id, progress: T(`${g.problems.length - left.length}/${g.problems.length}문제`, `${g.problems.length - left.length}/${g.problems.length} problems`) };
  }
  const L = LESSON.get(id.slice(2));
  if (!L) return null;
  return { id, title: L.title, tag: L.track.title, est: L.minutes * 2 + 20, done: store.lessonDone(L.id), href: '#/l/' + L.id, progress: T(`${store.stepsDone(L.id)}/5단계`, `${store.stepsDone(L.id)}/5 steps`) };
}

/** 목표에 맞는, 아직 끝내지 않은 단위들 */
function goalUnits(goalId, withEasy) {
  const g = GOALS.find((x) => x.id === goalId) || GOALS[0];
  const lessons = [...new Set(g.path())].filter((id) => LESSON.has(id)).map((id) => 'l:' + id);
  return [...(withEasy ? EASY_GROUPS.map((x) => 'e:' + x.id) : []), ...lessons].filter((id) => { const u = planUnit(id); return u && !u.done; });
}

/** 단위를 날짜에 배치합니다. 하루 시간에서 복습 몫(5~10분)을 떼고, 긴 레슨은 여러 날에 걸칩니다. */
function buildSchedule(plan) {
  const cap = Math.max(15, plan.minutes - (plan.minutes >= 60 ? 10 : 5));
  const days = plan.weekdays?.length ? plan.weekdays : WEEKDAYS[7];
  const d = parseDay(plan.start);
  const toStudyDay = () => { for (let i = 0; i < 8 && !days.includes(d.getDay()); i++) d.setDate(d.getDate() + 1); };
  const nextDay = () => { d.setDate(d.getDate() + 1); toStudyDay(); };
  toStudyDay();
  let left = cap;
  const out = [];
  for (const id of plan.units || []) {
    const u = planUnit(id);
    if (!u) continue;
    if (left < Math.min(15, cap)) { nextDay(); left = cap; }
    const start = today(d);
    let need = u.est;
    while (need > left) { need -= left; nextDay(); left = cap; }
    left -= need;
    out.push({ ...u, start, end: today(d) });
  }
  return out;
}

function planStatus(plan) {
  const sched = buildSchedule(plan);
  const now = today();
  const overdue = sched.filter((u) => !u.done && u.end < now);
  const todays = sched.filter((u) => !u.done && u.start <= now && u.end >= now);
  const upcoming = sched.filter((u) => !u.done && u.start > now);
  const doneNow = sched.filter((u) => u.done).length;
  const cap = Math.max(15, plan.minutes - (plan.minutes >= 60 ? 10 : 5));
  const behindDays = Math.ceil(overdue.reduce((s, u) => s + u.est, 0) / cap);
  const aheadUnits = sched.filter((u) => u.done && u.start > now).length;
  return {
    sched, overdue, todays, upcoming, behindDays, aheadUnits,
    done: (plan.doneBefore || 0) + doneNow,
    total: (plan.doneBefore || 0) + sched.length,
    finish: sched.length ? sched[sched.length - 1].end : null,
    now: [...overdue, ...todays],
  };
}

function mountPlan(root) {
  const current = () => store.data.plan;
  let editing = !current();
  const draft = { goal: current()?.goal || 'all', minutes: current()?.minutes || 90, perWeek: current()?.perWeek || 7, easy: current()?.easy ?? EASY.some((p) => !store.solved(p.id)) };
  const makePlan = (base = {}) => ({ goal: draft.goal, minutes: draft.minutes, perWeek: draft.perWeek, weekdays: WEEKDAYS[draft.perWeek], easy: draft.easy, start: today(), units: goalUnits(draft.goal, draft.easy), createdAt: today(), doneBefore: 0, ...base });

  function formHtml() {
    const preview = makePlan();
    const sched = buildSchedule(preview);
    const minutes = sched.reduce((s, u) => s + u.est, 0);
    const finish = sched.length ? sched[sched.length - 1].end : null;
    const weeks = finish ? Math.max(1, Math.ceil((parseDay(finish) - parseDay(preview.start)) / 86400000 / 7 + 0.01)) : 0;
    return `
      <section class="page-head">
        <h1>${T('학습 플랜', 'Study plan')}</h1>
        <p class="lede">${T('목표와 하루에 쓸 수 있는 시간을 정하면 <b>날짜별 계획</b>을 만듭니다. 계획은 지키라고 있는 것이 아니라 "오늘 무엇을 할지" 고민하는 시간을 없애려고 있는 것입니다. 밀리면 언제든 다시 짤 수 있습니다.', 'Pick a goal and the time you have each day, and this builds a <b>dated plan</b>. The plan is not there to be obeyed; it is there so you never spend time deciding what to do today. If you fall behind, you can rebuild it at any time.')}</p>
      </section>
      <section class="card">
        <h3>${T('1. 목표', '1. Goal')}</h3>
        <div class="goals">${GOALS.map((g) => {
          const n = goalUnits(g.id, false).length;
          return `<label class="goal-opt ${draft.goal === g.id ? 'on' : ''}"><input type="radio" name="goal" value="${g.id}" ${draft.goal === g.id ? 'checked' : ''}><b>${esc(T(g.title, g.en))}</b><small>${esc(T(g.en, g.title))}</small><span>${esc(T(g.blurb, g.blurbEn))}</span><em>${T(`남은 레슨 ${n}개`, `${pl(n, 'lesson')} left`)}</em></label>`;
        }).join('')}</div>
        <h3>${T('2. 속도', '2. Pace')}</h3>
        <div class="row plan-pace">
          <label class="inline">${T('하루', 'Per day')} <select name="minutes">${[30, 45, 60, 90, 120].map((m) => `<option value="${m}" ${draft.minutes === m ? 'selected' : ''}>${m}${T('분', ' min')}</option>`).join('')}</select></label>
          <label class="inline">${T('일주일에', 'Per week')} <select name="perWeek">${[[5, T('5일 (월~금)', '5 days (Mon–Fri)')], [6, T('6일 (월~토)', '6 days (Mon–Sat)')], [7, T('7일 (매일)', '7 days (every day)')]].map(([v, t]) => `<option value="${v}" ${draft.perWeek === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
          <label class="check"><input type="checkbox" name="easy" ${draft.easy ? 'checked' : ''}> ${T('쉬운 문제부터 시작', 'Start with the easy problems')}</label>
        </div>
        <div class="plan-preview">${
          sched.length
            ? T(`이 속도라면 <b>${sched.length}개</b> 단위(약 <b>${Math.round(minutes / 60)}시간</b>)를 <b>${weeks}주</b> 동안 공부해 <b>${esc(finish)} (${DAY_KO[parseDay(finish).getDay()]})</b>에 끝납니다. 하루 시간에서 복습 몫 ${draft.minutes >= 60 ? 10 : 5}분은 따로 떼어 두었습니다.`, `At this pace you study <b>${sched.length}</b> units (about <b>${Math.round(minutes / 60)} hours</b>) over <b>${weeks} weeks</b> and finish on <b>${esc(finish)} (${dayName(parseDay(finish))})</b>. ${draft.minutes >= 60 ? 10 : 5} minutes of each day are set aside for reviews.`)
            : T('이 목표의 레슨을 모두 마쳤습니다. 다른 목표를 골라 보세요.', 'You have finished every lesson for this goal. Pick another goal.')
        }</div>
        <div class="row">
          <button class="btn primary" data-act="plan-create" ${sched.length ? '' : 'disabled'}>${current() ? T('이 설정으로 다시 만들기', 'Rebuild with these settings') : T('플랜 만들기', 'Create plan')}</button>
          ${current() ? T('<button class="btn quiet" data-act="plan-cancel">취소</button>', '<button class="btn quiet" data-act="plan-cancel">Cancel</button>') : ''}
        </div>
      </section>`;
  }

  function viewHtml(plan) {
    const s = planStatus(plan);
    const now = today();
    const goal = GOALS.find((g) => g.id === plan.goal) || GOALS[0];
    const due = liveDue().length;
    const missing = goalUnits(plan.goal, false).filter((id) => !plan.units.includes(id)).length;
    const status = !s.sched.some((u) => !u.done)
      ? T('<span class="badge good">플랜 완료</span>', '<span class="badge good">Plan complete</span>')
      : s.overdue.length
        ? T(`<span class="badge bad">약 ${s.behindDays}일치 밀림</span>`, `<span class="badge bad">about ${s.behindDays} days behind</span>`)
        : s.aheadUnits
          ? T(`<span class="badge good">${s.aheadUnits}개 앞서감</span>`, `<span class="badge good">${s.aheadUnits} ahead</span>`)
          : T('<span class="badge good">계획대로</span>', '<span class="badge good">On track</span>');
    const unitRow = (u, mark) => `<a class="prow ${u.done ? 'done' : ''} ${mark}" href="${u.href}">
        <span class="prow-s">${u.done ? '✓' : mark === 'late' ? '!' : mark === 'now' ? '▶' : ''}</span>
        <span class="lrow-t">${esc(u.title)}<small>${esc(u.tag)} · ${T(`약 ${u.est}분`, `about ${u.est} min`)}${u.start !== u.end ? ` · ${T(`${shortDay(u.end)}까지`, `until ${shortDay(u.end)}`)}` : ''}</small></span>
        <span class="muted small">${u.done ? T('완료', 'done') : esc(u.progress)}</span>
      </a>`;
    // 주차별로 묶기 (시작일이 속한 주를 1주차로)
    const base = parseDay(plan.start);
    base.setDate(base.getDate() - ((base.getDay() + 6) % 7)); // 그 주의 월요일
    const weeks = new Map();
    for (const u of s.sched) {
      const w = Math.floor((parseDay(u.start) - base) / 86400000 / 7);
      if (!weeks.has(w)) weeks.set(w, []);
      weeks.get(w).push(u);
    }
    const weekHtml = [...weeks.entries()].map(([w, units]) => {
      const mon = new Date(base); mon.setDate(mon.getDate() + w * 7);
      const sun = new Date(mon); sun.setDate(sun.getDate() + 6);
      const allDone = units.every((u) => u.done);
      const isNow = today(mon) <= now && now <= today(sun);
      let lastDay = '';
      return `<details class="pweek" ${isNow || (!allDone && today(sun) < now) ? 'open' : ''}>
        <summary><b>${T(`${w + 1}주차`, `Week ${w + 1}`)}</b><span class="muted small">${mon.getMonth() + 1}/${mon.getDate()} ~ ${sun.getMonth() + 1}/${sun.getDate()}</span>${isNow ? T('<span class="badge en">이번 주</span>', '<span class="badge en">This week</span>') : ''}<span class="muted small pweek-n">${units.filter((u) => u.done).length} / ${units.length}</span></summary>
        <div class="lrows">${units.map((u) => {
          const head = u.start !== lastDay ? `<div class="pday ${u.start === now ? 'today' : ''}">${shortDay(u.start)}${u.start === now ? T(' · 오늘', ' · today') : ''}</div>` : '';
          lastDay = u.start;
          return head + unitRow(u, u.done ? '' : u.end < now ? 'late' : u.start <= now ? 'now' : '');
        }).join('')}</div>
      </details>`;
    }).join('');

    return `
      <section class="page-head">
        <h1>${T('학습 플랜', 'Study plan')}</h1>
        <p class="lede"><b>${esc(T(goal.title, goal.en))}</b> · ${T(`하루 ${plan.minutes}분 · 주 ${plan.perWeek}일 · ${esc(plan.start)}부터`, `${plan.minutes} min a day · ${plan.perWeek} days a week · from ${esc(plan.start)}`)}</p>
      </section>
      <section class="plan-top">
        <div class="card">
          <span class="card-k">${T('진행', 'Progress')}</span>
          <h3>${s.done} / ${s.total} ${T('완료', 'done')} ${status}</h3>
          <div class="bar"><span style="width:${s.total ? (100 * s.done) / s.total : 0}%"></span></div>
          <p class="muted">${s.finish ? T(`지금 속도로 예상 종료일: <b>${esc(s.finish)} (${DAY_KO[parseDay(s.finish).getDay()]})</b>`, `Expected finish at this pace: <b>${esc(s.finish)} (${dayName(parseDay(s.finish))})</b>`) : ''}</p>
          <div class="row">
            ${s.overdue.length || s.aheadUnits ? T('<button class="btn" data-act="plan-rebase">오늘부터 다시 짜기</button>', '<button class="btn" data-act="plan-rebase">Rebuild from today</button>') : ''}
            <button class="btn quiet" data-act="plan-edit">${T('설정 바꾸기', 'Change settings')}</button>
            <button class="btn quiet" data-act="plan-clear">${T('플랜 지우기', 'Delete plan')}</button>
          </div>
          ${missing ? T(`<p class="muted small">이 목표에 새 레슨 ${missing}개가 생겼습니다. "설정 바꾸기"에서 다시 만들면 플랜에 들어갑니다.</p>`, `<p class="muted small">${missing} new lessons were added to this goal. Rebuild the plan under "Change settings" to include them.</p>`) : ''}
        </div>
        <div class="card">
          <span class="card-k">${T('오늘 할 일', 'Today')}</span>
          <div class="lrows plan-now">
            <a class="prow ${due ? 'now' : 'done'}" href="#/review"><span class="prow-s">${due ? '▶' : '✓'}</span><span class="lrow-t">${T('복습', 'Review')}${due ? T(` ${due}개`, ` · ${due} due`) : ''}<small>${due ? T('새 레슨보다 먼저 합니다', 'Do this before a new lesson') : T('오늘 복습할 것이 없습니다', 'Nothing to review today')}</small></span><span class="muted small">${due ? T('약 ', 'about ') + Math.max(5, due * 3) + T('분', ' min') : ''}</span></a>
            ${s.now.length ? s.now.map((u) => unitRow(u, u.end < now ? 'late' : 'now')).join('') : s.upcoming.length ? `<div class="pday">${T('오늘 분량을 마쳤습니다. 여유가 있으면 미리:', 'Done for today. If you have time, get ahead:')}</div>${unitRow(s.upcoming[0], '')}` : T('<div class="pday">플랜의 모든 단위를 마쳤습니다.</div>', '<div class="pday">Every unit in the plan is done.</div>')}
          </div>
        </div>
      </section>
      <h2 class="schema-h">${T('주차별 계획', 'Week by week')}</h2>
      ${weekHtml || T('<p class="muted">남은 단위가 없습니다.</p>', '<p class="muted">No units left.</p>')}`;
  }

  const render = () => { root.innerHTML = current() && !editing ? viewHtml(current()) : formHtml(); };
  root.addEventListener('change', (e) => {
    const t = e.target;
    if (t.name === 'goal') draft.goal = t.value;
    else if (t.name === 'minutes') draft.minutes = Number(t.value);
    else if (t.name === 'perWeek') draft.perWeek = Number(t.value);
    else if (t.name === 'easy') draft.easy = t.checked;
    else return;
    render();
  });
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const act = b.dataset.act;
    if (act === 'plan-create') { store.setPlan(makePlan()); editing = false; toast(T('플랜을 만들었습니다. 홈의 "오늘 할 일"에도 반영됩니다.', 'Plan created. It also shows on the home screen.'), 'good'); }
    else if (act === 'plan-cancel') editing = false;
    else if (act === 'plan-edit') editing = true;
    else if (act === 'plan-rebase') {
      const p = current();
      const s = planStatus(p);
      store.setPlan({ ...p, start: today(), units: p.units.filter((id) => { const u = planUnit(id); return u && !u.done; }), doneBefore: s.done, rebasedAt: today() });
      toast(T('남은 분량을 오늘부터 다시 배치했습니다.', 'The remaining work now starts from today.'), 'good');
    } else if (act === 'plan-clear') {
      if (!confirm(T('학습 플랜을 지울까요?\n레슨 진도와 복습 일정은 그대로 남습니다.', 'Delete the study plan?\nLesson progress and the review schedule stay as they are.'))) return;
      store.setPlan(null);
      editing = true;
    } else return;
    render();
    renderNav('plan');
  });
  render();
  return {};
}

// ── 학습법 · 백업 ─────────────────────────────────────────────
function mountMethod(root) {
  root.innerHTML = `
    <section class="page-head">
      <h1>${T('학습법과 로드맵', 'Study method and roadmap')}</h1>
      <p class="lede">${T('데이터베이스를 가장 빨리, 가장 오래 남게 배우는 방법과 이 도구를 쓰는 순서입니다.', 'How to learn databases quickly and make it last, and the order in which to use this tool.')}</p>
    </section>
    <div class="narrow">
      <article class="prose">${md((LANG === 'en' && EN.guide) || GUIDE)}</article>
      <section class="card soft">
        <h3>${T('진도 저장과 백업', 'Saving and backing up progress')}</h3>
        <p class="muted">${window.__dojoApp ? T('진도는 이 Mac의 <code>~/Library/Application Support/SQL Dojo/progress.json</code> 파일에 저장됩니다.', 'Progress is saved on this Mac in <code>~/Library/Application Support/SQL Dojo/progress.json</code>.') : store.serverOk ? T('진도는 이 브라우저와 <code>sql-dojo/progress/progress.json</code> 파일에 함께 저장됩니다. 다른 브라우저로 열어도 이어집니다.', 'Progress is saved both in this browser and in the file <code>sql-dojo/progress/progress.json</code>, so it carries over to another browser.') : T('지금은 이 브라우저에만 저장됩니다. <code>시작.command</code>로 열면 파일에도 저장됩니다.', 'Right now progress is saved in this browser only. Open the tool with <code>시작.command</code> to save it to a file as well.')}</p>
        <div class="row">
          <button class="btn" data-act="export">${T('진도 백업 내려받기', 'Download a progress backup')}</button>
          <label class="btn">${T('백업 불러오기', 'Load a backup')}<input type="file" accept="application/json,.json" data-act="import" hidden></label>
          <button class="btn quiet danger" data-act="wipe">${T('진도 전체 초기화', 'Reset all progress')}</button>
        </div>
      </section>
    </div>`;
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    if (b.dataset.act === 'export') {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([store.exportJson()], { type: 'application/json' }));
      a.download = `sql-dojo-progress-${today()}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } else if (b.dataset.act === 'wipe') {
      if (confirm(T('모든 학습 진도·복습 일정·작성한 SQL 초안·메모를 지울까요?\n되돌릴 수 없습니다. 먼저 백업을 내려받는 것을 권합니다.', 'Delete all progress, the review schedule, your SQL drafts and your notes?\nThis cannot be undone. Download a backup first.')) && confirm(T('정말 전부 지웁니다. 계속할까요?', 'Everything will be deleted. Continue?'))) {
        store.resetAll();
        toast(T('진도를 초기화했습니다.', 'Progress has been reset.'));
        route();
      }
    }
  });
  root.addEventListener('change', async (e) => {
    if (e.target.dataset.act !== 'import' || !e.target.files[0]) return;
    try {
      const text = await e.target.files[0].text();
      if (!confirm(T('현재 진도를 이 백업 파일의 내용으로 바꿉니다. 계속할까요?', 'Your current progress will be replaced with this backup. Continue?'))) return;
      store.importJson(text);
      toast(T('백업을 불러왔습니다.', 'Backup loaded.'), 'good');
      renderNav('method');
    } catch (err) {
      toast(T('불러오지 못했습니다: ', 'Could not load it: ') + errText(err), 'bad');
    }
  });
  return {};
}

// ── 인쇄용 워크시트 ───────────────────────────────────────────
function mountSheet(root, parts) {
  const t = TRACKS.find((x) => x.id === parts[1]) || TRACKS[0];
  if (!t) return mountHome(root);
  root.innerHTML = `
    <section class="page-head noprint">
      <h1>${T('종이 워크시트', 'Paper worksheets')} — ${esc(t.title)}</h1>
      <p class="lede">${T('인쇄해서 화면 없이 푸세요. 다 푼 뒤 각 레슨의 "종이" 단계에서 확인 쿼리로 답을 맞춰 봅니다.', 'Print these and work away from the screen. Afterwards, check your answers with the check query in the "On paper" step of each lesson.')}</p>
      <div class="row"><button class="btn primary" data-act="print">${T('인쇄', 'Print')}</button>${TRACKS.map((x) => `<a class="btn quiet small" href="#/sheet/${x.id}">${esc(x.title)}</a>`).join('')}</div>
    </section>
    <div class="sheets">
      ${t.lessons
        .map(
          (L) => `<section class="sheet prose">
            <p class="sheet-title">${String(L.no).padStart(2, '0')} · ${esc(L.title)} — ${esc(L.en)}</p>
            ${md(L.paper.task)}
            <div class="lines">${'<i></i>'.repeat(7)}</div>
            <p class="sheet-en"><b>Explain in English:</b> ${esc(L.speak.q)}</p>
            <div class="lines short">${'<i></i>'.repeat(4)}</div>
          </section>`,
        )
        .join('')}
    </div>`;
  root.addEventListener('click', (e) => { if (e.target.closest('[data-act="print"]')) window.print(); });
  return {};
}

// ── 시작 ─────────────────────────────────────────────────────
engine.onStatus((s) => {
  const el = document.getElementById('engine');
  if (!el) return;
  el.className = 'engine ' + (s.phase === 'error' ? 'bad' : s.ready ? 'ok' : 'wait');
  const msg = T(s.message, s.messageEn || s.message);
  el.textContent = s.phase === 'error' ? msg : s.ready ? s.version : msg || T('준비 중…', 'Starting…');
});
window.addEventListener('hashchange', route);
document.getElementById('lang')?.addEventListener('click', () => setLang(LANG === 'ko' ? 'en' : 'ko'));
document.addEventListener('keydown', (e) => {
  // ⌥L : 한국어 ↔ 영어 (편집기 안에서도 동작)
  if (e.altKey && !e.metaKey && !e.ctrlKey && e.code === 'KeyL') { e.preventDefault(); setLang(LANG === 'ko' ? 'en' : 'ko'); }
});
await store.load();
applyLang(store.setting('lang') || 'ko');
route();
