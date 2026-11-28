// DBA 트랙의 터미널 실습 검증기.
// 레슨 파일(content/t4-dba.js)에 적힌 terminal 단계를 그대로 꺼내, 진짜 PostgreSQL 컨테이너에서 실행한다.
//   node tools/verify-terminal.mjs            터미널 단계가 있는 모든 레슨
//   node tools/verify-terminal.mjs d04        한 레슨만 (id 앞부분)
//   node tools/verify-terminal.mjs d04 -v     전체 출력 보기
// 준비물: Docker 가 실행 중이고, pg-dojo 라는 컨테이너가 없어야 한다(있으면 건드리지 않고 멈춘다).
// 세션 A/B 는 `docker exec -i pg-dojo psql` 프로세스 두 개로 흉내 낸다(사람이 터미널 창 두 개를 쓰는 것과 같다).
import { spawn, spawnSync } from 'node:child_process';

const args = process.argv.slice(2);
const verbose = args.includes('-v');
const only = args.find((a) => !a.startsWith('-'));

const mod = await import(new URL('../content/t4-dba.js', import.meta.url).href);
const track = mod.default || Object.values(mod).find((v) => v && v.lessons);
const lessons = track.lessons.filter((l) => l.follow.steps.some((s) => s.terminal) && (!only || l.id.startsWith(only)));
if (!lessons.length) { console.error('터미널 단계가 있는 레슨을 찾지 못했습니다: ' + (only || '')); process.exit(2); }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const quiet = (cmd) => spawnSync('sh', ['-c', cmd + ' 2>&1'], { encoding: 'utf8' });
const indent = (s) => s.replace(/\s+$/, '').split('\n').map((l) => '    ' + l).join('\n');

if (quiet('docker info').status !== 0) { console.error('Docker 가 실행 중이 아닙니다. Docker Desktop 을 켠 뒤 다시 실행하세요.'); process.exit(2); }
if (quiet('docker ps -aq --filter name=^pg-dojo$').stdout.trim()) { console.error('pg-dojo 컨테이너가 이미 있습니다. 직접 확인하고 지운 뒤 다시 실행하세요.'); process.exit(2); }

let log = '';
const say = (s) => { log += s + '\n'; if (verbose) console.log(s); };

function sh(cmd) {
  const r = quiet(cmd);
  say(`  $ ${cmd}`);
  if (r.stdout.trim()) say(indent(r.stdout));
  say(`    (exit ${r.status})`);
  return r;
}

class Psql {
  constructor() {
    this.buf = ''; this.n = 0; this.pending = null; this.closed = false;
    this.p = spawn('docker', ['exec', '-i', 'pg-dojo', 'sh', '-c', 'psql -U postgres -a 2>&1']);
    this.p.stdout.on('data', (d) => { this.buf += d; });
    this.p.on('close', () => { this.closed = true; });
    this.p.stdin.on('error', () => {}); // 컨테이너가 먼저 사라진 경우
  }
  send(sql, wait) {
    const mark = `__M${++this.n}__`;
    this.pending = { mark, start: this.buf.length };
    this.p.stdin.write(sql + `\n\\echo ${mark}\n`);
    return this.drain(wait);
  }
  /** 보낸 문장이 끝나기를 기다린다. 시간 안에 끝나지 않으면 blocked: true (락 대기) */
  async drain(wait = 3000) {
    if (!this.pending) return { out: '', blocked: false };
    const { mark, start } = this.pending;
    const re = new RegExp('^' + mark + '$', 'm');
    const strip = (s) => s.split('\n').filter((l) => !l.startsWith('\\echo __M')).join('\n');
    const t0 = Date.now();
    for (;;) {
      const chunk = this.buf.slice(start);
      const m = re.exec(chunk);
      if (m) { this.pending = null; return { out: strip(chunk.slice(0, m.index)), blocked: false }; }
      if (this.closed) { this.pending = null; return { out: chunk + '\n[psql 종료]', blocked: false, dead: true }; }
      if (Date.now() - t0 > wait) return { out: strip(chunk), blocked: true };
      await sleep(50);
    }
  }
  end() { if (!this.closed) { try { this.p.stdin.end('\\q\n'); } catch { /* 이미 닫힘 */ } } }
}

