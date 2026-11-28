// 원리 트랙 조각 3 — 트랜잭션 이론과 분산: 직렬 가능성 · 2PL/타임스탬프/OCC · WAL과 ARIES · 분산 데이터베이스
// 형식은 content/t5-internals.js 맨 위의 설명을 보세요. 본문 표기: **굵게**, [[인라인 코드]], ~~~sql, ~~~fig, | 표 |, > 주의
export default [
  // ─────────────────────────────────────────────────────────────────────
  {
    id: 'r11-serializability',
    title: '동시성 제어 이론 — 스케줄과 직렬 가능성',
    en: 'Schedules and serializability',
    minutes: 40,
    cmu: 'L17 Concurrency Control Theory',
    read: `
### 트랜잭션을 읽기와 쓰기의 나열로 본다
동시성 제어 이론은 트랜잭션이 무슨 계산을 하는지 보지 않습니다. 어떤 객체를 **읽고(R)** 어떤 객체에 **쓰는지(W)** 만 봅니다. 계좌 A에서 B로 이체하는 트랜잭션 T1은 이렇게 적습니다: R(A) W(A) R(B) W(B).

### 스케줄
여러 트랜잭션의 연산을 실행된 시간 순서로 늘어놓은 것이 **스케줄(schedule)** 입니다.

- **직렬 스케줄(serial schedule)**: 한 트랜잭션이 완전히 끝난 뒤에 다음 트랜잭션이 시작합니다. 섞이지 않습니다.
- **직렬 가능한 스케줄(serializable schedule)**: 연산이 섞여 있어도 결과가 **어떤** 직렬 스케줄과 같습니다.

직렬 스케줄끼리도 결과가 다를 수 있습니다. "이체 후 이자"와 "이자 후 이체"는 잔액이 다릅니다. 그래도 둘 다 올바르다고 봅니다. 데이터베이스가 약속하는 것은 특정 순서가 아니라 "차례로 실행한 것과 같다"는 것뿐입니다.

### 충돌하는 연산
두 연산은 세 조건을 모두 만족할 때 **충돌(conflict)** 합니다.

1. 서로 다른 트랜잭션의 연산이다.
2. 같은 객체를 다룬다.
3. 둘 중 하나 이상이 쓰기다.

그래서 충돌은 R-W, W-R, W-W 세 가지뿐이고, R-R은 충돌이 아닙니다. 충돌하는 두 연산은 순서를 바꾸면 결과가 달라질 수 있습니다. 충돌하지 않는 연산은 맞바꿔도 결과가 같습니다.

### 선행 그래프로 판정하기
충돌하지 않는 연산을 맞바꿔 직렬 스케줄로 만들 수 있으면 **충돌 직렬 가능(conflict serializable)** 하다고 합니다. 판정에는 **선행 그래프(precedence graph)** 를 씁니다.

- 트랜잭션마다 노드를 하나 그립니다.
- Ti의 연산이 Tj의 연산과 충돌하고 Ti 쪽이 먼저 실행됐으면 간선 Ti → Tj 를 긋습니다.
- **사이클이 없으면 충돌 직렬 가능**합니다. 화살표를 따라 늘어놓은 순서가 같은 결과를 내는 직렬 순서입니다.

예를 들어 이 스케줄을 봅니다.

| 시각 | T1 | T2 |
|---|---|---|
| 1 | R(A) | |
| 2 | | R(A) |
| 3 | W(A) | |
| 4 | | W(A) |

충돌 쌍을 전부 적습니다. 시각 1의 R1(A)와 시각 4의 W2(A): T1 → T2. 시각 2의 R2(A)와 시각 3의 W1(A): T2 → T1. 시각 3의 W1(A)와 시각 4의 W2(A): T1 → T2.

~~~fig
{ "type": "graph", "caption": "T1 → T2 와 T2 → T1 이 함께 있어 사이클입니다. 직렬 가능하지 않습니다. 이것이 lost update 입니다.", "nodes": ["T1", "T2"], "edges": [["T1", "T2", "A"], ["T2", "T1", "A"]] }
~~~

반대로 R1(A) W1(A) R2(A) W2(A) R1(B) W1(B) R2(B) W2(B) 는 연산이 섞여 있지만, A에서도 B에서도 T1이 먼저이므로 간선은 T1 → T2 하나뿐입니다. 사이클이 없으니 "T1 다음 T2"와 같습니다.

더 넓은 개념으로 뷰 직렬 가능성(view serializability)이 있지만 판정이 너무 어려워 실제 시스템은 쓰지 않습니다. 이름만 기억하세요.

### 이상 현상을 스케줄로 적으면
| 이름 | 스케줄 | 무엇이 잘못되나 |
|---|---|---|
| lost update | R1(A) R2(A) W1(A) W2(A) | T1이 쓴 값이 덮여 사라진다 |
| dirty read | W1(A) R2(A) 그 뒤 T1 취소 | T2가 존재한 적 없는 값을 읽었다 |
| unrepeatable read | R1(A) W2(A) R1(A) | T1이 같은 것을 두 번 읽었는데 값이 다르다 |
| write skew | R1(A) R1(B) R2(A) R2(B) W1(A) W2(B) | 서로 다른 객체에 써서 각자는 규칙을 지켰지만 합치면 어긴다 |

dirty read만 성격이 다릅니다. 선행 그래프에는 사이클이 없고, 문제는 T1이 취소될 때 생깁니다. 나머지 셋은 그래프를 그리면 사이클이 나옵니다. 두 세션으로 직접 만들어 보는 실습은 [DBA 트랙 · 격리 수준과 이상 현상](#/l/d02-isolation-levels)에 있습니다.

> 면접에서는 이렇게 답합니다: "직렬 가능하다는 것은 결과가 어떤 직렬 실행과 같다는 뜻이고, 선행 그래프에 사이클이 없으면 충돌 직렬 가능하다."
`,
    follow: {
      steps: [
        { say: '문장 하나를 그냥 실행하면 그 문장 하나가 곧 트랜잭션 하나입니다. 트랜잭션 번호를 두 번 물어보면 서로 다른 번호가 나옵니다.', sql: `SELECT txid_current() AS first_txn;
SELECT txid_current() AS second_txn;` },
        { say: 'BEGIN과 COMMIT으로 묶으면 그 안의 문장은 모두 같은 트랜잭션에 속합니다. 이론에서 "T1의 연산들"이라고 부르는 것이 이것입니다.', sql: `BEGIN;
SELECT txid_current() AS a;
SELECT txid_current() AS b;
COMMIT;`, note: 'a와 b가 같은 번호입니다.' },
        { say: '직렬 스케줄 하나를 직접 실행합니다. T1은 1번 계좌에서 2번 계좌로 100을 옮기고, T2는 두 계좌에 이자 10%를 줍니다. 먼저 "T1 다음 T2" 순서입니다. 이 앱의 엔진은 연결이 하나뿐이라 두 트랜잭션을 진짜로 섞을 수는 없습니다. 그래서 순서만 흉내 내고 마지막에 ROLLBACK으로 되돌립니다.', sql: `BEGIN;
UPDATE accounts SET balance = balance - 100 WHERE account_id = 1;
UPDATE accounts SET balance = balance + 100 WHERE account_id = 2;
UPDATE accounts SET balance = round(balance * 1.1, 2) WHERE account_id IN (1, 2);
SELECT account_id, balance FROM accounts WHERE account_id IN (1, 2) ORDER BY account_id;
ROLLBACK;`, note: '1번 990.00, 2번 660.00 입니다.' },
        { say: '이번에는 "T2 다음 T1" 순서입니다. 실행 전에 예상해 보세요: 잔액이 앞 단계와 같을까요?', sql: `BEGIN;
UPDATE accounts SET balance = round(balance * 1.1, 2) WHERE account_id IN (1, 2);
UPDATE accounts SET balance = balance - 100 WHERE account_id = 1;
UPDATE accounts SET balance = balance + 100 WHERE account_id = 2;
SELECT account_id, balance FROM accounts WHERE account_id IN (1, 2) ORDER BY account_id;
ROLLBACK;`, note: '1번 1000.00, 2번 650.00 입니다. 계좌별 잔액은 앞 단계와 다르지만 합계는 1650으로 같습니다. 두 직렬 순서 모두 올바른 결과입니다. 직렬 가능하다는 것은 이 둘 중 하나와 결과가 같다는 뜻입니다.' },
        { say: 'PostgreSQL의 기본 격리 수준을 확인합니다. 기본값은 직렬 가능(serializable)이 아닙니다.', sql: `SHOW transaction_isolation;`, note: 'read committed 입니다. 이 수준에서는 직렬 가능하지 않은 스케줄이 실제로 생길 수 있습니다. 직렬 가능성을 원하면 트랜잭션을 SERIALIZABLE로 시작해야 합니다.' },
      ],
    },
    problems: [
      {
        id: 'r11-p1',
        kind: 'choice',
        prompt: '다음 중 **충돌하는(conflict)** 연산 쌍은 어느 것입니까?',
        choices: ['T1의 R(A)와 T2의 R(A)', 'T1의 W(A)와 T2의 R(B)', 'T1의 R(A)와 T2의 W(A)', 'T1의 R(A)와 T1의 W(A)'],
        answer: 2,
        explain: '충돌의 세 조건은 서로 다른 트랜잭션, 같은 객체, 하나 이상이 쓰기입니다. R(A)와 W(A)는 셋을 모두 만족합니다. 첫 번째 보기는 둘 다 읽기라서 순서를 바꿔도 결과가 같고, 두 번째는 객체가 다르고, 네 번째는 같은 트랜잭션 안의 연산입니다.',
      },
      {
        id: 'r11-p2',
        kind: 'number',
        prompt: '트랜잭션이 **4개**일 때 가능한 **직렬 스케줄**은 모두 몇 가지입니까?',
        answer: 24,
        unit: '가지',
        hints: ['직렬 스케줄은 트랜잭션을 한 줄로 세우는 방법의 수와 같습니다.', '4 × 3 × 2 × 1'],
        explain: '직렬 스케줄은 트랜잭션을 통째로 차례대로 실행하므로 줄 세우는 방법의 수, 곧 4! = 24가지입니다. 직렬 가능한 스케줄은 이 24가지 중 어느 하나와 결과가 같으면 됩니다.',
      },
      {
        id: 'r11-p3',
        kind: 'number',
        prompt: `아래 스케줄의 **선행 그래프**에는 간선이 몇 개 있습니까? 같은 방향의 간선은 한 번만 셉니다.

| 시각 | 연산 |
|---|---|
| 1 | T1: R(A) |
| 2 | T2: W(A) |
| 3 | T2: R(B) |
| 4 | T3: W(B) |
| 5 | T3: R(C) |
| 6 | T1: W(C) |`,
        answer: 3,
        unit: '개',
        hints: ['객체별로 나눠서 봅니다. A를 다루는 연산은 시각 1과 2뿐입니다.', '충돌 쌍마다 먼저 실행한 쪽에서 나중 쪽으로 화살표를 긋습니다.'],
        explain: 'A에서는 R1(A)가 W2(A)보다 먼저이므로 T1 → T2. B에서는 R2(B)가 W3(B)보다 먼저이므로 T2 → T3. C에서는 R3(C)가 W1(C)보다 먼저이므로 T3 → T1. 간선은 세 개입니다.',
      },
      {
        id: 'r11-p4',
        kind: 'choice',
        prompt: '스케줄 R1(A) W2(A) R2(B) W3(B) R3(C) W1(C) 는 충돌 직렬 가능합니까?',
        choices: [
          '그렇다. T1, T2, T3 순서의 직렬 스케줄과 결과가 같다',
          '그렇다. 세 트랜잭션이 쓰는 객체가 서로 다르기 때문이다',
          '아니다. 선행 그래프에 T1 → T2 → T3 → T1 사이클이 있다',
          '아니다. 트랜잭션이 셋 이상이면 직렬 가능할 수 없다',
        ],
        answer: 2,
        explain: '간선이 T1 → T2, T2 → T3, T3 → T1 이라 한 바퀴 돕니다. 어느 트랜잭션을 맨 앞에 세워도 자기보다 먼저여야 하는 트랜잭션이 생기므로 같은 결과를 내는 직렬 순서가 없습니다. 쓰는 객체가 서로 달라도 "내가 읽은 것을 남이 쓴" 충돌이 있으면 간선이 생깁니다.',
      },
      {
        id: 'r11-p5',
        kind: 'choice',
        prompt: '선행 그래프에 **사이클이 없다**는 것이 보장하는 것은 무엇입니까?',
        choices: [
          '이 스케줄의 결과가 어떤 직렬 스케줄과 같다',
          '실행 중에 데드락이 일어나지 않는다',
          '모든 트랜잭션이 취소되지 않고 커밋된다',
          '이 스케줄이 가능한 실행 순서 중 가장 빠르다',
        ],
        answer: 0,
        explain: '사이클이 없으면 충돌 직렬 가능하고, 화살표를 따라 늘어놓은 순서가 같은 결과를 내는 직렬 순서입니다. 데드락을 판정하는 것은 선행 그래프가 아니라 "누가 누구의 락을 기다리나"를 그린 대기 그래프(waits-for graph)입니다. 두 그래프를 헷갈리지 마세요.',
      },
    ],
    paper: {
      task: `아래 스케줄 (가)를 종이에 옮겨 적고 판정하세요.

| 시각 | T1 | T2 | T3 |
|---|---|---|---|
| 1 | R(A) | | |
| 2 | | R(B) | |
| 3 | W(A) | | |
| 4 | | | R(A) |
| 5 | | W(B) | |
| 6 | | | W(B) |

1. 객체 A와 B에 대해 충돌하는 연산 쌍을 전부 적으세요. 쌍마다 어느 쪽이 먼저인지 적습니다.
2. 선행 그래프를 그리세요.
3. 충돌 직렬 가능한지 판정하고, 가능하다면 같은 결과를 내는 직렬 순서를 **모두** 적으세요.
4. 스케줄 (나)는 (가)의 끝에 "시각 7 — T1: W(B)"를 더한 것입니다. 새로 생기는 간선을 그리고 다시 판정하세요.`,
      answer: `**1. 충돌 쌍**
- A: W1(A)(시각 3)과 R3(A)(시각 4) → T1이 먼저. R1(A)와 R3(A)는 둘 다 읽기라 충돌이 아닙니다.
- B: R2(B)(시각 2)와 W3(B)(시각 6) → T2가 먼저. W2(B)(시각 5)와 W3(B)(시각 6) → T2가 먼저.

**2. (가)의 선행 그래프**

~~~fig
{ "type": "graph", "caption": "(가): T1 → T3, T2 → T3. 사이클이 없습니다.", "nodes": ["T1", "T2", "T3"], "edges": [["T1", "T3", "A"], ["T2", "T3", "B"]] }
~~~

**3. 판정** 충돌 직렬 가능합니다. T3가 마지막이기만 하면 되므로 직렬 순서는 두 가지입니다: T1, T2, T3 그리고 T2, T1, T3. T1과 T2 사이에는 간선이 없어서 어느 쪽이 먼저여도 됩니다.

**4. (나)** 시각 7의 W1(B)는 앞선 R2(B), W2(B), W3(B)와 충돌합니다. 새 간선은 T2 → T1 과 T3 → T1 입니다.

~~~fig
{ "type": "graph", "caption": "(나): T1 → T3 와 T3 → T1 이 사이클을 만듭니다.", "nodes": ["T1", "T2", "T3"], "edges": [["T1", "T3", "A"], ["T2", "T3", "B"], ["T2", "T1", "B"], ["T3", "T1", "B"]] }
~~~

T1 → T3 → T1 사이클이 생겼으므로 (나)는 충돌 직렬 가능하지 않습니다.`,
    },
    speak: {
      q: 'What does it mean for a schedule to be serializable, and how can you check it?',
      vocab: [['schedule', '스케줄 (연산의 실행 순서)'], ['serial schedule', '직렬 스케줄'], ['serializable', '직렬 가능한'], ['conflict', '충돌, 충돌하다'], ['precedence graph', '선행 그래프'], ['cycle', '사이클, 순환'], ['interleave', '섞어서 실행하다'], ['anomaly', '이상 현상']],
      frames: ['A schedule is serializable if …', 'Two operations conflict if …', 'If the graph has no cycle, …', 'For example, …'],
      model: 'A schedule is the order in which the operations of several transactions run. A serial schedule runs one transaction at a time. A schedule is serializable if its result is the same as some serial schedule. Two operations conflict if they belong to different transactions, touch the same object, and at least one of them is a write. To check a schedule, I draw a precedence graph. Each transaction is a node, and I add an edge from T1 to T2 when an operation of T1 comes before a conflicting operation of T2. If the graph has no cycle, the schedule is conflict serializable. If it has a cycle, no serial order gives the same result.',
      ko: '스케줄은 여러 트랜잭션의 연산이 실행되는 순서입니다. 직렬 스케줄은 트랜잭션을 한 번에 하나씩 실행합니다. 스케줄의 결과가 어떤 직렬 스케줄과 같으면 그 스케줄은 직렬 가능합니다. 두 연산이 서로 다른 트랜잭션에 속하고, 같은 객체를 다루고, 둘 중 하나 이상이 쓰기이면 충돌합니다. 스케줄을 검사할 때는 선행 그래프를 그립니다. 트랜잭션 하나가 노드 하나이고, T1의 연산이 그것과 충돌하는 T2의 연산보다 먼저 오면 T1에서 T2로 간선을 긋습니다. 그래프에 사이클이 없으면 그 스케줄은 충돌 직렬 가능합니다. 사이클이 있으면 같은 결과를 내는 직렬 순서가 없습니다.',
    },
    cards: [
      { q: '직렬 가능한 스케줄이란 무엇인가?', a: '연산이 섞여 실행되어도 결과가 어떤 직렬 스케줄(serial schedule)과 같은 스케줄입니다. 동시에 실행했지만 차례로 실행한 것처럼 보인다는 뜻입니다.' },
      { q: '두 연산이 충돌한다고 말하는 세 조건은?', a: '서로 다른 트랜잭션이고, 같은 객체를 다루고, 둘 중 하나 이상이 쓰기(write)입니다. 그래서 R-W, W-R, W-W만 충돌하고 R-R은 충돌하지 않습니다.' },
      { q: '선행 그래프는 어떻게 그리고, 무엇을 판정하나?', a: '충돌하는 연산 쌍마다 먼저 실행한 트랜잭션에서 나중 트랜잭션으로 간선을 긋습니다(precedence graph). 사이클이 없으면 충돌 직렬 가능(conflict serializable)하고, 화살표 순서가 같은 결과를 내는 직렬 순서입니다.' },
      { q: 'lost update를 스케줄로 쓰면? 왜 직렬 가능하지 않은가?', a: 'R1(A) R2(A) W1(A) W2(A) 입니다. T1 → T2 간선과 T2 → T1 간선이 함께 생겨 사이클이 되기 때문입니다.' },
      { q: 'write skew는 lost update와 무엇이 다른가?', a: '두 트랜잭션이 서로 다른 객체에 씁니다. 쓰기끼리는 충돌하지 않지만 각자 읽은 것을 상대가 바꾸므로 선행 그래프에는 사이클이 생깁니다. 같은 행을 고치는 충돌만 잡는 방식으로는 막지 못합니다.' },
    ],
  },

  // ─────────────────────────────────────────────────────────────────────
  {
    id: 'r12-2pl-occ',
    title: '잠금과 낙관 — 2PL, 타임스탬프, OCC',
    en: 'Two-phase locking, timestamp ordering and OCC',
    minutes: 45,
    cmu: 'L18 Two-Phase Locking · L19 Timestamp Ordering / OCC',
    read: `
### 두 가지 태도
직렬 가능한 스케줄만 나오게 하는 방법은 크게 둘입니다. **비관적(pessimistic)** 방식은 충돌이 날 것이라 보고 미리 잠급니다. **낙관적(optimistic)** 방식은 일단 실행하고 문제가 생기면 취소합니다.

### 락과 호환성
읽으려면 **공유 락(shared lock, S)**, 쓰려면 **배타 락(exclusive lock, X)** 을 얻습니다.

| | S 요청 | X 요청 |
|---|---|---|
| S를 쥔 트랜잭션이 있음 | 허용 | 대기 |
| X를 쥔 트랜잭션이 있음 | 대기 | 대기 |

### 2단계 잠금 (2PL)
락을 쓰는 것만으로는 부족합니다. 규칙이 하나 더 필요합니다: **락을 하나라도 푼 뒤에는 새 락을 얻지 않는다.** 그래서 트랜잭션은 두 단계로 나뉩니다.

~~~fig
{ "type": "boxes", "rows": [
  { "label": "2PL", "cells": [ { "t": "확장 단계 (growing)", "sub": "락을 얻기만 한다", "c": "accent", "w": 3 }, { "t": "축소 단계 (shrinking)", "sub": "락을 풀기만 한다", "c": "warn", "w": 2 } ] },
  { "label": "strict 2PL", "cells": [ { "t": "확장 단계", "sub": "락을 얻기만 한다", "c": "accent", "w": 4 }, { "t": "커밋", "sub": "한꺼번에 푼다", "c": "ok", "w": 1 } ] }
], "caption": "2PL의 두 단계. strict 2PL은 끝날 때까지 락을 쥐고 있습니다." }
~~~

단순화하면 이유는 이렇습니다. 선행 그래프에 Ti → Tj 간선이 있다는 것은 Ti가 락을 푼 뒤에 Tj가 그 락을 얻었다는 뜻입니다. 사이클이 생기려면 Ti가 락을 푼 다음 다시 락을 얻어야 하는데, 2PL이 그것을 금지합니다. 그래서 **2PL을 지키는 스케줄은 충돌 직렬 가능**합니다.

기본 2PL은 커밋 전에 락을 풀 수 있습니다. 그러면 다른 트랜잭션이 커밋되지 않은 값을 읽고, 원래 트랜잭션이 취소되면 함께 취소되어야 합니다. 이것이 **연쇄 취소(cascading abort)** 입니다. **엄격한 2PL(strict 2PL)** 은 쓰기 락을 커밋이나 취소 때까지 쥐어서 이것을 막습니다.

### 데드락
2PL에서는 서로 상대의 락을 기다리는 데드락이 생길 수 있습니다. 대응은 두 가지입니다.

- **탐지(detection)**: 대기 그래프(waits-for graph)를 그립니다. Ti가 Tj의 락을 기다리면 Ti → Tj. 사이클이 있으면 하나를 골라 취소합니다.
- **예방(prevention)**: 트랜잭션의 시작 시각으로 우선순위를 정해 사이클이 생기지 않게 합니다.

| 방식 | 요청자가 더 오래됨 | 요청자가 더 젊음 |
|---|---|---|
| wait-die | 기다린다 | 스스로 취소된다 |
| wound-wait | 락을 쥔 쪽을 취소시킨다 | 기다린다 |

### 타임스탬프 순서 (T/O)
락 없이 하는 방법입니다. 트랜잭션은 시작할 때 타임스탬프 TS를 받고, 객체마다 마지막으로 읽은 트랜잭션의 R-TS와 마지막으로 쓴 트랜잭션의 W-TS를 적어 둡니다. 규칙은 "나보다 미래의 트랜잭션이 이미 한 일과 어긋나면 내가 취소된다"입니다.

- 읽기: TS가 W-TS보다 작으면 취소. 아니면 읽고 R-TS를 올립니다.
- 쓰기: TS가 R-TS나 W-TS보다 작으면 취소. 아니면 쓰고 W-TS를 바꿉니다.

예: TS가 2인 T2가 A에 쓰면 W-TS(A) = 2 가 됩니다. 그 뒤 TS가 1인 T1이 A를 읽으려 하면 1 < 2 이므로 T1이 취소되고 새 타임스탬프로 다시 시작합니다.

### 낙관적 동시성 제어 (OCC)
세 단계입니다. **읽기 단계**: 자기만의 작업 공간에서 읽고 쓰며 무엇을 읽고 썼는지 기록합니다. **검증 단계(validation)**: 커밋하려는 순간 다른 트랜잭션과 충돌이 없었는지 검사합니다. **쓰기 단계**: 통과하면 반영하고, 아니면 취소하고 다시 합니다. 충돌이 드물면 락 비용이 없어 빠르고, 충돌이 잦으면 헛일이 늘어납니다.

### PostgreSQL이 실제로 하는 일
PostgreSQL은 교과서의 strict 2PL을 그대로 쓰지 않습니다.

- **읽기**는 락을 얻지 않고 MVCC 스냅숏을 봅니다. 그래서 읽는 쪽과 쓰는 쪽이 서로를 막지 않습니다.
- **쓰기**는 행 수준 락을 얻고 트랜잭션이 끝날 때까지 쥡니다. 같은 행을 고치려는 두 번째 트랜잭션은 기다립니다.
- **SERIALIZABLE** 은 SSI(Serializable Snapshot Isolation)입니다. 누가 무엇을 읽었는지 추적하다가 위험한 의존 관계가 보이면 한쪽을 취소합니다. 낙관적 방식에 가깝습니다.

실습은 [DBA 트랙 · 락과 데드락](#/l/d04-locks-deadlocks)과 [DBA 트랙 · MVCC 내부와 VACUUM](#/l/d03-mvcc-vacuum)에 있습니다.

> 면접에서는 이렇게 답합니다: "2PL은 잠그고 기다리므로 데드락이 생길 수 있고, OCC와 타임스탬프 방식은 일단 실행하고 충돌하면 취소한다. PostgreSQL은 MVCC에 쓰기용 행 락을 더한 방식이다."
`,
    follow: {
      steps: [
        { say: 'UPDATE 한 번이 어떤 락을 얻는지 봅니다. pg_locks는 지금 걸려 있는 락의 목록입니다. 값을 바꾸지 않는 UPDATE를 하고, 커밋 전에 내 세션의 락을 조회한 뒤 되돌립니다.', sql: `BEGIN;
UPDATE accounts SET balance = balance WHERE account_id = 1;
SELECT locktype, relation::regclass AS relation, mode, granted
FROM pg_locks
WHERE pid = pg_backend_pid() AND locktype IN ('relation', 'transactionid')
ORDER BY locktype, relation, mode;
ROLLBACK;`, note: 'accounts에 RowExclusiveLock(테이블 수준), 그리고 내 트랜잭션 번호에 대한 ExclusiveLock이 보입니다. pg_locks의 AccessShareLock은 방금 그 조회 자체가 얻은 것입니다. 정작 "1번 행을 잠갔다"는 정보는 이 목록에 없습니다.' },
        { say: '행 락은 어디에 적힐까요? SELECT … FOR UPDATE로 1번 행을 잠그고 숨은 컬럼 xmax를 봅니다.', sql: `BEGIN;
SELECT account_id, balance FROM accounts WHERE account_id = 1 FOR UPDATE;
SELECT txid_current() AS my_txid;
SELECT xmin, xmax, account_id FROM accounts ORDER BY account_id;
ROLLBACK;`, note: '1번 행의 xmax가 my_txid와 같습니다. PostgreSQL은 행 락을 메모리의 락 표가 아니라 행 자체에 적습니다. 그래서 수백만 행을 잠가도 락 표가 넘치지 않습니다.' },
        { say: '락이 언제 풀리는지 봅니다. 테이블에 SHARE 락(교과서의 S 락에 해당)을 걸고, 커밋한 뒤 다시 셉니다.', sql: `BEGIN;
LOCK TABLE accounts IN SHARE MODE;
SELECT mode, granted FROM pg_locks WHERE pid = pg_backend_pid() AND relation = 'accounts'::regclass;
COMMIT;
SELECT count(*) AS locks_after_commit FROM pg_locks WHERE relation = 'accounts'::regclass;`, note: '커밋 전에는 ShareLock이 있고 커밋 뒤에는 0입니다. PostgreSQL에는 UNLOCK TABLE 명령이 없습니다. 락은 트랜잭션이 끝날 때 한꺼번에 풀립니다. strict 2PL의 "끝까지 쥔다"와 같은 모양입니다.' },
        { say: 'PostgreSQL은 데드락을 예방하지 않고 탐지합니다. 락을 얼마나 기다리면 대기 그래프를 검사하는지 봅니다.', sql: `SHOW deadlock_timeout;`, note: '1s 입니다. 락을 1초 넘게 기다리면 대기 그래프에 사이클이 있는지 검사하고, 있으면 한 트랜잭션을 취소합니다. 실제 데드락은 세션이 둘이어야 만들 수 있어서 DBA 트랙의 터미널 실습에서 다룹니다.' },
        { say: 'SERIALIZABLE에서는 읽기도 기록됩니다. 테이블을 읽은 뒤 SIReadLock을 찾아봅니다.', sql: `BEGIN ISOLATION LEVEL SERIALIZABLE;
SELECT count(*) FROM accounts;
SELECT locktype, relation::regclass AS relation, mode FROM pg_locks WHERE mode = 'SIReadLock';
COMMIT;`, note: 'accounts에 SIReadLock이 있습니다. 이름은 락이지만 아무도 막지 않습니다. "이 트랜잭션이 이것을 읽었다"는 표시일 뿐이고, SSI는 이 표시로 위험한 의존 관계를 찾아냅니다.' },
      ],
    },
    problems: [
      {
        id: 'r12-p1',
        kind: 'choice',
        prompt: '다음 중 **2PL 규칙을 어기는** 트랜잭션은 어느 것입니까? (lock-S는 공유 락, lock-X는 배타 락을 얻는다는 뜻입니다)',
        choices: [
          'lock-S(A), lock-X(B), unlock(A), unlock(B)',
          'lock-X(A), unlock(A), lock-S(B), unlock(B)',
          'lock-S(A), lock-S(B), unlock(B), unlock(A)',
          'lock-X(A), lock-X(B), 커밋하면서 둘 다 unlock',
        ],
        answer: 1,
        explain: '두 번째는 A의 락을 푼 뒤에 B의 락을 새로 얻습니다. 축소 단계에 들어간 뒤 다시 락을 얻었으므로 2PL 위반입니다. 나머지는 모두 "얻기만 하다가 풀기만" 합니다. 락을 푸는 순서나 락의 종류는 2PL 규칙과 상관없습니다.',
      },
      {
        id: 'r12-p2',
        kind: 'choice',
        prompt: '오래된 트랜잭션 T1(TS = 5)이 쥐고 있는 락을 젊은 트랜잭션 T2(TS = 9)가 요청했습니다. **wait-die** 방식에서는 어떻게 됩니까?',
        choices: ['T2가 기다린다', 'T2가 스스로 취소된다', 'T1이 취소된다', 'T1과 T2가 모두 취소된다'],
        answer: 1,
        explain: 'wait-die에서는 오래된 요청자만 기다릴 수 있고, 젊은 요청자는 스스로 취소됩니다(die). "T2가 기다린다"는 wound-wait의 동작입니다. 두 방식 모두 기다림이 한 방향으로만 생기므로 대기 그래프에 사이클이 생기지 않습니다.',
      },
      {
        id: 'r12-p3',
        kind: 'number',
        prompt: `기본 타임스탬프 순서(T/O) 규칙으로 아래 연산을 차례로 처리합니다. TS(T1) = 10, TS(T2) = 20, TS(T3) = 30 이고 처음에 R-TS(A) = W-TS(A) = 0 입니다. Thomas 쓰기 규칙은 쓰지 않습니다. **취소되는 트랜잭션은 몇 개**입니까?

| 순서 | 연산 |
|---|---|
| 1 | T2: R(A) |
| 2 | T3: W(A) |
| 3 | T1: R(A) |
| 4 | T2: W(A) |`,
        answer: 2,
        unit: '개',
        hints: ['연산마다 R-TS(A)와 W-TS(A)를 고쳐 적으면서 따라갑니다.', '읽기는 TS < W-TS 이면 취소, 쓰기는 TS < R-TS 또는 TS < W-TS 이면 취소입니다.'],
        explain: '1번: 20 ≥ W-TS 0 이므로 읽고 R-TS(A) = 20. 2번: 30 ≥ 20 이고 30 ≥ 0 이므로 쓰고 W-TS(A) = 30. 3번: T1의 TS 10 < W-TS 30 이므로 T1 취소. 4번: T2의 TS 20 < W-TS 30 이므로 T2 취소. 취소되는 것은 T1과 T2, 두 개입니다.',
      },
      {
        id: 'r12-p4',
        kind: 'choice',
        prompt: 'PostgreSQL에서 다른 트랜잭션이 UPDATE 중인 행을 SELECT로 읽어도 **기다리지 않는** 이유는 무엇입니까?',
        choices: [
          'SELECT도 공유 락을 얻지만 읽자마자 풀기 때문이다',
          'SELECT는 락 대신 MVCC 스냅숏으로 커밋된 버전을 읽기 때문이다',
          'UPDATE가 커밋할 때까지 락을 얻지 않기 때문이다',
          'SELECT는 UPDATE가 끝난 뒤에 실행되도록 순서가 조정되기 때문이다',
        ],
        answer: 1,
        explain: 'PostgreSQL의 읽기는 행 락을 얻지 않습니다. UPDATE는 옛 버전을 지우지 않고 새 버전을 따로 만들기 때문에, 읽는 쪽은 자기 스냅숏에서 보이는 커밋된 버전을 그대로 읽습니다. 첫 번째 보기는 락 기반 시스템의 READ COMMITTED 설명이고 PostgreSQL에는 맞지 않습니다.',
      },
      {
        id: 'r12-p5',
        prompt: '준비 단계에서 accounts의 한 행을 UPDATE 했고 아직 커밋하지 않았습니다. 지금 이 세션이 **accounts 테이블에** 쥐고 있는 테이블 수준 락의 mode를 pg_locks에서 구하세요.',
        setup: `UPDATE accounts SET balance = balance WHERE account_id = 1;`,
        columns: 'mode',
        hints: ['내 세션의 락만 보려면 pid = pg_backend_pid()', "테이블 수준 락은 locktype = 'relation' 입니다.", "테이블 이름으로 거르려면 relation = 'accounts'::regclass"],
        solution: `SELECT mode
FROM pg_locks
WHERE pid = pg_backend_pid()
  AND locktype = 'relation'
  AND relation = 'accounts'::regclass;`,
        explain: 'UPDATE는 테이블에 RowExclusiveLock을 얻습니다. 이름과 달리 행을 잠그는 락이 아니라 "이 테이블의 행을 고치는 중"이라는 테이블 수준 표시이고, 다른 트랜잭션의 UPDATE와는 충돌하지 않습니다. 실제 행 락은 행의 xmax에 적힙니다.',
        wrong: [`SELECT mode FROM pg_locks WHERE pid = pg_backend_pid() AND locktype = 'relation'`],
      },
    ],
    paper: {
      task: `세 트랜잭션이 각자 배타 락을 하나씩 쥐고 있습니다: T1은 A, T2는 B, T3는 C. 그리고 이 순서로 락을 요청합니다.

1. T1이 B를 요청한다.
2. T2가 C를 요청한다.
3. T3가 A를 요청한다.

종이에 답하세요.

1. 세 요청이 모두 기다리게 되었을 때의 대기 그래프(waits-for graph)를 그리세요. 데드락입니까?
2. 탐지 방식이라면 데이터베이스는 무엇을 합니까?
3. 타임스탬프가 TS(T1) = 1, TS(T2) = 2, TS(T3) = 3 입니다(작을수록 오래됨). **wait-die** 라면 세 요청이 각각 어떻게 처리됩니까?
4. 같은 상황에서 **wound-wait** 라면 어떻게 처리됩니까?`,
      answer: `**1. 대기 그래프**

~~~fig
{ "type": "graph", "caption": "T1은 T2를, T2는 T3를, T3는 T1을 기다립니다. 사이클이므로 데드락입니다.", "nodes": ["T1", "T2", "T3"], "edges": [["T1", "T2", "B"], ["T2", "T3", "C"], ["T3", "T1", "A"]] }
~~~

**2. 탐지** 사이클을 찾으면 그중 한 트랜잭션(희생자)을 취소해 락을 풀게 합니다. 나머지는 계속 진행하고, 취소된 트랜잭션은 다시 실행해야 합니다.

**3. wait-die** 오래된 요청자는 기다리고 젊은 요청자는 스스로 취소됩니다.

| 요청 | 요청자와 보유자 | 결과 |
|---|---|---|
| T1이 B 요청 | T1(1)이 T2(2)보다 오래됨 | T1이 기다린다 |
| T2가 C 요청 | T2(2)가 T3(3)보다 오래됨 | T2가 기다린다 |
| T3가 A 요청 | T3(3)가 T1(1)보다 젊음 | T3가 취소된다 |

T3가 취소되면서 C를 풀고, T2가 C를 얻어 끝나고, 그다음 T1이 B를 얻습니다. 사이클은 완성되지 않습니다.

**4. wound-wait** 오래된 요청자는 락을 쥔 쪽을 취소시키고 젊은 요청자는 기다립니다.

| 요청 | 요청자와 보유자 | 결과 |
|---|---|---|
| T1이 B 요청 | T1(1)이 T2(2)보다 오래됨 | T2가 취소되고 T1이 B를 얻는다 |
| T2가 C 요청 | T2는 이미 취소됨 | 요청이 일어나지 않는다 |
| T3가 A 요청 | T3(3)가 T1(1)보다 젊음 | T3가 기다린다 |

T1이 끝나면 T3가 A를 얻습니다. 두 방식 모두 가장 오래된 T1은 취소되지 않습니다. 취소된 트랜잭션은 원래 타임스탬프를 그대로 가지고 다시 시작하므로 언젠가는 가장 오래된 트랜잭션이 되어 끝까지 갑니다.`,
    },
    speak: {
      q: 'What is two-phase locking, and how is optimistic concurrency control different?',
      vocab: [['shared lock', '공유 락'], ['exclusive lock', '배타 락'], ['acquire', '(락을) 얻다'], ['release', '(락을) 풀다'], ['growing phase', '확장 단계'], ['shrinking phase', '축소 단계'], ['deadlock', '데드락, 교착 상태'], ['validate', '검증하다']],
      frames: ['A transaction takes … to …', 'In the … phase, it only …', 'This guarantees …, but …', 'Instead of locking, …'],
      model: 'Two-phase locking is a pessimistic method. A transaction takes a shared lock to read and an exclusive lock to write. In the growing phase it only acquires locks, and in the shrinking phase it only releases them. This rule guarantees a serializable schedule, but it can cause deadlocks. Optimistic concurrency control does not lock. A transaction works on a private copy and validates its reads at commit time. If another transaction changed the same data, it aborts and retries. PostgreSQL uses MVCC, so readers see a snapshot and do not block writers.',
      ko: '2단계 잠금은 비관적인 방식입니다. 트랜잭션은 읽으려면 공유 락을, 쓰려면 배타 락을 얻습니다. 확장 단계에서는 락을 얻기만 하고, 축소 단계에서는 락을 풀기만 합니다. 이 규칙은 직렬 가능한 스케줄을 보장하지만 데드락을 일으킬 수 있습니다. 낙관적 동시성 제어는 잠그지 않습니다. 트랜잭션은 자기만의 사본에서 작업하고, 커밋할 때 자기가 읽은 것을 검증합니다. 다른 트랜잭션이 같은 데이터를 바꿨다면 취소하고 다시 시도합니다. PostgreSQL은 MVCC를 쓰기 때문에 읽는 쪽은 스냅숏을 보고 쓰는 쪽을 막지 않습니다.',
    },
    cards: [
      { q: '2PL의 규칙을 한 문장으로 말하면? 두 단계의 이름은?', a: '락을 하나라도 푼 뒤에는 새 락을 얻지 않는다. 락을 얻기만 하는 확장 단계(growing phase)와 풀기만 하는 축소 단계(shrinking phase)로 나뉩니다. 지키면 충돌 직렬 가능한 스케줄이 보장됩니다.' },
      { q: 'strict 2PL은 기본 2PL에 무엇을 더하고, 무엇을 막는가?', a: '쓰기 락을 커밋이나 취소 때까지 쥡니다. 커밋되지 않은 값을 남이 읽지 못하므로 연쇄 취소(cascading abort)가 생기지 않습니다.' },
      { q: 'wait-die와 wound-wait의 차이는?', a: 'wait-die: 오래된 요청자는 기다리고 젊은 요청자는 스스로 취소됩니다. wound-wait: 오래된 요청자는 락을 쥔 젊은 쪽을 취소시키고 젊은 요청자는 기다립니다. 둘 다 데드락 예방(prevention) 방식입니다.' },
      { q: 'OCC의 세 단계와, 유리한 상황은?', a: '읽기 단계(자기 작업 공간에서 실행) → 검증 단계(validation, 커밋 때 충돌 검사) → 쓰기 단계(통과하면 반영). 충돌이 드문 작업에서 락 비용이 없어 유리하고, 충돌이 잦으면 재시도가 늘어 불리합니다.' },
      { q: 'PostgreSQL에서 읽기가 쓰기를 막지 않는 이유는? SERIALIZABLE은 어떻게 구현되어 있나?', a: '읽기는 락을 얻지 않고 MVCC 스냅숏의 커밋된 버전을 읽기 때문입니다. 쓰기만 행 락을 얻습니다. SERIALIZABLE은 strict 2PL이 아니라 SSI(Serializable Snapshot Isolation)로, 읽은 것을 추적하다가 위험한 의존 관계가 보이면 한쪽을 취소합니다.' },
    ],
  },

  // ─────────────────────────────────────────────────────────────────────
  {
    id: 'r13-wal-aries',
    title: '로그와 복구 — WAL과 ARIES',
    en: 'Logging and recovery: WAL and ARIES',
    minutes: 50,
    cmu: 'L21 Database Logging · L22 Database Recovery',
    read: `
### 왜 복구가 필요한가
변경은 먼저 메모리의 버퍼 풀에서 일어납니다. 디스크의 데이터 파일은 그보다 늦습니다. 여기서 두 가지 선택이 생깁니다.

- **steal**: 커밋되지 않은 트랜잭션이 고친 페이지를 디스크에 내려 써도 되는가. 허용하면 장애 뒤에 그 변경을 되돌리는 **undo** 가 필요합니다.
- **force**: 커밋할 때 그 트랜잭션이 고친 페이지를 전부 디스크에 써야 하는가. 강제하지 않으면(no-force) 장애 뒤에 커밋된 변경을 다시 적용하는 **redo** 가 필요합니다.

| | force | no-force |
|---|---|---|
| no-steal | undo도 redo도 필요 없다. 가장 느리다 | redo가 필요하다 |
| steal | undo가 필요하다 | undo와 redo가 모두 필요하다. 가장 빠르다 |

대부분의 데이터베이스는 **steal + no-force** 입니다. 버퍼 풀을 자유롭게 쓰고 커밋도 빠르기 때문입니다. 그 대가를 치르는 장치가 로그입니다.

### WAL 규칙
**로그 선행 기록(write-ahead logging, WAL)** 의 규칙은 둘입니다.

1. 데이터 페이지를 디스크에 쓰기 전에, 그 변경을 적은 로그 레코드가 먼저 디스크에 있어야 한다.
2. 커밋은 커밋 로그 레코드가 디스크에 써진 뒤에야 완료된다.

로그는 파일 끝에 이어 쓰기만 하므로 빠릅니다. 흩어진 데이터 페이지를 매번 쓰는 것보다 훨씬 쌉니다.

### 로그 레코드와 LSN
로그 레코드에는 번호(**LSN**, log sequence number), 트랜잭션, 페이지, 바꾸기 전 값(undo용), 바꾼 뒤 값(redo용)이 들어 있습니다. 그리고 두 숫자가 규칙 1을 지킵니다.

- **pageLSN**: 페이지마다 적혀 있는 "이 페이지를 마지막으로 고친 로그 레코드의 LSN".
- **flushedLSN**: 디스크에 써진 마지막 로그 레코드의 LSN.

페이지는 **pageLSN ≤ flushedLSN** 일 때만 디스크로 내보낼 수 있습니다.

~~~fig
{ "type": "boxes", "rows": [
  { "label": "WAL", "cells": [ { "t": "10", "sub": "T1 UPDATE P1", "c": "ok" }, { "t": "20", "sub": "T2 UPDATE P2", "c": "ok" }, { "t": "30", "sub": "T1 COMMIT", "c": "ok" }, { "t": "40", "sub": "T2 UPDATE P1", "c": "muted" } ], "note": "초록은 디스크에 써진 부분입니다 (flushedLSN = 30). 회색은 아직 메모리에만 있습니다." },
  { "label": "버퍼 풀", "cells": [ { "t": "P1", "sub": "pageLSN 40", "c": "warn" }, { "t": "P2", "sub": "pageLSN 20", "c": "accent" } ], "note": "P1은 40 > 30 이라 아직 내보낼 수 없습니다. P2는 내보낼 수 있습니다." }
], "caption": "pageLSN과 flushedLSN이 WAL 규칙을 지키는 방법" }
~~~

### 체크포인트
로그를 처음부터 다 읽으면 복구가 너무 오래 걸립니다. **체크포인트(checkpoint)** 는 주기적으로 "지금 진행 중인 트랜잭션과 아직 디스크에 안 내려간 페이지"를 로그에 적어 둡니다. 복구는 마지막 체크포인트 근처에서 시작할 수 있습니다.

### ARIES의 세 단계
ARIES는 steal + no-force 를 위한 대표적인 복구 알고리즘입니다. 표 두 개를 씁니다. **활성 트랜잭션 표**는 아직 끝나지 않은 트랜잭션을, **더티 페이지 표**는 디스크에 반영되지 않은 페이지와 그 페이지를 처음 더럽힌 LSN(recLSN)을 담습니다.

1. **분석(analysis)**: 마지막 체크포인트부터 로그를 앞으로 읽어 두 표를 다시 만듭니다. 커밋된 트랜잭션(승자)과 끝나지 않은 트랜잭션(패자)이 갈립니다.
2. **redo**: 더티 페이지 표에서 가장 작은 recLSN부터 앞으로 읽으며 변경을 전부 다시 적용합니다. 패자의 변경도 다시 적용합니다. 장애 직전의 상태를 그대로 되살리는 것이라 "역사를 반복한다"고 말합니다. 디스크 페이지의 pageLSN이 레코드의 LSN 이상이면 이미 반영된 것이므로 건너뜁니다.
3. **undo**: 패자의 변경을 로그의 뒤에서부터 되돌립니다. 되돌릴 때마다 **보상 로그 레코드(CLR)** 를 씁니다. 복구 도중에 또 죽어도 같은 undo를 두 번 하지 않게 됩니다.

위 그림의 상태에서 장애가 났다고 합시다. 메모리에만 있던 LSN 40은 사라지지만 문제없습니다. WAL 규칙 때문에 P1의 그 변경도 디스크에 내려가지 못했기 때문입니다. T1은 승자, T2는 패자입니다. redo는 10과 20을 다시 적용하고, undo는 T2의 20을 되돌립니다.

### PostgreSQL은 어디가 다른가
PostgreSQL의 WAL은 **redo 전용**입니다. 복구는 마지막 체크포인트가 가리키는 지점부터 WAL을 다시 적용하는 것으로 끝나고, undo 단계가 없습니다. MVCC 때문입니다. UPDATE는 옛 버전을 덮어쓰지 않고 새 버전을 따로 만듭니다. 취소된 트랜잭션이 만든 버전은 "취소됨"으로 판정되어 보이지 않을 뿐 그대로 남고, 나중에 VACUUM이 치웁니다. 그래서 PostgreSQL은 ARIES와 같은 원칙(로그 먼저, redo로 역사 반복)을 쓰지만 교과서의 ARIES 그대로는 아닙니다. 눈으로 보는 실습은 [DBA 트랙 · WAL과 장애 복구](#/l/d05-wal-recovery)에 있습니다.

> 면접에서는 이렇게 답합니다: "WAL은 데이터보다 로그를 먼저 디스크에 쓰는 규칙이다. 장애 뒤에 ARIES는 분석, redo, undo 순서로 복구한다."
`,
    follow: {
      steps: [
        { say: 'WAL의 현재 위치를 봅니다. LSN은 WAL 파일 안의 위치(바이트 주소)입니다. insert_lsn은 로그의 끝, flush_lsn은 디스크에 써진 곳까지입니다.', sql: `SELECT pg_current_wal_insert_lsn() AS insert_lsn,
       pg_current_wal_flush_lsn() AS flush_lsn;`, note: '본문의 flushedLSN이 flush_lsn 입니다. 한가할 때는 두 값이 같습니다.' },
        { say: '쓰기 한 번이 로그를 얼마나 밀어내는지 봅니다. UPDATE 앞뒤로 로그의 끝을 조회합니다.', sql: `SELECT pg_current_wal_insert_lsn() AS before_lsn;
UPDATE accounts SET balance = balance + 1 WHERE account_id = 1;
SELECT pg_current_wal_insert_lsn() AS after_lsn;`, note: 'after_lsn이 before_lsn보다 큽니다. 한 행을 고쳤을 뿐인데 변경 레코드와 커밋 레코드가 로그에 추가되었습니다. SELECT만 했다면 움직이지 않습니다.' },
        { say: '이번에는 pageLSN입니다. pageinspect 확장으로 accounts의 0번 페이지 머리말을 읽습니다.', sql: `CREATE EXTENSION IF NOT EXISTS pageinspect;
SELECT lsn AS page_lsn, pg_current_wal_insert_lsn() AS log_end
FROM page_header(get_raw_page('accounts', 0));`, note: 'page_lsn은 이 페이지를 마지막으로 고친 로그 레코드의 위치이고, 언제나 log_end보다 작거나 같습니다. 그 뒤로도 커밋 레코드와 다른 변경이 로그에 계속 쌓였기 때문에 log_end가 더 큽니다.' },
        { say: '체크포인트를 직접 실행하고, 복구가 어디서부터 로그를 다시 읽게 되는지 봅니다.', sql: `CHECKPOINT;
SELECT checkpoint_lsn, redo_lsn FROM pg_control_checkpoint();`, note: 'redo_lsn이 "장애가 나면 여기부터 WAL을 다시 적용한다"는 지점입니다. 체크포인트가 자주 일어날수록 복구는 짧아지고 평소의 쓰기 부담은 늘어납니다.' },
        { say: '내구성과 관련된 설정을 봅니다.', sql: `SELECT name, setting, unit
FROM pg_settings
WHERE name IN ('wal_level', 'fsync', 'synchronous_commit', 'full_page_writes', 'checkpoint_timeout')
ORDER BY name;`, note: 'synchronous_commit = on 은 "커밋 레코드가 디스크에 써진 뒤에 커밋 완료를 알린다"는 WAL 규칙 2입니다. fsync가 off로 나오는 것은 이 앱의 엔진이 브라우저 메모리에서 도는 연습용이기 때문입니다. 실제 서버에서 fsync를 끄면 장애 때 데이터가 깨질 수 있습니다.' },
        { say: 'PostgreSQL에 undo가 없다는 흔적을 봅니다. 한 행을 고친 뒤 ROLLBACK 하고 페이지 안을 들여다봅니다.', sql: `BEGIN;
UPDATE accounts SET balance = balance + 5 WHERE account_id = 2;
ROLLBACK;
SELECT lp, t_xmin, t_xmax, t_ctid
FROM heap_page_items(get_raw_page('accounts', 0))
ORDER BY lp;`, note: '취소했는데도 그 트랜잭션이 만든 새 버전이 페이지 끝에 그대로 남아 있습니다. PostgreSQL은 취소된 변경을 되돌려 쓰지 않습니다. 그 트랜잭션이 취소되었다는 사실만 기록하고, 읽는 쪽이 그 버전을 무시합니다. 그래서 장애 복구에도 undo 단계가 필요 없습니다.' },
      ],
    },
    problems: [
      {
        id: 'r13-p1',
        kind: 'choice',
        prompt: '**WAL 규칙**이 요구하는 것은 무엇입니까?',
        choices: [
          '데이터 페이지를 디스크에 쓴 다음에 그 변경의 로그를 쓴다',
          '변경을 적은 로그가 디스크에 써진 뒤에야 그 데이터 페이지를 디스크에 쓸 수 있다',
          '커밋할 때 그 트랜잭션이 고친 데이터 페이지를 모두 디스크에 쓴다',
          '로그와 데이터 페이지를 한 번의 쓰기로 동시에 디스크에 쓴다',
        ],
        answer: 1,
        explain: '이름 그대로 로그가 먼저(write-ahead)입니다. 로그만 디스크에 있으면 데이터 페이지는 나중에 써도 복구할 수 있습니다. 세 번째 보기는 force 정책이고, WAL은 바로 그 비싼 force를 하지 않으려고 쓰는 방법입니다.',
      },
      {
        id: 'r13-p2',
        kind: 'choice',
        prompt: '버퍼 풀 정책이 **steal + no-force** 일 때, 장애 복구에 필요한 것은 무엇입니까?',
        choices: ['redo만 필요하다', 'undo만 필요하다', 'redo와 undo가 모두 필요하다', '둘 다 필요 없다'],
        answer: 2,
        explain: 'steal이면 커밋되지 않은 변경이 디스크에 내려가 있을 수 있으므로 undo가 필요합니다. no-force면 커밋된 변경이 아직 디스크에 없을 수 있으므로 redo가 필요합니다. "redo만"은 no-steal + no-force 의 경우입니다.',
      },
      {
        id: 'r13-p3',
        kind: 'number',
        prompt: `아래 로그가 쓰인 직후 장애가 났습니다. 장애 시점의 더티 페이지 표는 P3 (recLSN 20), P5 (recLSN 40), P7 (recLSN 50) 입니다. P5는 LSN 10의 변경이 반영된 뒤 디스크에 한 번 내려갔습니다. ARIES의 **redo 단계는 어느 LSN부터** 시작합니까? LSN 숫자로 답하세요.

| LSN | 트랜잭션 | 내용 |
|---|---|---|
| 10 | T1 | UPDATE P5 |
| 20 | T2 | UPDATE P3 |
| 30 | T1 | COMMIT |
| 40 | T3 | UPDATE P5 |
| 50 | T2 | UPDATE P7 |
| 60 | T3 | COMMIT |`,
        answer: 20,
        hints: ['redo는 디스크에 반영되지 않았을 수 있는 가장 오래된 변경부터 시작합니다.', '더티 페이지 표에서 가장 작은 recLSN을 찾으세요.'],
        explain: 'redo는 더티 페이지 표의 가장 작은 recLSN, 곧 20부터 시작합니다. 그보다 앞선 변경은 이미 디스크에 있습니다. LSN 10의 변경은 P5가 디스크에 내려갈 때 함께 반영되었기 때문에 다시 적용할 필요가 없습니다. 로그의 맨 처음(10)이라고 답하기 쉬운 문제입니다.',
      },
      {
        id: 'r13-p4',
        kind: 'number',
        prompt: `같은 로그입니다. ARIES의 **undo 단계가 되돌리는 UPDATE 레코드는 몇 개**입니까?

| LSN | 트랜잭션 | 내용 |
|---|---|---|
| 10 | T1 | UPDATE P5 |
| 20 | T2 | UPDATE P3 |
| 30 | T1 | COMMIT |
| 40 | T3 | UPDATE P5 |
| 50 | T2 | UPDATE P7 |
| 60 | T3 | COMMIT |`,
        answer: 2,
        unit: '개',
        hints: ['먼저 승자와 패자를 가릅니다. COMMIT 레코드가 없는 트랜잭션이 패자입니다.', '패자의 UPDATE만 되돌립니다.'],
        explain: 'T1과 T3는 COMMIT이 있으므로 승자이고, T2만 패자입니다. T2의 UPDATE는 LSN 50과 20, 두 개입니다. undo는 뒤에서부터 50, 20 순서로 되돌리고 그때마다 보상 로그 레코드(CLR)를 하나씩 씁니다.',
      },
      {
        id: 'r13-p5',
        kind: 'choice',
        prompt: 'PostgreSQL의 장애 복구에 **undo 단계가 없는** 이유로 가장 알맞은 것은 무엇입니까?',
        choices: [
          '커밋되지 않은 변경은 WAL에 기록하지 않기 때문이다',
          'MVCC라서 취소된 트랜잭션이 만든 행 버전은 그대로 두어도 보이지 않고, 나중에 VACUUM이 치우기 때문이다',
          '체크포인트가 커밋되지 않은 변경을 데이터 파일에서 지워 주기 때문이다',
          '커밋할 때 고친 데이터 페이지를 모두 디스크에 쓰기 때문이다',
        ],
        answer: 1,
        explain: 'PostgreSQL은 옛 버전을 덮어쓰지 않으므로 되돌릴 것이 없습니다. 끝나지 않은 트랜잭션은 커밋된 적이 없으니 그 트랜잭션이 만든 버전은 누구에게도 보이지 않습니다. 첫 번째 보기는 틀렸습니다. 커밋되지 않은 변경도 일어나는 즉시 WAL에 기록됩니다.',
      },
    ],
    paper: {
      task: `세 페이지에 값이 하나씩 있습니다. 처음 값은 A = 5 (P1), B = 1 (P2), C = 7 (P3) 입니다. 아래 로그가 쓰인 직후 장애가 났습니다.

| LSN | 트랜잭션 | 내용 |
|---|---|---|
| 10 | T1 | UPDATE P1: A를 5에서 6으로 |
| 20 | T2 | UPDATE P2: B를 1에서 2로 |
| 30 | T1 | UPDATE P3: C를 7에서 8로 |
| 40 | | CHECKPOINT — 활성: T1, T2 · 더티 페이지: P1 (recLSN 10), P2 (recLSN 20), P3 (recLSN 30) |
| 50 | T1 | COMMIT |
| 60 | T3 | UPDATE P1: A를 6에서 9로 |
| 70 | T2 | UPDATE P3: C를 8에서 0으로 |
| 80 | T3 | COMMIT |

디스크 상태: P2만 체크포인트 뒤에 디스크에 내려갔습니다(디스크의 pageLSN = 20, B = 2). P1과 P3는 한 번도 내려가지 않았습니다(디스크에는 A = 5, C = 7).

종이에 ARIES를 따라가세요.

1. **분석**: 승자와 패자를 가르세요. 장애 시점의 활성 트랜잭션 표와 더티 페이지 표를 적으세요.
2. **redo**: 어느 LSN부터 시작합니까? UPDATE 레코드마다 "다시 적용 / 건너뜀"과 이유를 적고, redo가 끝난 뒤의 A, B, C를 적으세요.
3. **undo**: 어떤 레코드를 어떤 순서로 되돌립니까? 이때 새로 쓰는 로그 레코드는 무엇입니까?
4. 복구가 끝난 뒤의 A, B, C를 적고, 왜 그 값이 맞는지 한 문장으로 설명하세요.`,
      answer: `**1. 분석** 체크포인트(LSN 40)의 표에서 출발해 로그를 앞으로 읽습니다.

| 읽은 레코드 | 활성 트랜잭션 표 | 더티 페이지 표 |
|---|---|---|
| 40 CHECKPOINT | T1, T2 | P1 (10), P2 (20), P3 (30) |
| 50 T1 COMMIT | T2 | 그대로 |
| 60 T3 UPDATE P1 | T2, T3 | 그대로 (P1은 이미 있음) |
| 70 T2 UPDATE P3 | T2, T3 | 그대로 (P3는 이미 있음) |
| 80 T3 COMMIT | T2 | 그대로 |

승자는 T1과 T3, 패자는 T2 입니다.

~~~fig
{ "type": "boxes", "rows": [ { "label": "로그", "cells": [ { "t": "10", "sub": "T1 P1", "c": "ok" }, { "t": "20", "sub": "T2 P2", "c": "bad" }, { "t": "30", "sub": "T1 P3", "c": "ok" }, { "t": "40", "sub": "CKPT", "c": "muted" }, { "t": "50", "sub": "T1 커밋", "c": "ok" }, { "t": "60", "sub": "T3 P1", "c": "ok" }, { "t": "70", "sub": "T2 P3", "c": "bad" }, { "t": "80", "sub": "T3 커밋", "c": "ok" } ], "note": "초록은 승자(T1, T3), 빨강은 패자(T2)의 레코드입니다." } ], "caption": "분석 단계의 결과" }
~~~

**2. redo** 더티 페이지 표의 가장 작은 recLSN인 **10**부터 시작합니다.

| LSN | 판단 | 이유 |
|---|---|---|
| 10 (P1) | 다시 적용 | 디스크의 P1에는 이 변경이 없다. A = 6 |
| 20 (P2) | 건너뜀 | 디스크의 pageLSN 20이 레코드의 LSN 20 이상이다. 이미 반영됨 |
| 30 (P3) | 다시 적용 | C = 8 |
| 60 (P1) | 다시 적용 | A = 9 |
| 70 (P3) | 다시 적용 | 패자 T2의 변경이지만 redo는 가리지 않는다. C = 0 |

redo가 끝나면 A = 9, B = 2, C = 0 입니다. 장애 직전의 메모리 상태와 똑같습니다.

**3. undo** 패자 T2의 UPDATE를 뒤에서부터 되돌립니다.

1. LSN 70을 되돌린다: C를 0에서 8로. 보상 로그 레코드(CLR)를 쓴다.
2. LSN 20을 되돌린다: B를 2에서 1로. CLR을 쓴다.
3. T2가 끝났다는 레코드를 쓴다.

**4. 결과** A = 9, B = 1, C = 8 입니다. 커밋된 T1과 T3의 변경은 모두 남았고, 커밋되지 않은 T2의 변경은 하나도 남지 않았습니다. 단순화한 부분: 실제 ARIES는 커밋 뒤에 END 레코드를 따로 쓰고 체크포인트도 시작과 끝 두 레코드로 나눕니다.`,
    },
    speak: {
      q: 'What is write-ahead logging, and what does the database do after a crash?',
      vocab: [['write-ahead logging', '로그 선행 기록 (WAL)'], ['log record', '로그 레코드'], ['checkpoint', '체크포인트'], ['crash recovery', '장애 복구'], ['redo', '다시 적용하다'], ['undo', '되돌리다'], ['flush to disk', '디스크에 내려 쓰다'], ['roll back', '롤백하다, 되돌리다']],
      frames: ['Before it writes …, the database writes …', 'After a crash, …', 'First, … Second, … Third, …', '… only needs …, because …'],
      model: 'With write-ahead logging, the database writes every change to a log before it writes the data page to disk. A commit is complete when its log record is on disk. So after a crash, the log knows more than the data files. ARIES recovery has three phases. First, analysis reads the log from the last checkpoint and finds which transactions were still active. Second, redo repeats history and applies all logged changes again. Third, undo rolls back the changes of transactions that did not commit. PostgreSQL only needs redo, because MVCC keeps old row versions and simply ignores rows from aborted transactions.',
      ko: '로그 선행 기록에서는 데이터베이스가 데이터 페이지를 디스크에 쓰기 전에 모든 변경을 로그에 먼저 씁니다. 커밋은 그 로그 레코드가 디스크에 있을 때 완료됩니다. 그래서 장애 뒤에는 로그가 데이터 파일보다 더 많은 것을 알고 있습니다. ARIES 복구에는 세 단계가 있습니다. 첫째, 분석 단계는 마지막 체크포인트부터 로그를 읽어 어떤 트랜잭션이 아직 진행 중이었는지 찾습니다. 둘째, redo는 역사를 반복하며 로그에 적힌 모든 변경을 다시 적용합니다. 셋째, undo는 커밋하지 못한 트랜잭션의 변경을 되돌립니다. PostgreSQL은 redo만 필요합니다. MVCC가 옛 행 버전을 남겨 두고, 취소된 트랜잭션의 행은 그냥 무시하기 때문입니다.',
    },
    cards: [
      { q: 'WAL 규칙 두 가지는?', a: '첫째, 데이터 페이지를 디스크에 쓰기 전에 그 변경의 로그 레코드가 먼저 디스크에 있어야 한다. 둘째, 커밋은 커밋 로그 레코드가 디스크에 써진 뒤에 완료된다(write-ahead logging).' },
      { q: 'steal과 no-force는 각각 무슨 뜻이고, 복구에 무엇을 요구하나?', a: 'steal은 커밋되지 않은 변경이 담긴 페이지를 디스크에 써도 된다는 뜻이고 undo를 요구합니다. no-force는 커밋할 때 페이지를 디스크에 쓰지 않아도 된다는 뜻이고 redo를 요구합니다.' },
      { q: 'pageLSN과 flushedLSN은 무엇이고, 페이지를 디스크에 내보낼 수 있는 조건은?', a: 'pageLSN은 그 페이지를 마지막으로 고친 로그 레코드의 번호, flushedLSN은 디스크에 써진 마지막 로그 레코드의 번호입니다. pageLSN ≤ flushedLSN 일 때만 내보낼 수 있습니다.' },
      { q: 'ARIES의 세 단계는 각각 무엇을 하나?', a: '분석(analysis): 로그를 읽어 승자와 패자, 더티 페이지를 알아낸다. redo: 패자의 것까지 모든 변경을 다시 적용해 장애 직전 상태를 되살린다. undo: 패자의 변경을 뒤에서부터 되돌리며 보상 로그 레코드(CLR)를 쓴다.' },
      { q: 'PostgreSQL의 장애 복구에 undo 단계가 없는 이유는?', a: 'WAL이 redo 전용이고, MVCC라서 옛 버전을 덮어쓰지 않기 때문입니다. 취소되거나 끝나지 못한 트랜잭션이 만든 행 버전은 보이지 않을 뿐 그대로 남고 VACUUM이 나중에 치웁니다.' },
    ],
  },

  // ─────────────────────────────────────────────────────────────────────
  {
    id: 'r14-distributed',
    title: '분산 데이터베이스',
    en: 'Distributed databases',
    minutes: 45,
    cmu: 'L23–L24 Distributed Databases',
    read: `
### 왜 여러 대로 나누는가
이유는 둘입니다. 한 대로 감당할 수 없는 데이터와 요청을 받기 위해서(**확장성, scalability**), 그리고 한 대가 죽어도 서비스를 계속하기 위해서(**가용성, availability**)입니다. 대가도 분명합니다. 네트워크는 느리고 끊깁니다. 한 대에서는 당연했던 조인, 트랜잭션, "모두가 같은 값을 본다"는 것이 전부 어려워집니다.

대부분의 분산 데이터베이스는 **shared-nothing** 구조입니다. 노드마다 자기 CPU, 메모리, 디스크를 갖고 네트워크로만 이야기합니다.

### 파티셔닝 — 데이터를 나눈다
**파티셔닝(partitioning)**, 다른 말로 샤딩(sharding)은 파티션 키로 행을 여러 노드에 나눠 담는 것입니다.

| 방식 | 나누는 법 | 좋은 점 | 나쁜 점 |
|---|---|---|---|
| 해시 | 키의 해시값을 노드 수로 나눈 나머지 | 고르게 퍼진다. 키 하나 조회는 한 노드 | 범위 조회는 모든 노드를 본다 |
| 범위 | 키의 구간마다 노드 하나 | 범위 조회가 한두 노드로 끝난다 | 한쪽으로 쏠리기 쉽다 |

~~~fig
{ "type": "boxes", "rows": [
  { "label": "해시 (customer_id)", "cells": [ { "t": "노드 0", "sub": "2,581건", "c": "accent" }, { "t": "노드 1", "sub": "2,061건", "c": "accent" }, { "t": "노드 2", "sub": "2,226건", "c": "accent" }, { "t": "노드 3", "sub": "2,132건", "c": "accent" } ] },
  { "label": "범위 (주문 연도)", "cells": [ { "t": "2023", "sub": "634", "c": "muted", "w": 1.3 }, { "t": "2024", "sub": "2,739건", "c": "accent", "w": 4.3 }, { "t": "2025", "sub": "5,627건", "c": "warn", "w": 8.9 } ] }
], "caption": "실습 데이터의 주문 9,000건을 두 방식으로 나눈 모습. 범위 방식은 최근 연도에 쏠립니다." }
~~~

파티션 키만 주어지면 한 노드만 보면 됩니다. 그렇지 않은 질의는 모든 노드에 물어보고 결과를 모아야 합니다. 조인할 두 테이블이 같은 키로 나뉘어 있으면 노드 안에서 조인할 수 있지만, 아니면 데이터를 네트워크로 옮겨야 합니다.

### 복제 — 같은 데이터를 여러 곳에 둔다
**복제(replication)** 의 가장 흔한 모양은 리더와 팔로워입니다. 쓰기는 리더가 받고, 변경 로그를 팔로워에게 보냅니다.

- **동기(synchronous)**: 팔로워가 받았다고 답해야 커밋이 끝납니다. 리더가 죽어도 커밋된 데이터를 잃지 않지만, 느려지고 팔로워가 죽으면 쓰기가 멈출 수 있습니다.
- **비동기(asynchronous)**: 기다리지 않습니다. 빠르지만 팔로워가 뒤처지는 **복제 지연(replication lag)** 이 생기고, 리더가 죽으면 마지막 커밋 몇 개를 잃을 수 있습니다.

### 2단계 커밋 (2PC)
여러 노드에 걸친 트랜잭션은 "모두 커밋하거나 모두 취소"해야 합니다. **2단계 커밋(two-phase commit)** 은 코디네이터(coordinator)가 진행합니다.

1. **prepare**: 코디네이터가 모든 참여자에게 "커밋할 수 있는가"를 묻습니다. 참여자는 준비되었음을 자기 로그에 적고 YES라고 답합니다. 이 순간부터 혼자서는 취소할 수 없습니다.
2. **commit**: 모두 YES면 코디네이터가 COMMIT을, 하나라도 NO거나 답이 없으면 ABORT를 보냅니다.

~~~fig
{ "type": "tree", "caption": "모든 참여자가 YES라고 답해야 커밋됩니다.", "root": { "t": "코디네이터", "sub": "모두 YES → COMMIT", "color": "accent", "c": [ { "t": "참여자 A", "sub": "prepare → YES" }, { "t": "참여자 B", "sub": "prepare → YES" }, { "t": "참여자 C", "sub": "prepare → YES" } ] } }
~~~

약점은 **멈춤(blocking)** 입니다. 참여자가 YES라고 답한 뒤 코디네이터가 죽으면, 그 참여자는 커밋도 취소도 하지 못하고 락을 쥔 채 기다려야 합니다.

### 합의와 과반수
리더가 죽었을 때 누가 새 리더인지, 어떤 값이 확정되었는지를 노드들이 정하는 것이 **합의(consensus)** 이고, Paxos와 Raft가 대표적인 알고리즘입니다. 핵심은 **과반수(majority)** 입니다. 5대 중 3대가 동의하면 확정이므로 2대가 죽어도 동작합니다. 과반수는 동시에 두 무리가 될 수 없어서 리더가 둘이 되는 일을 막습니다.

### CAP을 정확하게
네트워크가 끊겨 노드들이 두 무리로 갈린 **동안에는** 일관성(모든 노드가 같은 최신 값을 준다)과 가용성(모든 요청에 답한다) 중 하나를 포기해야 합니다. 끊기지 않았을 때는 둘 다 가질 수 있습니다. "셋 중 둘을 고른다"는 흔한 요약은 정확하지 않습니다. 끊김은 고르는 것이 아니라 일어나는 일이기 때문입니다.

### OLTP와 OLAP
분산 OLTP는 짧은 트랜잭션이 키 하나로 한 노드에 가도록 설계하고, 복제와 합의로 장애를 견딥니다. 분산 OLAP는 큰 스캔과 조인을 여러 노드가 나눠 병렬로 처리하고, 조인을 위해 데이터를 노드 사이에 다시 나눠 보냅니다. 한 서버 안에서 파티션을 다루는 실습은 [데이터 엔지니어 트랙 · 파티셔닝](#/l/e11-partition-matview)에, 복제는 [DBA 트랙 · 백업, 복제, 고가용성](#/l/d06-backup-replication)에 있습니다.

> 면접에서는 이렇게 답합니다: "파티셔닝은 확장을 위해, 복제는 가용성을 위해 쓴다. 여러 노드에 걸친 커밋은 2PC로, 리더 선출은 과반수 합의로 한다."
`,
    follow: {
      steps: [
        { say: '이 앱의 PostgreSQL은 한 대뿐이라 진짜 분산은 볼 수 없습니다. 대신 같은 원리를 한 서버 안에서 흉내 냅니다. 먼저 고객 600명을 customer_id를 4로 나눈 나머지로 나누면 얼마나 고른지, 주문을 연도로 나누면 어떤지 셉니다.', sql: `SELECT customer_id % 4 AS shard, count(*) AS customers
FROM customers GROUP BY 1 ORDER BY 1;
SELECT date_trunc('year', order_ts)::date AS year_range, count(*) AS orders
FROM orders GROUP BY 1 ORDER BY 1;`, note: '첫 결과는 샤드마다 정확히 150명입니다. 둘째 결과는 634, 2739, 5627건으로 최근 연도에 몰려 있습니다. 범위로 나누면 "지금 쓰이는 구간"을 맡은 노드만 바빠집니다.' },
        { say: '해시로 나뉜 테이블을 실제로 만듭니다. PostgreSQL의 파티션은 한 서버 안의 테이블 조각이지만, 행을 키의 해시로 나눠 담는 원리는 여러 노드에 나눌 때와 같습니다.', sql: `CREATE TABLE orders_shard (LIKE orders) PARTITION BY HASH (customer_id);
CREATE TABLE orders_shard_0 PARTITION OF orders_shard FOR VALUES WITH (MODULUS 4, REMAINDER 0);
CREATE TABLE orders_shard_1 PARTITION OF orders_shard FOR VALUES WITH (MODULUS 4, REMAINDER 1);
CREATE TABLE orders_shard_2 PARTITION OF orders_shard FOR VALUES WITH (MODULUS 4, REMAINDER 2);
CREATE TABLE orders_shard_3 PARTITION OF orders_shard FOR VALUES WITH (MODULUS 4, REMAINDER 3);` },
        { say: '주문 9,000건을 넣고 조각마다 몇 건씩 들어갔는지 봅니다. tableoid는 그 행이 실제로 들어 있는 조각을 알려 줍니다.', sql: `INSERT INTO orders_shard SELECT * FROM orders;
SELECT tableoid::regclass AS shard, count(*) AS orders
FROM orders_shard GROUP BY 1 ORDER BY 1;`, note: '2581, 2061, 2226, 2132건으로 비슷하게 나뉩니다. 고객마다 주문 수가 달라서 정확히 같지는 않습니다.' },
        { say: '파티션 키가 주어진 질의와 그렇지 않은 질의의 실행 계획을 비교합니다.', sql: `EXPLAIN (COSTS OFF) SELECT * FROM orders_shard WHERE customer_id = 42;
EXPLAIN (COSTS OFF) SELECT count(*) FROM orders_shard WHERE status = 'completed';`, note: '첫 계획은 조각 하나만 읽습니다. 분산 데이터베이스라면 노드 한 대에만 가는 질의입니다. 둘째 계획은 Append 아래에 네 조각이 모두 있습니다. 분산 데이터베이스라면 모든 노드에 물어보고 결과를 모아야 하는 질의입니다.' },
        { say: '이 서버가 복제에서 어떤 역할인지 봅니다. 팔로워인지, 연결된 팔로워가 있는지, 커밋이 무엇을 기다리는지 확인합니다.', sql: `SELECT pg_is_in_recovery() AS is_follower;
SELECT count(*) AS connected_followers FROM pg_stat_replication;
SHOW synchronous_commit;`, note: 'is_follower가 false이므로 이 서버는 쓰기를 받는 리더입니다. 연결된 팔로워는 0대입니다. 팔로워가 있고 동기 복제로 설정했다면 synchronous_commit = on 일 때 커밋은 팔로워의 확인까지 기다립니다.' },
        { say: 'PostgreSQL에서 2PC의 첫 단계에 해당하는 명령은 PREPARE TRANSACTION 입니다. 이 서버에서 쓸 수 있는지, prepare된 채 결정을 기다리는 트랜잭션이 있는지 봅니다.', sql: `SHOW max_prepared_transactions;
SELECT count(*) AS waiting_for_decision FROM pg_prepared_xacts;`, note: 'max_prepared_transactions가 0이면 PREPARE TRANSACTION을 쓸 수 없습니다. 기본값이 0입니다. prepare된 트랜잭션은 코디네이터가 COMMIT PREPARED나 ROLLBACK PREPARED를 보낼 때까지 락을 쥔 채 남기 때문에, 방치되면 위험해서 꺼 두는 것입니다. 본문의 "멈춤" 문제가 바로 이것입니다.' },
      ],
    },
    problems: [
      {
        id: 'r14-p1',
        kind: 'choice',
        prompt: '주문 테이블을 **customer_id의 해시**로 노드 4대에 나눴습니다. 다음 중 **노드 한 대만** 보면 답할 수 있는 질의는 어느 것입니까?',
        choices: ['customer_id가 42인 고객의 주문 목록', '2025년 3월에 들어온 전체 주문 수', '금액이 가장 큰 주문 10건', '상태가 pending인 주문 수'],
        answer: 0,
        explain: '파티션 키인 customer_id가 주어지면 해시를 계산해 그 고객의 주문이 있는 노드 한 대를 바로 알 수 있습니다. 나머지 셋은 조건이 파티션 키와 상관없어서 모든 노드에 물어보고 결과를 모아야 합니다. 날짜 조건이 한 노드로 끝나려면 날짜로 범위 파티셔닝을 했어야 합니다.',
      },
      {
        id: 'r14-p2',
        kind: 'number',
        prompt: '노드 **5대**로 이루어진 Raft 클러스터에서 값 하나를 확정하려면 **최소 몇 대**의 동의가 필요합니까?',
        answer: 3,
        unit: '대',
        hints: ['과반수(majority)가 필요합니다.', '5의 절반보다 큰 가장 작은 정수'],
        explain: '과반수는 절반보다 많은 수이므로 5대 중 3대입니다. 그래서 2대가 죽어도 남은 3대로 동작합니다. 네트워크가 3대와 2대로 갈리면 3대 쪽만 값을 확정할 수 있어서, 두 무리가 서로 다른 값을 확정하는 일이 생기지 않습니다.',
      },
      {
        id: 'r14-p3',
        kind: 'choice',
        prompt: '2단계 커밋에서 한 참여자가 prepare에 **YES라고 답한 직후** 코디네이터가 죽었습니다. 기본 2PC에서 이 참여자는 어떻게 합니까?',
        choices: [
          'YES라고 답했으므로 스스로 커밋한다',
          '코디네이터가 없으므로 스스로 취소한다',
          '결정을 알게 될 때까지 락을 쥔 채 기다린다',
          '일정 시간이 지나면 자동으로 커밋으로 확정된다',
        ],
        answer: 2,
        explain: 'YES라고 답한 순간 혼자 취소할 권리를 내놓았습니다. 그렇다고 커밋할 수도 없습니다. 다른 참여자가 NO라고 답했을 수 있기 때문입니다. 그래서 결정을 알 때까지 락을 쥔 채 기다립니다. 이것이 2PC의 멈춤(blocking) 문제입니다. "스스로 취소한다"는 YES를 보내기 전에만 할 수 있는 일입니다.',
      },
      {
        id: 'r14-p4',
        kind: 'choice',
        prompt: '**비동기 복제**를 쓰는 중에 리더가 커밋 직후 죽었고, 팔로워가 새 리더가 되었습니다. 일어날 수 있는 일은 무엇입니까?',
        choices: [
          '리더에서 마지막에 커밋된 트랜잭션 일부가 사라진다',
          '사라지는 데이터는 없다. 커밋은 팔로워가 확인한 뒤에만 끝나기 때문이다',
          '팔로워에 없던 트랜잭션이 자동으로 다시 실행된다',
          '새 리더는 옛 리더가 돌아올 때까지 쓰기를 받을 수 없다',
        ],
        answer: 0,
        explain: '비동기 복제에서 리더는 팔로워를 기다리지 않고 커밋을 끝냅니다. 아직 팔로워에 전달되지 않은 커밋은 리더와 함께 사라질 수 있습니다. 두 번째 보기는 동기 복제의 설명입니다. 빠른 커밋과 "커밋된 것은 잃지 않는다" 사이의 선택입니다.',
      },
      {
        id: 'r14-p5',
        prompt: '주문(orders)을 **customer_id를 4로 나눈 나머지**로 네 샤드에 나눈다고 합시다. 샤드 번호(shard)와 그 샤드에 들어갈 주문 수(orders)를 샤드 번호 순으로 구하세요.',
        columns: 'shard, orders',
        ordered: true,
        hints: ['나머지 연산자는 % 입니다: customer_id % 4', 'GROUP BY 1 ORDER BY 1'],
        solution: `SELECT customer_id % 4 AS shard, count(*) AS orders
FROM orders
GROUP BY 1
ORDER BY 1;`,
        explain: '고객은 샤드마다 150명씩 똑같이 나뉘지만 주문은 1,107건에서 3,327건까지 세 배 차이가 납니다. customer_id가 8의 배수인 고객은 주문이 없어서 0번 샤드가 가장 작습니다. 키는 고르게 나뉘어도 데이터와 부하는 쏠릴 수 있습니다. 이것을 skew라고 부르고, 샤딩 설계에서 가장 먼저 확인합니다.',
      },
    ],
    paper: {
      task: `계좌 이체 하나가 두 노드에 걸쳐 있습니다. 노드 A에서 출금하고 노드 B에서 입금합니다. 코디네이터 C가 2단계 커밋을 진행합니다.

종이에 답하세요.

1. 아무 문제가 없을 때 오가는 메시지와 각 노드가 자기 로그에 적는 것을 시간 순서대로 적으세요.
2. 아래 세 경우에 A와 B는 각각 커밋합니까, 취소합니까, 기다립니까?
   (가) B가 prepare에 NO라고 답했다.
   (나) A와 B가 모두 YES라고 답했는데, C가 결정을 로그에 적기 전에 죽었다.
   (다) C가 COMMIT 결정을 자기 로그에 적고 A에게만 보낸 뒤 죽었다.
3. 따로: 노드 5대짜리 클러스터가 네트워크 문제로 3대와 2대로 갈렸습니다. 과반수 합의를 쓴다면 어느 쪽이 쓰기를 받을 수 있습니까? 받지 못하는 쪽은 CAP의 무엇을 포기한 것입니까?`,
      answer: `**1. 정상 흐름**

| 순서 | 누가 | 하는 일 |
|---|---|---|
| 1 | C → A, B | PREPARE를 보낸다 |
| 2 | A, B | 자기 변경과 "준비됨"을 로그에 적어 디스크에 쓴 뒤 YES라고 답한다 |
| 3 | C | 모두 YES이므로 COMMIT 결정을 자기 로그에 적는다. 이 순간이 커밋 시점이다 |
| 4 | C → A, B | COMMIT을 보낸다 |
| 5 | A, B | 커밋하고 락을 풀고, 끝났다고 답한다 |

**2. 장애가 있을 때**

| 경우 | A | B | 이유 |
|---|---|---|---|
| (가) B가 NO | 취소 | 취소 | 하나라도 NO면 C가 ABORT를 보낸다. B는 NO라고 답하면서 이미 스스로 취소했다 |
| (나) 결정 전에 C가 죽음 | 기다림 | 기다림 | 둘 다 YES라고 답했으므로 혼자 정할 수 없다. C가 돌아와 로그에 결정이 없는 것을 보고 ABORT를 보내면 그때 취소한다 |
| (다) A에게만 COMMIT | 커밋 | 기다렸다가 커밋 | 결정은 C의 로그에 COMMIT으로 남아 있다. C가 돌아와 B에게 다시 보내거나, B가 A에게 물어 알게 되면 커밋한다 |

(나)와 (다)에서 기다리는 동안 참여자는 락을 쥐고 있습니다. 이것이 2PC의 멈춤 문제입니다.

**3. 과반수** 3대 쪽만 쓰기를 받을 수 있습니다. 5대의 과반수가 3대이기 때문입니다. 2대 쪽은 요청을 거절하므로 **가용성**을 포기하고 일관성을 지킨 것입니다. 두 쪽이 모두 쓰기를 받았다면 서로 다른 값이 확정되어 일관성이 깨졌을 것입니다.`,
    },
    speak: {
      q: 'How do distributed databases scale and stay available, and what does that cost?',
      vocab: [['partitioning', '파티셔닝 (샤딩)'], ['replication', '복제'], ['leader', '리더'], ['follower', '팔로워'], ['replication lag', '복제 지연'], ['two-phase commit', '2단계 커밋'], ['consensus', '합의'], ['majority', '과반수']],
      frames: ['… splits the data by …, so …', '… keeps copies of …, so …', 'A transaction that touches several nodes needs …', 'During a network partition, …'],
      model: 'A distributed database stores data on many nodes. Partitioning splits the data by a key, so each node holds only a part and the system can scale. Replication keeps copies of the same data on several nodes, so the system survives a failure. With asynchronous replication, a follower can be behind the leader. A transaction that touches several nodes needs two-phase commit: first every node prepares, and then the coordinator tells all of them to commit. Nodes use a consensus protocol like Raft to elect a leader by majority. During a network partition, the system must choose between consistency and availability. So distribution gives scale and availability, but queries and transactions across nodes become slower and harder.',
      ko: '분산 데이터베이스는 데이터를 여러 노드에 저장합니다. 파티셔닝은 키로 데이터를 나누므로 각 노드는 일부만 갖고, 시스템은 확장할 수 있습니다. 복제는 같은 데이터의 사본을 여러 노드에 두므로 시스템은 장애를 견딥니다. 비동기 복제에서는 팔로워가 리더보다 뒤처질 수 있습니다. 여러 노드를 건드리는 트랜잭션에는 2단계 커밋이 필요합니다. 먼저 모든 노드가 준비하고, 그다음 코디네이터가 모두에게 커밋하라고 알립니다. 노드들은 Raft 같은 합의 프로토콜로 과반수에 의해 리더를 뽑습니다. 네트워크가 분할된 동안에는 시스템이 일관성과 가용성 중 하나를 골라야 합니다. 그래서 분산은 확장성과 가용성을 주지만, 여러 노드에 걸친 질의와 트랜잭션은 더 느리고 어려워집니다.',
    },
    cards: [
      { q: '파티셔닝과 복제는 각각 무엇을 위한 것인가?', a: '파티셔닝(partitioning, sharding)은 데이터를 나눠 담아 확장하기 위한 것이고, 복제(replication)는 같은 데이터를 여러 곳에 두어 장애를 견디기 위한 것입니다. 보통 둘을 함께 씁니다.' },
      { q: '해시 파티셔닝과 범위 파티셔닝의 장단점은?', a: '해시는 고르게 퍼지고 키 하나 조회가 한 노드로 끝나지만 범위 조회는 모든 노드를 봅니다. 범위는 범위 조회에 좋지만 최근 날짜처럼 한 구간에 쏠리기(hot spot) 쉽습니다.' },
      { q: '동기 복제와 비동기 복제의 차이는?', a: '동기(synchronous)는 팔로워의 확인을 받아야 커밋이 끝나서 커밋된 데이터를 잃지 않지만 느립니다. 비동기(asynchronous)는 기다리지 않아 빠르지만 복제 지연(replication lag)이 있고 리더가 죽으면 마지막 커밋을 잃을 수 있습니다.' },
      { q: '2PC의 두 단계와 약점은?', a: 'prepare 단계에서 모든 참여자가 YES라고 답하면 commit 단계에서 코디네이터가 COMMIT을 보냅니다(two-phase commit). 약점은 멈춤(blocking)입니다. YES라고 답한 참여자는 코디네이터가 죽으면 결정을 알 때까지 락을 쥔 채 기다려야 합니다.' },
      { q: 'CAP을 정확하게 말하면?', a: '네트워크가 분할된 동안에는 일관성(consistency)과 가용성(availability) 중 하나를 포기해야 한다는 것입니다. 분할이 없을 때는 둘 다 가질 수 있으므로 "셋 중 둘을 고른다"는 요약은 정확하지 않습니다.' },
    ],
  },
];
