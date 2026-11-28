// 트랙 4 — DBA: 트랜잭션과 운영. 본문 표기는 t0-foundations.js와 같습니다.
// terminal: 'shell' | 'A' | 'B' 가 붙은 단계는 브라우저 엔진이 아니라 사용자의 터미널에서 실행합니다
// (두 세션이 필요하거나 pg_dump 같은 OS 도구가 필요한 실습).

const DOCKER_UP = `docker run --name pg-dojo -e POSTGRES_PASSWORD=dojo -p 54329:5432 -d postgres:18
docker exec -it pg-dojo psql -U postgres`;
const DOCKER_DOWN = `docker rm -fv pg-dojo`;
const DOCKER_DOWN_NOTE = '-v 는 컨테이너가 쓰던 데이터 볼륨(약 40MB)까지 함께 지웁니다. 빼고 실행하면 실습할 때마다 주인 없는 볼륨이 하나씩 쌓입니다.';
const PAGER_TIP = ' 결과 맨 아래에 (END)가 보이면 결과가 길어 pager가 뜬 것입니다. q를 누르면 프롬프트로 돌아옵니다.';

// d05의 복구 시뮬레이션 문제들이 함께 쓰는 장난감 WAL
const WAL_SETUP = `CREATE TABLE wal_log (lsn int PRIMARY KEY, xid int, op text NOT NULL, page text, new_val int);
INSERT INTO wal_log VALUES
  (10, 501, 'BEGIN', NULL, NULL),
  (20, 501, 'UPDATE', 'A', 11),
  (25, 501, 'UPDATE', 'D', 7),
  (30, 502, 'BEGIN', NULL, NULL),
  (40, 502, 'UPDATE', 'B', 22),
  (50, 501, 'COMMIT', NULL, NULL),
  (60, NULL, 'CHECKPOINT', NULL, NULL),
  (70, 503, 'BEGIN', NULL, NULL),
  (80, 503, 'UPDATE', 'A', 33),
  (90, 502, 'UPDATE', 'C', 44),
  (100, 503, 'COMMIT', NULL, NULL),
  (110, 504, 'BEGIN', NULL, NULL),
  (120, 504, 'UPDATE', 'B', 55),
  (130, 504, 'UPDATE', 'D', 99);`;