// 단계 SQL에는 없지만 본문·노트가 말하는 것까지 확인한다: '<레슨 id>#<단계 번호>' 뒤에 실행
const EXTRAS = {
  'd02-isolation-levels#7': [
    ['A', '\\errverbose'],
    ['A', 'UPDATE acct SET balance = 100 WHERE id = 1;\nBEGIN;\nSELECT balance FROM acct WHERE id = 1;'],
    ['B', 'UPDATE acct SET balance = 50 WHERE id = 1;'],
    ['A', "SELECT balance FROM acct WHERE id = 1;\nUPDATE acct SET balance = balance + 10 WHERE id = 1;\nSELECT 'rc-result=' || balance FROM acct WHERE id = 1;\nCOMMIT;"],
  ],
  'd02-isolation-levels#13': [['A', "\\errverbose\nSELECT 'on-call=' || count(*) FROM doctors WHERE on_call;"]],
  'd04-locks-deadlocks#7': [['B', '\\errverbose']],
  'd04-locks-deadlocks#9': [['B', '\\errverbose']],
  'd04-locks-deadlocks#10': [['B', "ALTER TABLE acct ADD COLUMN note text;\nSELECT 'note-column=' || count(*) FROM information_schema.columns WHERE table_name = 'acct' AND column_name = 'note';"]],
};

