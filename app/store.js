// 학습 진도 저장소. 브라우저 localStorage에 즉시 저장하고,
// 로컬 서버(server.py)가 있으면 progress/progress.json 파일에도 동기화합니다.
import { tErr } from './i18n.js';

const KEY = 'sql-dojo-progress-v1';
const INTERVALS = [1, 3, 7, 16, 35, 75, 150];

export const today = (d = new Date()) => d.toLocaleDateString('sv');
export const addDays = (n, from = new Date()) => {
  const d = new Date(from);
  d.setDate(d.getDate() + n);
  return today(d);
};

const blank = () => ({
  version: 1,
  updatedAt: null,
  lessons: {},   // lessonId → { steps: {read, follow, do, paper, speak: 'YYYY-MM-DD'}, follow: [bool], completedAt }
  problems: {},  // problemId → { solvedAt, attempts, hints, sawSolution, lastSql }
  reviews: {},   // 'p:<problemId>' | 's:<lessonId>' | 'c:<lessonId>:<카드 번호>' → { due, level, reps, lapses, last }
  plan: null,    // 날짜별 학습 플랜: { goal, minutes, perWeek, weekdays, easy, start, units: [단위 id], doneBefore }
  drafts: {},    // 편집기 초안
  notes: {},     // 내 말로 요약 · 영어 작문
  log: {},       // 날짜 → { solved, spoke, steps }
  settings: { ttsRate: 0.9 },
});

export const STEP_KEYS = ['read', 'follow', 'do', 'paper', 'speak'];

const withDefaults = (saved) => ({ ...blank(), ...saved, settings: { ...blank().settings, ...(saved.settings || {}) } });
const savedAt = (data) => String(data?.updatedAt || '');

class Store {
  constructor() {
    this.data = blank();
    this.listeners = new Set();
    this.serverOk = false;
    this.pushTimer = null;
  }

  async load() {
    const local = this.readLocal();
    const remote = await this.readServer();
    const pick = [local, remote].filter((x) => x && x.version === 1).sort((a, b) => savedAt(b).localeCompare(savedAt(a)))[0];
    if (pick) this.data = withDefaults(pick);
    if (pick && pick === local && this.serverOk) this.push();
    // 다른 브라우저나 Mac 앱에서 공부하다가 이 탭으로 돌아왔을 때
    for (const type of ['focus', 'visibilitychange']) globalThis.addEventListener?.(type, () => this.refresh());
  }

