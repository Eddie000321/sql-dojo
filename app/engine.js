// 화면 쪽 엔진 클라이언트: 워커에 요청을 보내고, 시간 초과·초기화를 관리합니다.
import { lang, tErr } from './i18n.js';

const TIMEOUT_MS = 25000;

class Engine {
  constructor() {
    this.listeners = new Set();
    this.status = { phase: 'boot', ready: false, version: null, txn: 'idle', dirty: false, message: '' };
    this.pending = new Map();
    this.seq = 0;
    this.start();
  }

  start({ retry = false } = {}) {
    this.gen = (this.gen || 0) + 1; // DB가 새로 만들어질 때마다 증가
    this.worker = new Worker(new URL('./engine-worker.js', import.meta.url), { type: 'module' });
    if (!retry) {
      this.bootTries = 0;
      this.readyPromise = new Promise((resolve, reject) => {
        this.resolveReady = resolve;
        this.rejectReady = reject;
      });
      this.readyPromise.catch(() => {});
    }
    this.set({ phase: 'boot', ready: false, txn: 'idle', dirty: false, message: 'PostgreSQL을 시작하는 중…', messageEn: 'Starting PostgreSQL…' });
    const worker = this.worker;
    worker.onmessage = (e) => { if (worker === this.worker) this.onMessage(e.data); };
    worker.onerror = (e) => { if (worker === this.worker) this.bootFailed(e.message || '엔진 파일을 불러오지 못했습니다'); };
    this.armBootTimer();
  }

  /** 파일을 받다가 연결이 끊기면 워커가 아무 신호 없이 멈출 수 있습니다. 진행 신호가 30초 동안 없을 때만 실패로 봅니다
   *  (가려진 탭에서는 정상적인 시작도 느려지므로, 전체 시간이 아니라 "신호가 끊긴 시간"을 잽니다). */
  armBootTimer() {
    clearTimeout(this.bootTimer);
    const worker = this.worker;
    this.bootTimer = setTimeout(() => { if (worker === this.worker && !this.status.ready) this.bootFailed('시작 신호가 30초 동안 없습니다'); }, 30000);
  }

  /** 시작 실패: 두 번까지 조용히 다시 시도하고, 기다리던 요청은 새 워커에 다시 보냅니다. */
  bootFailed(message) {
    if (this.status.ready) return void console.warn('엔진 워커 오류:', message);
    clearTimeout(this.bootTimer);
    try { this.worker.terminate(); } catch { /* 이미 끝남 */ }
    if (this.bootTries < 2) {
      this.bootTries++;
      console.warn(`엔진 시작 실패(${this.bootTries}번째), 다시 시도합니다:`, message);
      this.set({ phase: 'boot', ready: false, message: 'PostgreSQL을 다시 시작하는 중…', messageEn: 'Restarting PostgreSQL…' });
      const gen = this.gen;
      setTimeout(() => {
        if (gen !== this.gen) return; // 그 사이에 다른 경로로 이미 다시 시작됨
        this.start({ retry: true });
        for (const [id, p] of this.pending) this.worker.postMessage({ id, op: p.op, args: p.args, lang: lang.code });
      }, 500);
      return;
    }
    this.set({ phase: 'error', ready: false, message: '엔진을 시작하지 못했습니다: ' + message + ' — 새로 고침해 보세요.', messageEn: 'Could not start the engine: ' + message + ' — try reloading.' });
    this.rejectReady(new Error(message));
    for (const p of this.pending.values()) { clearTimeout(p.timer); p.reject(tErr('엔진을 시작하지 못했습니다. 새로 고침해 보세요.', 'Could not start the engine. Try reloading.')); }
    this.pending.clear();
  }

  onMessage(m) {
    if (m.type === 'status') {
      this.armBootTimer();
      this.set({ phase: m.phase, message: m.phase === 'seed' ? `실습 데이터를 만드는 중… ${m.done}/${m.total}` : 'PostgreSQL을 시작하는 중…', messageEn: m.phase === 'seed' ? `Building the practice data… ${m.done}/${m.total}` : 'Starting PostgreSQL…' });
      return;
    }
    if (m.type === 'ready') {
      clearTimeout(this.bootTimer);
      this.set({ phase: 'ready', ready: true, version: m.version, bootMs: m.ms, initMs: m.initMs, message: '', messageEn: '' });
      this.resolveReady();
      return;
    }
    if (m.type === 'fatal') return void this.bootFailed(m.message);
    const p = this.pending.get(m.id);
    if (!p) return;
    this.pending.delete(m.id);
    clearTimeout(p.timer);
    this.set({ txn: m.txn, dirty: m.dirty });
    if (m.ok) p.resolve(m.result);
    else p.reject(new Error(m.error));
  }

  set(patch) {
    Object.assign(this.status, patch);
    for (const fn of this.listeners) fn(this.status);
  }

  onStatus(fn) {
    this.listeners.add(fn);
    fn(this.status);
    return () => this.listeners.delete(fn);
  }

  call(op, args) {
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        this.restart('쿼리가 너무 오래 걸려 중단했습니다. 실습 DB를 처음 상태로 다시 만들었습니다.');
        const err = tErr('쿼리가 25초를 넘겨 중단했습니다. 조인 조건이 빠져 행이 폭발하지 않았는지 확인하세요. (실습 DB는 처음 상태로 복구됩니다)', 'The query ran for more than 25 seconds and was stopped. Check that a missing join condition did not blow up the row count. (The practice database is being restored.)');
        err.timeout = true;
        reject(err);
      }, this.status.ready ? TIMEOUT_MS : TIMEOUT_MS + 20000); // 엔진이 아직 켜지는 중이면 그 시간만큼 더 기다립니다
      this.pending.set(id, { resolve, reject, timer, op, args });
      this.worker.postMessage({ id, op, args, lang: lang.code });
    });
  }

  /** 워커를 버리고 새로 만듭니다 = 실습 DB 완전 초기화 */
  restart(reason) {
    for (const p of this.pending.values()) {
      clearTimeout(p.timer);
      p.reject(tErr('실습 DB를 초기화하는 중입니다. 다시 실행하세요.', 'The practice database is being reset. Run it again.'));
    }
    this.pending.clear();
    this.worker.terminate();
    this.lastResetReason = reason || null;
    this.start();
    return this.readyPromise;
  }

  /** 채점·샌드박스 실행 전: 자유 실행으로 데이터가 바뀌었으면 깨끗한 DB로 되돌립니다. */
  async ensureClean() {
    if (!this.status.dirty) return false;
    await this.restart('자유 실행으로 바뀐 데이터를 되돌리기 위해 실습 DB를 초기화했습니다.');
    return true;
  }

  run(sql, opts = {}) { return this.call('run', { sql, ...opts }); }
  async sandbox(problem, sql) { const reset = await this.ensureClean(); const r = await this.call('sandbox', { problem: lean(problem), sql }); r.didReset = reset; return r; }
  async grade(problem, sql) { const reset = await this.ensureClean(); const r = await this.call('grade', { problem: lean(problem), sql }); r.didReset = reset; return r; }
  async expected(problem) { await this.ensureClean(); return this.call('expected', { problem: lean(problem) }); }
  schema() { return this.call('schema'); }
}

// 워커로는 채점에 필요한 필드만 보냅니다.
const lean = (p) => ({ setup: p.setup || '', check: p.check || '', solution: p.solution, ordered: !!p.ordered, expect: p.expect || null });

export const engine = new Engine();