// 레슨이 약속한 결과가 실제 출력에 있는지 (정규식, 설명)
const EXPECT = {
  'd02-isolation-levels': [
    [/ERROR: {2}40001: could not serialize access due to concurrent update/, 'REPEATABLE READ 에서 낡은 스냅숏으로 쓰면 40001'],
    [/rc-result=60/, '노트의 READ COMMITTED 변형: 50을 보고 60으로 성공'],
    [/alice \| f\s*\n\s*bob {3}\| f/, 'REPEATABLE READ 에서 write skew 가 일어남(둘 다 false)'],
    [/ERROR: {2}40001: could not serialize access due to read\/write dependencies among transactions/, 'SERIALIZABLE 은 한쪽을 40001 로 실패시킴'],
    [/on-call=1/, 'SERIALIZABLE 뒤에는 당직자가 1명 남음'],
  ],
  'd04-locks-deadlocks': [
    [/#6 \[A\][^\n]*\n {2}\[A\] {2}⏸/, 'A의 두 번째 UPDATE 가 멈춤'],
    [/\{\d+\}\s+\| Lock/, 'pg_blocking_pids 가 막힌 세션을 보여 줌'],
    [/ERROR: {2}40P01: deadlock detected/, '데드락이 감지됨(40P01)'],
    [/\[A\] \(풀려남\)[\s\S]*?UPDATE 1/, '데드락 뒤 A의 UPDATE 가 풀려남'],
    [/ERROR: {2}55P03: canceling statement due to lock timeout/, 'lock_timeout 으로 ALTER TABLE 이 포기(55P03)'],
    [/note-column=1/, 'A가 닫은 뒤 ALTER TABLE 이 성공'],
  ],
  'd05-wal-recovery': [
    [/database system was not properly shut down; automatic recovery in progress/, '로그에 자동 복구 시작'],
    [/redo starts at[\s\S]*redo done at[\s\S]*database system is ready to accept connections/, '로그에 redo 시작 → 끝 → 접속 가능'],
    [/SELECT \* FROM crash_test"\n\s+id \n\s+-+\n\s+1\n\s+\(1 row\)/, '복구 뒤 커밋된 1만 남음'],
  ],
  'd06-backup-replication': [
    [/TABLE public items postgres[\s\S]*TABLE DATA public items postgres[\s\S]*CONSTRAINT public items items_pkey postgres/, '덤프 목차에 정의·데이터·제약'],
    [/3 \| lamp\s*\n\s*\(3 rows\)/, 'DROP 뒤 pg_restore 로 3행 복원'],
    [/backup_manifest[\s\S]*base\.tar\.gz[\s\S]*pg_wal\.tar\.gz/, 'pg_basebackup 결과물 세 가지'],
  ],
};

async function runLesson(lesson) {
  log = '';
  const sessions = {};
  const steps = lesson.follow.steps.map((s, i) => ({ no: i + 1, ...s })).filter((s) => s.terminal);
  const volumesBefore = quiet('docker volume ls -q | wc -l').stdout.trim();

  async function inSession(key, sql, wait = 3000) {
    const s = (sessions[key] ||= new Psql());
    if (s.pending) { const d = await s.drain(8000); say(`  [${key}] (앞서 멈춰 있던 문장)`); say(indent(d.out)); }
    const r = await s.send(sql, wait);
    say(`  [${key}]${r.blocked ? '  ⏸ 멈춤(프롬프트가 돌아오지 않음)' : ''}${r.dead ? '  ✖ 세션 끊김' : ''}`);
    say(indent(r.out));
    for (const [k, o] of Object.entries(sessions)) {
      if (k === key || !o.pending) continue;
      const d = await o.drain(2500);
      if (!d.blocked) { say(`  [${k}] (풀려남)`); say(indent(d.out)); }
    }
  }

  for (const step of steps) {
    say(`\n=== #${step.no} [${step.terminal}] ${step.say.replace(/\s+/g, ' ').slice(0, 100)}`);
    if (step.terminal === 'shell') {
      for (const line of step.sql.split('\n').map((l) => l.trim()).filter(Boolean)) {
        if (/^docker exec -it pg-dojo psql -U postgres$/.test(line)) { say(`  $ ${line}    (세션은 처음 쓰일 때 연다)`); continue; }
        const r = sh(line);
        if (line.startsWith('docker run')) {
          if (r.status !== 0) return { fails: ['docker run 실패'], steps: steps.length };
          await sleep(5000); // 레슨 지시: "5초쯤 기다린 뒤"
        }
        if (line.startsWith('docker logs')) { await sleep(3000); say('    -- 3초 뒤 다시 --'); sh(line); }
      }
    } else {
      await inSession(step.terminal, step.sql, /lock_timeout/.test(step.sql) ? 6000 : 3000);
    }
    for (const [k, sql] of EXTRAS[`${lesson.id}#${step.no}`] || []) { say('  -- 추가 확인 --'); await inSession(k, sql, 4000); }
  }
  for (const s of Object.values(sessions)) s.end();
  await sleep(300);

  const fails = [];
  for (const [re, what] of EXPECT[lesson.id] || []) if (!re.test(log)) fails.push(what);
  if (!EXPECT[lesson.id]) fails.push('이 레슨의 기대 결과(EXPECT)가 정의되지 않았습니다');
  if (quiet('docker ps -aq --filter name=^pg-dojo$').stdout.trim()) fails.push('레슨이 끝났는데 pg-dojo 컨테이너가 남아 있음');
  if (quiet('docker volume ls -q | wc -l').stdout.trim() !== volumesBefore) fails.push('레슨이 끝났는데 데이터 볼륨이 남아 있음');
  return { fails, steps: steps.length };
}

let bad = 0; let total = 0;
for (const lesson of lessons) {
  const { fails, steps } = await runLesson(lesson);
  total += steps;
  if (fails.length) {
    bad++;
    console.log(`  ✗ ${lesson.id}  (터미널 ${steps}단계)`);
    for (const f of fails) console.log('      - 확인 실패: ' + f);
    if (!verbose) console.log(log);
    quiet('docker rm -fv pg-dojo'); // 다음 레슨을 위해 이 검증기가 만든 컨테이너만 정리
  } else {
    console.log(`  ✓ ${lesson.id}  (터미널 ${steps}단계, 확인 ${EXPECT[lesson.id].length}개)`);
  }
}
console.log(`\n레슨 ${lessons.length} · 터미널 단계 ${total} · 실패 ${bad}`);
process.exit(bad ? 1 : 0);