  readLocal() {
    try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; }
  }

  async readServer() {
    try {
      const r = await fetch('api/progress', { cache: 'no-store' });
      if (r.ok) { const saved = await r.json(); this.serverOk = true; return saved; }
      if (r.status === 404 && r.headers.get('x-dojo') === '1') this.serverOk = true;
    } catch { /* 정적 서버로 열었을 때는 localStorage만 사용 */ }
    return null;
  }

  /** 이 탭이 마지막으로 본 것보다 나중에 저장된 진도라면 받아들입니다. */
  adopt(saved) {
    if (saved?.version === 1 && savedAt(saved) > savedAt(this.data)) this.data = withDefaults(saved);
  }

  /** 진도를 바꾸는 메서드는 고치기 전에 이것부터 부릅니다.
   *  그래야 오래 열어 둔 탭이 다른 탭에서 저장한 새 진도를 덮어쓰지 않습니다. */
  sync() { this.adopt(this.readLocal()); }

  async refresh() {
    this.sync();
    if (this.serverOk) this.adopt(await this.readServer());
  }

  save() {
    this.data.updatedAt = new Date().toISOString();
    try { localStorage.setItem(KEY, JSON.stringify(this.data)); } catch { /* 저장 공간 부족 등 */ }
    clearTimeout(this.pushTimer);
    this.pushTimer = setTimeout(() => this.push(), 800);
    for (const fn of this.listeners) fn();
  }

  async push() {
    if (!this.serverOk) return;
    try {
      await fetch('api/progress', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(this.data) });
    } catch { /* 다음 저장 때 다시 시도 */ }
  }

  onChange(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }

  // ── 레슨 단계 ─────────────────────────────────────────────
  lesson(id) { return (this.data.lessons[id] ||= { steps: {}, follow: [] }); }
  stepDone(id, step) { return !!this.data.lessons[id]?.steps?.[step]; }
  stepsDone(id) { return STEP_KEYS.filter((s) => this.stepDone(id, s)).length; }
  lessonDone(id) { return this.stepsDone(id) === STEP_KEYS.length; }
  markStep(id, step) {
    this.sync();
    const L = this.lesson(id);
    if (L.steps[step]) return false;
    L.steps[step] = today();
    if (this.stepsDone(id) === STEP_KEYS.length) L.completedAt = today();
    this.bump('steps');
    this.save();
    return true;
  }
  setFollow(id, index, state) {
    this.sync();
    const L = this.lesson(id);
    L.follow[index] = state;
    this.save();
  }

  // ── 문제 ─────────────────────────────────────────────────
  problem(id) { return (this.data.problems[id] ||= { attempts: 0, hints: 0, sawSolution: false }); }
  solved(id) { return !!this.data.problems[id]?.solvedAt; }
  recordAttempt(id, { pass, sql }) {
    this.sync();
    const p = this.problem(id);
    p.attempts++;
    p.lastSql = sql;
    if (pass && !p.solvedAt) { p.solvedAt = today(); this.bump('solved'); }
    this.save();
    return p;
  }
  useHint(id, n) { this.sync(); const p = this.problem(id); p.hints = Math.max(p.hints || 0, n); this.save(); }
  sawSolution(id) { this.sync(); const p = this.problem(id); p.sawSolution = true; this.save(); }

  // ── 간격 반복 복습 ─────────────────────────────────────────
  /** quality: 'again'(틀림/막힘) | 'hard'(힌트·더듬음) | 'good'(혼자 성공) */
  schedule(itemId, quality) {
    this.sync();
    const r = (this.data.reviews[itemId] ||= { level: -1, reps: 0, lapses: 0 });
    if (quality === 'again') { r.level = 0; r.lapses++; }
    else if (quality === 'hard') r.level = Math.max(0, r.level);
    else r.level = Math.min(INTERVALS.length - 1, r.level + 1);
    r.reps++;
    r.last = today();
    r.due = addDays(INTERVALS[r.level]);
    this.save();
    return r;
  }
  /** 새 항목(개념 카드)을 복습 큐에 처음 넣습니다. 이미 있으면 그대로 둡니다. */
  introduce(itemId, inDays = 1) {
    this.sync();
    if (this.data.reviews[itemId]) return false;
    this.data.reviews[itemId] = { level: 0, reps: 0, lapses: 0, due: addDays(inDays) };
    this.save();
    return true;
  }
  dueItems(on = today()) {
    return Object.entries(this.data.reviews)
      .filter(([, r]) => r.due && r.due <= on)
      .sort((a, b) => a[1].due.localeCompare(b[1].due))
      .map(([id, r]) => ({ id, ...r }));
  }
  review(itemId) { return this.data.reviews[itemId] || null; }

  // ── 초안 · 노트 · 설정 ──────────────────────────────────────
  draft(key) { return this.data.drafts[key] ?? null; }
  setDraft(key, sql) {
    if (!key) return;
    this.sync();
    if (sql && sql.trim()) this.data.drafts[key] = sql; else delete this.data.drafts[key];
    this.save();
  }
  note(key) { return this.data.notes[key] ?? ''; }
  setNote(key, text) {
    this.sync();
    if (text && text.trim()) this.data.notes[key] = text; else delete this.data.notes[key];
    this.save();
  }
  setPlan(plan) { this.sync(); this.data.plan = plan; this.save(); }
  setting(k) { return this.data.settings[k]; }
  setSetting(k, v) { this.sync(); this.data.settings[k] = v; this.save(); }

  // ── 활동 기록 · 연속 학습일 ──────────────────────────────────
  bump(kind) {
    const d = (this.data.log[today()] ||= {});
    d[kind] = (d[kind] || 0) + 1;
  }
  logSpoke() { this.sync(); this.bump('spoke'); this.save(); }
  streak() {
    let n = 0;
    const d = new Date();
    if (!this.data.log[today(d)]) d.setDate(d.getDate() - 1);
    while (this.data.log[today(d)]) { n++; d.setDate(d.getDate() - 1); }
    return n;
  }

  // ── 백업 ─────────────────────────────────────────────────
  exportJson() { return JSON.stringify(this.data, null, 2); }
  importJson(text) {
    const obj = JSON.parse(text);
    if (!obj || obj.version !== 1 || typeof obj.lessons !== 'object') throw tErr('SQL Dojo 진도 백업 파일이 아닙니다.', 'This is not a SQL Dojo progress backup file.');
    this.data = withDefaults(obj);
    this.save();
  }
  resetAll() { this.data = blank(); this.save(); }
}

export const store = new Store();