export default {
  id: 't4',
  title: 'DBA — 트랜잭션과 운영',
  en: 'DBA: Transactions & Operations',
  blurb: '트랜잭션, 격리 수준, MVCC, 락, WAL, 백업·복제, 권한, 모니터링. 데이터베이스를 "틀리지 않고 죽지 않게" 운영하는 지식입니다.',
  goal: '졸업 기준: ① lost update와 데드락의 두 세션 타임라인을 종이에 그리고 해결책을 말한다. ② UPDATE 한 번 뒤의 xmin / xmax / ctid 변화를 그리고 VACUUM이 왜 필요한지 영어로 2분 설명한다. ③ "DB가 느려요"를 받았을 때 볼 뷰 6개를 문서 없이 순서대로 쓴다. ④ 읽기 전용 역할을 GRANT로 만들고, pg_dump로 뜬 백업을 터미널에서 실제로 복원해 본다.',
  lessons: [
    // ─────────────────────────────────────────────────────────────────────
    {
      id: 'd01-transactions-acid',
      title: '트랜잭션과 ACID',
      en: 'Transactions and ACID',
      minutes: 35,
      cmu: 'L17 Concurrency Control Theory',
      read: `
### 트랜잭션 = "전부 아니면 전무"인 작업 묶음
계좌 이체는 UPDATE 두 번입니다. 출금만 되고 입금 전에 서버가 죽으면 돈이 사라집니다. **트랜잭션(transaction)** 은 여러 문장을 하나의 논리적 작업으로 묶어, 전부 반영되거나([[COMMIT]]) 전부 없던 일이 되게([[ROLLBACK]]) 합니다.

~~~sql
BEGIN;
UPDATE accounts SET balance = balance - 300 WHERE account_id = 1;
UPDATE accounts SET balance = balance + 300 WHERE account_id = 2;
COMMIT;   -- 여기서 둘 다 확정. 그 전에 실패하면 둘 다 없던 일.
~~~

### ACID — 한 글자씩
| 글자 | 한 줄 정의 | 깨지면 생기는 일 | 무엇이 지켜 주나 |
|---|---|---|---|
| **A**tomicity 원자성 | 전부 아니면 전무 | 출금만 되고 입금은 안 됨 | 롤백, WAL |
| **C**onsistency 일관성 | 커밋된 데이터는 규칙을 어기지 않는다 | 잔액이 음수인 계좌가 남음 | 제약조건(CHECK, FK, UNIQUE) + 애플리케이션 |
| **I**solation 격리성 | 동시에 실행돼도 서로의 중간 상태를 보지 않는다 | 이체 도중의 잔액 합계를 다른 세션이 읽음 | MVCC, 락 |
| **D**urability 지속성 | 커밋된 것은 사라지지 않는다 | 커밋 직후 정전으로 주문이 증발 | WAL + fsync |

### PostgreSQL에서 꼭 알아야 할 동작
- BEGIN 없이 실행한 문장은 **자동 커밋(autocommit)** 됩니다. 문장 하나가 곧 트랜잭션 하나입니다.
- 트랜잭션 안에서 오류가 나면 그 트랜잭션은 **중단(aborted)** 상태가 됩니다. 이후 문장은 모두 거부되고 ROLLBACK만 받습니다.
- [[SAVEPOINT]]는 트랜잭션 안의 중간 저장 지점입니다. [[ROLLBACK TO SAVEPOINT]]로 그 지점까지만 되돌리고 계속할 수 있습니다.
- PostgreSQL은 **DDL도 트랜잭션**입니다. CREATE TABLE, ALTER TABLE도 ROLLBACK됩니다. 스키마 변경 배포를 "전부 아니면 전무"로 만들 수 있습니다(MySQL과 Oracle에서는 DDL이 암묵적으로 커밋됩니다).

> 운영 사고의 단골: BEGIN 후 COMMIT을 잊은 세션(idle in transaction). 락을 쥔 채 VACUUM까지 막습니다. 트랜잭션은 **짧게** 유지합니다.
`,
      follow: {
        steps: [
          { say: '이체를 트랜잭션으로 묶되 마지막에 COMMIT 대신 ROLLBACK 합니다. 트랜잭션 안의 SELECT와 ROLLBACK 뒤의 SELECT를 비교하세요.', sql: `SELECT * FROM accounts ORDER BY account_id;

BEGIN;
UPDATE accounts SET balance = balance - 300 WHERE account_id = 1;
UPDATE accounts SET balance = balance + 300 WHERE account_id = 2;
SELECT * FROM accounts ORDER BY account_id;
ROLLBACK;

SELECT * FROM accounts ORDER BY account_id;` },
          { say: '일관성(C): Dave의 잔액은 250인데 400을 출금하려 합니다. CHECK (balance >= 0) 제약이 막습니다. Carol 입금을 먼저 실행한 뒤 실패한다는 점에 주목하세요.', sql: `BEGIN;
UPDATE accounts SET balance = balance + 400 WHERE account_id = 3;
UPDATE accounts SET balance = balance - 400 WHERE account_id = 4;`, expectError: true, note: '오류 메시지: violates check constraint "accounts_balance_check". 트랜잭션은 아직 열려 있지만 "중단" 상태입니다.' },
          { say: '중단된 트랜잭션에서는 SELECT조차 거부됩니다. 실행해서 오류 문구를 읽어 보세요.', sql: `SELECT * FROM accounts;`, expectError: true, note: '"current transaction is aborted, commands ignored until end of transaction block" — 로그에서 이 문구를 보면 그 앞의 진짜 오류를 찾아야 합니다.' },
          { say: 'ROLLBACK으로 빠져나옵니다. 먼저 성공했던 Carol 입금도 함께 사라졌는지 확인하세요. 이것이 원자성(A)입니다.', sql: `ROLLBACK;
SELECT * FROM accounts ORDER BY account_id;` },
          { say: 'SAVEPOINT: 출금 후 저장 지점을 만들고, 일부러 실패하는 문장을 실행합니다.', sql: `BEGIN;
UPDATE accounts SET balance = balance - 100 WHERE account_id = 1;
SAVEPOINT before_credit;
UPDATE accounts SET balance = balance - 5000 WHERE account_id = 2;`, expectError: true },
          { say: '트랜잭션 전체가 아니라 저장 지점까지만 되돌린 뒤, 올바른 문장으로 이어서 커밋합니다. 출금(−100)은 살아 있습니다.', sql: `ROLLBACK TO SAVEPOINT before_credit;
UPDATE accounts SET balance = balance + 100 WHERE account_id = 2;
COMMIT;
SELECT * FROM accounts ORDER BY account_id;` },
          { say: 'DDL도 트랜잭션입니다. 테이블을 만들고 행까지 넣은 뒤 ROLLBACK 하면 테이블 자체가 없던 일이 됩니다.', sql: `BEGIN;
CREATE TABLE tmp_audit (id int);
INSERT INTO tmp_audit VALUES (1);
ROLLBACK;
SELECT to_regclass('tmp_audit') AS table_after_rollback;`, note: 'NULL이면 테이블이 존재하지 않는다는 뜻입니다.' },
        ],
      },
      problems: [
        {
          id: 'd01-p1',
          prompt: 'Alice(1번)에서 Carol(3번)에게 **250을 이체**하세요. 채점은 실행 후 accounts 테이블 전체 상태로 합니다. 도전: 출금과 입금을 **한 문장**으로 써 보세요.',
          check: `SELECT account_id, owner, balance FROM accounts ORDER BY account_id`,
          hints: ['UPDATE 두 번이면 통과합니다. 이 채점 환경은 자동으로 트랜잭션 안에서 실행되고 끝나면 되돌려집니다.', '한 문장으로: WITH debit AS (UPDATE … RETURNING account_id) UPDATE … 처럼 데이터 변경 CTE를 씁니다.', '문장 하나는 그 자체로 원자적입니다. 절반만 실행되는 일은 없습니다.'],
          solution: `WITH debit AS (
  UPDATE accounts SET balance = balance - 250
  WHERE account_id = 1
  RETURNING account_id
)
UPDATE accounts SET balance = balance + 250
WHERE account_id = 3 AND EXISTS (SELECT 1 FROM debit);`,
          explain: '두 UPDATE를 BEGIN … COMMIT으로 묶는 것이 기본형입니다. 데이터 변경 CTE로 한 문장에 담으면 애플리케이션이 COMMIT을 빠뜨릴 여지 자체가 없어집니다.',
          wrong: [`UPDATE accounts SET balance = balance - 250 WHERE account_id = 1`],
        },
        {
          id: 'd01-p2',
          prompt: 'Bob(2번)에서 Dave(4번)에게 **400을 이체**하고 transfer_log에 기록을 남기세요. 조건: 출금 계좌의 잔액이 충분할 때만 **출금·입금·기록 세 가지가 모두** 일어나야 합니다. 준비된 테이블: transfer_log(log_id 자동 증가, from_id, to_id, amount).',
          setup: `CREATE TABLE transfer_log (
  log_id  int GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  from_id int NOT NULL,
  to_id   int NOT NULL,
  amount  numeric(12,2) NOT NULL
)`,
          check: `SELECT 'account' AS kind, account_id AS id1, NULL::int AS id2, balance AS amount FROM accounts
UNION ALL
SELECT 'log', from_id, to_id, amount FROM transfer_log
ORDER BY 1, 2`,
          hints: ['출금 UPDATE에 AND balance >= 400 조건을 붙이고 RETURNING으로 성공 여부를 다음 단계에 넘깁니다.', '입금은 WHERE … AND EXISTS (SELECT 1 FROM debit), 기록은 INSERT … SELECT … WHERE EXISTS (SELECT 1 FROM credit).', 'WITH debit AS (UPDATE …), credit AS (UPDATE …) INSERT INTO transfer_log … 형태입니다.'],
          solution: `WITH debit AS (
  UPDATE accounts SET balance = balance - 400
  WHERE account_id = 2 AND balance >= 400
  RETURNING account_id
), credit AS (
  UPDATE accounts SET balance = balance + 400
  WHERE account_id = 4 AND EXISTS (SELECT 1 FROM debit)
  RETURNING account_id
)
INSERT INTO transfer_log (from_id, to_id, amount)
SELECT 2, 4, 400
WHERE EXISTS (SELECT 1 FROM credit);`,
          explain: '잔액 확인과 차감을 한 UPDATE의 WHERE에 넣으면 "확인한 뒤 다른 세션이 먼저 출금"하는 틈이 생기지 않습니다. 잔액이 모자라면 debit이 0행이므로 입금도 기록도 일어나지 않습니다.',
          wrong: [`INSERT INTO transfer_log (from_id, to_id, amount) VALUES (2, 4, 400)`],
        },
        {
          id: 'd01-p3',
          prompt: `accounts에 **currency** 컬럼(text, NOT NULL, 기본값 'KRW')을 추가하고, Alice(1번)의 currency만 'USD'로 바꾸세요. PostgreSQL에서는 이 스키마 변경과 데이터 보정이 하나의 트랜잭션으로 묶입니다.`,
          check: `SELECT account_id, owner, currency FROM accounts ORDER BY account_id`,
          hints: [`ALTER TABLE accounts ADD COLUMN currency text NOT NULL DEFAULT 'KRW';`, '그 다음 UPDATE로 1번 행만 바꿉니다.'],
          solution: `ALTER TABLE accounts ADD COLUMN currency text NOT NULL DEFAULT 'KRW';
UPDATE accounts SET currency = 'USD' WHERE account_id = 1;`,
          explain: 'DDL이 트랜잭션이라서, 마이그레이션 중간에 UPDATE가 실패하면 컬럼 추가까지 통째로 롤백됩니다. "반쯤 적용된 스키마"가 남지 않는 것이 PostgreSQL 배포의 큰 장점입니다.',
        },
      ],
      paper: {
        task: `1. 표를 덮고 ACID 네 글자의 영어 단어, 한 줄 정의, "깨지면 생기는 일"을 계좌 이체 예로 적으세요.
2. 타임라인을 그리세요: BEGIN → 출금 UPDATE → (서버 다운) → 재시작. 재시작 후 잔액은 얼마이고, 그 이유를 한 문장으로.
3. 아래를 실행했을 때 마지막 SELECT의 결과를 손으로 적으세요. 그 다음 "손으로 푼 답 확인"을 실행합니다.

~~~sql
BEGIN;
INSERT INTO sp_trace VALUES (1);
SAVEPOINT a;
INSERT INTO sp_trace VALUES (2);
SAVEPOINT b;
INSERT INTO sp_trace VALUES (3);
ROLLBACK TO SAVEPOINT a;
INSERT INTO sp_trace VALUES (4);
COMMIT;
SELECT * FROM sp_trace ORDER BY v;
~~~`,
        verify: `DROP TABLE IF EXISTS sp_trace;
CREATE TABLE sp_trace (v int);
BEGIN;
INSERT INTO sp_trace VALUES (1);
SAVEPOINT a;
INSERT INTO sp_trace VALUES (2);
SAVEPOINT b;
INSERT INTO sp_trace VALUES (3);
ROLLBACK TO SAVEPOINT a;
INSERT INTO sp_trace VALUES (4);
COMMIT;
SELECT * FROM sp_trace ORDER BY v;`,
      },
      speak: {
        q: 'What does ACID mean? Explain each property with a simple example.',
        vocab: [['atomicity', '원자성 (전부 아니면 전무)'], ['consistency', '일관성 (규칙을 어기지 않음)'], ['isolation', '격리성'], ['durability', '지속성'], ['commit / roll back', '확정하다 / 되돌리다'], ['crash', '(서버가) 죽다, 장애']],
        frames: ['ACID stands for …', 'For example, in a money transfer, …', 'Once a transaction is committed, …'],
        model: 'ACID stands for atomicity, consistency, isolation, and durability. Atomicity means a transaction is all or nothing. For example, in a money transfer, the debit and the credit both happen, or neither happens. Consistency means committed data never breaks the rules, such as a balance that cannot be negative. Isolation means concurrent transactions do not see unfinished work from each other. Durability means that once a transaction is committed, it survives even if the server crashes.',
        ko: 'ACID는 원자성, 일관성, 격리성, 지속성을 뜻합니다. 원자성은 트랜잭션이 전부 아니면 전무라는 뜻입니다. 예를 들어 계좌 이체에서 출금과 입금은 둘 다 일어나거나 둘 다 일어나지 않습니다. 일관성은 커밋된 데이터가 규칙을 절대 어기지 않는다는 뜻입니다. 잔액이 음수가 될 수 없다는 규칙 같은 것입니다. 격리성은 동시에 실행되는 트랜잭션이 서로의 끝나지 않은 작업을 보지 않는다는 뜻입니다. 지속성은 트랜잭션이 일단 커밋되면 서버가 죽어도 살아남는다는 뜻입니다.',
      },
    },

    // ─────────────────────────────────────────────────────────────────────
    {
      id: 'd02-isolation-levels',
      title: '격리 수준과 이상 현상',
      en: 'Isolation levels and anomalies',
      minutes: 50,
      cmu: 'L17 Concurrency Control Theory · L19 Timestamp Ordering / OCC',
      read: `
### 문제: 동시에 도는 트랜잭션은 서로를 망칠 수 있다
격리성을 완벽하게 지키려면 트랜잭션을 한 줄로 세워 하나씩 실행하면 됩니다(serial). 하지만 느립니다. 그래서 데이터베이스는 "간섭을 어디까지 허용할지"를 **격리 수준(isolation level)** 으로 고르게 합니다. 수준이 낮을수록 빠르고, 이상 현상(anomaly)이 더 많이 생깁니다.

### 이상 현상 다섯 가지
| 현상 | 무슨 일이 생기나 |
|---|---|
| Dirty read | 다른 트랜잭션이 **아직 커밋하지 않은** 값을 읽는다 |
| Non-repeatable read | 같은 행을 두 번 읽었는데 그 사이 남이 커밋해서 **값이 바뀌어 있다** |
| Phantom read | 같은 조건으로 두 번 조회했는데 **행이 새로 나타나거나 사라진다** |
| Lost update | 둘이 같은 값을 읽고 각자 계산해 쓰면서 **한쪽의 수정이 덮어써진다** |
| Write skew | 둘이 **같은 데이터를 읽고 서로 다른 행을 고쳐서**, 각자는 규칙을 지켰는데 합치면 규칙이 깨진다 |

### Lost update를 타임라인으로
~~~
재고 stock = 10
시각   세션 A                          세션 B
t1     SELECT stock          → 10
t2                                     SELECT stock          → 10
t3     UPDATE SET stock = 9  (10 - 1)
t4                                     UPDATE SET stock = 9  (10 - 1)
결과: 두 개가 팔렸는데 재고는 9. A의 수정이 사라졌다.
~~~
해결책 세 가지: ① 읽고-계산하고-쓰기를 **한 문장**으로([[SET stock = stock - 1]]), ② [[SELECT … FOR UPDATE]]로 먼저 잠그기, ③ 더 높은 격리 수준 + 실패 시 재시도.

### PostgreSQL의 격리 수준
| 수준 | Dirty read | Non-repeatable | Phantom | Write skew | 동작 방식 |
|---|---|---|---|---|---|
| READ UNCOMMITTED | 없음 | 가능 | 가능 | 가능 | READ COMMITTED와 똑같이 동작 |
| **READ COMMITTED** (기본값) | 없음 | 가능 | 가능 | 가능 | **문장마다** 새 스냅숏 |
| REPEATABLE READ | 없음 | 없음 | 없음 | **가능** | **트랜잭션 전체**가 스냅숏 하나 (snapshot isolation) |
| SERIALIZABLE | 없음 | 없음 | 없음 | 없음 | SSI: 위험한 읽기-쓰기 의존을 감지해 한쪽을 실패시킴 |

- PostgreSQL은 MVCC 덕분에 **어떤 수준에서도 dirty read가 없습니다.**
- SQL 표준은 REPEATABLE READ에서 phantom을 허용하지만 PostgreSQL에서는 생기지 않습니다.
- Lost update: READ COMMITTED에서는 위 타임라인처럼 생길 수 있고, REPEATABLE READ 이상에서는 나중에 쓰는 쪽이 오류로 실패합니다.
- REPEATABLE READ와 SERIALIZABLE은 충돌하면 **오류(SQLSTATE 40001, serialization_failure)** 를 냅니다. **애플리케이션이 트랜잭션을 처음부터 재시도**해야 합니다. 재시도 코드가 없다면 이 수준들을 쓸 준비가 안 된 것입니다.

> 면접 단골: "PostgreSQL의 기본 격리 수준은? REPEATABLE READ와 SERIALIZABLE의 차이는?" → READ COMMITTED. 차이는 write skew를 막느냐입니다.
`,
      follow: {
        steps: [
          { say: '기본 격리 수준을 확인하고, 트랜잭션 단위로 수준을 바꿔 봅니다. READ UNCOMMITTED도 문법은 받아 주지만 PostgreSQL에서는 READ COMMITTED처럼 동작합니다.', sql: `SHOW default_transaction_isolation;

BEGIN ISOLATION LEVEL REPEATABLE READ;
SHOW transaction_isolation;
COMMIT;

BEGIN ISOLATION LEVEL READ UNCOMMITTED;
SHOW transaction_isolation;
COMMIT;` },
          { say: '격리 수준은 트랜잭션의 **첫 쿼리 전에** 정해야 합니다. 스냅숏을 찍은 뒤에는 바꿀 수 없기 때문입니다. 일부러 늦게 바꿔 봅니다.', sql: `BEGIN;
SELECT count(*) FROM accounts;
SET TRANSACTION ISOLATION LEVEL SERIALIZABLE;`, expectError: true },
          { say: 'ROLLBACK으로 정리하고 올바른 순서로 다시 합니다.', sql: `ROLLBACK;

BEGIN ISOLATION LEVEL SERIALIZABLE;
SELECT count(*) FROM accounts;
SHOW transaction_isolation;
COMMIT;` },
          { say: '여기부터는 세션이 두 개 필요하므로 **터미널**에서 합니다. 일회용 PostgreSQL 컨테이너를 띄우고(첫 줄), 5초쯤 기다린 뒤 **터미널 창 두 개(A, B)** 에서 각각 둘째 줄로 psql에 접속하세요.', sql: DOCKER_UP, terminal: 'shell', note: 'Docker Desktop이 실행 중이어야 합니다. psql 접속이 거부되면 몇 초 뒤 다시 시도하세요.' + PAGER_TIP },
          { say: '[실험 1 — 스냅숏] 실습용 테이블을 만들고, A가 REPEATABLE READ 트랜잭션에서 잔액을 읽습니다. 이 첫 쿼리에서 A의 스냅숏이 고정됩니다.', sql: `CREATE TABLE acct (id int PRIMARY KEY, balance int);
INSERT INTO acct VALUES (1, 100), (2, 100);
CREATE TABLE doctors (name text PRIMARY KEY, on_call boolean);
INSERT INTO doctors VALUES ('alice', true), ('bob', true);

BEGIN ISOLATION LEVEL REPEATABLE READ;
SELECT balance FROM acct WHERE id = 1;   -- 100`, terminal: 'A' },
          { say: 'B가 같은 행을 바꾸고 커밋합니다(BEGIN이 없으니 자동 커밋).', sql: `UPDATE acct SET balance = 50 WHERE id = 1;
SELECT balance FROM acct WHERE id = 1;   -- 50`, terminal: 'B' },
          { say: 'A는 여전히 자기 스냅숏의 100을 봅니다. 그리고 그 낡은 값을 바탕으로 쓰려고 하면 PostgreSQL이 막습니다. lost update가 오류로 바뀌는 순간입니다.', sql: `SELECT balance FROM acct WHERE id = 1;   -- 여전히 100
UPDATE acct SET balance = balance + 10 WHERE id = 1;
-- ERROR:  could not serialize access due to concurrent update
ROLLBACK;`, terminal: 'A', note: 'READ COMMITTED였다면(그냥 BEGIN;) 두 번째 SELECT가 50을 보고(non-repeatable read) UPDATE도 60으로 성공합니다. 직접 보려면 UPDATE acct SET balance = 100 WHERE id = 1; 로 값을 되돌린 뒤, 첫 줄을 BEGIN; 으로만 바꿔 A → B → A 순서를 한 번 더 해 보세요.' },
          { say: '[실험 2 — write skew] 규칙: 당직 의사는 항상 1명 이상. A는 "2명이니 나는 빠져도 된다"고 판단하고 자기 행을 고칩니다. 아직 커밋하지 않습니다.', sql: `BEGIN ISOLATION LEVEL REPEATABLE READ;
SELECT count(*) FROM doctors WHERE on_call;            -- 2
UPDATE doctors SET on_call = false WHERE name = 'alice';`, terminal: 'A' },
          { say: 'B도 똑같이 판단합니다. A가 아직 커밋 전이라 B의 스냅숏에도 2명입니다. 서로 **다른 행**을 고치므로 락 충돌도 없습니다.', sql: `BEGIN ISOLATION LEVEL REPEATABLE READ;
SELECT count(*) FROM doctors WHERE on_call;            -- 2
UPDATE doctors SET on_call = false WHERE name = 'bob';
COMMIT;`, terminal: 'B' },
          { say: 'A도 커밋합니다. 둘 다 성공했고, 당직 의사는 0명이 되었습니다. 이것이 write skew입니다.', sql: `COMMIT;
SELECT * FROM doctors;   -- 둘 다 false`, terminal: 'A' },
          { say: '[실험 3 — SERIALIZABLE] 데이터를 되돌리고 같은 일을 SERIALIZABLE로 반복합니다. A부터.', sql: `UPDATE doctors SET on_call = true;

BEGIN ISOLATION LEVEL SERIALIZABLE;
SELECT count(*) FROM doctors WHERE on_call;            -- 2
UPDATE doctors SET on_call = false WHERE name = 'alice';`, terminal: 'A' },
          { say: 'B도 SERIALIZABLE로 같은 일을 하고 커밋합니다.', sql: `BEGIN ISOLATION LEVEL SERIALIZABLE;
SELECT count(*) FROM doctors WHERE on_call;            -- 2
UPDATE doctors SET on_call = false WHERE name = 'bob';
COMMIT;`, terminal: 'B' },
          { say: '이번에는 둘 중 한 트랜잭션이 실패합니다. 이 순서에서는 보통 나중에 커밋하는 A입니다.', sql: `COMMIT;
-- ERROR:  could not serialize access due to read/write dependencies among transactions
-- HINT:  The transaction might succeed if retried.
SELECT * FROM doctors;   -- 한 명은 여전히 당직`, terminal: 'A', note: '오류는 B의 UPDATE나 COMMIT에서 날 수도 있습니다. 어느 쪽이든 정확히 한쪽만 실패하고 SQLSTATE는 40001입니다. 실패한 쪽이 재시도하면 이번에는 당직자가 1명뿐임을 보게 되어 올바른 판단을 합니다.' },
          { say: '실습이 끝났으면 두 psql을 종료하고(\\q) 컨테이너를 지웁니다.', sql: DOCKER_DOWN, terminal: 'shell', note: DOCKER_DOWN_NOTE },
        ],
      },
      problems: [
        {
          id: 'd02-p1',
          prompt: '주문 요청(order_requests)을 재고(inventory)에 반영하세요. **재고가 충분한 상품만** 차감하고 부족한 요청은 건드리지 않습니다. "읽고 → 계산하고 → 쓰기"를 UPDATE 한 문장으로 처리해야 lost update가 생기지 않습니다. 준비된 테이블: inventory(product_id, stock — CHECK stock >= 0), order_requests(req_id, product_id, qty).',
          setup: `CREATE TABLE inventory (product_id int PRIMARY KEY, stock int NOT NULL CHECK (stock >= 0));
INSERT INTO inventory VALUES (1, 5), (2, 0), (3, 12);
CREATE TABLE order_requests (req_id int PRIMARY KEY, product_id int NOT NULL, qty int NOT NULL);
INSERT INTO order_requests VALUES (101, 1, 3), (102, 2, 1), (103, 3, 12);`,
          check: `SELECT product_id, stock FROM inventory ORDER BY product_id`,
          hints: ['UPDATE inventory i SET … FROM order_requests r WHERE r.product_id = i.product_id', '재고 확인을 같은 문장의 WHERE에 넣습니다: AND i.stock >= r.qty', 'SET stock = i.stock - r.qty 처럼 현재 값에서 상대적으로 계산합니다.'],
          solution: `UPDATE inventory i
SET stock = i.stock - r.qty
FROM order_requests r
WHERE r.product_id = i.product_id
  AND i.stock >= r.qty;`,
          explain: 'READ COMMITTED에서 UPDATE는 대상 행이 잠겨 있으면 기다렸다가, 풀리면 **최신 버전으로 WHERE를 다시 평가**합니다. 그래서 확인과 차감이 한 문장 안에 있으면 안전합니다. SELECT로 읽어 애플리케이션에서 계산한 뒤 UPDATE하면 그 틈에 lost update가 생깁니다.',
          wrong: [`UPDATE inventory i SET stock = i.stock - r.qty FROM order_requests r WHERE r.product_id = i.product_id`],
        },
        {
          id: 'd02-p2',
          prompt: `**낙관적 잠금(optimistic locking).** 편집기가 문서 1을 version 3일 때, 문서 2를 version 6일 때 읽어 갔습니다. 두 문서의 body를 'final'로 저장하는 UPDATE를 각각 쓰세요. **읽었을 때의 version과 현재 version이 같을 때만** 저장되고, 저장되면 version이 1 올라가야 합니다. (문서 2는 그 사이 다른 사람이 수정해서 지금 version이 7입니다.) 준비된 테이블: docs(doc_id, body, version).`,
          setup: `CREATE TABLE docs (doc_id int PRIMARY KEY, body text NOT NULL, version int NOT NULL);
INSERT INTO docs VALUES (1, 'draft', 3), (2, 'draft', 7);`,
          check: `SELECT doc_id, body, version FROM docs ORDER BY doc_id`,
          hints: ['WHERE doc_id = 1 AND version = 3', 'SET body = \'final\', version = version + 1', '문서 2의 UPDATE는 0행에 적용되어야 정상입니다. 애플리케이션은 "영향받은 행 수 = 0"을 보고 충돌을 알립니다.'],
          solution: `UPDATE docs SET body = 'final', version = version + 1
WHERE doc_id = 1 AND version = 3;

UPDATE docs SET body = 'final', version = version + 1
WHERE doc_id = 2 AND version = 6;`,
          explain: '락을 오래 쥐지 않고도 lost update를 막는 방법입니다. 충돌이 드물고 사용자가 화면을 오래 열어 두는 웹 애플리케이션에서 표준 패턴입니다. 문서 2는 저장되지 않고 그대로 남아야 합니다.',
          wrong: [`UPDATE docs SET body = 'final', version = version + 1 WHERE doc_id IN (1, 2)`],
        },
      ],
      paper: {
        task: `1. Lost update 타임라인을 직접 그리세요. 세로축은 시각(t1~t4), 가로로 세션 A와 B 두 열. 재고 10에서 둘 다 1개씩 판매합니다.
2. 그 그림 위에 세 가지 해결책(한 문장 UPDATE / SELECT … FOR UPDATE / REPEATABLE READ + 재시도)이 각각 **어느 시점에서 무엇을 바꾸는지** 다른 색으로 표시하세요.
3. 표를 채우세요(가능 / 없음). 다 채운 뒤 "손으로 푼 답 확인"을 실행해 비교합니다.

| PostgreSQL 수준 | Dirty read | Non-repeatable read | Phantom read | Write skew |
|---|---|---|---|---|
| READ UNCOMMITTED | | | | |
| READ COMMITTED | | | | |
| REPEATABLE READ | | | | |
| SERIALIZABLE | | | | |

4. 당직 의사 예시로 write skew를 두 세션 타임라인으로 그리고, 왜 행 락으로는 막을 수 없는지 한 문장으로 적으세요.`,
        verify: `SELECT * FROM (VALUES
  ('READ UNCOMMITTED', '없음 (PostgreSQL에서는)', '가능', '가능', '가능'),
  ('READ COMMITTED',   '없음', '가능', '가능', '가능'),
  ('REPEATABLE READ',  '없음', '없음', '없음 (PostgreSQL에서는)', '가능'),
  ('SERIALIZABLE',     '없음', '없음', '없음', '없음')
) AS t(isolation_level, dirty_read, non_repeatable_read, phantom_read, write_skew);`,
      },
      speak: {
        q: 'What isolation levels does PostgreSQL support, and which problems does each one prevent?',
        vocab: [['isolation level', '격리 수준'], ['snapshot', '스냅숏 (특정 시점의 데이터 모습)'], ['dirty read', '커밋 안 된 값을 읽는 것'], ['write skew', '쓰기 왜곡'], ['serialization error', '직렬화 오류'], ['retry', '재시도하다']],
        frames: ['The default isolation level in PostgreSQL is …', 'At this level, … , so …', 'However, it still allows …'],
        model: 'The default isolation level in PostgreSQL is read committed. At this level, each statement sees only data that was committed before the statement started, so there are no dirty reads. But if I read the same row twice in one transaction, the value can change. Repeatable read uses one snapshot for the whole transaction, so my reads stay the same. However, it still allows write skew. Serializable prevents that too, but a transaction can fail with a serialization error, and the application must retry it.',
        ko: 'PostgreSQL의 기본 격리 수준은 read committed입니다. 이 수준에서 각 문장은 그 문장이 시작되기 전에 커밋된 데이터만 보므로 dirty read가 없습니다. 하지만 한 트랜잭션 안에서 같은 행을 두 번 읽으면 값이 바뀔 수 있습니다. Repeatable read는 트랜잭션 전체에 스냅숏 하나를 쓰므로 읽은 값이 그대로 유지됩니다. 그러나 write skew는 여전히 허용합니다. Serializable은 그것도 막지만, 트랜잭션이 직렬화 오류로 실패할 수 있고 애플리케이션이 재시도해야 합니다.',
      },
    },

    // ─────────────────────────────────────────────────────────────────────
    {
      id: 'd03-mvcc-vacuum',
      title: 'MVCC 내부와 VACUUM',
      en: 'MVCC internals and VACUUM',
      minutes: 45,
      cmu: 'L20 Multi-Version Concurrency Control',
      read: `
### 핵심 아이디어: 덮어쓰지 않고 새 버전을 만든다
PostgreSQL은 행을 제자리에서 고치지 않습니다. **UPDATE = 옛 버전에 "만료" 표시 + 새 버전 삽입**입니다. 읽는 쪽은 자기 스냅숏에 맞는 옛 버전을 계속 볼 수 있으므로 **읽기와 쓰기가 서로를 막지 않습니다.** 이것이 MVCC(multi-version concurrency control)입니다.

모든 행 버전(tuple)에는 숨은 시스템 컬럼이 있습니다.
| 컬럼 | 뜻 |
|---|---|
| [[xmin]] | 이 버전을 **만든** 트랜잭션 id |
| [[xmax]] | 이 버전을 **삭제·만료시킨**(또는 잠근) 트랜잭션 id. 0이면 아직 유효 |
| [[ctid]] | 물리적 위치 (페이지 번호, 페이지 안의 슬롯 번호) |

~~~
UPDATE accounts SET balance = 900 WHERE account_id = 1;   -- 트랜잭션 746이 실행

실행 전   (0,1)  xmin=745  xmax=0     balance=1000   ← 유효한 버전
실행 후   (0,1)  xmin=745  xmax=746   balance=1000   ← 만료된 버전. 새 버전 (0,5)를 가리킨다
          (0,5)  xmin=746  xmax=0     balance=900    ← 새 버전
~~~

### 누구에게 어떤 버전이 보이나 (가시성 규칙)
어떤 스냅숏에 버전이 보이려면 두 가지가 모두 참이어야 합니다.
1. **만든 트랜잭션(xmin)** 이 커밋되었고, 스냅숏을 찍기 전에 끝났다.
2. **만료시킨 트랜잭션(xmax)** 이 없거나, 커밋되지 않았거나, 스냅숏 이후에 끝났다.

롤백된 트랜잭션이 남긴 xmin / xmax는 "없던 일"로 취급됩니다. 그래서 PostgreSQL의 ROLLBACK은 아무것도 지우지 않고 즉시 끝납니다.

### 대가: 죽은 버전이 쌓인다
- 이제 아무에게도 보이지 않는 옛 버전이 **dead tuple**입니다. 쌓이면 테이블과 인덱스가 부풀어(bloat) 같은 데이터를 읽는 데 더 많은 페이지를 거치게 됩니다.
- **VACUUM**이 dead tuple의 자리를 **재사용 가능**하게 만듭니다. 파일 크기는 보통 줄지 않습니다. 줄이려면 테이블을 통째로 다시 쓰는 [[VACUUM FULL]]이 필요한데, 이건 테이블 전체에 배타 락을 겁니다.
- 운영에서는 **autovacuum**이 자동으로 돕니다. 끄지 않습니다.
- VACUUM은 **가장 오래된 열린 트랜잭션이 볼 수도 있는 버전**은 지우지 못합니다. 오래 열린 트랜잭션 하나가 DB 전체의 bloat를 만듭니다.

### 알아 둘 두 가지 더
- **HOT update**: 인덱스 컬럼이 바뀌지 않고 같은 페이지에 빈자리가 있으면 인덱스를 건드리지 않고 새 버전을 만듭니다. UPDATE가 잦은 테이블에 [[fillfactor]]를 낮추는 이유입니다.
- **Transaction ID wraparound**: xid는 32비트라 약 40억 개에서 한 바퀴 돕니다. VACUUM이 오래된 행을 "얼려서(freeze)" 이를 막습니다. autovacuum이 오랫동안 못 돌면 DB가 쓰기를 거부하는 상황까지 갑니다.

> CMU 15-445 L20의 용어로 말하면 PostgreSQL은 append-only 버전 저장 + oldest-to-newest 체인 + 백그라운드 vacuum 방식입니다.
`,
      follow: {
        steps: [
          { say: '작은 테이블을 만들고 숨은 컬럼을 같이 조회합니다. 두 행의 xmin이 같은 이유를 생각해 보세요(한 INSERT 문 = 한 트랜잭션).', sql: `CREATE TABLE mvcc_demo (id int PRIMARY KEY, val text);
INSERT INTO mvcc_demo VALUES (1, 'a'), (2, 'b');
SELECT ctid, xmin, xmax, * FROM mvcc_demo ORDER BY id;` },
          { say: 'id = 1을 UPDATE 합니다. 실행 전에 예측: ctid와 xmin은 어떻게 바뀔까요?', sql: `UPDATE mvcc_demo SET val = 'a2' WHERE id = 1;
SELECT ctid, xmin, xmax, * FROM mvcc_demo ORDER BY id;`, note: 'id = 1의 ctid가 (0,1)에서 (0,3)으로 바뀌었습니다. 제자리 수정이 아니라 새 버전이 페이지의 세 번째 슬롯에 들어간 것입니다.' },
          { say: 'SELECT로는 옛 버전이 안 보입니다. pageinspect 확장으로 페이지 안을 직접 들여다봅니다. 슬롯 1의 t_xmax와 t_ctid를 보세요.', sql: `CREATE EXTENSION IF NOT EXISTS pageinspect;
SELECT lp, t_xmin, t_xmax, t_ctid
FROM heap_page_items(get_raw_page('mvcc_demo', 0));`, note: '슬롯 1: 만료된 옛 버전(t_xmax가 채워져 있고 t_ctid가 새 버전 (0,3)을 가리킴). 슬롯 3: 새 버전. 옛 버전은 VACUUM 전까지 페이지에 그대로 있습니다.' },
          { say: '롤백의 비밀: DELETE 후 ROLLBACK 하면 행은 다시 보이지만, xmax에는 롤백된 트랜잭션의 id가 **그대로 남아** 있습니다. 가시성 규칙이 "커밋되지 않은 xmax는 무시"하기 때문에 문제없습니다.', sql: `BEGIN;
DELETE FROM mvcc_demo WHERE id = 2;
SELECT count(*) AS visible_inside FROM mvcc_demo;
ROLLBACK;
SELECT ctid, xmin, xmax, * FROM mvcc_demo ORDER BY id;` },
          { say: 'Bloat 만들기: 2만 행 테이블의 모든 행을 UPDATE 합니다. dead tuple 수와 테이블 크기가 어떻게 변하는지 보세요.', sql: `CREATE TABLE bloat_demo AS
SELECT g AS id, 'x' AS pad FROM generate_series(1, 20000) g;
SELECT pg_size_pretty(pg_relation_size('bloat_demo')) AS size_before;

UPDATE bloat_demo SET pad = 'y';
SELECT n_live_tup, n_dead_tup FROM pg_stat_user_tables WHERE relname = 'bloat_demo';
SELECT pg_size_pretty(pg_relation_size('bloat_demo')) AS size_after_update;` },
          { say: 'VACUUM을 실행합니다. VERBOSE 출력에서 "tuples: 20000 removed"를 찾으세요. dead tuple은 0이 되지만 파일 크기는 그대로입니다.', sql: `VACUUM (VERBOSE) bloat_demo;
SELECT n_live_tup, n_dead_tup FROM pg_stat_user_tables WHERE relname = 'bloat_demo';
SELECT pg_size_pretty(pg_relation_size('bloat_demo')) AS size_after_vacuum;` },
          { say: '다시 전체 UPDATE를 해도 크기가 늘지 않습니다. VACUUM이 비워 둔 자리를 재사용하기 때문입니다. 마지막 쿼리는 wraparound 감시에 쓰는 "xid 나이"입니다.', sql: `UPDATE bloat_demo SET pad = 'z';
SELECT pg_size_pretty(pg_relation_size('bloat_demo')) AS size_after_second_update;

SELECT relname, age(relfrozenxid) AS xid_age
FROM pg_class
WHERE relname IN ('bloat_demo', 'orders')
ORDER BY relname;`, note: '운영에서는 age(relfrozenxid)가 autovacuum_freeze_max_age(기본 2억)에 가까워지는지 모니터링합니다.' },
        ],
      },
      problems: [
        {
          id: 'd03-p1',
          prompt: 't_ver 테이블에 방금 이런 일이 있었습니다: 3행 INSERT → id 1을 UPDATE 두 번 → id 3을 DELETE. pageinspect로 **0번 페이지에 실제로 놓여 있는 튜플 버전**을 세세요. 아직 유효한 버전(t_xmax = 0)의 수 live_versions, 만료된 버전(t_xmax ≠ 0)의 수 expired_versions. **실행 전에 먼저 두 숫자를 예측하세요.**',
          columns: 'live_versions, expired_versions',
          setup: `CREATE EXTENSION IF NOT EXISTS pageinspect;
CREATE TABLE t_ver (id int, v text);
INSERT INTO t_ver VALUES (1, 'a'), (2, 'b'), (3, 'c');
UPDATE t_ver SET v = 'a2' WHERE id = 1;
UPDATE t_ver SET v = 'a3' WHERE id = 1;
DELETE FROM t_ver WHERE id = 3;`,
          hints: [`FROM heap_page_items(get_raw_page('t_ver', 0))`, `count(*) FILTER (WHERE t_xmax = '0')`, 'SELECT * FROM t_ver는 2행만 보여 주지만 페이지에는 그보다 많은 버전이 있습니다.'],
          solution: `SELECT count(*) FILTER (WHERE t_xmax = '0')  AS live_versions,
       count(*) FILTER (WHERE t_xmax <> '0') AS expired_versions
FROM heap_page_items(get_raw_page('t_ver', 0));`,
          explain: '눈에 보이는 행은 2개(id 1의 최신 버전, id 2)지만 페이지에는 5개 버전이 있습니다. INSERT 3 + UPDATE가 만든 새 버전 2. 그중 id 1의 옛 버전 둘과 삭제된 id 3이 만료 상태입니다. DELETE도 행을 지우지 않고 xmax만 찍습니다.',
        },
        {
          id: 'd03-p2',
          prompt: `**가시성 규칙을 SQL로 구현하세요.** tuple_versions에는 행 버전들이, xact_status에는 각 트랜잭션의 상태(committed / aborted / in_progress)가 있습니다. **스냅숏 xid = 105**인 트랜잭션에게 보이는 버전을 구하세요. 규칙: ① 만든 트랜잭션(created_by)이 committed이고 105보다 작다. ② 만료시킨 트랜잭션(deleted_by)이 0(없음)이거나, committed가 아니거나, 105 이상이다. 출력은 row_id순.`,
          columns: 'row_id, val',
          ordered: true,
          setup: `CREATE TABLE xact_status (xid int PRIMARY KEY, status text NOT NULL);
INSERT INTO xact_status VALUES
  (100, 'committed'), (101, 'committed'), (102, 'committed'),
  (103, 'aborted'), (104, 'in_progress'), (107, 'committed');
CREATE TABLE tuple_versions (version_id int PRIMARY KEY, row_id int NOT NULL, val text NOT NULL, created_by int NOT NULL, deleted_by int NOT NULL);
INSERT INTO tuple_versions VALUES
  (1, 1, 'a', 100, 102),
  (2, 1, 'b', 102, 107),
  (3, 1, 'c', 107, 0),
  (4, 2, 'x', 101, 103),
  (5, 2, 'y', 103, 0),
  (6, 3, 'p', 104, 0),
  (7, 4, 'q', 100, 104);`,
          hints: ['xact_status를 두 번 조인합니다: 만든 쪽은 JOIN, 만료시킨 쪽은 LEFT JOIN (deleted_by = 0이면 짝이 없음).', '조건 ②를 뒤집어 생각하면 쉽습니다: "committed이고 105보다 작은 트랜잭션이 만료시켰다"면 안 보인다.', `AND NOT (v.deleted_by <> 0 AND d.status = 'committed' AND v.deleted_by < 105)`],
          solution: `SELECT v.row_id, v.val
FROM tuple_versions v
JOIN xact_status c ON c.xid = v.created_by
LEFT JOIN xact_status d ON d.xid = v.deleted_by
WHERE c.status = 'committed' AND v.created_by < 105
  AND NOT (v.deleted_by <> 0 AND d.status = 'committed' AND v.deleted_by < 105)
ORDER BY v.row_id;`,
          explain: '행 1은 버전이 셋이지만 스냅숏 105에는 b만 보입니다(a는 102가 만료시켰고, c는 미래의 107이 만들었음). 행 2는 삭제하려던 103이 롤백되어 x가 그대로 보입니다. 행 3은 만든 트랜잭션이 아직 진행 중이라 안 보입니다. 행마다 최대 한 버전만 보인다는 점이 MVCC의 핵심입니다.',
          wrong: [`SELECT row_id, val FROM tuple_versions WHERE deleted_by = 0 ORDER BY row_id`],
        },
      ],
      paper: {
        task: `1. 빈 페이지를 그리고 다음을 순서대로 반영하세요. 버전마다 (슬롯 번호, xmin, xmax, 값)을 적습니다.
   - 트랜잭션 100: INSERT (id = 1, val = 'a')
   - 트랜잭션 105: UPDATE val = 'b'
   - 트랜잭션 110: UPDATE val = 'c'
2. 스냅숏이 103, 107, 112인 세 트랜잭션은 각각 어떤 값을 보나요? (100, 105, 110은 모두 커밋되었다고 가정)
3. 가장 오래된 열린 트랜잭션의 스냅숏이 107이라면, VACUUM은 세 버전 중 어느 것을 치울 수 있고 어느 것은 못 치우나요? 이유를 한 문장으로.
4. 한 문장으로: PostgreSQL에서 ROLLBACK이 즉시 끝나는 이유는?`,
      },
      speak: {
        q: 'How does MVCC work in PostgreSQL, and why is VACUUM necessary?',
        vocab: [['multi-version concurrency control', '다중 버전 동시성 제어'], ['overwrite', '덮어쓰다'], ['expired / dead tuple', '만료된 / 죽은 행 버전'], ['snapshot', '스냅숏'], ['bloat', '(테이블이) 부풀다, 비대화'], ['reclaim space', '공간을 회수하다']],
        frames: ['When a row is updated, PostgreSQL does not … Instead, it …', 'Because of this, readers do not block writers.', 'The cost is that …'],
        model: 'MVCC means multi-version concurrency control. When a row is updated, PostgreSQL does not overwrite it. Instead, it marks the old version as expired and inserts a new version. Each transaction sees the versions that match its snapshot, so readers do not block writers. The cost is that old versions, called dead tuples, stay in the table. VACUUM removes them so the space can be reused. Without it, the table becomes bloated and queries get slower.',
        ko: 'MVCC는 다중 버전 동시성 제어를 뜻합니다. 행이 수정될 때 PostgreSQL은 그것을 덮어쓰지 않습니다. 대신 옛 버전을 만료된 것으로 표시하고 새 버전을 삽입합니다. 각 트랜잭션은 자기 스냅숏에 맞는 버전을 보므로 읽는 쪽이 쓰는 쪽을 막지 않습니다. 그 대가로 dead tuple이라 부르는 옛 버전이 테이블에 남습니다. VACUUM이 그것들을 치워서 공간을 재사용할 수 있게 합니다. VACUUM이 없으면 테이블이 부풀고 쿼리가 느려집니다.',
      },
    },

    // ─────────────────────────────────────────────────────────────────────
    {
      id: 'd04-locks-deadlocks',
      title: '락과 데드락',
      en: 'Locks and deadlocks',
      minutes: 45,
      cmu: 'L18 Two-Phase Locking',
      read: `
### MVCC가 있어도 락은 필요하다
MVCC 덕분에 **읽기는 쓰기를 막지 않고, 쓰기도 읽기를 막지 않습니다.** 하지만 **같은 행을 두 트랜잭션이 동시에 쓸 수는 없습니다.** 먼저 쓴 쪽이 행 락(row lock)을 쥐고, 나중 쪽은 앞 트랜잭션이 끝날 때까지 기다립니다. 락은 **트랜잭션이 끝날 때**(COMMIT / ROLLBACK) 풀립니다.

### 두 층의 락
| 층 | 누가 잡나 | 예 |
|---|---|---|
| 테이블 락 (8가지 모드) | 모든 문장이 자동으로 | SELECT → ACCESS SHARE, UPDATE → ROW EXCLUSIVE, ALTER TABLE → ACCESS EXCLUSIVE |
| 행 락 | UPDATE / DELETE / SELECT … FOR UPDATE | 같은 행에 대한 다른 쓰기만 막는다 |

- 약한 테이블 락끼리는 충돌하지 않습니다. SELECT와 UPDATE는 같은 테이블에서 동시에 돕니다.
- [[ACCESS EXCLUSIVE]]는 **SELECT를 포함한 모든 것과 충돌**합니다. 대부분의 ALTER TABLE, DROP, TRUNCATE, VACUUM FULL이 이 락을 잡습니다.
- 행 락은 [[pg_locks]]에 행마다 기록되지 않습니다. 행의 [[xmax]]에 "누가 잠갔는지"가 적힙니다. pg_locks에는 테이블 락과, 기다리는 세션이 요청한 락이 보입니다.

### 락 큐 — ALTER TABLE 하나가 서비스를 멈추는 과정
~~~
세션 A: BEGIN; SELECT * FROM orders;       -- ACCESS SHARE 보유 (트랜잭션을 닫지 않음)
세션 B: ALTER TABLE orders ADD COLUMN …;   -- ACCESS EXCLUSIVE 필요 → A를 기다림
세션 C: SELECT * FROM orders;              -- B 뒤에 줄을 선다 → 평범한 SELECT까지 멈춤
세션 D, E, F …                             -- 전부 대기. 커넥션이 바닥난다
~~~
락 요청은 **줄을 선 순서**대로 처리됩니다. 대기 중인 ALTER 뒤에 선 SELECT들은 A와는 충돌하지 않는데도 멈춥니다. 그래서 운영 DDL 앞에는 반드시 [[SET lock_timeout = '2s']]를 붙이고, 실패하면 잠시 뒤 재시도합니다.

### 데드락
~~~
세션 A: UPDATE … WHERE id = 1;             세션 B: UPDATE … WHERE id = 2;
세션 A: UPDATE … WHERE id = 2;  (B 대기)   세션 B: UPDATE … WHERE id = 1;  (A 대기)
→ 서로를 기다리는 원(cycle). 스스로는 영원히 끝나지 않는다.
~~~
PostgreSQL은 [[deadlock_timeout]](기본 1초)만큼 기다린 뒤 대기 관계에서 원을 찾아 **한쪽 트랜잭션을 오류로 중단**시킵니다. 예방법은 하나입니다: **모든 코드가 같은 순서로 잠근다**(예: 항상 id 오름차순).

### 실무 도구
- [[SELECT … FOR UPDATE]] — 읽은 행을 내가 고칠 때까지 잠근다 (lost update 방지).
- [[FOR UPDATE SKIP LOCKED]] — 잠긴 행은 건너뛴다. 여러 워커가 작업 큐에서 서로 다른 작업을 집어 가는 표준 패턴.
- [[FOR UPDATE NOWAIT]] — 기다리지 않고 즉시 오류.
- [[pg_blocking_pids(pid)]] — 누가 나를 막고 있는지.
`,
      follow: {
        steps: [
          { say: 'FOR UPDATE로 행 하나를 잠그고, 이 세션이 잡은 락을 pg_locks에서 봅니다. 마지막 SELECT에서 1번 행의 xmax가 0이 아닌 것을 확인하세요. 행 락은 행 자체에 기록됩니다.', sql: `BEGIN;
SELECT * FROM accounts WHERE account_id = 1 FOR UPDATE;

SELECT locktype, relation::regclass AS relation, mode, granted
FROM pg_locks
WHERE pid = pg_backend_pid() AND locktype IN ('relation', 'transactionid')
ORDER BY locktype, mode;

SELECT xmax, * FROM accounts ORDER BY account_id;
COMMIT;`, note: 'accounts에 RowShareLock(테이블 층의 ROW SHARE 모드)이 보입니다. 잠근 행 자체는 pg_locks에 한 줄씩 나오지 않습니다.' },
          { say: '문장마다 잡는 테이블 락이 다릅니다. UPDATE는 ROW EXCLUSIVE, ALTER TABLE은 ACCESS EXCLUSIVE. 둘 다 ROLLBACK으로 되돌립니다.', sql: `BEGIN;
UPDATE accounts SET balance = balance WHERE account_id = 1;
SELECT relation::regclass AS relation, mode FROM pg_locks
WHERE pid = pg_backend_pid() AND locktype = 'relation' AND relation = 'accounts'::regclass;
ROLLBACK;

BEGIN;
ALTER TABLE accounts ADD COLUMN note text;
SELECT relation::regclass AS relation, mode FROM pg_locks
WHERE pid = pg_backend_pid() AND locktype = 'relation' AND relation = 'accounts'::regclass;
ROLLBACK;`, note: 'ACCESS EXCLUSIVE를 쥔 트랜잭션이 열려 있는 동안에는 다른 세션의 SELECT도 이 테이블을 읽지 못합니다.' },
          { say: '기다림과 데드락은 세션이 둘이어야 재현됩니다. **터미널**에서 컨테이너를 띄우고(첫 줄), 5초쯤 뒤 터미널 창 두 개(A, B)에서 각각 둘째 줄로 접속하세요.', sql: DOCKER_UP, terminal: 'shell', note: 'Docker Desktop이 실행 중이어야 합니다.' + PAGER_TIP },
          { say: '[데드락 실험] A가 1번 행을 잠급니다.', sql: `CREATE TABLE acct (id int PRIMARY KEY, balance int);
INSERT INTO acct VALUES (1, 100), (2, 100);

BEGIN;
UPDATE acct SET balance = balance - 10 WHERE id = 1;`, terminal: 'A' },
          { say: 'B가 2번 행을 잠급니다. 서로 다른 행이라 아직 충돌이 없습니다.', sql: `BEGIN;
UPDATE acct SET balance = balance - 10 WHERE id = 2;`, terminal: 'B' },
          { say: 'A가 2번 행을 고치려 합니다. B가 쥐고 있으므로 **멈춥니다**(프롬프트가 돌아오지 않음). 그대로 두고 B로 가세요.', sql: `UPDATE acct SET balance = balance + 10 WHERE id = 2;`, terminal: 'A' },
          { say: 'B에서 먼저 "누가 누구에게 막혀 있나"를 조회합니다(A가 B에게 막혀 있음). 그다음 B가 1번 행을 고치려 하면 원이 완성됩니다.', sql: `SELECT pid, pg_blocking_pids(pid) AS blocked_by, wait_event_type, left(query, 45) AS query
FROM pg_stat_activity
WHERE cardinality(pg_blocking_pids(pid)) > 0;

UPDATE acct SET balance = balance + 10 WHERE id = 1;`, terminal: 'B', note: '약 1초(deadlock_timeout) 뒤 한쪽(보통 B)에 "ERROR: deadlock detected"가 뜨고 다른 쪽의 UPDATE는 풀려납니다. DETAIL 줄에 어느 프로세스가 누구를 기다렸는지 나옵니다.' },
          { say: '[락 큐 실험] A는 정리한 뒤, 평범한 SELECT를 실행하고 트랜잭션을 **닫지 않습니다**.', sql: `ROLLBACK;
BEGIN;
SELECT count(*) FROM acct;`, terminal: 'A' },
          { say: 'B는 정리한 뒤 lock_timeout을 걸고 ALTER TABLE을 시도합니다. A의 ACCESS SHARE 락 때문에 기다리다가 2초 뒤 스스로 포기합니다. lock_timeout이 없었다면 A가 끝날 때까지 뒤에 오는 모든 쿼리를 세워 두었을 것입니다.', sql: `ROLLBACK;
SET lock_timeout = '2s';
ALTER TABLE acct ADD COLUMN note text;
-- ERROR:  canceling statement due to lock timeout`, terminal: 'B' },
          { say: 'A가 트랜잭션을 닫으면 락이 풀립니다. 그 뒤 B에서 같은 ALTER TABLE을 다시 실행하면 즉시 성공합니다.', sql: `COMMIT;`, terminal: 'A' },
          { say: '두 psql을 종료하고(\\q) 컨테이너를 지웁니다.', sql: DOCKER_DOWN, terminal: 'shell', note: DOCKER_DOWN_NOTE },
        ],
      },
      problems: [
        {
          id: 'd04-p1',
          prompt: '이체를 시작하기 전에 **3번과 1번 지갑만** 잠그세요. 데드락을 피하도록 **항상 account_id 오름차순**으로 잠급니다. 채점은 어떤 행이 잠겼는지(xmax)로 합니다. 준비된 테이블: wallet(account_id, owner, balance).',
          setup: `CREATE TABLE wallet AS SELECT account_id, owner, balance FROM accounts`,
          check: `SELECT account_id, xmax::text <> '0' AS locked FROM wallet ORDER BY account_id`,
          hints: ['SELECT … FROM wallet WHERE account_id IN (1, 3)', 'ORDER BY account_id 다음에 FOR UPDATE를 붙입니다.', '필요한 행만 잠급니다. 테이블 전체를 잠그면 다른 이체가 모두 기다립니다.'],
          solution: `SELECT account_id, balance
FROM wallet
WHERE account_id IN (1, 3)
ORDER BY account_id
FOR UPDATE;`,
          explain: '모든 이체 코드가 "작은 id부터" 잠그면 대기 관계에 원이 생길 수 없습니다. A가 1 → 3, B가 3 → 1 순서로 잠그는 코드가 섞여 있을 때 데드락이 납니다.',
          wrong: [`SELECT account_id, balance FROM wallet WHERE account_id IN (1, 3) ORDER BY account_id`, `SELECT * FROM wallet ORDER BY account_id FOR UPDATE`],
        },
        {
          id: 'd04-p2',
          prompt: `**작업 큐 워커.** status가 'queued'인 작업 중 **가장 오래된 2개**(created_at순, 같으면 job_id순)를 집어 'running'으로 바꾸는 **한 문장**을 쓰세요. 다른 워커가 이미 잠근 작업은 기다리지 않고 건너뛰어야 합니다. 준비된 테이블: jobs(job_id, status, created_at).`,
          setup: `CREATE TABLE jobs (job_id int PRIMARY KEY, status text NOT NULL, created_at timestamp NOT NULL);
INSERT INTO jobs VALUES
  (1, 'done',    '2025-11-20 09:00'),
  (2, 'queued',  '2025-11-20 09:05'),
  (3, 'running', '2025-11-20 09:06'),
  (4, 'queued',  '2025-11-20 09:07'),
  (5, 'queued',  '2025-11-20 09:10'),
  (6, 'queued',  '2025-11-20 09:02');`,
          check: `SELECT job_id, status FROM jobs ORDER BY job_id`,
          hints: ['안쪽: SELECT job_id FROM jobs WHERE status = \'queued\' ORDER BY created_at, job_id LIMIT 2 FOR UPDATE SKIP LOCKED', '바깥: UPDATE jobs SET status = \'running\' WHERE job_id IN (…) RETURNING job_id', 'job_id순이 아니라 created_at순입니다. 6번 작업이 가장 오래되었습니다.'],
          solution: `UPDATE jobs SET status = 'running'
WHERE job_id IN (
  SELECT job_id FROM jobs
  WHERE status = 'queued'
  ORDER BY created_at, job_id
  LIMIT 2
  FOR UPDATE SKIP LOCKED
)
RETURNING job_id;`,
          explain: 'SKIP LOCKED가 없으면 워커들이 같은 "가장 오래된 작업" 앞에 줄을 서서 한 번에 하나씩만 일합니다. SKIP LOCKED는 잠긴 행을 건너뛰어 워커마다 다른 작업을 가져가게 합니다. 별도의 메시지 큐 없이 PostgreSQL만으로 작업 큐를 만드는 표준 방법입니다.',
          wrong: [`UPDATE jobs SET status = 'running' WHERE job_id IN (SELECT job_id FROM jobs WHERE status = 'queued' ORDER BY job_id LIMIT 2)`],
        },
        {
          id: 'd04-p3',
          prompt: `장애 대응 중입니다. **현재 세션이 테이블에 잡고 있는 락**을 조회하세요. public 스키마의 일반 테이블(pg_class.relkind = 'r')만, 테이블 이름과 락 모드를 이름순·모드순으로. (채점 환경이 미리 세 테이블에 서로 다른 락을 잡아 두었습니다.)`,
          columns: 'table_name, mode',
          ordered: true,
          setup: `UPDATE accounts SET balance = balance WHERE account_id = 1;
LOCK TABLE employees IN SHARE MODE;
ALTER TABLE categories ADD COLUMN note text;`,
          hints: ['pg_locks l JOIN pg_class c ON c.oid = l.relation JOIN pg_namespace n ON n.oid = c.relnamespace', `WHERE l.pid = pg_backend_pid() AND l.locktype = 'relation'`, `인덱스(relkind = 'i')와 시스템 카탈로그를 빼려면 n.nspname = 'public' AND c.relkind = 'r'`],
          solution: `SELECT c.relname AS table_name, l.mode
FROM pg_locks l
JOIN pg_class c     ON c.oid = l.relation
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE l.pid = pg_backend_pid()
  AND l.locktype = 'relation'
  AND n.nspname = 'public'
  AND c.relkind = 'r'
ORDER BY table_name, mode;`,
          explain: 'UPDATE는 ROW EXCLUSIVE, LOCK TABLE … IN SHARE MODE는 SHARE, ALTER TABLE은 ACCESS EXCLUSIVE를 잡습니다. 실제 장애에서는 pid 조건을 빼고 granted = false인 줄(기다리는 세션)부터 찾습니다.',
          wrong: [`SELECT c.relname AS table_name, l.mode FROM pg_locks l JOIN pg_class c ON c.oid = l.relation WHERE l.pid = pg_backend_pid() AND l.locktype = 'relation' ORDER BY 1, 2`],
        },
      ],
      paper: {
        task: `1. 데드락을 그리세요. 두 세션 A, B의 타임라인(4단계)을 그리고, 그 옆에 대기 그래프(A → B, B → A 화살표)를 그립니다. 화살표의 뜻은 "~를 기다린다"입니다.
2. 같은 작업을 두 세션 모두 "id 오름차순으로 잠근다"로 바꿔 다시 그리세요. 원이 생기지 않는 이유를 한 문장으로.
3. 락 큐 시나리오를 외워서 적으세요: 열린 채 방치된 SELECT 트랜잭션 → ALTER TABLE → 뒤따르는 SELECT들. 각 세션이 원하는 락 모드 이름도 함께.
4. 표를 채우세요. 같은 테이블에서 동시에 실행될 수 있으면 O, 한쪽이 기다리면 X.

| | SELECT | UPDATE (다른 행) | UPDATE (같은 행) | ALTER TABLE |
|---|---|---|---|---|
| SELECT | | | | |
| UPDATE | | | | |`,
      },
      speak: {
        q: 'What is a deadlock, how does the database handle it, and how can you prevent it?',
        vocab: [['deadlock', '교착 상태'], ['wait for each other', '서로를 기다리다'], ['detect', '감지하다'], ['abort', '(트랜잭션을) 중단시키다'], ['lock ordering', '락을 잡는 순서'], ['hold a lock', '락을 쥐고 있다']],
        frames: ['A deadlock happens when …', 'PostgreSQL detects … and aborts …', 'To prevent it, all code should …'],
        model: 'A deadlock happens when two transactions wait for each other. For example, transaction A locks row one and wants row two, while transaction B locks row two and wants row one. Neither of them can continue. PostgreSQL detects this cycle after a short timeout and aborts one of the transactions. The application should retry that transaction. To prevent deadlocks, all code should lock rows in the same order, and transactions should be short.',
        ko: '데드락은 두 트랜잭션이 서로를 기다릴 때 발생합니다. 예를 들어 트랜잭션 A가 1번 행을 잠그고 2번 행을 원하는데, 트랜잭션 B는 2번 행을 잠그고 1번 행을 원하는 경우입니다. 둘 다 진행할 수 없습니다. PostgreSQL은 짧은 타임아웃 뒤에 이 원을 감지하고 트랜잭션 하나를 중단시킵니다. 애플리케이션은 그 트랜잭션을 재시도해야 합니다. 데드락을 예방하려면 모든 코드가 같은 순서로 행을 잠가야 하고, 트랜잭션은 짧아야 합니다.',
      },
    },

    // ─────────────────────────────────────────────────────────────────────
    {
      id: 'd05-wal-recovery',
      title: 'WAL과 장애 복구',
      en: 'Write-ahead logging and crash recovery',
      minutes: 45,
      cmu: 'L21 Database Logging · L22 Database Recovery · L04 Buffer Pool',
      read: `
### 문제: 메모리는 빠르지만 전원이 나가면 사라진다
행을 고칠 때마다 데이터 파일의 해당 페이지를 디스크에 바로 쓰면(랜덤 쓰기) 너무 느립니다. 그래서 수정은 먼저 메모리의 **버퍼 풀(shared buffers)** 에서만 일어나고, 바뀐 페이지(dirty page)는 나중에 디스크로 내려갑니다. 그런데 그 전에 서버가 죽으면?

### 해법: Write-Ahead Logging
**규칙 1: 데이터 페이지를 디스크에 쓰기 전에, 그 변경을 기록한 로그(WAL)를 먼저 디스크에 쓴다.**
**규칙 2: COMMIT은 그 트랜잭션의 WAL이 디스크에 안전하게 기록(flush)된 뒤에야 성공을 돌려준다.**

~~~
UPDATE 실행
  1. 버퍼 풀의 페이지를 수정 (메모리)        → dirty page
  2. 변경 내용을 WAL 버퍼에 기록 (메모리)
COMMIT
  3. WAL을 디스크에 flush + fsync           ← 여기까지 끝나야 "커밋 완료"
  … 나중에 …
  4. checkpoint나 background writer가 dirty page를 데이터 파일에 기록
~~~
WAL은 파일 끝에 이어 쓰는 **순차 쓰기**라서 빠릅니다. 느린 랜덤 쓰기는 뒤로 미룹니다.

### 장애 복구 (crash recovery)
재시작하면 PostgreSQL은 **마지막 checkpoint의 redo 지점부터 WAL을 다시 실행(redo)** 합니다. 디스크에 못 내려갔던 변경이 되살아납니다.
- 커밋된 트랜잭션: 커밋 기록이 WAL에 있으므로 복구된다 → **Durability**
- 커밋 못 한 트랜잭션: 변경은 redo되지만 커밋 기록이 없으므로 MVCC가 그 버전들을 **보이지 않는 것**으로 취급한다 → **Atomicity**

> 교과서의 ARIES(CMU L22)는 분석 → redo → undo 세 단계입니다. PostgreSQL에는 **undo 단계가 없습니다.** 옛 버전이 테이블에 그대로 남아 있어서 되돌릴 것이 없기 때문입니다. 그 대가가 VACUUM입니다.

### 용어
| 용어 | 뜻 |
|---|---|
| LSN (log sequence number) | WAL 안의 위치. 계속 커지는 주소. 예: 0/3F9D6A8 |
| checkpoint | 그 시점의 dirty page를 모두 디스크에 쓰고 "복구는 여기부터 redo하면 된다"는 지점을 남긴다 |
| full page write | checkpoint 후 어떤 페이지를 처음 고칠 때 페이지 전체를 WAL에 기록 (반쯤 쓰인 페이지에 대비) |
| fsync | OS 캐시가 아니라 저장 장치까지 실제로 쓰게 하는 호출. **끄면 durability가 사라진다** |
| synchronous_commit | off면 flush를 기다리지 않고 커밋 응답. 빨라지지만 장애 시 마지막 커밋 몇 개를 잃을 수 있다 (데이터가 깨지지는 않음) |

checkpoint가 잦으면 I/O 부하가 커지고, 드물면 복구할 WAL이 길어져 복구 시간이 늘어납니다. [[checkpoint_timeout]]과 [[max_wal_size]]가 이 균형을 정합니다.

WAL은 복구만을 위한 것이 아닙니다. **복제(replication)** 와 **시점 복구(PITR)** 도 같은 WAL을 다른 곳에서 재생하는 것입니다(다음 레슨).
`,
      follow: {
        steps: [
          { say: 'WAL의 현재 위치(LSN)를 봅니다. 한 번 더 실행해도 쓰기가 없으면 그대로입니다.', sql: `SELECT pg_current_wal_lsn() AS current_lsn;` },
          { say: '1만 행을 INSERT 하면서 WAL이 얼마나 생기는지 잽니다. 시작 LSN을 표에 적어 두고 끝난 뒤의 LSN과 차이를 구합니다.', sql: `CREATE TABLE wal_demo (id int, pad text);
CREATE TABLE lsn_mark AS SELECT pg_current_wal_lsn() AS lsn;

INSERT INTO wal_demo SELECT g, repeat('x', 100) FROM generate_series(1, 10000) g;

SELECT lsn AS before_lsn,
       pg_current_wal_lsn() AS after_lsn,
       pg_size_pretty(pg_wal_lsn_diff(pg_current_wal_lsn(), lsn)) AS wal_generated
FROM lsn_mark;`, note: '데이터 약 1MB를 넣는 데 그와 비슷하거나 더 많은 WAL이 생깁니다. 모든 변경이 로그에 한 번 더 기록되기 때문입니다.' },
          { say: 'UNLOGGED 테이블은 WAL을 쓰지 않습니다. 같은 INSERT의 WAL 양을 비교하세요. 대신 장애가 나면 테이블이 **비워집니다**.', sql: `CREATE UNLOGGED TABLE wal_demo_unlogged (id int, pad text);
UPDATE lsn_mark SET lsn = pg_current_wal_lsn();

INSERT INTO wal_demo_unlogged SELECT g, repeat('x', 100) FROM generate_series(1, 10000) g;

SELECT pg_size_pretty(pg_wal_lsn_diff(pg_current_wal_lsn(), lsn)) AS wal_generated_unlogged
FROM lsn_mark;`, note: '빠른 대신 durability가 없습니다. 다시 만들 수 있는 임시·스테이징 데이터에만 씁니다.' },
          { say: '버퍼 풀을 들여다봅니다. 방금 쓴 페이지들은 메모리에서만 바뀐 dirty 상태입니다. 아직 데이터 파일에는 없고, WAL에만 있습니다.', sql: `CREATE EXTENSION IF NOT EXISTS pg_buffercache;

SELECT c.relname, count(*) AS buffers, count(*) FILTER (WHERE b.isdirty) AS dirty
FROM pg_buffercache b
JOIN pg_class c ON b.relfilenode = pg_relation_filenode(c.oid)
WHERE c.relname IN ('wal_demo', 'orders', 'events')
GROUP BY c.relname
ORDER BY c.relname;` },
          { say: 'CHECKPOINT를 강제로 실행합니다. dirty page가 모두 디스크로 내려가 0이 됩니다. pg_control_checkpoint()의 redo_lsn이 "다음 복구의 시작점"입니다.', sql: `CHECKPOINT;

SELECT c.relname, count(*) AS buffers, count(*) FILTER (WHERE b.isdirty) AS dirty
FROM pg_buffercache b
JOIN pg_class c ON b.relfilenode = pg_relation_filenode(c.oid)
WHERE c.relname IN ('wal_demo', 'orders', 'events')
GROUP BY c.relname
ORDER BY c.relname;

SELECT checkpoint_lsn, redo_lsn FROM pg_control_checkpoint();` },
          { say: 'WAL과 durability를 정하는 설정들을 봅니다.', sql: `SELECT name, setting, unit
FROM pg_settings
WHERE name IN ('fsync', 'synchronous_commit', 'full_page_writes', 'wal_level',
               'checkpoint_timeout', 'max_wal_size', 'shared_buffers')
ORDER BY name;`, note: '이 브라우저 엔진은 fsync가 off입니다(브라우저 메모리 위에서 돌기 때문). 운영 서버에서 fsync = off는 "장애 시 데이터가 깨져도 좋다"는 뜻이므로 절대 쓰지 않습니다.' },
          { say: '진짜 장애 복구를 **터미널**에서 봅니다. 컨테이너를 띄우고(첫 줄), 5초쯤 뒤 둘째 줄로 psql에 접속합니다(세션 A).', sql: DOCKER_UP, terminal: 'shell', note: 'Docker Desktop이 실행 중이어야 합니다.' + PAGER_TIP },
          { say: '행 하나는 커밋하고, 하나는 커밋하지 않은 채 트랜잭션을 열어 둡니다. psql 창은 그대로 두세요.', sql: `CREATE TABLE crash_test (id int);
INSERT INTO crash_test VALUES (1);     -- 자동 커밋됨

BEGIN;
INSERT INTO crash_test VALUES (2);     -- 커밋하지 않는다
SELECT * FROM crash_test;              -- 이 세션에는 1, 2가 보인다`, terminal: 'A' },
          { say: '다른 터미널 창에서 서버를 강제로 죽였다가(SIGKILL — 정상 종료 절차 없음) 다시 켜고 로그를 봅니다.', sql: `docker kill pg-dojo
docker start pg-dojo
docker logs --tail 12 pg-dojo`, terminal: 'shell', note: '로그에서 찾을 문구: "database system was not properly shut down; automatic recovery in progress" → "redo starts at …" → "redo done at …" → "database system is ready to accept connections". 이것이 WAL redo입니다. 세 줄을 한꺼번에 붙여 넣으면 복구가 끝나기 전이라 재시작 전의 로그만 보일 수 있습니다. 그럴 때는 2~3초 뒤 logs 명령만 다시 실행하세요.' },
          { say: '복구가 끝난 DB를 조회합니다. 커밋된 1은 살아 있고, 커밋하지 못한 2는 없습니다. Durability와 Atomicity를 한 번에 확인했습니다.', sql: `docker exec pg-dojo psql -U postgres -c "SELECT * FROM crash_test"`, terminal: 'shell', note: '"the database system is starting up" 오류가 나오면 복구 중이니 잠시 뒤 다시 실행하세요.' },
          { say: '컨테이너를 지웁니다.', sql: DOCKER_DOWN, terminal: 'shell', note: DOCKER_DOWN_NOTE },
        ],
      },
      problems: [
        {
          id: 'd05-p1',
          prompt: '**복구 분석.** wal_log는 단순화한 WAL입니다(lsn, xid, op, page, new_val). 서버가 LSN 130 직후에 죽었습니다. 로그만 보고 각 트랜잭션을 판정하세요: COMMIT 기록이 있으면 \'committed\', 없으면 \'lost\'. xid순.',
          columns: 'xid, outcome',
          ordered: true,
          setup: WAL_SETUP,
          hints: ['CHECKPOINT 레코드는 xid가 NULL입니다. 먼저 제외하세요.', 'GROUP BY xid 후 "이 그룹에 COMMIT이 하나라도 있나?"', `CASE WHEN bool_or(op = 'COMMIT') THEN 'committed' ELSE 'lost' END`],
          solution: `SELECT xid,
       CASE WHEN bool_or(op = 'COMMIT') THEN 'committed' ELSE 'lost' END AS outcome
FROM wal_log
WHERE xid IS NOT NULL
GROUP BY xid
ORDER BY xid;`,
          explain: '트랜잭션의 운명은 단 하나의 사실로 결정됩니다: **COMMIT 레코드가 디스크의 WAL에 있는가.** 502는 checkpoint 전에 시작해 그 뒤에도 쓰고 있었지만 커밋 기록이 없으므로 잃습니다.',
        },
        {
          id: 'd05-p2',
          prompt: '같은 로그에서, 복구가 끝난 뒤 각 페이지에 **보여야 하는 값**을 구하세요: 커밋된 트랜잭션의 UPDATE 중 LSN이 가장 큰 레코드의 new_val. 커밋된 변경이 하나도 없는 페이지는 제외합니다.',
          columns: 'page, new_val',
          setup: WAL_SETUP,
          hints: [`커밋된 xid 집합: SELECT xid FROM wal_log WHERE op = 'COMMIT'`, '페이지별 "마지막 한 행"은 DISTINCT ON (page) … ORDER BY page, lsn DESC', `WHERE op = 'UPDATE' AND xid IN (…)`],
          solution: `SELECT DISTINCT ON (page) page, new_val
FROM wal_log
WHERE op = 'UPDATE'
  AND xid IN (SELECT xid FROM wal_log WHERE op = 'COMMIT')
ORDER BY page, lsn DESC;`,
          explain: '페이지 D에는 504가 99를 썼지만 504는 커밋하지 못했으므로 501이 쓴 7이 유효합니다. 페이지 B와 C는 커밋된 변경이 없어 로그만으로는 값을 알 수 없습니다(원래 값 그대로).',
          wrong: [`SELECT DISTINCT ON (page) page, new_val FROM wal_log WHERE op = 'UPDATE' ORDER BY page, lsn DESC`],
        },
        {
          id: 'd05-p3',
          prompt: '같은 로그에서, 재시작한 서버가 **redo로 다시 실행할 UPDATE 레코드**의 lsn과 xid를 구하세요. 규칙: 마지막 CHECKPOINT 이전의 변경은 이미 데이터 파일에 있으므로, 그 **이후**의 UPDATE를 커밋 여부와 상관없이 모두 다시 실행합니다. lsn순.',
          columns: 'lsn, xid',
          ordered: true,
          setup: WAL_SETUP,
          hints: [`마지막 checkpoint의 위치: SELECT max(lsn) FROM wal_log WHERE op = 'CHECKPOINT'`, `WHERE op = 'UPDATE' AND lsn > (…)`],
          solution: `SELECT lsn, xid
FROM wal_log
WHERE op = 'UPDATE'
  AND lsn > (SELECT max(lsn) FROM wal_log WHERE op = 'CHECKPOINT')
ORDER BY lsn;`,
          explain: 'redo는 "역사를 그대로 반복"합니다. 커밋하지 못한 502와 504의 변경도 다시 실행됩니다. PostgreSQL에서는 그 버전들이 커밋 기록이 없어 보이지 않을 뿐이고, 나중에 VACUUM이 치웁니다. checkpoint가 오래전일수록 이 목록이 길어져 복구 시간이 늘어납니다.',
        },
      ],
      paper: {
        task: `1. WAL의 두 규칙을 외워서 한국어와 영어로 한 문장씩 적으세요. (힌트: "before the data page", "before reporting commit")
2. 가로 타임라인을 그리세요: T1 시작 → T1 커밋 → CHECKPOINT → T2 시작 → T2 커밋 → T3 시작 → (크래시). 그 위에 표시하세요: redo가 시작되는 지점, redo되는 구간, T1 / T2 / T3 각각의 운명과 그 이유.
3. 한 문장씩 답하세요.
   - 데이터 페이지를 바로 쓰는 것보다 WAL을 먼저 쓰는 것이 왜 더 빠른가?
   - checkpoint를 아주 자주 하면 무엇이 좋아지고 무엇이 나빠지는가?
   - synchronous_commit = off 와 fsync = off 의 위험은 어떻게 다른가?`,
      },
      speak: {
        q: 'What is write-ahead logging, and how does it make a database durable?',
        vocab: [['write-ahead log (WAL)', '선행 기록 로그'], ['flush to disk', '디스크에 내려쓰다'], ['checkpoint', '체크포인트'], ['replay / redo', '(로그를) 다시 실행하다'], ['sequential write', '순차 쓰기'], ['crash recovery', '장애 복구']],
        frames: ['Write-ahead logging means that …', 'When a transaction commits, … and only then …', 'If the server crashes, …'],
        model: 'Write-ahead logging means that every change is written to a log before it is written to the data files. When a transaction commits, the database flushes the log to disk, and only then reports success. The data pages can be written later, because the log already has the information. If the server crashes, the database replays the log from the last checkpoint and restores every committed change. This is fast because the log is written sequentially. The same log is also used for replication and point-in-time recovery.',
        ko: 'Write-ahead logging은 모든 변경을 데이터 파일에 쓰기 전에 먼저 로그에 쓴다는 뜻입니다. 트랜잭션이 커밋되면 데이터베이스는 로그를 디스크에 내려쓰고, 그 다음에야 성공을 알립니다. 데이터 페이지는 나중에 써도 됩니다. 로그에 이미 정보가 있기 때문입니다. 서버가 죽으면 데이터베이스는 마지막 체크포인트부터 로그를 다시 실행해서 커밋된 모든 변경을 복원합니다. 로그는 순차적으로 쓰이기 때문에 빠릅니다. 같은 로그가 복제와 시점 복구에도 쓰입니다.',
      },
    },

    // ─────────────────────────────────────────────────────────────────────
    {
      id: 'd06-backup-replication',
      title: '백업, 복제, 고가용성',
      en: 'Backup, replication and high availability',
      minutes: 40,
      cmu: 'L22 Database Recovery · L23–L24 Distributed Databases',
      read: `
### 백업의 두 종류
| | 논리 백업 (logical) | 물리 백업 (physical) |
|---|---|---|
| 도구 | [[pg_dump]], [[pg_dumpall]] | [[pg_basebackup]], pgBackRest, Barman |
| 내용 | 데이터를 다시 만드는 SQL (또는 그에 준하는 아카이브) | 데이터 디렉터리의 파일 복사본 + WAL |
| 단위 | 테이블·스키마·DB 하나씩 가능 | 서버(클러스터) 전체 |
| 복원 속도 | 느림 (행을 다시 넣고 인덱스를 다시 만든다) | 빠름 (파일 복사 + WAL 재생) |
| 다른 메이저 버전으로 | 가능 (업그레이드에 사용) | 불가능 |
| 시점 복구 (PITR) | 불가능 — 덤프를 뜬 시점으로만 | 가능 |

### PITR — "어제 오후 3시 12분으로 돌려 주세요"
~~~
base backup (일 03:00) ───── WAL 아카이브 (끊김 없이 계속 쌓임) ─────► 현재
                                        ▲
                    복구 목표: 수 15:12 (실수로 DELETE 하기 직전)

복구 = base backup을 풀고 → 목표 시점까지 WAL을 재생
~~~
물리 백업 하나와 그 이후의 **끊김 없는 WAL 아카이브**가 있으면 그 사이 어느 시점으로든 갈 수 있습니다.

### 복제 (replication)
| | 스트리밍(물리) 복제 | 논리 복제 |
|---|---|---|
| 무엇을 보내나 | WAL 바이트 그대로 | 행 단위 변경 (INSERT / UPDATE / DELETE) |
| 받는 쪽 | 서버 전체의 읽기 전용 복사본 (standby) | 선택한 테이블, 쓰기도 가능한 다른 DB |
| 용도 | 고가용성(failover), 읽기 분산 | 무중단 메이저 업그레이드, 일부 테이블 동기화, CDC |

- **비동기(async)** 복제(기본): primary가 standby를 기다리지 않는다. 빠르지만 failover 때 마지막 몇 건을 잃을 수 있다.
- **동기(sync)** 복제: standby가 WAL을 받았다고 확인해야 커밋이 끝난다. 잃지 않지만 느려지고, standby가 죽으면 쓰기가 멈출 수 있다.
- **복제는 백업이 아닙니다.** 실수로 실행한 DROP TABLE도 1초 안에 standby에 그대로 복제됩니다.

### 목표를 숫자로: RPO와 RTO
- **RPO** (recovery point objective): 장애 시 **잃어도 되는 데이터의 최대 시간**. 하루 한 번 덤프 → 최대 24시간. WAL 아카이브 → 몇 분 이하.
- **RTO** (recovery time objective): **복구에 걸려도 되는 최대 시간**. 수백 GB 덤프 복원은 몇 시간, standby로 failover는 수십 초.

### 커넥션 풀링
PostgreSQL은 **커넥션 하나가 프로세스 하나**입니다. 커넥션이 수천 개면 메모리와 문맥 전환 비용으로 서버가 느려집니다. 애플리케이션과 DB 사이에 **PgBouncer** 같은 풀러를 두어 적은 수의 실제 커넥션을 돌려 씁니다.

> DBA의 제1원칙: **복원해 보지 않은 백업은 백업이 아니다.** 정기적으로 실제 복원 훈련을 합니다.
`,
      follow: {
        steps: [
          { say: '논리 백업의 본질은 "데이터를 다시 만드는 SQL"입니다. pg_dump가 만드는 것과 같은 모양의 줄을 직접 만들어 봅니다.', sql: `SELECT format('INSERT INTO accounts VALUES (%s, %L, %s);', account_id, owner, balance) AS dump_line
FROM accounts
ORDER BY account_id;` },
          { say: '백업 계획의 출발점은 크기입니다. DB 전체 크기와 가장 큰 테이블들을 봅니다. 이 숫자가 백업 시간과 복원 시간(RTO)을 좌우합니다.', sql: `SELECT pg_size_pretty(pg_database_size(current_database())) AS db_size;

SELECT relname, pg_size_pretty(pg_total_relation_size(relid)) AS total_size
FROM pg_stat_user_tables
ORDER BY pg_total_relation_size(relid) DESC
LIMIT 5;` },
          { say: '복제 관련 설정과, 이 서버가 primary인지 standby인지 확인합니다. pg_is_in_recovery()가 false면 primary입니다.', sql: `SELECT name, setting
FROM pg_settings
WHERE name IN ('wal_level', 'max_wal_senders', 'archive_mode', 'hot_standby', 'synchronous_standby_names')
ORDER BY name;

SELECT pg_is_in_recovery() AS is_standby;`, note: 'archive_mode = off면 WAL 아카이브가 없으므로 PITR을 할 수 없습니다. synchronous_standby_names가 비어 있으면 모든 복제는 비동기입니다.' },
          { say: '아주 작은 복원 훈련: 백업 사본을 만들고, 사고를 내고, 복원하고, **검증**합니다. 이 네 단계가 한 세트입니다.', sql: `CREATE TABLE accounts_backup AS TABLE accounts;

DELETE FROM accounts WHERE account_id >= 3;          -- 사고
SELECT count(*) AS rows_after_accident FROM accounts;

INSERT INTO accounts
SELECT * FROM accounts_backup b
WHERE NOT EXISTS (SELECT 1 FROM accounts a WHERE a.account_id = b.account_id);

SELECT * FROM accounts ORDER BY account_id;          -- 검증` },
          { say: '진짜 도구는 **터미널**에서 씁니다. 컨테이너를 띄우고(첫 줄) 5초쯤 기다린 뒤, shop 데이터베이스와 테이블을 만듭니다.', sql: `docker run --name pg-dojo -e POSTGRES_PASSWORD=dojo -p 54329:5432 -d postgres:18
docker exec pg-dojo psql -U postgres -c "CREATE DATABASE shop"
docker exec pg-dojo psql -U postgres -d shop -c "CREATE TABLE items (id int PRIMARY KEY, name text); INSERT INTO items VALUES (1,'tent'),(2,'stove'),(3,'lamp')"`, terminal: 'shell', note: 'Docker Desktop이 실행 중이어야 합니다. 둘째 줄이 접속 오류를 내면 몇 초 뒤 다시 실행하세요.' },
          { say: '논리 백업: pg_dump로 custom 형식(-Fc) 덤프를 뜨고, pg_restore -l 로 안에 무엇이 들었는지 목차를 봅니다.', sql: `docker exec pg-dojo pg_dump -U postgres -d shop -Fc -f /tmp/shop.dump
docker exec pg-dojo pg_restore -l /tmp/shop.dump`, terminal: 'shell', note: '목차에 TABLE items, TABLE DATA items, CONSTRAINT items_pkey가 보입니다. 정의·데이터·제약이 따로 들어 있어 원하는 것만 골라 복원할 수 있습니다.' },
          { say: '사고를 내고 복원합니다. 마지막 줄의 SELECT가 3행을 돌려주면 복원 훈련 성공입니다.', sql: `docker exec pg-dojo psql -U postgres -d shop -c "DROP TABLE items"
docker exec pg-dojo pg_restore -U postgres -d shop /tmp/shop.dump
docker exec pg-dojo psql -U postgres -d shop -c "SELECT * FROM items ORDER BY id"`, terminal: 'shell' },
          { say: '물리 백업: pg_basebackup으로 서버 전체를 파일 단위로 복사합니다. 결과물에 데이터 파일(base)과 백업 중 생긴 WAL(pg_wal)이 함께 들어 있습니다.', sql: `docker exec pg-dojo pg_basebackup -U postgres -D /tmp/base -Ft -z -c fast -P
docker exec pg-dojo ls -lh /tmp/base`, terminal: 'shell', note: 'base.tar.gz, pg_wal.tar.gz, backup_manifest가 보입니다. 이 백업에 이후의 WAL 아카이브를 더하면 PITR이 가능해집니다.' },
          { say: '컨테이너를 지웁니다.', sql: DOCKER_DOWN, terminal: 'shell', note: DOCKER_DOWN_NOTE },
        ],
      },
      problems: [
        {
          id: 'd06-p1',
          prompt: `**우리의 실제 RPO는?** 장애가 **2025-11-20 15:30**에 났습니다. backup_history(backup_id, kind, finished_at, ok)에서 종류(kind)별로 **성공한(ok)** 마지막 백업 시각(last_ok)과, 그것으로 복구했을 때 잃는 구간(data_loss = 장애 시각 − last_ok)을 구하세요. 손실이 작은 순.`,
          columns: 'kind, last_ok, data_loss',
          ordered: true,
          setup: `CREATE TABLE backup_history (backup_id int PRIMARY KEY, kind text NOT NULL, finished_at timestamp NOT NULL, ok boolean NOT NULL);
INSERT INTO backup_history VALUES
  (1, 'pg_dump',     '2025-11-18 02:10', true),
  (2, 'pg_dump',     '2025-11-19 02:12', true),
  (3, 'pg_dump',     '2025-11-20 02:11', false),
  (4, 'base_backup', '2025-11-16 03:00', true),
  (5, 'wal_archive', '2025-11-20 15:25', true);`,
          hints: ['실패한 백업(ok = false)은 없는 것과 같습니다. WHERE ok', 'GROUP BY kind, max(finished_at)', `timestamp '2025-11-20 15:30' - max(finished_at) 는 interval이 됩니다.`],
          solution: `SELECT kind,
       max(finished_at) AS last_ok,
       timestamp '2025-11-20 15:30' - max(finished_at) AS data_loss
FROM backup_history
WHERE ok
GROUP BY kind
ORDER BY data_loss;`,
          explain: '어젯밤 덤프가 실패한 것을 아무도 몰랐다면 pg_dump만으로는 37시간 넘게 잃습니다. base backup에 WAL 아카이브를 더하면 손실은 5분입니다. 백업은 "돌렸다"가 아니라 "성공했고 복원된다"를 모니터링해야 합니다.',
          wrong: [`SELECT kind, max(finished_at) AS last_ok, timestamp '2025-11-20 15:30' - max(finished_at) AS data_loss FROM backup_history GROUP BY kind ORDER BY data_loss`],
        },
        {
          id: 'd06-p2',
          prompt: `**복제 지연 점검.** replica_status는 실제 뷰 pg_stat_replication과 같은 컬럼(application_name, state, sent_lsn, replay_lsn, sync_state)을 가진 스냅숏입니다. replica별 재생 지연을 MB로 구하세요: lag_mb = (sent_lsn과 replay_lsn의 바이트 차이) ÷ 1024 ÷ 1024, 소수 첫째 자리 반올림. **16MB를 넘는 replica만**, 지연이 큰 순.`,
          columns: 'application_name, lag_mb',
          ordered: true,
          setup: `CREATE TABLE replica_status (application_name text PRIMARY KEY, state text, sent_lsn pg_lsn, replay_lsn pg_lsn, sync_state text);
INSERT INTO replica_status VALUES
  ('replica-seoul',  'streaming', '5/A0000000', '5/9FFFF000', 'sync'),
  ('replica-tokyo',  'streaming', '5/A0000000', '5/9C000000', 'async'),
  ('replica-report', 'streaming', '5/A0000000', '5/40000000', 'async');`,
          hints: ['pg_wal_lsn_diff(sent_lsn, replay_lsn) 은 두 LSN 사이의 바이트 수입니다.', 'round(… / 1024 / 1024, 1)', 'WHERE pg_wal_lsn_diff(sent_lsn, replay_lsn) > 16 * 1024 * 1024'],
          solution: `SELECT application_name,
       round(pg_wal_lsn_diff(sent_lsn, replay_lsn) / 1024 / 1024, 1) AS lag_mb
FROM replica_status
WHERE pg_wal_lsn_diff(sent_lsn, replay_lsn) > 16 * 1024 * 1024
ORDER BY lag_mb DESC;`,
          explain: 'LSN은 WAL 안의 바이트 주소이므로 두 LSN의 차이가 곧 "아직 적용하지 못한 WAL의 양"입니다. 지연이 큰 비동기 replica로 failover 하면 그만큼의 커밋을 잃습니다(그것이 그 순간의 RPO). 실제 서버에서는 같은 쿼리를 pg_stat_replication에 실행합니다.',
        },
      ],
      paper: {
        task: `1. 표를 덮고 논리 백업과 물리 백업의 차이를 다섯 줄로 적으세요: 도구, 단위, 복원 속도, 버전 간 이동, PITR 가능 여부.
2. PITR 타임라인을 그리세요: 일요일 03:00 base backup, 계속 쌓이는 WAL 아카이브, 수요일 15:13의 실수 DELETE. 복구에 필요한 것 두 가지와 "어디까지 재생할지"를 표시합니다.
3. 세 가지 구성의 RPO와 RTO를 대략적인 크기(초 / 분 / 시간)로 적고 이유를 한 줄씩 쓰세요.
   - (가) 매일 02:00 pg_dump만
   - (나) 주 1회 base backup + 연속 WAL 아카이브
   - (다) (나) + 동기 스트리밍 standby 1대
4. 한 문장으로: "복제가 있으니 백업은 필요 없다"가 틀린 이유는?`,
      },
      speak: {
        q: 'What is the difference between a logical backup and a physical backup, and what do RPO and RTO mean?',
        vocab: [['logical / physical backup', '논리 / 물리 백업'], ['restore', '복원하다'], ['point-in-time recovery', '시점 복구'], ['replication / standby', '복제 / 대기 서버'], ['afford to lose', '잃어도 감당할 수 있다'], ['failover', '장애 조치 (standby로 전환)']],
        frames: ['A logical backup … , while a physical backup …', 'RPO is how much … , and RTO is how long …', 'Replication is not a backup, because …'],
        model: 'A logical backup, like pg_dump, exports the data as SQL statements. It is flexible, because I can restore a single table or move to a newer version, but restoring a large database is slow. A physical backup copies the data files. Together with archived WAL, it allows point-in-time recovery. RPO is how much data we can afford to lose, and RTO is how long the recovery may take. Replication helps availability, but it is not a backup, because mistakes are replicated too. Finally, a backup is only real if we have tested the restore.',
        ko: 'pg_dump 같은 논리 백업은 데이터를 SQL 문으로 내보냅니다. 테이블 하나만 복원하거나 더 새로운 버전으로 옮길 수 있어서 유연하지만, 큰 데이터베이스를 복원하는 것은 느립니다. 물리 백업은 데이터 파일을 복사합니다. 아카이브된 WAL과 함께 쓰면 시점 복구가 가능합니다. RPO는 우리가 잃어도 감당할 수 있는 데이터의 양이고, RTO는 복구에 걸려도 되는 시간입니다. 복제는 가용성에 도움이 되지만 백업은 아닙니다. 실수도 함께 복제되기 때문입니다. 마지막으로, 백업은 복원을 시험해 봤을 때만 진짜입니다.',
      },
    },

    // ─────────────────────────────────────────────────────────────────────
    {
      id: 'd07-roles-security',
      title: '역할, 권한, 보안',
      en: 'Roles, privileges and security',
      minutes: 40,
      cmu: 'CMU 15-445에는 직접 대응하는 강의 없음 · PostgreSQL 문서 "Database Roles", "Privileges", "Row Security Policies"',
      read: `
### 역할(role)이 전부다
PostgreSQL에는 "사용자"와 "그룹"이 따로 없습니다. 둘 다 **role**입니다. 로그인할 수 있는 role이 사용자이고, 다른 role에게 부여되는 role이 그룹 역할을 합니다.

~~~sql
CREATE ROLE readonly NOLOGIN;                 -- 권한 묶음 (그룹)
GRANT SELECT ON orders, customers TO readonly;
CREATE ROLE mina LOGIN PASSWORD '…';          -- 사람 (사용자)
GRANT readonly TO mina;                       -- mina는 readonly의 권한을 물려받는다
~~~
권한은 **사람이 아니라 역할에** 주고, 사람은 역할에 넣었다 뺐다 합니다. 입사·퇴사·부서 이동이 한 줄로 끝납니다.

### 권한의 층
| 대상 | 권한 | 비고 |
|---|---|---|
| 데이터베이스 | CONNECT | |
| 스키마 | USAGE (안의 객체에 접근), CREATE | 테이블 권한이 있어도 스키마 USAGE가 없으면 접근할 수 없다 |
| 테이블 | SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES | 컬럼 단위도 가능: GRANT SELECT (name, city) ON … |
| 시퀀스 · 함수 | USAGE · EXECUTE | |

- **소유자(owner)** 와 **superuser**는 권한 검사를 받지 않습니다. 애플리케이션이 superuser로 접속하면 권한 체계 전체가 무의미해집니다.
- [[GRANT]]는 **지금 있는 객체**에만 적용됩니다. 앞으로 만들 테이블에도 자동으로 주려면 [[ALTER DEFAULT PRIVILEGES]]를 씁니다.
- 회수는 [[REVOKE]].

### 최소 권한 원칙 (least privilege)
각 역할에는 **일을 하는 데 필요한 최소한**만 줍니다. 분석가는 SELECT만, 애플리케이션은 자기 테이블의 DML만, DDL은 마이그레이션 전용 역할만.

### 행 수준 보안 (RLS)
테이블 권한이 "어느 테이블"을 정한다면 RLS는 "**어느 행**"을 정합니다.
~~~sql
ALTER TABLE customers ENABLE ROW LEVEL SECURITY;
CREATE POLICY kr_only ON customers FOR SELECT TO kr_manager
  USING (country = 'KR');
~~~
RLS를 켜면 정책이 허용한 행만 보입니다. **해당 역할에 맞는 정책이 하나도 없으면 아무 행도 보이지 않습니다**(default deny). 소유자와 superuser는 기본적으로 RLS를 건너뜁니다.

### SQL 인젝션
~~~
위험:  "SELECT * FROM users WHERE email = '" + 입력값 + "'"
       입력값이  x' OR '1'='1  이면  →  WHERE email = 'x' OR '1'='1'  →  모든 행

안전:  SELECT * FROM users WHERE email = $1     (입력값은 파라미터로 따로 보낸다)
~~~
**파라미터화된 쿼리**에서 입력값은 SQL 문법이 아니라 **값**으로만 취급됩니다. 문자열을 이어 붙여 SQL을 만들지 않는 것이 근본 대책이고, 최소 권한은 뚫렸을 때의 피해를 줄이는 두 번째 방어선입니다.
`,
      follow: {
        steps: [
          { say: '읽기 전용 분석가 역할을 만들고 두 테이블의 SELECT만 줍니다.', sql: `CREATE ROLE analyst NOLOGIN;
GRANT SELECT ON customers, orders TO analyst;` },
          { say: 'SET ROLE로 그 역할이 되어 봅니다. current_user가 바뀌고, 허용된 SELECT는 동작합니다.', sql: `SET ROLE analyst;
SELECT current_user, session_user;
SELECT count(*) FROM orders;` },
          { say: '지금은 analyst입니다. 데이터를 지우려 하면?', sql: `DELETE FROM orders;`, expectError: true, note: '"permission denied for table orders" — 실수든 공격이든, 권한이 없으면 일어나지 않습니다.' },
          { say: '권한을 받지 않은 테이블은 읽을 수도 없습니다.', sql: `SELECT count(*) FROM payments;`, expectError: true },
          { say: '원래 역할로 돌아와, analyst가 가진 권한을 함수로 점검합니다. 감사(audit)할 때 쓰는 방법입니다.', sql: `RESET ROLE;

SELECT has_table_privilege('analyst', 'orders', 'SELECT')   AS can_read_orders,
       has_table_privilege('analyst', 'orders', 'DELETE')   AS can_delete_orders,
       has_table_privilege('analyst', 'payments', 'SELECT') AS can_read_payments;

SELECT grantee, table_name, privilege_type
FROM information_schema.role_table_grants
WHERE grantee = 'analyst'
ORDER BY table_name, privilege_type;` },
          { say: '행 수준 보안: kr_manager는 한국 고객만 볼 수 있게 합니다. 정책이 없는 analyst는 같은 테이블에서 **0행**을 봅니다(default deny). 마지막에 RESET ROLE로 돌아와 전체를 다시 확인합니다.', sql: `CREATE ROLE kr_manager NOLOGIN;
GRANT SELECT ON customers TO kr_manager;
ALTER TABLE customers ENABLE ROW LEVEL SECURITY;
CREATE POLICY kr_only ON customers FOR SELECT TO kr_manager USING (country = 'KR');

SET ROLE kr_manager;
SELECT country, count(*) FROM customers GROUP BY country;

SET ROLE analyst;
SELECT count(*) AS analyst_sees FROM customers;

RESET ROLE;
SELECT country, count(*) FROM customers GROUP BY country ORDER BY country;` },
          { say: 'SQL 인젝션: 같은 악성 입력을 파라미터로 보낼 때(0행)와 문자열에 이어 붙였을 때(전체 행)를 비교합니다.', sql: `PREPARE find_customer(text) AS
  SELECT customer_id, name FROM customers WHERE email = $1;

EXECUTE find_customer('x'' OR ''1''=''1');

SELECT count(*) AS rows_leaked FROM customers WHERE email = 'x' OR '1'='1';`, note: '파라미터 버전에서 입력값 전체는 "그런 이메일 주소"라는 하나의 문자열일 뿐입니다. 이어 붙인 버전에서는 입력값이 WHERE 조건의 일부가 되어 버렸습니다.' },
        ],
      },
      problems: [
        {
          id: 'd07-p1',
          prompt: '리포트 도구용 역할 **report_reader**를 만드세요. 로그인 불가(NOLOGIN), orders와 order_items는 **SELECT만** 가능, 그 밖의 테이블(예: customers)은 접근 불가.',
          check: `SELECT has_table_privilege('report_reader', 'orders', 'SELECT')      AS orders_select,
       has_table_privilege('report_reader', 'order_items', 'SELECT') AS items_select,
       has_table_privilege('report_reader', 'orders', 'INSERT')      AS orders_insert,
       has_table_privilege('report_reader', 'customers', 'SELECT')   AS customers_select,
       (SELECT rolcanlogin FROM pg_roles WHERE rolname = 'report_reader') AS can_login`,
          hints: ['CREATE ROLE report_reader NOLOGIN;', 'GRANT SELECT ON orders, order_items TO report_reader;', 'GRANT ALL이나 ALL TABLES IN SCHEMA는 필요 이상을 줍니다.'],
          solution: `CREATE ROLE report_reader NOLOGIN;
GRANT SELECT ON orders, order_items TO report_reader;`,
          explain: '필요한 테이블과 필요한 동작만 나열하는 것이 최소 권한입니다. 사람 계정은 이 역할을 GRANT report_reader TO … 로 물려받게 합니다.',
          wrong: [`CREATE ROLE report_reader NOLOGIN; GRANT ALL ON orders, order_items TO report_reader`, `CREATE ROLE report_reader NOLOGIN; GRANT SELECT ON ALL TABLES IN SCHEMA public TO report_reader`],
        },
        {
          id: 'd07-p2',
          prompt: '고객 상담용 역할 **support_agent**(NOLOGIN)를 만들고, customers의 **customer_id, name, city 컬럼만** 읽을 수 있게 하세요. email 같은 개인정보 컬럼은 읽을 수 없어야 합니다.',
          check: `SELECT has_column_privilege('support_agent', 'customers', 'name', 'SELECT')  AS name_ok,
       has_column_privilege('support_agent', 'customers', 'city', 'SELECT')  AS city_ok,
       has_column_privilege('support_agent', 'customers', 'email', 'SELECT') AS email_ok,
       has_table_privilege('support_agent', 'customers', 'SELECT')           AS whole_table`,
          hints: ['컬럼 목록을 괄호로: GRANT SELECT (컬럼, …) ON 테이블 TO 역할', '테이블 전체에 SELECT를 주면 모든 컬럼이 열립니다.'],
          solution: `CREATE ROLE support_agent NOLOGIN;
GRANT SELECT (customer_id, name, city) ON customers TO support_agent;`,
          explain: '컬럼 단위 권한을 받은 역할이 SELECT * 를 실행하면 오류가 납니다. 허용된 컬럼만 나열해야 합니다. 개인정보를 뷰로 가리는 방법과 함께 자주 쓰입니다.',
          wrong: [`CREATE ROLE support_agent NOLOGIN; GRANT SELECT ON customers TO support_agent`],
        },
        {
          id: 'd07-p3',
          prompt: `**멀티 테넌트 격리.** tenant_notes(note_id, tenant, body)에 행 수준 보안을 켜고, 역할 app_user가 **세션 설정 app.tenant의 값과 tenant 컬럼이 같은 행만** 볼 수 있는 정책을 만드세요. 세션 설정은 current_setting('app.tenant')로 읽습니다. (채점은 app_user로 전환하고 app.tenant = 'acme'로 설정한 뒤 보이는 행으로 합니다. app_user 역할과 SELECT 권한은 준비되어 있습니다.)`,
          setup: `CREATE TABLE tenant_notes (note_id int PRIMARY KEY, tenant text NOT NULL, body text NOT NULL);
INSERT INTO tenant_notes VALUES
  (1, 'acme', 'renewal call'), (2, 'acme', 'invoice sent'),
  (3, 'globex', 'demo booked'), (4, 'initech', 'churn risk');
CREATE ROLE app_user NOLOGIN;
GRANT SELECT ON tenant_notes TO app_user;`,
          check: `SET LOCAL ROLE app_user;
SELECT set_config('app.tenant', 'acme', true);
SELECT note_id, tenant FROM tenant_notes ORDER BY note_id`,
          hints: ['ALTER TABLE tenant_notes ENABLE ROW LEVEL SECURITY;', 'CREATE POLICY 이름 ON tenant_notes FOR SELECT TO app_user USING (…);', `USING (tenant = current_setting('app.tenant'))`],
          solution: `ALTER TABLE tenant_notes ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON tenant_notes
  FOR SELECT TO app_user
  USING (tenant = current_setting('app.tenant'));`,
          explain: '애플리케이션은 요청마다 SET LOCAL app.tenant = … 만 하면 되고, WHERE tenant = … 를 빠뜨린 쿼리가 있어도 다른 고객사의 행은 보이지 않습니다. RLS만 켜고 정책을 만들지 않으면 0행이 보입니다(default deny).',
          wrong: [`ALTER TABLE tenant_notes ENABLE ROW LEVEL SECURITY`],
        },
      ],
      paper: {
        task: `1. 작은 쇼핑몰의 권한표를 설계하세요. 세로: 역할 4개(app_rw, analyst_ro, support_agent, migrator). 가로: 테이블 4개(customers, orders, payments, products). 칸마다 필요한 최소 권한(S / I / U / D / 없음)을 적습니다.
2. 그 표에서 analyst_ro 줄을 만드는 SQL을 외워서 쓰세요: CREATE ROLE, GRANT, 그리고 앞으로 만들 테이블에도 자동 적용되게 하는 문장.
3. 인젝션을 손으로 따라가 보세요. 코드가 "… WHERE email = '" + 입력 + "'" 이고 입력이 x' OR '1'='1 일 때, 완성된 SQL 문자열을 그대로 적고 WHERE 조건이 왜 항상 참인지 표시합니다.
4. 한 문장으로: 애플리케이션이 superuser로 접속하면 안 되는 이유는?`,
      },
      speak: {
        q: 'What is the principle of least privilege, and how do you apply it in PostgreSQL?',
        vocab: [['privilege / permission', '권한'], ['grant / revoke', '부여하다 / 회수하다'], ['role', '역할'], ['read-only', '읽기 전용'], ['row-level security', '행 수준 보안'], ['compromised', '(계정이) 탈취된']],
        frames: ['The principle of least privilege means that …', 'I grant privileges to roles, not to …', 'If an account is compromised, …'],
        model: 'The principle of least privilege means that every user gets only the permissions needed for the job, and nothing more. In PostgreSQL, I create a role for each job, for example a read-only analyst role, and I grant privileges to roles, not to individual people. The application should never connect as a superuser. For finer control, I can grant access to specific columns, or use row-level security to limit which rows a role can see. I also use parameterized queries to prevent SQL injection. If an account is compromised, least privilege limits the damage.',
        ko: '최소 권한 원칙은 모든 사용자가 일에 필요한 권한만 받고 그 이상은 받지 않는다는 뜻입니다. PostgreSQL에서는 일마다 역할을 만듭니다. 예를 들어 읽기 전용 분석가 역할입니다. 그리고 권한을 개인이 아니라 역할에 부여합니다. 애플리케이션은 절대 superuser로 접속하면 안 됩니다. 더 세밀하게 제어하려면 특정 컬럼에만 접근을 주거나, 행 수준 보안으로 역할이 볼 수 있는 행을 제한할 수 있습니다. SQL 인젝션을 막기 위해 파라미터화된 쿼리도 씁니다. 계정이 탈취되더라도 최소 권한이 피해를 제한합니다.',
      },
    },

    // ─────────────────────────────────────────────────────────────────────
    {
      id: 'd08-monitoring',
      title: '모니터링과 장애 진단',
      en: 'Monitoring and triage',
      minutes: 45,
      cmu: 'L04 Buffer Pool · L20 MVCC — 강의의 개념을 운영 지표로 관찰하기',
      read: `
### "DB가 느려요"를 받았을 때의 순서
감으로 튜닝하지 않습니다. **통계 뷰가 알려 주는 사실**부터 봅니다. PostgreSQL은 자기 상태를 [[pg_stat_*]] 뷰로 공개합니다.

| 순서 | 질문 | 어디를 보나 |
|---|---|---|
| 1 | 지금 무엇이 돌고 있나? 오래 걸리는 쿼리, 열린 채 방치된 트랜잭션은? | [[pg_stat_activity]] |
| 2 | 누가 누구를 막고 있나? | [[pg_blocking_pids()]], [[pg_locks]] |
| 3 | 전체 시간을 가장 많이 쓰는 쿼리는? | [[pg_stat_statements]] |
| 4 | 인덱스 없이 큰 테이블을 훑고 있나? | [[pg_stat_user_tables]] — seq_scan, seq_tup_read, idx_scan |
| 5 | dead tuple이 쌓였나? autovacuum이 돌고 있나? | [[pg_stat_user_tables]] — n_dead_tup, last_autovacuum |
| 6 | 무엇이 공간을 차지하나? 안 쓰는 인덱스는? | [[pg_total_relation_size()]], [[pg_stat_user_indexes]] |

### pg_stat_activity의 state 읽기
| state | 뜻 | 위험 신호 |
|---|---|---|
| active | 쿼리 실행 중 | query_start가 오래됨 → 느린 쿼리 |
| idle | 다음 명령을 기다리는 중 | 정상 (풀에서 쉬는 커넥션) |
| **idle in transaction** | BEGIN 후 아무것도 안 하는 중 | **가장 위험.** 락을 쥐고 VACUUM을 막는다 |

대응 수단: [[pg_cancel_backend(pid)]](실행 중인 쿼리만 취소), [[pg_terminate_backend(pid)]](세션 종료). 예방 설정: [[idle_in_transaction_session_timeout]], [[statement_timeout]].

### pg_stat_statements — 가장 값진 확장
상수만 다른 쿼리를 하나로 묶어(정규화) 호출 횟수·총 시간·평균 시간을 누적합니다. **총 시간(total_exec_time) 상위**부터 봅니다. 한 번에 2초 걸리는 쿼리보다, 5ms짜리가 하루 천만 번 도는 쪽이 더 큰 문제일 때가 많습니다.

### 숫자 해석의 함정
- 통계는 **마지막 리셋 이후의 누적값**입니다. 절대값보다 비율과 추세로 읽습니다.
- 작은 테이블의 seq scan은 정상입니다(인덱스보다 빠름). **큰 테이블인데 seq_tup_read가 거대**할 때만 인덱스 누락을 의심합니다.
- idx_scan = 0인 인덱스는 쓰기 비용만 내는 짐입니다. 단 PRIMARY KEY / UNIQUE 인덱스는 제약조건을 지키는 중이므로 지우면 안 됩니다.
- 외래 키 컬럼에는 인덱스가 **자동으로 생기지 않습니다.** 부모 행을 DELETE / UPDATE 할 때마다 자식 테이블을 전부 훑게 됩니다.

> 진단의 마지막 단계는 항상 같습니다: 범인 쿼리를 찾았으면 EXPLAIN (ANALYZE, BUFFERS)로 **근본 원인**을 확인하고 고친다.
`,
      follow: {
        steps: [
          { say: '지금 실행 중인 세션을 봅니다. 이 브라우저 엔진은 연결이 하나뿐이라 내 세션만 보이지만, 실제 서버에서도 똑같은 쿼리를 씁니다.', sql: `SELECT pid, state, wait_event_type,
       now() - xact_start  AS xact_age,
       now() - query_start AS query_age,
       left(query, 50) AS query
FROM pg_stat_activity
WHERE state <> 'idle'
ORDER BY xact_start;` },
          { say: '작은 워크로드를 돌린 뒤 테이블 통계를 봅니다. events는 user_id에 인덱스가 없어서 조회할 때마다 전체를 훑습니다. seq_tup_read가 그 증거입니다.', sql: `SELECT count(*) FROM events WHERE user_id = 42;
SELECT count(*) FROM events WHERE user_id = 7;
SELECT * FROM orders WHERE order_id = 100;

SELECT relname, seq_scan, seq_tup_read, idx_scan, n_live_tup
FROM pg_stat_user_tables
ORDER BY seq_tup_read DESC
LIMIT 5;`, note: 'events의 seq_tup_read는 조회 한 번마다 약 9.5만(테이블 전체 행 수)씩 늘어납니다. 한 사용자의 행 몇백 개를 찾으려고 매번 전부 읽는다는 뜻입니다. orders 조회는 기본 키 인덱스를 타므로 idx_scan만 늘어납니다.' },
          { say: '무엇이 공간을 차지하는지 봅니다. 테이블 본체(heap)와 인덱스를 나눠서 봅니다.', sql: `SELECT relname,
       pg_size_pretty(pg_total_relation_size(relid)) AS total,
       pg_size_pretty(pg_relation_size(relid))       AS heap,
       pg_size_pretty(pg_indexes_size(relid))        AS indexes
FROM pg_stat_user_tables
ORDER BY pg_total_relation_size(relid) DESC
LIMIT 5;` },
          { say: '쓸모없는 인덱스를 하나 만들고, "한 번도 쓰이지 않은 인덱스"를 찾는 쿼리로 잡아냅니다. 제약조건을 지키는 UNIQUE 인덱스는 제외합니다.', sql: `CREATE INDEX idx_events_device ON events (device);

SELECT s.relname, s.indexrelname, s.idx_scan,
       pg_size_pretty(pg_relation_size(s.indexrelid)) AS index_size
FROM pg_stat_user_indexes s
JOIN pg_index i ON i.indexrelid = s.indexrelid
WHERE s.idx_scan = 0 AND NOT i.indisunique
ORDER BY pg_relation_size(s.indexrelid) DESC;` },
          { say: 'pg_stat_statements를 켜고 통계를 초기화한 뒤 워크로드를 다시 돌립니다.', sql: `CREATE EXTENSION IF NOT EXISTS pg_stat_statements;
SELECT pg_stat_statements_reset() IS NOT NULL AS reset_done;

SELECT count(*) FROM events WHERE user_id = 42;
SELECT count(*) FROM events WHERE user_id = 99;
SELECT count(*) FROM events WHERE user_id = 7;
SELECT * FROM orders WHERE order_id = 100;` },
          { say: '총 실행 시간 순으로 봅니다. user_id 값이 서로 달랐던 세 쿼리가 $1로 정규화되어 **한 줄(calls = 3)** 로 묶인 것을 확인하세요.', sql: `SELECT calls,
       round(total_exec_time::numeric, 1) AS total_ms,
       round(mean_exec_time::numeric, 2)  AS mean_ms,
       rows,
       left(query, 60) AS query
FROM pg_stat_statements
WHERE query NOT LIKE '%pg_stat_%'
ORDER BY total_exec_time DESC
LIMIT 5;` },
          { say: 'dead tuple 감시: 일부 행을 UPDATE 한 뒤 dead 비율과 마지막 vacuum 시각을 봅니다. 이 브라우저 엔진에는 autovacuum 프로세스가 없어 시각이 NULL로 남습니다.', sql: `UPDATE order_items SET quantity = quantity WHERE order_id <= 2000;

SELECT relname, n_live_tup, n_dead_tup,
       round(100.0 * n_dead_tup / NULLIF(n_live_tup + n_dead_tup, 0), 1) AS dead_pct,
       last_vacuum, last_autovacuum
FROM pg_stat_user_tables
WHERE relname = 'order_items';`, note: '운영에서 dead_pct가 계속 높고 last_autovacuum이 오래됐다면, 오래 열린 트랜잭션이 VACUUM을 막고 있는지부터 확인합니다(1번 쿼리).' },
        ],
      },
      problems: [
        {
          id: 'd08-p1',
          prompt: `**문제 세션 찾기.** activity_snapshot은 **2025-11-20 15:30:00**에 찍은 pg_stat_activity 사본입니다(pid, usename, state, xact_start, query_start, query). 다음 중 하나에 해당하는 세션을 찾으세요: ① 'idle in transaction'이고 트랜잭션이 열린 지 5분 초과, ② 'active'이고 쿼리가 시작된 지 1분 초과. xact_age = 15:30:00 − xact_start, 오래된 순.`,
          columns: 'pid, state, xact_age',
          ordered: true,
          setup: `CREATE TABLE activity_snapshot (pid int PRIMARY KEY, usename text, state text, xact_start timestamp, query_start timestamp, query text);
INSERT INTO activity_snapshot VALUES
  (101, 'app',    'active',              '2025-11-20 15:29:58', '2025-11-20 15:29:58', 'SELECT * FROM products WHERE product_id = 12'),
  (102, 'app',    'idle in transaction', '2025-11-20 14:10:00', '2025-11-20 14:10:05', 'UPDATE orders SET status = ''refunded'' WHERE order_id = 77'),
  (103, 'report', 'active',              '2025-11-20 15:12:00', '2025-11-20 15:12:00', 'SELECT … FROM events e JOIN orders o …'),
  (104, 'app',    'idle',                NULL,                  '2025-11-20 15:29:40', 'COMMIT'),
  (105, 'etl',    'idle in transaction', '2025-11-20 15:28:30', '2025-11-20 15:28:31', 'INSERT INTO fact_sales SELECT …'),
  (106, 'app',    'active',              '2025-11-20 15:27:10', '2025-11-20 15:27:10', 'UPDATE orders SET status = ''completed'' WHERE order_id = 78');`,
          hints: [`timestamp '2025-11-20 15:30:00' - xact_start 는 interval입니다. interval '5 minutes'와 비교합니다.`, '두 조건을 괄호로 묶어 OR로 연결합니다.', 'ORDER BY xact_age DESC'],
          solution: `SELECT pid, state,
       timestamp '2025-11-20 15:30:00' - xact_start AS xact_age
FROM activity_snapshot
WHERE (state = 'idle in transaction'
       AND timestamp '2025-11-20 15:30:00' - xact_start > interval '5 minutes')
   OR (state = 'active'
       AND timestamp '2025-11-20 15:30:00' - query_start > interval '1 minute')
ORDER BY xact_age DESC;`,
          explain: '가장 먼저 처리할 것은 80분째 idle in transaction인 102입니다. orders 행의 락을 쥐고 있어 106의 UPDATE를 막고 있을 가능성이 크고, VACUUM도 막습니다. 실제 서버에서는 timestamp 상수 대신 now()를 씁니다.',
        },
        {
          id: 'd08-p2',
          prompt: `**테이블 건강 진단.** stat_snapshot은 pg_stat_user_tables 사본입니다(relname, n_live_tup, n_dead_tup, seq_scan, idx_scan). 테이블마다 dead_pct = 100 × dead ÷ (live + dead) (소수 첫째 자리 반올림)와 verdict를 구하세요. verdict 규칙: dead_pct가 20 이상이면 'vacuum', seq_scan > idx_scan 이고 n_live_tup이 50000 이상이면 'missing index?', 둘 다면 'both', 아니면 'ok'. relname순.`,
          columns: 'relname, dead_pct, verdict',
          ordered: true,
          setup: `CREATE TABLE stat_snapshot (relname text PRIMARY KEY, n_live_tup bigint, n_dead_tup bigint, seq_scan bigint, idx_scan bigint);
INSERT INTO stat_snapshot VALUES
  ('events',      950000, 12000, 48210,    310),
  ('orders',       90000, 61000,    12,  88000),
  ('order_items', 201000,  3000,     5, 150000),
  ('customers',     6000,   100,   900,     20),
  ('payments',     87000, 40000, 30000,     12);`,
          hints: ['정수 나눗셈을 피하려면 100.0을 곱합니다.', 'CASE는 위에서부터 처음 참인 가지를 고릅니다. 가장 좁은 조건(both)을 맨 위에 둡니다.', 'customers는 seq_scan이 더 많지만 작은 테이블이라 정상입니다.'],
          solution: `SELECT relname,
       round(100.0 * n_dead_tup / (n_live_tup + n_dead_tup), 1) AS dead_pct,
       CASE
         WHEN 100.0 * n_dead_tup / (n_live_tup + n_dead_tup) >= 20
              AND seq_scan > idx_scan AND n_live_tup >= 50000 THEN 'both'
         WHEN 100.0 * n_dead_tup / (n_live_tup + n_dead_tup) >= 20 THEN 'vacuum'
         WHEN seq_scan > idx_scan AND n_live_tup >= 50000 THEN 'missing index?'
         ELSE 'ok'
       END AS verdict
FROM stat_snapshot
ORDER BY relname;`,
          explain: '숫자를 규칙으로 바꾸는 것이 모니터링의 핵심입니다. 임계값(20%, 5만 행)은 조직마다 다르지만 "dead 비율"과 "큰 테이블의 seq scan"이라는 두 축은 어디서나 같습니다.',
        },
        {
          id: 'd08-p3',
          prompt: `**도전 — 인덱스 없는 외래 키 찾기.** 실습 DB의 실제 카탈로그를 조회해, public 스키마의 외래 키 중 **그 컬럼으로 시작하는 인덱스가 없는 것**을 모두 찾으세요. 사용할 카탈로그: pg_constraint(contype = 'f', conrelid, conkey), pg_attribute(attrelid, attnum, attname), pg_index(indrelid, indkey). 테이블 이름순, 컬럼 이름순.`,
          columns: 'table_name, column_name',
          ordered: true,
          hints: [`FROM pg_constraint c JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1] WHERE c.contype = 'f' AND c.connamespace = 'public'::regnamespace`, '테이블 이름은 c.conrelid::regclass::text', 'AND NOT EXISTS (SELECT 1 FROM pg_index i WHERE i.indrelid = c.conrelid AND i.indkey[0] = c.conkey[1])  — conkey는 1부터, indkey는 0부터 셉니다.'],
          solution: `SELECT c.conrelid::regclass::text AS table_name, a.attname AS column_name
FROM pg_constraint c
JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
WHERE c.contype = 'f'
  AND c.connamespace = 'public'::regnamespace
  AND NOT EXISTS (
    SELECT 1 FROM pg_index i
    WHERE i.indrelid = c.conrelid AND i.indkey[0] = c.conkey[1]
  )
ORDER BY table_name, column_name;`,
          explain: 'order_items.order_id는 기본 키 (order_id, line_no)의 첫 컬럼이라 목록에 없습니다. 나머지 외래 키는 전부 인덱스가 없습니다. 이 실습 DB에서 orders.customer_id나 events.user_id로 조회하면 느린 이유입니다. 새 DB를 넘겨받으면 가장 먼저 돌려 보는 점검 쿼리 중 하나입니다.',
        },
      ],
      paper: {
        task: `1. 표를 덮고 "DB가 느려요" 점검 순서 6단계를 외워서 적으세요. 단계마다 뷰(또는 함수) 이름과 꼭 볼 컬럼 1~2개.
2. 아래 pg_stat_activity 요약을 보고 답하세요. 어느 세션을 가장 먼저 조치해야 하나요? 무엇으로(cancel / terminate) 조치하고, 그 이유는?

| pid | state | xact_age | query |
|---|---|---|---|
| 201 | active | 00:00:02 | SELECT … FROM products |
| 202 | idle in transaction | 02:15:00 | UPDATE inventory … |
| 203 | active | 00:14:00 | UPDATE inventory … (wait_event_type = Lock) |
| 204 | idle | — | COMMIT |

3. 한 문장씩: ① 작은 테이블의 seq scan을 문제로 보지 않는 이유, ② idx_scan = 0인 인덱스를 지우기 전에 확인할 것, ③ 외래 키 컬럼에 인덱스가 필요한 이유.`,
      },
      speak: {
        q: 'A user tells you the database is slow. How do you investigate?',
        vocab: [['long-running query', '오래 실행 중인 쿼리'], ['idle in transaction', '트랜잭션을 열어 둔 채 쉬는 상태'], ['blocked by', '~에게 막힌'], ['sequential scan', '순차 스캔 (전체 훑기)'], ['root cause', '근본 원인'], ['statistics view', '통계 뷰']],
        frames: ['First, I look at … to see …', 'Then I check whether …', 'Finally, I … and fix the root cause.'],
        model: 'First, I look at pg_stat_activity to see what is running right now. I check for long-running queries and for sessions that are idle in transaction, because they hold locks and block vacuum. Second, I check whether any session is blocked by another one. Third, I use pg_stat_statements to find the queries that use the most total time. Then I look at the table statistics for large sequential scans and many dead tuples. Finally, I run EXPLAIN ANALYZE on the worst query and fix the root cause, for example by adding an index.',
        ko: '먼저 pg_stat_activity를 봐서 지금 무엇이 실행 중인지 확인합니다. 오래 실행 중인 쿼리와 idle in transaction 상태인 세션을 찾습니다. 그런 세션은 락을 쥐고 vacuum을 막기 때문입니다. 둘째로, 다른 세션에게 막혀 있는 세션이 있는지 확인합니다. 셋째로, pg_stat_statements로 총 시간을 가장 많이 쓰는 쿼리를 찾습니다. 그 다음 테이블 통계에서 큰 순차 스캔과 많은 dead tuple을 봅니다. 마지막으로 가장 나쁜 쿼리에 EXPLAIN ANALYZE를 실행하고 근본 원인을 고칩니다. 예를 들면 인덱스를 추가합니다.',
      },
    },
  ],
};
