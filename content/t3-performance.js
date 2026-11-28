// 트랙 3 — 성능과 인덱스. 본문 표기: **굵게**, [[인라인 코드]], ~~~sql 코드 블록 ~~~, | 표 |, > 주의
// 실행 계획을 판정하는 문제는 expect(정규식)를 쓰고, 여유가 큰 조건만 사용합니다(통계 표본 오차에 흔들리지 않게).
export default {
  id: 't3',
  title: '성능과 인덱스',
  en: 'Performance & Indexing',
  blurb: '실행 계획을 읽고, 인덱스를 설계하고, 느린 쿼리를 고칩니다. CMU 15-445의 인덱스·조인·옵티마이저 이론을 진짜 PostgreSQL에서 실험으로 확인합니다.',
  goal: '졸업 기준: 처음 보는 EXPLAIN ANALYZE 출력에서 병목 노드를 2분 안에 짚고, 주어진 쿼리에 맞는 복합 인덱스의 컬럼 순서를 근거와 함께 설계하며, B+tree·조인 알고리즘 세 가지·sargable 조건을 영어로 각각 1분씩 설명할 수 있다.',
  lessons: [
    {
      id: 'p01-explain',
      title: 'EXPLAIN 읽는 법',
      en: 'Reading EXPLAIN and EXPLAIN ANALYZE',
      minutes: 40,
      cmu: 'L13–L14 Query Execution',
      read: `
### 실행 계획은 "연산자의 나무"다
옵티마이저는 쿼리를 **노드(연산자)의 트리**로 바꿉니다. 각 노드는 자식에게서 행을 받아 처리하고 부모에게 올려 보냅니다(CMU L13의 iterator 모델). [[EXPLAIN]]은 이 트리를 들여쓰기로 보여 줍니다.

~~~
Limit                                      ← 맨 위(루트): 가장 마지막에 끝난다
  ->  Sort
        ->  Hash Join                      ← 두 자식을 조인
              ->  Seq Scan on orders       ← 훑으면서 해시 테이블을 찾아본다 (probe)
              ->  Hash                     ← 먼저 해시 테이블을 만든다 (build)
                    ->  Seq Scan on customers
~~~

읽는 법: **들여쓰기가 가장 깊은 노드에서 시작해 바깥으로.** 데이터는 아래에서 위로 흐릅니다.

### 한 줄 해부 (숫자는 예시)
~~~
Seq Scan on events  (cost=0.00..2000.00 rows=270 width=38) (actual time=0.1..8.0 rows=272 loops=1)
~~~

| 항목 | 뜻 |
|---|---|
| cost=A..B | 플래너의 **추정** 비용. A는 첫 행을 내놓기까지(startup), B는 마지막 행까지(total). 단위는 시간이 아니라 "순차 페이지 한 장 읽기 = 1"인 상대값 |
| rows | 이 노드가 내놓을 것으로 **추정**한 행 수 |
| width | 행 하나의 평균 크기(바이트) 추정 |
| actual time=A..B | 실제로 걸린 시간(ms). ANALYZE를 붙였을 때만 |
| actual rows | 실제로 내놓은 행 수. loops가 2 이상이면 1회당 평균 |
| loops | 이 노드가 실행된 횟수. 총량은 rows × loops |
| Buffers | 읽은 8kB 페이지 수. shared hit은 메모리에 있었음, read는 디스크에서 읽음 |

### 스캔 노드 세 가지
| 노드 | 동작 | 유리한 때 |
|---|---|---|
| Seq Scan | 테이블을 처음부터 끝까지 읽는다 | 많은 행이 필요할 때, 작은 테이블 |
| Index Scan | 인덱스로 위치를 찾고 행마다 테이블을 방문 | 아주 적은 행 |
| Bitmap Heap Scan | 인덱스에서 위치를 먼저 다 모은 뒤(Bitmap Index Scan) 페이지 순서대로 방문 | 그 사이의 중간 규모 |

### 무엇부터 보나
1. **추정 rows와 actual rows가 크게 다른 노드** — 잘못된 계획의 뿌리입니다(통계 문제).
2. **Rows Removed by Filter가 큰 Seq Scan** — 많이 읽고 대부분 버린다는 뜻입니다. 인덱스 후보입니다.
3. **시간이 몰린 노드** — 부모의 시간에는 자식의 시간이 포함되어 있으니 "자기 몫"을 따져야 합니다.

> EXPLAIN은 실행하지 않습니다. EXPLAIN ANALYZE는 **실제로 실행합니다.** DELETE에 붙이면 정말 지워집니다.
`,
      follow: {
        steps: [
          { say: 'EXPLAIN은 쿼리를 실행하지 않고 플래너가 고른 계획과 추정치만 보여 줍니다. cost, rows, width가 각각 무엇인지 본문의 표와 대조하세요.', sql: `EXPLAIN SELECT * FROM events WHERE user_id = 42;` },
          { say: 'ANALYZE를 붙이면 실제로 실행하고 actual 값을 덧붙입니다. 실행 전에 예측: 추정 rows와 actual rows는 비슷할까요? 조건에 안 맞아 버려지는 행은 얼마나 될까요?', sql: `EXPLAIN ANALYZE SELECT * FROM events WHERE user_id = 42;`, note: '조건에 맞는 소수의 행을 찾으려고 테이블 전체를 읽고 대부분을 버립니다(Rows Removed by Filter). Buffers는 읽은 페이지 수입니다. 이 숫자들을 기억해 두세요.' },
          { say: '이번에는 기본키로 한 행을 찾습니다. 노드 이름과 Buffers가 어떻게 달라졌는지 2단계와 비교하세요.', sql: `EXPLAIN ANALYZE SELECT * FROM events WHERE event_id = 500;`, note: 'Index Scan은 트리를 타고 내려가 필요한 페이지만 읽습니다. Buffers가 한 자릿수로 줄어듭니다.' },
          { say: '노드가 여러 개인 계획입니다. 실행 전에 예측: 어떤 노드가 어떤 순서로 쌓일까요? 실행한 뒤에는 가장 안쪽 노드부터 소리 내어 읽어 보세요.', sql: `EXPLAIN ANALYZE
SELECT o.order_id, c.name, o.order_ts
FROM orders o
JOIN customers c ON c.customer_id = o.customer_id
WHERE o.status = 'refunded'
ORDER BY o.order_ts DESC
LIMIT 5;`, note: '아래에서 위로 읽습니다: customers로 해시 테이블을 만들고, orders를 훑으며 조인하고, 정렬해서, 5행만 내보냅니다. Sort의 startup cost가 큰 이유는 입력을 전부 받아야 첫 행을 내놓을 수 있기 때문입니다.' },
          { say: '인덱스를 하나 만들면 2단계 쿼리의 계획이 바뀝니다. 새로 나타나는 노드 두 개가 어떻게 협력하는지 보세요. (인덱스 자체는 다음 레슨에서 다룹니다.)', sql: `CREATE INDEX IF NOT EXISTS idx_events_user ON events (user_id);
EXPLAIN ANALYZE SELECT * FROM events WHERE user_id = 42;`, note: 'Bitmap Index Scan이 인덱스에서 조건에 맞는 행의 위치를 모으고, Bitmap Heap Scan이 그 페이지들만 순서대로 읽습니다. Buffers와 Execution Time을 2단계와 비교하세요.' },
          { say: 'EXPLAIN ANALYZE는 진짜로 실행합니다. UPDATE나 DELETE의 계획을 볼 때는 트랜잭션으로 감싸고 ROLLBACK 하는 것이 안전한 습관입니다. 잔액이 그대로인지 확인하고, 실습 인덱스도 정리합니다.', sql: `BEGIN;
EXPLAIN ANALYZE UPDATE accounts SET balance = balance + 1 WHERE account_id = 1;
ROLLBACK;
SELECT account_id, balance FROM accounts WHERE account_id = 1;
DROP INDEX IF EXISTS idx_events_user;` },
        ],
      },
      problems: [
        {
          id: 'p01-p1',
          prompt: `기본키로 주문 한 건을 찾는 쿼리의 **계획만** 출력하세요(실행하지 않음). 대상은 orders에서 order_id = 1234인 행입니다. 계획에 orders_pkey를 쓰는 Index Scan이 나타나야 통과입니다.`,
          expect: {
            match: ['Index Scan using orders_pkey', 'Index Cond: \\(order_id = 1234\\)'],
            notMatch: ['actual'],
            message: 'ANALYZE 없이 EXPLAIN만 붙이고, 조건은 기본키 order_id = 1234 로 주세요. 출력에 Index Scan using orders_pkey 가 보여야 합니다.',
          },
          hints: ['쿼리 앞에 EXPLAIN만 붙입니다.', 'SELECT * FROM orders WHERE order_id = 1234', 'ANALYZE를 붙이면 actual 값이 생겨서 통과하지 않습니다 — 이 문제는 "실행하지 않는" EXPLAIN입니다.'],
          solution: `EXPLAIN SELECT * FROM orders WHERE order_id = 1234;`,
          explain: '기본키에는 인덱스가 자동으로 만들어져 있어서 한 행 조회는 Index Scan이 됩니다. EXPLAIN만 쓰면 실행하지 않으므로 느린 쿼리나 위험한 쿼리의 계획도 안전하게 볼 수 있습니다.',
          wrong: [`EXPLAIN ANALYZE SELECT * FROM orders WHERE order_id = 1234`, `EXPLAIN SELECT * FROM orders WHERE customer_id = 1234`],
        },
        {
          id: 'p01-p2',
          prompt: `이번에는 실제로 실행해서 추정과 실제를 비교합니다. 환불(refunded)된 주문을 모두 가져오는 쿼리를 **EXPLAIN ANALYZE**로 실행하세요. 출력에 actual 값과 Rows Removed by Filter가 보여야 합니다.`,
          expect: {
            match: ['Seq Scan on orders', "status = 'refunded'", 'actual', 'Rows Removed by Filter'],
            message: "EXPLAIN ANALYZE SELECT … FROM orders WHERE status = 'refunded' 형태로 실행하세요. actual 값과 Rows Removed by Filter가 출력에 있어야 합니다.",
          },
          hints: ['EXPLAIN ANALYZE를 쿼리 앞에 붙입니다.', "WHERE status = 'refunded'", 'orders.status에는 인덱스가 없어서 Seq Scan이 나옵니다.'],
          solution: `EXPLAIN ANALYZE SELECT * FROM orders WHERE status = 'refunded';`,
          explain: 'Seq Scan 줄의 rows(추정)와 actual rows(실제)를 나란히 보세요. 그리고 통과한 행 + Rows Removed by Filter = 테이블 전체 행 수입니다. 전체를 읽고 대부분을 버렸다는 뜻입니다.',
          wrong: [`EXPLAIN SELECT * FROM orders WHERE status = 'refunded'`],
        },
        {
          id: 'p01-p3',
          prompt: '계획이 말하는 숫자를 SQL로 직접 검증하세요. 위 Seq Scan에서 **필터를 통과한 행 수**(kept)와 **필터로 버려진 행 수**(removed)를 한 행으로 구합니다.',
          columns: 'kept, removed',
          hints: ["통과한 행: status = 'refunded'", "버려진 행: status <> 'refunded'", 'count(*) FILTER (WHERE …) 두 개를 한 SELECT에.'],
          solution: `SELECT count(*) FILTER (WHERE status = 'refunded')  AS kept,
       count(*) FILTER (WHERE status <> 'refunded') AS removed
FROM orders;`,
          explain: 'EXPLAIN ANALYZE의 actual rows와 Rows Removed by Filter는 지어낸 숫자가 아니라 실제로 센 값입니다. 둘을 더하면 스캔이 읽은 전체 행 수가 됩니다.',
        },
      ],
      paper: {
        task: `아래 계획(숫자는 예시)을 종이에 옮겨 적고 답하세요. 다 쓴 뒤에 "손으로 푼 답 확인"을 실행합니다.

~~~
Limit  (cost=220.00..220.01 rows=5) (actual rows=5 loops=1)
  ->  Sort  (cost=220.00..221.30 rows=500) (actual rows=5 loops=1)
        Sort Key: o.order_ts DESC
        ->  Hash Join  (cost=21.50..213.00 rows=500) (actual rows=500 loops=1)
              Hash Cond: (o.customer_id = c.customer_id)
              ->  Seq Scan on orders o  (rows=500) (actual rows=500 loops=1)
                    Filter: (status = 'refunded')
                    Rows Removed by Filter: 8500
              ->  Hash  (actual rows=600 loops=1)
                    ->  Seq Scan on customers c  (actual rows=600 loops=1)
~~~

1. 각 노드 옆에 실행이 **끝나는** 순서대로 번호를 매기세요.
2. 가장 많은 행을 읽고 버린 노드는 무엇이고, 모두 몇 행을 읽었나요?
3. Sort의 startup cost(220.00)가 total cost와 거의 같은 이유는?
4. 이 쿼리를 빠르게 하려면 어느 노드를 먼저 손보겠습니까? 근거를 한 문장으로.`,
        verify: `SELECT * FROM (VALUES
  (1, 'Seq Scan customers → Hash → Seq Scan orders → Hash Join → Sort → Limit'),
  (2, 'Seq Scan on orders: 통과 500 + 버림 8500 = 9000행을 읽었다'),
  (3, '정렬은 입력을 전부 받아야 첫 행을 내놓을 수 있다 (blocking 연산자)'),
  (4, 'Seq Scan on orders — 읽은 행의 대부분을 버린다. status 조건에 맞는 인덱스 후보')
) AS t("문항", "답");`,
      },
      speak: {
        q: 'How do you read the output of EXPLAIN ANALYZE, and what do you look at first?',
        vocab: [['execution plan', '실행 계획'], ['estimated vs. actual', '추정값 대 실제값'], ['sequential scan', '순차 스캔 (테이블 전체 읽기)'], ['node / operator', '(계획 트리의) 노드, 연산자'], ['bottleneck', '병목'], ['discard', '버리다']],
        frames: ['I read the plan from … to …', 'First, I compare … with …', 'If I see … , it usually means …'],
        model: 'An execution plan is a tree of operators. I read it from the innermost node to the top, because data flows upward. EXPLAIN shows only the estimates, but EXPLAIN ANALYZE really runs the query and adds the actual numbers. First, I compare the estimated rows with the actual rows. If they are very different, the statistics may be wrong. Then I look for a sequential scan that removes most of its rows. That usually means an index is missing.',
        ko: '실행 계획은 연산자의 트리입니다. 데이터가 위쪽으로 흐르기 때문에 가장 안쪽 노드에서 맨 위로 읽습니다. EXPLAIN은 추정치만 보여 주지만 EXPLAIN ANALYZE는 쿼리를 실제로 실행하고 실제 숫자를 덧붙입니다. 먼저 추정 행 수와 실제 행 수를 비교합니다. 둘이 크게 다르면 통계가 틀렸을 수 있습니다. 그다음 읽은 행의 대부분을 버리는 순차 스캔을 찾습니다. 그것은 보통 인덱스가 빠져 있다는 뜻입니다.',
      },
    },

    {
      id: 'p02-btree-index',
      title: 'B-tree 인덱스 — 언제 타고 언제 안 타나',
      en: 'B-tree indexes and selectivity',
      minutes: 40,
      cmu: 'L08–L09 Indexes (B+Tree)',
      read: `
### 인덱스는 "정렬된 사본 + 주소"다
B+tree 인덱스는 인덱스 컬럼의 값을 **정렬된 상태로** 따로 보관하고, 값마다 실제 행의 주소(TID: 몇 번 페이지의 몇 번째 행)를 달아 둔 자료구조입니다. 책 맨 뒤의 찾아보기와 같습니다.

~~~
                     [ 30 | 60 ]                        루트 (root)
                   /      |      \\
       [10 | 20]      [30 | 40 | 50]      [60 | 70]     리프 (leaf): 정렬되어 있고 서로 연결
         |    |         |    |    |         |    |
        TID  TID       TID  TID  TID       TID  TID     → 테이블(힙)의 행
~~~

- **균형(balanced)**: 모든 리프가 같은 깊이에 있습니다. 어떤 값을 찾든 루트에서 리프까지 같은 단계 수 — O(log n).
- **넓다(high fan-out)**: 노드 하나가 8kB 페이지이고 키 수백 개를 담습니다. 그래서 높이가 3~4면 수억 행을 감당합니다.
- **리프가 연결**되어 있어 범위 조건([[BETWEEN]], [[>]])과 [[ORDER BY]]는 시작점만 찾은 뒤 옆으로 읽어 나갑니다.
- PostgreSQL에서 테이블(힙)과 인덱스는 **별개의 파일**입니다. 인덱스에서 주소를 얻은 뒤 힙을 한 번 더 읽습니다.

### 플래너가 인덱스를 쓰는 때, 무시하는 때
인덱스 스캔은 "인덱스 읽기 + 행마다 힙 방문(흩어진 읽기)"입니다. 조건에 맞는 행이 **적을 때만** 전체 읽기를 이깁니다. 이 비율을 **선택도(selectivity)** 라고 합니다.

| 조건에 맞는 행의 비율 | 보통의 선택 |
|---|---|
| 아주 작다 | Index Scan |
| 중간 | Bitmap Heap Scan |
| 크다 (대략 수십 %) | Seq Scan — 인덱스가 있어도 쓰지 않는다 |

경계는 고정된 숫자가 아니라 비용 계산의 결과입니다. "인덱스를 만들었는데 안 타요"의 가장 흔한 원인이 이것입니다.

### 인덱스는 공짜가 아니다
- **쓰기 비용**: INSERT / UPDATE / DELETE마다 그 테이블의 인덱스를 함께 고칩니다.
- **공간**: 디스크와 메모리(버퍼 풀)를 차지합니다.
- 그래서 "혹시 몰라서" 만들지 않습니다. **실제 쿼리**를 보고 만듭니다.

### 외래 키 함정
[[PRIMARY KEY]]와 [[UNIQUE]]는 인덱스를 자동으로 만듭니다. **[[FOREIGN KEY]]는 만들지 않습니다.** FK 컬럼에 인덱스가 없으면 부모에서 자식으로 가는 조인이 느리고, 부모 행을 지울 때마다 자식 테이블을 전부 훑습니다.

> 면접 단골: "인덱스가 있는데 왜 Seq Scan이 나오죠?" → 해당하는 행이 너무 많아서, 통계가 낡아서, 컬럼을 함수로 감싸서, 테이블이 작아서.
`,
      follow: {
        steps: [
          { say: '인덱스가 없을 때의 기준선을 잽니다. 노드 종류, Rows Removed by Filter, Buffers, Execution Time을 종이에 적어 두세요.', sql: `EXPLAIN ANALYZE SELECT * FROM events WHERE user_id = 42;` },
          { say: 'B-tree 인덱스를 만들고 같은 쿼리를 다시 실행합니다. 실행 전에 예측: Buffers는 몇 분의 일로 줄어들까요?', sql: `CREATE INDEX IF NOT EXISTS idx_events_user ON events (user_id);
EXPLAIN ANALYZE SELECT * FROM events WHERE user_id = 42;`, note: '읽은 페이지 수와 실행 시간이 한두 자릿수 줄어듭니다. 버려지는 행(Rows Removed by Filter)도 사라졌습니다 — 필요한 행만 찾아갔기 때문입니다.' },
          { say: '인덱스의 실제 모양을 들여다봅니다. level은 루트에서 리프까지 내려가는 단계 수입니다. 9만 행이 넘는 테이블의 기본키 트리가 얼마나 낮고 넓은지 보세요.', sql: `CREATE EXTENSION IF NOT EXISTS pageinspect;
SELECT level, root FROM bt_metap('events_pkey');
SELECT type, count(*) AS pages, sum(live_items) AS items
FROM bt_multi_page_stats('events_pkey', 1, -1)
GROUP BY type
ORDER BY type;`, note: 'type l은 리프, r은 루트입니다. 루트 한 페이지가 리프 수백 개를 가리킵니다. 이 넓이(fan-out) 덕분에 행이 100배 늘어도 높이는 한 단계쯤만 늘어납니다.' },
          { say: `선택도 실험입니다. event_type에 인덱스를 만들고, 아주 흔한 값('view')과 드문 값('purchase')의 계획을 비교합니다. 실행 전에 예측: 둘 다 인덱스를 쓸까요?`, sql: `CREATE INDEX IF NOT EXISTS idx_events_type ON events (event_type);
EXPLAIN SELECT * FROM events WHERE event_type = 'view';
EXPLAIN SELECT * FROM events WHERE event_type = 'purchase';`, note: `'view'는 테이블의 절반이 넘어서 인덱스를 거치는 것보다 통째로 읽는 편이 쌉니다. 플래너는 인덱스가 있어도 쓰지 않기로 결정할 수 있습니다. 값이 드물수록 인덱스 쪽으로 기웁니다.` },
          { say: '인덱스의 비용을 확인합니다. 테이블 크기와 인덱스 전체 크기를 비교하세요. 쓰기가 일어날 때마다 이 인덱스들이 전부 함께 갱신됩니다.', sql: `SELECT pg_size_pretty(pg_relation_size('events')) AS table_size,
       pg_size_pretty(pg_indexes_size('events'))  AS all_indexes_size;` },
          { say: '외래 키 함정을 확인합니다. orders.customer_id는 FK지만 인덱스가 없어서 Seq Scan이 나옵니다. 확인한 뒤 실습 인덱스를 정리합니다.', sql: `EXPLAIN SELECT * FROM orders WHERE customer_id = 77;
DROP INDEX IF EXISTS idx_events_user, idx_events_type;` },
        ],
      },
      problems: [
        {
          id: 'p02-p1',
          prompt: `orders.customer_id는 외래 키인데 인덱스가 없습니다. 인덱스를 만들어 아래 조회가 Seq Scan을 쓰지 않게 하세요. 채점은 이 쿼리의 실행 계획으로 합니다.

[[SELECT * FROM orders WHERE customer_id = 77]]`,
          check: `EXPLAIN (COSTS OFF) SELECT * FROM orders WHERE customer_id = 77`,
          expect: {
            match: ['Index', 'customer_id = 77'],
            notMatch: ['Seq Scan'],
            message: '계획에 아직 Seq Scan이 있습니다. orders의 customer_id 컬럼에 인덱스를 만드세요.',
          },
          hints: ['CREATE INDEX 인덱스이름 ON 테이블 (컬럼);', 'CREATE INDEX idx_orders_customer ON orders (customer_id);', 'CREATE INDEX 아래에 EXPLAIN SELECT … 를 붙여 실행하면 계획이 바뀐 것을 직접 볼 수 있습니다.'],
          solution: `CREATE INDEX idx_orders_customer ON orders (customer_id);`,
          explain: '한 고객의 주문은 전체의 극히 일부라 선택도가 높고, 인덱스가 생기면 플래너는 곧바로 그것을 씁니다. 자식 테이블의 FK 컬럼에는 거의 항상 인덱스를 만들어 둡니다.',
          wrong: [`CREATE INDEX idx_orders_status ON orders (status)`],
        },
        {
          id: 'p02-p2',
          prompt: '인덱스가 쓸모 있을지는 선택도가 정합니다. events의 **event_type별 행 수**(n)와 **전체에서 차지하는 비율**(pct, %, 소수 첫째 자리)을 구하세요. 행 수가 많은 순.',
          columns: 'event_type, n, pct',
          ordered: true,
          hints: ['GROUP BY event_type', '전체 행 수는 스칼라 서브쿼리 (SELECT count(*) FROM events)', 'round(100.0 * count(*) / (전체), 1)'],
          solution: `SELECT event_type,
       count(*) AS n,
       round(100.0 * count(*) / (SELECT count(*) FROM events), 1) AS pct
FROM events
GROUP BY event_type
ORDER BY n DESC;`,
          explain: '비율이 큰 값은 인덱스가 있어도 Seq Scan이 이기고, 비율이 작은 값은 인덱스가 이깁니다. 인덱스를 설계하기 전에 이렇게 값의 분포부터 확인하는 것이 순서입니다.',
        },
        {
          id: 'p02-p3',
          prompt: 'PostgreSQL이 자동으로 만든 인덱스를 확인합니다. customers, orders, order_items 세 테이블에 지금 있는 인덱스를 pg_indexes에서 조회하세요. 테이블 이름순, 그 안에서 인덱스 이름순.',
          columns: 'tablename, indexname',
          ordered: true,
          hints: ['pg_indexes 뷰에는 schemaname, tablename, indexname, indexdef 컬럼이 있습니다.', "WHERE tablename IN ('customers', 'orders', 'order_items')", 'ORDER BY tablename, indexname'],
          solution: `SELECT tablename, indexname
FROM pg_indexes
WHERE schemaname = 'public'
  AND tablename IN ('customers', 'orders', 'order_items')
ORDER BY tablename, indexname;`,
          explain: '기본키(_pkey)와 UNIQUE 제약(_key)의 인덱스만 있습니다. orders.customer_id나 order_items.product_id 같은 외래 키 컬럼의 인덱스는 없습니다 — FK 인덱스는 직접 만들어야 합니다.',
        },
      ],
      paper: {
        task: `빈 B+tree에 키를 차례로 넣으며 그림을 그리세요. 규칙: **노드 하나에 키는 최대 3개.** 리프에 네 번째 키가 들어오면 앞 2개 / 뒤 2개로 나누고 뒤쪽 노드의 첫 키를 부모로 **복사**합니다. 내부 노드(루트 포함)가 넘치면 앞 2개 / 가운데 1개 / 뒤 1개로 나누고 가운데 키를 부모로 **올립니다**(복사가 아님).

1. 5, 15, 25, 35, 45, 55, 65, 75, 85 를 순서대로 넣은 뒤의 트리를 그리세요. 분할이 일어날 때마다 그림을 새로 그립니다.
2. 리프끼리 화살표로 연결하고, "35 이상 60 이하"를 찾을 때 방문하는 노드에 색을 칠하세요.
3. 여기에 95를 넣으면 무슨 일이 일어나나요? 트리의 높이는 어떻게 되나요?
4. 실제 인덱스로 확인: events 테이블은 몇 페이지, 기본키 인덱스는 몇 페이지인가요? user_id = 42 를 Seq Scan으로 찾을 때와 인덱스로 찾을 때 읽는 페이지 수를 어림해 적으세요.`,
        verify: `SELECT * FROM (VALUES
  ('1', '루트 [25 | 45 | 65] · 리프 [5,15] → [25,35] → [45,55] → [65,75,85] · 높이 2'),
  ('2', '루트 → 리프 [25,35]에서 시작 → 옆 리프 [45,55]까지 읽고 → [65,…]의 첫 키 65에서 멈춤'),
  ('3', '리프가 [65,75] / [85,95]로 갈라지고 85가 루트로 복사 → 루트가 4개로 넘쳐 분할 → 새 루트 [65], 그 아래 [25 | 45] 와 [85] · 높이 3')
) AS t("문항", "답");
SELECT relname, relpages AS pages, reltuples::bigint AS rows
FROM pg_class WHERE relname IN ('events', 'events_pkey') ORDER BY relname;`,
      },
      speak: {
        q: 'What is a B-tree index, and why would the database ignore an index that exists?',
        vocab: [['balanced tree', '균형 트리'], ['leaf node', '리프 노드'], ['point to', '~을 가리키다'], ['selective', '선택도가 높은 (소수의 행만 해당하는)'], ['sequential read', '순차 읽기'], ['slow down writes', '쓰기를 느리게 하다']],
        frames: ['An index is … that …', 'However, an index is not always faster, because …', 'So the planner ignores the index when …'],
        model: 'A B-tree index is a sorted copy of the indexed column, stored as a balanced tree. Each entry points to a row in the table. Because the tree is very wide, the database can find a value in three or four page reads. However, an index is not always faster. If the query matches a large part of the table, reading the whole table sequentially is cheaper than jumping around. So the planner ignores the index when the condition is not selective. Indexes also slow down writes, so I only create them for real queries.',
        ko: 'B-tree 인덱스는 인덱스 컬럼의 정렬된 사본이며 균형 트리로 저장됩니다. 각 항목은 테이블의 행을 가리킵니다. 트리가 매우 넓기 때문에 데이터베이스는 페이지 서너 장만 읽고 값을 찾을 수 있습니다. 하지만 인덱스가 항상 더 빠른 것은 아닙니다. 쿼리가 테이블의 큰 부분에 해당하면, 여기저기 건너뛰며 읽는 것보다 테이블 전체를 순차적으로 읽는 편이 쌉니다. 그래서 플래너는 조건의 선택도가 낮으면 인덱스를 무시합니다. 인덱스는 쓰기도 느리게 하므로, 실제 쿼리를 위해서만 만듭니다.',
      },
    },

    {
      id: 'p03-composite-covering',
      title: '복합 인덱스와 커버링 인덱스',
      en: 'Multi-column and covering indexes',
      minutes: 45,
      cmu: 'L08–L09 Indexes (B+Tree)',
      read: `
### 복합 인덱스 = 여러 컬럼으로 정렬한 전화번호부
[[CREATE INDEX ON events (user_id, event_time)]]은 먼저 user_id로 정렬하고, 같은 user_id 안에서 event_time으로 정렬합니다. 성으로 정렬하고 같은 성 안에서 이름으로 정렬한 전화번호부와 같습니다.

~~~
(user_id, event_time)          — 예시
(41, 03-02 09:10)
(41, 11-20 18:45)
(42, 01-05 08:00)   ┐
(42, 06-11 13:30)   │  user_id = 42 는 한 덩어리로 붙어 있고
(42, 06-27 21:05)   │  그 안에서는 시간순이다
(42, 12-01 07:15)   ┘
(43, 02-14 10:00)
~~~

| 쿼리 | 이 인덱스로 |
|---|---|
| user_id = 42 | 좋음 — 덩어리의 시작점으로 바로 간다 |
| user_id = 42 AND event_time >= 6월 | 가장 좋음 — 덩어리 안에서 필요한 구간만 읽는다 |
| event_time >= 6월 (user_id 조건 없음) | 나쁨 — 6월 행이 인덱스 전체에 흩어져 있다 |
| user_id = 42 ORDER BY event_time | 좋음 — 이미 정렬되어 있어 Sort가 필요 없다 |

### 컬럼 순서 규칙
1. **왼쪽 접두사(leftmost prefix)**: 인덱스의 앞 컬럼부터 조건이 있어야 탐색 범위를 좁힐 수 있다.
2. **등호 먼저, 범위 나중**: [[=]] 조건 컬럼을 앞에, [[>]] [[<]] [[BETWEEN]] 컬럼을 뒤에 둔다. 범위 컬럼 뒤에 오는 컬럼은 범위를 더 좁히지 못하고 걸러내기만 한다.
3. 정렬까지 인덱스로 해결하려면 [[ORDER BY]] 컬럼이 등호 컬럼 바로 다음에 와야 한다.

> PostgreSQL 18부터는 선두 컬럼의 값 종류가 아주 적으면 **skip scan**으로 뒤 컬럼 조건만으로도 인덱스를 쓸 수 있습니다. 예외이지 설계 원칙은 아닙니다.

### 커버링 인덱스와 Index Only Scan
쿼리에 필요한 컬럼이 **전부 인덱스 안에** 있으면 테이블(힙)을 방문하지 않아도 됩니다. 검색 조건에는 안 쓰지만 결과에 필요한 컬럼은 [[INCLUDE]]로 얹습니다.

~~~sql
CREATE INDEX ON events (user_id, event_time) INCLUDE (event_type);
~~~

INCLUDE 컬럼은 리프에 값만 실려 있을 뿐 **정렬에는 참여하지 않습니다.**

다만 PostgreSQL은 어떤 행이 지금 내 트랜잭션에 보이는지(MVCC)를 인덱스만으로는 알 수 없어서 **visibility map**을 확인합니다. 페이지가 "모두에게 보임"으로 표시되어 있을 때만 힙 방문을 생략합니다. 이 지도는 주로 [[VACUUM]]이 채웁니다. 계획의 [[Heap Fetches]]가 0에 가까울수록 진짜 index-only입니다.
`,
      follow: {
        steps: [
          { say: '기준선입니다. 한 사용자의 6월 이벤트를 찾는 쿼리가 인덱스 없이 어떻게 실행되는지 봅니다.', sql: `EXPLAIN
SELECT event_time, event_type FROM events
WHERE user_id = 42 AND event_time >= '2025-06-01' AND event_time < '2025-07-01';` },
          { say: '복합 인덱스 (user_id, event_time)을 만들고 다시 봅니다. Index Cond에 조건이 몇 개 들어가는지 확인하세요.', sql: `CREATE INDEX IF NOT EXISTS idx_events_user_time ON events (user_id, event_time);
EXPLAIN
SELECT event_time, event_type FROM events
WHERE user_id = 42 AND event_time >= '2025-06-01' AND event_time < '2025-07-01';`, note: '등호 조건(user_id)과 범위 조건(event_time)이 모두 Index Cond에 들어갑니다. 인덱스에서 "42번 덩어리의 6월 구간"만 읽는다는 뜻입니다.' },
          { say: '왼쪽 접두사 규칙을 확인합니다. 방금 만든 인덱스에는 event_time이 들어 있습니다. 그런데 user_id 조건 없이 시간 조건만 주면 어떻게 될까요? 예측한 뒤 실행하세요.', sql: `EXPLAIN
SELECT * FROM events
WHERE event_time >= '2025-06-01 10:00' AND event_time < '2025-06-01 10:30';`, note: '선두 컬럼 조건이 없으면 트리의 어디서부터 읽을지 정할 수 없습니다. 성을 모른 채 이름만으로 전화번호부를 찾는 것과 같아서, 대개 Seq Scan이 나옵니다.' },
          { say: '예외를 봅니다. 선두 컬럼의 값이 몇 종류뿐인 인덱스 (device, event_time)을 만들고 같은 쿼리를 실행합니다. 출력의 Index Searches 숫자에 주목하세요.', sql: `CREATE INDEX IF NOT EXISTS idx_events_device_time ON events (device, event_time);
EXPLAIN ANALYZE
SELECT * FROM events
WHERE event_time >= '2025-06-01 10:00' AND event_time < '2025-06-01 10:30';`, note: 'device는 값의 종류가 아주 적어서, 플래너가 "device 값마다 한 번씩" 트리를 내려가는 skip scan을 고를 수 있습니다. Index Searches가 1보다 크면 그 흔적입니다. 그래도 원칙은 같습니다 — 선두 컬럼에 조건이 있는 것이 가장 좋습니다.' },
          { say: '인덱스는 정렬도 대신해 줍니다. 한 사용자의 최근 이벤트 5개를 가져오는 계획에 Sort 노드가 있는지 보세요.', sql: `EXPLAIN
SELECT * FROM events WHERE user_id = 42 ORDER BY event_time DESC LIMIT 5;`, note: 'Sort가 없습니다. 인덱스가 이미 (user_id, event_time) 순이라 42번 덩어리의 끝에서부터 거꾸로 5개만 읽고 멈춥니다(Index Scan Backward).' },
          { say: '커버링과 visibility map 실험입니다. 필요한 컬럼이 전부 인덱스에 있는 쿼리를 VACUUM 전후로 실행해 Heap Fetches를 비교합니다. 끝나면 실습 인덱스를 정리합니다.', sql: `EXPLAIN ANALYZE SELECT user_id, event_time FROM events WHERE user_id = 42;
VACUUM events;
EXPLAIN ANALYZE SELECT user_id, event_time FROM events WHERE user_id = 42;
DROP INDEX IF EXISTS idx_events_user_time, idx_events_device_time;`, note: 'VACUUM 전에는 Index Only Scan이 선택되지 않거나, 선택되더라도 Heap Fetches가 클 수 있습니다. VACUUM이 visibility map을 채우면 Index Only Scan에 Heap Fetches: 0 이 됩니다 — 테이블을 한 번도 읽지 않았다는 뜻입니다.' },
        ],
      },
      problems: [
        {
          id: 'p03-p1',
          prompt: `고객의 주문 목록 화면이 아래 쿼리를 씁니다. 정렬 없이 인덱스 순서대로 10행만 읽고 끝나도록 **복합 인덱스 하나**를 만드세요. 컬럼 순서가 채점 대상입니다.

[[SELECT order_id, order_ts, status FROM orders WHERE customer_id = 7 ORDER BY order_ts DESC LIMIT 10]]`,
          check: `SELECT indexdef FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'orders' AND indexname <> 'orders_pkey'`,
          expect: {
            match: ['btree \\(customer_id, order_ts'],
            message: '등호 조건 컬럼(customer_id)이 앞, 정렬 컬럼(order_ts)이 바로 다음에 오는 복합 인덱스가 필요합니다.',
          },
          hints: ['등호 조건 컬럼이 먼저, ORDER BY 컬럼이 그다음입니다.', 'CREATE INDEX … ON orders (customer_id, order_ts);', 'CREATE INDEX 아래에 EXPLAIN과 위 쿼리를 붙여 실행하면 Sort 노드가 사라진 것을 직접 확인할 수 있습니다.'],
          solution: `CREATE INDEX idx_orders_customer_ts ON orders (customer_id, order_ts);`,
          explain: '인덱스 안에서 customer_id = 7 인 항목들은 한 덩어리로 붙어 있고 그 안이 order_ts 순입니다. 덩어리의 끝에서 거꾸로 10개만 읽으면 되므로 정렬이 필요 없습니다. 순서를 (order_ts, customer_id)로 뒤집으면 7번 고객의 주문이 인덱스 전체에 흩어집니다.',
          wrong: [`CREATE INDEX idx_orders_ts_customer ON orders (order_ts, customer_id)`, `CREATE INDEX idx_orders_customer ON orders (customer_id)`],
        },
        {
          id: 'p03-p2',
          prompt: `아래 쿼리가 테이블을 읽지 않고 인덱스만으로 끝나도록(**Index Only Scan**) 인덱스를 만드세요. 계획에 Sort 노드도 없어야 합니다.

[[SELECT user_id, event_time, event_type FROM events WHERE user_id = 42 ORDER BY event_time DESC LIMIT 5]]`,
          check: `EXPLAIN (COSTS OFF) SELECT user_id, event_time, event_type FROM events WHERE user_id = 42 ORDER BY event_time DESC LIMIT 5`,
          expect: {
            match: ['Index Only Scan'],
            notMatch: ['Sort', 'Seq Scan'],
            message: 'Index Only Scan이 되려면 SELECT에 나오는 컬럼이 전부 인덱스에 있어야 하고, Sort가 없으려면 (user_id, event_time)이 인덱스의 키여야 합니다.',
          },
          hints: ['탐색과 정렬에 쓰는 키는 (user_id, event_time).', '결과에만 필요한 event_type은 INCLUDE로 얹습니다.', 'CREATE INDEX … ON events (user_id, event_time) INCLUDE (event_type);'],
          solution: `CREATE INDEX idx_events_user_time_cov ON events (user_id, event_time) INCLUDE (event_type);`,
          explain: '키 컬럼 (user_id, event_time)이 탐색과 정렬을 맡고, INCLUDE (event_type)이 결과에 필요한 값을 리프에 실어 줍니다. event_type을 세 번째 키 컬럼으로 넣어도 통과하지만, 검색에 쓰지 않는 컬럼은 INCLUDE가 의도를 더 분명히 드러냅니다.',
          wrong: [`CREATE INDEX idx_events_user_time ON events (user_id, event_time)`, `CREATE INDEX idx_events_user_inc ON events (user_id) INCLUDE (event_time, event_type)`],
        },
        {
          id: 'p03-p3',
          prompt: `매장(store) 채널의 특정 기간 주문을 찾는 쿼리입니다. **"등호 먼저, 범위 나중"** 규칙에 맞는 복합 인덱스를 만드세요. 채점은 계획의 Index Cond에 채널 조건이 먼저 나오는지로 합니다.

[[SELECT order_id FROM orders WHERE channel = 'store' AND order_ts >= '2025-12-01' AND order_ts < '2025-12-08']]`,
          check: `EXPLAIN (COSTS OFF) SELECT order_id FROM orders WHERE channel = 'store' AND order_ts >= '2025-12-01' AND order_ts < '2025-12-08'`,
          expect: {
            match: ["Index Cond: \\(\\(channel = 'store'::text\\) AND \\(order_ts >= "],
            notMatch: ['Seq Scan'],
            message: '등호 조건 컬럼(channel)이 앞, 범위 조건 컬럼(order_ts)이 뒤인 인덱스여야 Index Cond가 channel부터 시작합니다.',
          },
          hints: ['어느 컬럼이 등호 조건이고 어느 컬럼이 범위 조건인가요?', 'CREATE INDEX … ON orders (channel, order_ts);'],
          solution: `CREATE INDEX idx_orders_channel_ts ON orders (channel, order_ts);`,
          explain: '(channel, order_ts) 인덱스에서는 store 덩어리 안의 해당 일주일 구간만 연속으로 읽습니다. (order_ts, channel)이면 그 일주일의 모든 채널 항목을 읽으면서 channel을 걸러내야 합니다. 범위 컬럼 뒤의 컬럼은 읽는 구간을 줄이지 못합니다.',
          wrong: [`CREATE INDEX idx_orders_ts_channel ON orders (order_ts, channel)`, `CREATE INDEX idx_orders_ts ON orders (order_ts)`],
        },
      ],
      paper: {
        task: `인덱스가 (a, b, c) 하나 있습니다. 각 조건 옆에 ◎(인덱스로 읽을 구간을 끝까지 좁힘) / △(일부만 좁힘) / ✕(좁히지 못함)를 적고 이유를 한마디로 쓰세요.

| # | 조건 | 내 답 |
|---|---|---|
| 1 | a = 1 | |
| 2 | a = 1 AND b = 2 | |
| 3 | b = 2 | |
| 4 | a = 1 AND c = 3 | |
| 5 | a > 1 AND b = 2 | |
| 6 | a = 1 AND b > 2 AND c = 3 | |
| 7 | a = 1 ORDER BY b | |
| 8 | a = 1 ORDER BY c | |

9. 마지막으로: WHERE status = ? AND created_at >= ? ORDER BY created_at 쿼리를 위한 인덱스의 컬럼 순서를 적고 이유를 쓰세요.`,
        verify: `SELECT * FROM (VALUES
  (1, '◎', '선두 컬럼'),
  (2, '◎', '접두사 (a, b)'),
  (3, '✕', '선두 컬럼 a의 조건이 없다 (값 종류가 아주 적을 때의 skip scan은 예외)'),
  (4, '△', 'a로만 좁히고 c는 걸러내기만 한다 (b를 건너뜀)'),
  (5, '△', 'a 범위로만 좁힌다. 범위 뒤의 b는 걸러내기만'),
  (6, '△', 'a와 b까지 좁힌다. 범위(b) 뒤의 c는 걸러내기만'),
  (7, '◎', 'a = 1 덩어리 안이 b 순서라 Sort가 필요 없다'),
  (8, '△', 'a로 좁히지만 c 순서는 보장되지 않아 Sort가 필요하다'),
  (9, '(status, created_at)', '등호 컬럼 먼저, 범위·정렬 컬럼 나중')
) AS t("문항", "답", "이유");`,
      },
      speak: {
        q: 'How do you decide the column order in a multi-column index, and what is a covering index?',
        vocab: [['leading column', '선두 컬럼'], ['equality condition', '등호 조건'], ['range condition', '범위 조건'], ['covering index', '커버링 인덱스'], ['index-only scan', '인덱스만 읽는 스캔'], ['visit the table', '테이블을 방문하다(읽다)']],
        frames: ['The index is sorted by … , then by …', 'My rule is: … first, then …', 'This is called …'],
        model: 'A multi-column index is sorted by the first column, and then by the second column. So the query must filter on the leading column to use the index well. My rule is: equality columns first, then the range column or the ORDER BY column. With the right order, the database can also skip the sort step. A covering index contains every column that the query needs. Then the database can answer from the index alone, without visiting the table. This is called an index-only scan.',
        ko: '복합 인덱스는 첫 번째 컬럼으로 정렬되고, 그다음 두 번째 컬럼으로 정렬됩니다. 그래서 인덱스를 잘 쓰려면 쿼리가 선두 컬럼으로 걸러야 합니다. 제 규칙은 이렇습니다: 등호 컬럼 먼저, 그다음 범위 컬럼이나 ORDER BY 컬럼. 순서가 맞으면 데이터베이스는 정렬 단계도 생략할 수 있습니다. 커버링 인덱스는 쿼리가 필요로 하는 모든 컬럼을 담고 있습니다. 그러면 데이터베이스는 테이블을 방문하지 않고 인덱스만으로 답할 수 있습니다. 이것을 index-only scan이라고 합니다.',
      },
    },

    {
      id: 'p04-partial-expression',
      title: '부분 인덱스 · 표현식 인덱스 · Sargable',
      en: 'Partial indexes, expression indexes and sargability',
      minutes: 40,
      cmu: 'L08–L09 Indexes (B+Tree)',
      read: `
### 부분 인덱스 — 필요한 행만 색인한다
~~~sql
CREATE INDEX ON orders (order_ts) WHERE status = 'pending';
~~~
조건에 맞는 행만 인덱스에 들어갑니다. "처리 대기 중인 소수"만 자주 조회하는 큐 형태의 테이블에 딱 맞습니다.
- 훨씬 **작다** → 메모리에 잘 올라가고 빠르다.
- 조건 밖의 행이 바뀔 때는 인덱스를 건드리지 않는다 → **쓰기 비용도 준다.**
- 쿼리의 WHERE가 인덱스의 WHERE를 **포함**해야 플래너가 쓸 수 있다.
- [[CREATE UNIQUE INDEX … WHERE …]]로 "활성 행 중에서만 유일" 같은 조건부 유일성도 표현한다.

### 표현식 인덱스 — 계산 결과를 색인한다
~~~sql
CREATE INDEX ON customers (lower(email));
-- 이제 WHERE lower(email) = 'a@example.com' 이 인덱스를 탄다
~~~
쿼리가 **똑같은 식**을 써야 합니다. [[lower(email)]] 인덱스는 [[upper(email)]] 조건에는 쓸모가 없습니다.

### Sargable — 인덱스가 검색 인자로 쓸 수 있는 조건
B-tree는 **컬럼 값 그 자체**의 순서로 정렬되어 있습니다. 컬럼을 함수·형변환·연산으로 감싸면 그 순서를 쓸 수 없어 인덱스를 타지 못합니다. 원칙은 하나입니다: **컬럼은 그대로 두고, 계산은 상수 쪽으로 옮긴다.**

| 인덱스를 못 쓰는 형태 | 고친 형태 |
|---|---|
| [[extract(year FROM ts) = 2025]] | [[ts >= '2025-01-01' AND ts < '2026-01-01']] |
| [[ts::date = '2025-06-01']] | [[ts >= '2025-06-01' AND ts < '2025-06-02']] |
| [[price * 2 > 500]] | [[price > 250]] |
| [[ts + interval '7 days' > X]] | [[ts > X - interval '7 days']] |
| [[name LIKE '%kim']] | 앞이 고정된 [[LIKE 'kim%']], 아니면 trigram 같은 전용 인덱스 |
| [[lower(email) = 'x']] | 식을 못 바꾸면 표현식 인덱스 |

> 면접 단골: "WHERE 절에서 컬럼에 함수를 쓰면 왜 느려지나요?" — 인덱스의 정렬 순서를 쓸 수 없게 되어 전체를 읽기 때문입니다.
`,
      follow: {
        steps: [
          { say: '처리 대기(pending) 주문을 오래된 순으로 20개 가져오는 "큐" 쿼리의 기준선입니다.', sql: `EXPLAIN
SELECT order_id, order_ts FROM orders
WHERE status = 'pending' ORDER BY order_ts LIMIT 20;` },
          { say: 'pending 행만 담는 부분 인덱스와, 비교용으로 모든 행을 담는 일반 인덱스를 만들고 크기를 비교합니다. 실행 전에 예측: 몇 배 차이가 날까요?', sql: `CREATE INDEX IF NOT EXISTS idx_orders_pending ON orders (order_ts) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_orders_status_ts ON orders (status, order_ts);
SELECT pg_size_pretty(pg_relation_size('idx_orders_pending'))   AS partial_index,
       pg_size_pretty(pg_relation_size('idx_orders_status_ts')) AS full_index;`, note: 'pending 주문은 전체의 극히 일부라서 부분 인덱스는 훨씬 작습니다. 완료된 주문이 아무리 쌓여도 이 인덱스는 커지지 않습니다.' },
          { say: '일반 인덱스를 지우고, 부분 인덱스가 어떤 쿼리에 쓰이고 어떤 쿼리에는 못 쓰이는지 봅니다.', sql: `DROP INDEX IF EXISTS idx_orders_status_ts;
EXPLAIN
SELECT order_id, order_ts FROM orders
WHERE status = 'pending' ORDER BY order_ts LIMIT 20;
EXPLAIN
SELECT order_id, order_ts FROM orders
WHERE status = 'completed' ORDER BY order_ts LIMIT 20;`, note: `pending 쿼리는 부분 인덱스를 쓰고 Sort도 없습니다. completed 쿼리는 쓸 수 없습니다 — 그 행들은 인덱스에 아예 들어 있지 않기 때문입니다.` },
          { say: 'Sargable 실험입니다. event_time에 인덱스를 만들고, 컬럼을 날짜로 형변환해서 비교하는 쿼리의 계획을 봅니다. 인덱스를 쓸까요?', sql: `CREATE INDEX IF NOT EXISTS idx_events_time ON events (event_time);
EXPLAIN SELECT count(*) FROM events WHERE event_time::date = DATE '2025-06-01';`, note: '인덱스가 있는데도 Seq Scan입니다. 인덱스는 event_time 값의 순서로 정렬되어 있지 event_time::date의 순서로 정렬되어 있지 않습니다.' },
          { say: '같은 결과를 내도록 컬럼을 건드리지 않는 범위 조건으로 고칩니다.', sql: `EXPLAIN SELECT count(*) FROM events
WHERE event_time >= '2025-06-01' AND event_time < '2025-06-02';`, note: '이제 인덱스에서 하루치 구간만 읽습니다. 날짜 조건은 항상 반열림 구간(>= 시작, < 다음 날)으로 쓰는 습관을 들이세요.' },
          { say: '식을 바꿀 수 없을 때는 식 자체를 색인합니다. 대소문자를 구분하지 않는 이메일 검색에 표현식 인덱스를 만들고 계획을 확인한 뒤, 실습 인덱스를 정리합니다.', sql: `CREATE INDEX IF NOT EXISTS idx_customers_email_lower ON customers (lower(email));
EXPLAIN SELECT customer_id FROM customers WHERE lower(email) = 'someone@example.com';
DROP INDEX IF EXISTS idx_orders_pending, idx_events_time, idx_customers_email_lower;` },
        ],
      },
      problems: [
        {
          id: 'p04-p1',
          prompt: `처리 대기 큐가 아래 쿼리를 초당 여러 번 실행합니다. pending 주문은 전체의 극히 일부입니다. **pending 행만** 담고 order_ts 순으로 정렬된 **부분 인덱스**를 만드세요.

[[SELECT order_id, order_ts FROM orders WHERE status = 'pending' ORDER BY order_ts LIMIT 20]]`,
          check: `SELECT indexdef FROM pg_indexes WHERE schemaname = 'public' AND tablename = 'orders' AND indexname <> 'orders_pkey'`,
          expect: {
            match: ["btree \\(order_ts.*WHERE \\(status = 'pending'::text\\)"],
            message: "키가 order_ts이고 WHERE status = 'pending' 조건이 붙은 부분 인덱스가 필요합니다.",
          },
          hints: ['CREATE INDEX … ON 테이블 (컬럼) WHERE 조건;', '인덱스의 키는 정렬에 쓰는 order_ts.', "CREATE INDEX … ON orders (order_ts) WHERE status = 'pending';"],
          solution: `CREATE INDEX idx_orders_pending ON orders (order_ts) WHERE status = 'pending';`,
          explain: '일반 인덱스 (status, order_ts)도 이 쿼리를 빠르게 하지만, 다시는 조회하지 않을 완료 주문까지 전부 담아 계속 커집니다. 부분 인덱스는 큐에 남아 있는 행만 담으므로 작고, 쓰기 부담도 적습니다.',
          wrong: [`CREATE INDEX idx_orders_status_ts ON orders (status, order_ts)`],
        },
        {
          id: 'p04-p2',
          prompt: `준비: orders (order_ts)에 인덱스가 만들어져 있습니다. 아래 쿼리는 컬럼을 함수로 감싸서 그 인덱스를 쓰지 못합니다. **같은 결과**를 내면서 인덱스를 탈 수 있는 형태로 고친 뒤, **EXPLAIN (COSTS OFF)** 를 붙여 실행하세요. 계획에 인덱스 스캔이 나타나야 합니다.

[[SELECT count(*) FROM orders WHERE extract(year FROM order_ts) = 2024 AND extract(month FROM order_ts) = 3]]`,
          setup: `CREATE INDEX idx_orders_ts ON orders (order_ts);`,
          expect: {
            match: ['Index', "order_ts >= '2024-03-01", "order_ts < '2024-04-01"],
            notMatch: ['Seq Scan', 'extract', 'date_trunc'],
            message: "쿼리 앞에 EXPLAIN (COSTS OFF)를 붙이고, 조건은 반열림 구간 order_ts >= '2024-03-01' AND order_ts < '2024-04-01' 로 쓰세요.",
          },
          hints: ['2024년 3월은 "3월 1일 이상, 4월 1일 미만"입니다.', "WHERE order_ts >= '2024-03-01' AND order_ts < '2024-04-01'", '맨 앞에 EXPLAIN (COSTS OFF)를 붙이는 것을 잊지 마세요.'],
          solution: `EXPLAIN (COSTS OFF)
SELECT count(*) FROM orders
WHERE order_ts >= '2024-03-01' AND order_ts < '2024-04-01';`,
          explain: 'extract()로 감싼 컬럼은 인덱스의 순서를 쓸 수 없습니다. 같은 기간을 컬럼을 건드리지 않는 범위 조건으로 표현하면 인덱스에서 그 구간만 읽습니다. 끝을 "< 다음 달 1일"로 쓰면 월말 23:59:59 이후의 시각을 놓칠 일도 없습니다.',
          wrong: [`EXPLAIN (COSTS OFF) SELECT count(*) FROM orders WHERE extract(year FROM order_ts) = 2024 AND extract(month FROM order_ts) = 3`, `EXPLAIN (COSTS OFF) SELECT count(*) FROM orders WHERE date_trunc('month', order_ts) = '2024-03-01'`],
        },
        {
          id: 'p04-p3',
          prompt: `로그인 화면은 이메일을 대소문자 구분 없이 찾습니다. 쿼리는 바꿀 수 없습니다. 이 쿼리가 인덱스를 타도록 **표현식 인덱스**를 만드세요.

[[SELECT customer_id FROM customers WHERE lower(email) = 'someone@example.com']]`,
          check: `EXPLAIN (COSTS OFF) SELECT customer_id FROM customers WHERE lower(email) = 'someone@example.com'`,
          expect: {
            match: ['Index'],
            notMatch: ['Seq Scan'],
            message: '쿼리가 쓰는 식 lower(email)과 똑같은 식으로 인덱스를 만들어야 합니다.',
          },
          hints: ['인덱스 정의에 컬럼 대신 식을 씁니다.', 'CREATE INDEX … ON customers (lower(email));'],
          solution: `CREATE INDEX idx_customers_email_lower ON customers (lower(email));`,
          explain: 'email 컬럼에는 이미 UNIQUE 인덱스가 있지만 그것은 원래 값의 순서로 정렬되어 있어 lower(email) 조건에는 쓸 수 없습니다. 표현식 인덱스는 계산된 값을 정렬해 저장하므로, 쿼리가 같은 식을 쓰면 그대로 탐색에 쓰입니다.',
          wrong: [`CREATE INDEX idx_customers_email2 ON customers (email)`, `CREATE INDEX idx_customers_email_upper ON customers (upper(email))`],
        },
      ],
      paper: {
        task: `아래 조건을 인덱스를 탈 수 있는(sargable) 형태로 손으로 고쳐 쓰세요. 괄호 안의 컬럼에 일반 B-tree 인덱스가 있다고 가정합니다.

| # | 원래 조건 | 인덱스 |
|---|---|---|
| 1 | extract(year FROM order_ts) = 2025 | (order_ts) |
| 2 | order_ts::date = '2025-06-01' | (order_ts) |
| 3 | price * 2 > 500 | (price) |
| 4 | order_ts + interval '30 days' >= '2025-12-31' | (order_ts) |
| 5 | coalesce(coupon_code, 'NONE') = 'NONE' | (coupon_code) |
| 6 | lower(email) = 'a@example.com' | (email) |

7. 부분 인덱스 (order_ts) WHERE status = 'pending' 이 있습니다. 이 인덱스를 쓸 수 있는 쿼리를 고르세요.
(가) WHERE status = 'pending' AND order_ts > X　(나) WHERE order_ts > X　(다) WHERE status IN ('pending', 'cancelled')`,
        verify: `SELECT * FROM (VALUES
  (1, 'order_ts >= ''2025-01-01'' AND order_ts < ''2026-01-01'''),
  (2, 'order_ts >= ''2025-06-01'' AND order_ts < ''2025-06-02'''),
  (3, 'price > 250'),
  (4, 'order_ts >= timestamp ''2025-12-31'' - interval ''30 days''   (= 2025-12-01 이상)'),
  (5, 'coupon_code IS NULL OR coupon_code = ''NONE'''),
  (6, '조건식을 못 바꾼다 → 표현식 인덱스 (lower(email)) 을 만든다'),
  (7, '(가)만. (나)와 (다)는 인덱스에 없는 행도 필요하다')
) AS t("문항", "답");
SELECT count(*) FILTER (WHERE extract(year FROM order_ts) = 2025)                          AS q1_original,
       count(*) FILTER (WHERE order_ts >= '2025-01-01' AND order_ts < '2026-01-01')        AS q1_rewritten,
       count(*) FILTER (WHERE order_ts::date = '2025-06-01')                               AS q2_original,
       count(*) FILTER (WHERE order_ts >= '2025-06-01' AND order_ts < '2025-06-02')        AS q2_rewritten,
       count(*) FILTER (WHERE order_ts + interval '30 days' >= '2025-12-31')               AS q4_original,
       count(*) FILTER (WHERE order_ts >= timestamp '2025-12-31' - interval '30 days')     AS q4_rewritten
FROM orders;`,
      },
      speak: {
        q: 'Why can a function on a column in the WHERE clause make a query slow, and how do you fix it?',
        vocab: [['wrap a column in a function', '컬럼을 함수로 감싸다'], ['sargable', '인덱스로 검색 가능한'], ['rewrite', '다시 쓰다, 재작성'], ['expression index', '표현식 인덱스'], ['partial index', '부분 인덱스'], ['constant side', '상수 쪽']],
        frames: ['The index is sorted by … , so …', 'The fix is to … and move … to …', 'If I cannot … , I create …'],
        model: 'A B-tree index is sorted by the raw column value. If I wrap the column in a function, the database cannot use that order, so it scans the whole table. We say the condition is not sargable. The fix is to leave the column alone and move the calculation to the constant side. For example, instead of extracting the year, I use a date range. If I cannot rewrite the condition, I create an expression index on the same expression. And when queries only touch a small part of the table, a partial index keeps the index small.',
        ko: 'B-tree 인덱스는 컬럼의 원래 값으로 정렬되어 있습니다. 컬럼을 함수로 감싸면 데이터베이스가 그 순서를 쓸 수 없어서 테이블 전체를 읽습니다. 이런 조건을 sargable하지 않다고 말합니다. 해결책은 컬럼을 그대로 두고 계산을 상수 쪽으로 옮기는 것입니다. 예를 들어 연도를 추출하는 대신 날짜 범위를 씁니다. 조건을 다시 쓸 수 없으면 같은 식에 표현식 인덱스를 만듭니다. 그리고 쿼리가 테이블의 작은 일부만 다룬다면 부분 인덱스로 인덱스를 작게 유지합니다.',
      },
    },

    {
      id: 'p05-join-algorithms',
      title: '조인 알고리즘 — Nested Loop · Hash · Merge',
      en: 'Join algorithms: nested loop, hash join, merge join',
      minutes: 45,
      cmu: 'L12 Join Algorithms · L11 Sorting',
      read: `
### 조인을 실행하는 방법은 세 가지다
SQL에는 [[JOIN]]이라고만 쓰지만, 실제로 어떻게 짝을 찾을지는 플래너가 비용을 계산해 고릅니다.

**Nested Loop** — 바깥 행마다 안쪽에서 짝을 찾는다.
~~~
for r in outer:
    for s in inner where s.key = r.key:     ← 안쪽에 인덱스가 있으면 바로 찾는다
        emit (r, s)
~~~
- 비용: 바깥 행 수 × 안쪽 탐색 1회. 안쪽에 인덱스가 없으면 N × M.
- 좋을 때: **바깥이 아주 적고** 안쪽에 인덱스가 있을 때. 등호가 아닌 조건([[<]], [[BETWEEN]])으로도 조인할 수 있는 유일한 방법.

**Hash Join** — 작은 쪽으로 해시 테이블을 만들고(build), 큰 쪽을 훑으며 찾는다(probe).
~~~
build:  for s in smaller:  table[hash(s.key)].add(s)
probe:  for r in larger:   for s in table[hash(r.key)]:  emit (r, s)
~~~
- 비용: N + M (각 테이블을 한 번씩). **등호 조인만** 가능.
- 좋을 때: 큰 테이블끼리, 대부분의 행이 조인에 참여할 때. 분석 쿼리의 기본 선택.
- 약점: 해시 테이블이 [[work_mem]]보다 크면 여러 batch로 쪼개 디스크를 쓴다.

**Merge Join** — 양쪽을 조인 키로 정렬한 뒤 지퍼처럼 맞물린다.
~~~
양쪽을 key 순으로 준비 (정렬하거나, 인덱스가 정렬된 순서를 제공)
두 포인터를 앞으로만 전진시키며 같은 key끼리 emit
~~~
- 비용: 정렬 (N log N + M log M) + 병합 (N + M). 이미 정렬되어 있으면 병합만.
- 좋을 때: 양쪽이 인덱스로 이미 정렬되어 있거나, 결과도 그 순서로 필요할 때.

| | Nested Loop | Hash Join | Merge Join |
|---|---|---|---|
| 조인 조건 | 무엇이든 | 등호만 | 등호 (정렬 가능한 키) |
| 필요한 것 | 안쪽 인덱스 | 메모리 | 정렬된 입력 |
| 첫 행까지 | 빠르다 | build가 끝나야 | 정렬이 끝나야 |
| 어울리는 일 | 몇 행만 조회 (OLTP) | 대량 조인 (분석) | 이미 정렬된 대량 데이터 |

### 플래너를 상대로 실험하기
[[SET enable_hashjoin = off]] 같은 설정은 그 방법의 비용을 아주 크게 매겨 **피하게** 만듭니다. 운영 튜닝 수단이 아니라 "플래너가 왜 저것을 골랐지?"를 확인하는 실험 도구입니다. 끝나면 반드시 [[RESET]] 합니다.

> 느린 쿼리의 흔한 패턴: 플래너가 바깥 행을 1개로 **추정**해 Nested Loop을 골랐는데 실제로는 10만 개 → 안쪽을 10만 번 실행합니다. 계획에서 loops가 큰 노드를 보면 추정 오류를 의심하세요.
`,
      follow: {
        steps: [
          { say: '주문 전체와 주문 상세 전체를 조인합니다. 플래너가 고른 방법과, Hash 노드에 찍힌 Buckets · Batches · Memory Usage를 확인하세요. 어느 테이블로 해시 테이블을 만들었나요?', sql: `EXPLAIN ANALYZE
SELECT o.order_id, i.line_no
FROM orders o JOIN order_items i ON i.order_id = o.order_id;`, note: '큰 테이블 두 개를 통째로 조인하므로 Hash Join이 나옵니다. Hash 노드 아래에 있는 쪽(더 작은 테이블)이 build 쪽입니다.' },
          { say: '해시 조인을 못 쓰게 하면 플래너는 차선책을 고릅니다. 실행 전에 예측: 무엇이 나올까요? Sort 노드가 있는지도 보세요.', sql: `SET enable_hashjoin = off;
EXPLAIN ANALYZE
SELECT o.order_id, i.line_no
FROM orders o JOIN order_items i ON i.order_id = o.order_id;`, note: 'Merge Join이 나옵니다. 두 테이블 모두 기본키 인덱스가 order_id 순으로 정렬된 입력을 주기 때문에 따로 정렬할 필요가 없습니다.' },
          { say: 'Merge Join까지 끄면 남는 것은 Nested Loop입니다. 안쪽 노드의 loops 값을 찾아보세요.', sql: `SET enable_mergejoin = off;
EXPLAIN ANALYZE
SELECT o.order_id, i.line_no
FROM orders o JOIN order_items i ON i.order_id = o.order_id;`, note: '안쪽 인덱스 스캔의 loops가 바깥 행 수와 같습니다. 주문 한 건마다 인덱스를 한 번씩 탐색했다는 뜻입니다. 세 계획의 Execution Time을 비교해 보세요. 이 크기에서는 차이가 작아도, 행 수가 늘어날수록 "바깥 행 수 × 탐색" 비용이 가장 빨리 불어납니다.' },
          { say: '설정을 되돌리고, 이번에는 주문 한 건만 조인합니다. 플래너가 스스로 고르는 방법이 바뀌는지 보세요.', sql: `RESET enable_hashjoin;
RESET enable_mergejoin;
EXPLAIN ANALYZE
SELECT o.order_id, o.status, i.product_id, i.quantity
FROM orders o JOIN order_items i ON i.order_id = o.order_id
WHERE o.order_id = 4321;`, note: '바깥이 1행이면 Nested Loop이 가장 쌉니다. 해시 테이블을 만들 이유가 없습니다. 같은 조인이라도 행 수에 따라 최선의 알고리즘이 달라집니다.' },
          { say: 'work_mem을 아주 작게 줄이고 첫 번째 조인을 다시 실행합니다. Hash 노드의 Batches와, Buffers 줄의 temp 항목을 보세요.', sql: `SET work_mem = '64kB';
EXPLAIN ANALYZE
SELECT o.order_id, i.line_no
FROM orders o JOIN order_items i ON i.order_id = o.order_id;
RESET work_mem;`, note: 'Batches가 2 이상이면 해시 테이블이 메모리에 다 들어가지 못해 여러 조각으로 나뉘어 임시 파일을 거쳤다는 뜻입니다.' },
          { say: '정렬도 같은 제약을 받습니다. 기본 work_mem과 넉넉한 work_mem에서 Sort Method가 어떻게 달라지는지 비교합니다. 마지막에 설정을 되돌립니다.', sql: `EXPLAIN ANALYZE SELECT * FROM events ORDER BY event_time;
SET work_mem = '64MB';
EXPLAIN ANALYZE SELECT * FROM events ORDER BY event_time;
RESET work_mem;`, note: 'Sort Method가 external merge(디스크)에서 quicksort(메모리)로 바뀝니다. work_mem은 정렬·해시 연산 하나마다 쓸 수 있는 메모리라서, 무작정 크게 잡으면 동시 접속이 많을 때 메모리가 모자랍니다.' },
        ],
      },
      problems: [
        {
          id: 'p05-p1',
          prompt: `플래너가 **스스로 Nested Loop을 고르는** 상황을 만드세요. 주문 4321번 한 건의 주문 정보(orders)와 주문 상세(order_items)를 조인하는 쿼리를 **EXPLAIN (COSTS OFF)** 로 실행합니다. 설정은 건드리지 않습니다.`,
          expect: {
            match: ['Nested Loop', 'orders_pkey', 'order_items_pkey'],
            notMatch: ['Hash Join', 'Merge Join'],
            message: 'orders와 order_items를 order_id로 조인하고 WHERE o.order_id = 4321 조건을 주세요. 맨 앞에는 EXPLAIN (COSTS OFF).',
          },
          hints: ['FROM orders o JOIN order_items i ON i.order_id = o.order_id', 'WHERE o.order_id = 4321', '바깥이 1행이고 안쪽에 인덱스(order_items의 기본키는 order_id로 시작)가 있으면 Nested Loop이 선택됩니다.'],
          solution: `EXPLAIN (COSTS OFF)
SELECT o.order_id, o.status, i.product_id, i.quantity
FROM orders o
JOIN order_items i ON i.order_id = o.order_id
WHERE o.order_id = 4321;`,
          explain: '주문 한 건을 기본키로 찾고(1행), 그 order_id로 order_items의 기본키 인덱스를 한 번 탐색합니다. 읽는 페이지가 몇 장뿐이라 해시 테이블을 만드는 것보다 훨씬 쌉니다. OLTP 쿼리 대부분이 이 모양입니다.',
          wrong: [`EXPLAIN (COSTS OFF) SELECT o.order_id, i.product_id FROM orders o JOIN order_items i ON i.order_id = o.order_id`],
        },
        {
          id: 'p05-p2',
          prompt: `같은 두 테이블을 **전체** 조인하면 플래너는 Hash Join을 고릅니다. 이 트랜잭션 안에서만 해시 조인을 끄고([[SET LOCAL enable_hashjoin = off]]), orders와 order_items 전체 조인(order_id 기준)의 계획을 **EXPLAIN (COSTS OFF)** 로 출력하세요. Merge Join이 나타나야 합니다.`,
          expect: {
            match: ['Merge Join', 'Merge Cond'],
            notMatch: ['Hash Join'],
            message: '첫 문장으로 SET LOCAL enable_hashjoin = off; 를 실행하고, 이어서 WHERE 없는 전체 조인을 EXPLAIN (COSTS OFF)로 실행하세요.',
          },
          hints: ['문장 두 개를 세미콜론으로 이어서 실행합니다.', 'SET LOCAL은 현재 트랜잭션이 끝나면 자동으로 원래대로 돌아옵니다.', 'SET LOCAL enable_hashjoin = off; EXPLAIN (COSTS OFF) SELECT … FROM orders o JOIN order_items i ON i.order_id = o.order_id;'],
          solution: `SET LOCAL enable_hashjoin = off;
EXPLAIN (COSTS OFF)
SELECT o.order_id, i.line_no
FROM orders o
JOIN order_items i ON i.order_id = o.order_id;`,
          explain: '두 테이블의 기본키 인덱스가 이미 order_id 순서라서 정렬 없이 곧바로 병합할 수 있습니다. 그래서 해시 조인 다음으로 싼 방법이 Merge Join입니다. SET LOCAL은 트랜잭션 범위에서만 유효해서 실험 뒤에 되돌리는 것을 잊을 걱정이 없습니다.',
          wrong: [`EXPLAIN (COSTS OFF) SELECT o.order_id, i.line_no FROM orders o JOIN order_items i ON i.order_id = o.order_id`],
        },
        {
          id: 'p05-p3',
          prompt: `메모리가 부족할 때 해시 조인이 어떻게 되는지 확인합니다. [[SET LOCAL work_mem = '64kB']] 를 실행한 뒤, orders와 order_items 전체 조인을 **EXPLAIN ANALYZE**로 실행하세요. Hash 노드의 Batches가 2 이상이어야 합니다.`,
          expect: {
            match: ['Hash Join', 'Batches: ([2-9]|[1-9]\\d+)'],
            message: "SET LOCAL work_mem = '64kB'; 를 먼저 실행하고, 전체 조인을 EXPLAIN ANALYZE로 실행하세요. Batches는 실제로 실행해야(ANALYZE) 표시됩니다.",
          },
          hints: ['문장 두 개: SET LOCAL … 그리고 EXPLAIN ANALYZE SELECT …', 'Batches는 실제 실행 정보라서 ANALYZE가 있어야 나옵니다.'],
          solution: `SET LOCAL work_mem = '64kB';
EXPLAIN ANALYZE
SELECT o.order_id, i.line_no
FROM orders o
JOIN order_items i ON i.order_id = o.order_id;`,
          explain: '해시 테이블이 work_mem에 들어가지 않으면 PostgreSQL은 양쪽 입력을 해시 값에 따라 여러 batch로 나눠 임시 파일에 쓰고, batch를 하나씩 메모리에 올려 조인합니다(CMU L12의 partitioned hash join). 결과는 같지만 디스크를 오가는 만큼 느려집니다.',
          wrong: [`EXPLAIN ANALYZE SELECT o.order_id, i.line_no FROM orders o JOIN order_items i ON i.order_id = o.order_id`],
        },
      ],
      paper: {
        task: `작은 두 테이블을 세 가지 알고리즘으로 손으로 조인하세요.

| R.cid |
|---|
| 3 |
| 1 |
| 4 |
| 1 |
| 5 |

| S.cid | S.name |
|---|---|
| 1 | Ann |
| 3 | Bob |
| 6 | Cy |

1. **Hash Join**: 어느 쪽으로 해시 테이블을 만들어야 하나요? 이유는? 해시 함수 h(k) = k mod 2 로 버킷 0과 1을 그리고 그 테이블의 행을 넣으세요. 그다음 다른 쪽의 행을 위에서부터 차례로 probe 하며 출력되는 쌍을 적으세요.
2. **Merge Join**: R과 S를 cid 순으로 정렬해 나란히 적고, 두 포인터가 움직이는 순서를 화살표로 그리세요. R에 1이 두 번 있을 때 S 쪽 포인터는 어떻게 되나요?
3. **Nested Loop**: S에 인덱스가 없다면 비교는 모두 몇 번 일어나나요?
4. 세 방법의 결과는 같아야 합니다. 모두 몇 행인가요?`,
        verify: `WITH s(cid, name) AS (VALUES (1,'Ann'),(3,'Bob'),(6,'Cy'))
SELECT cid % 2 AS bucket, array_agg(cid ORDER BY cid) AS keys_in_bucket FROM s GROUP BY 1 ORDER BY 1;
WITH r(cid) AS (VALUES (3),(1),(4),(1),(5)), s(cid, name) AS (VALUES (1,'Ann'),(3,'Bob'),(6,'Cy'))
SELECT r.cid, s.name FROM r JOIN s ON s.cid = r.cid ORDER BY r.cid;
SELECT 5 * 3 AS nested_loop_comparisons, 'S (더 작은 쪽)으로 build, R로 probe' AS hash_build_side;`,
      },
      speak: {
        q: 'What join algorithms does a database use, and when is each one chosen?',
        vocab: [['nested loop', '중첩 루프 (조인)'], ['build a hash table', '해시 테이블을 만들다'], ['probe', '(해시 테이블을) 찾아보다'], ['outer / inner side', '바깥쪽 / 안쪽 입력'], ['already sorted', '이미 정렬된'], ['cheapest', '가장 비용이 낮은']],
        frames: ['There are three main … : … , … , and …', 'It is best when …', 'The planner picks … based on …'],
        model: 'There are three main join algorithms. A nested loop takes each row from the outer side and looks up matches on the inner side. It is best when the outer side is small and the inner side has an index. A hash join builds a hash table on the smaller table and then scans the larger one. It is the usual choice for joining large tables on equality. A merge join sorts both inputs and walks through them together, so it is good when the data is already sorted. The planner picks the cheapest one based on its row estimates.',
        ko: '주요 조인 알고리즘은 세 가지입니다. 중첩 루프는 바깥쪽에서 행을 하나씩 꺼내 안쪽에서 짝을 찾습니다. 바깥쪽이 작고 안쪽에 인덱스가 있을 때 가장 좋습니다. 해시 조인은 더 작은 테이블로 해시 테이블을 만든 다음 더 큰 테이블을 훑습니다. 큰 테이블들을 등호로 조인할 때의 일반적인 선택입니다. 머지 조인은 양쪽 입력을 정렬한 뒤 함께 훑어 나가므로, 데이터가 이미 정렬되어 있을 때 좋습니다. 플래너는 행 수 추정을 바탕으로 가장 비용이 낮은 것을 고릅니다.',
      },
    },

    {
      id: 'p06-statistics',
      title: '통계와 행 수 추정',
      en: 'Planner statistics and row estimates',
      minutes: 40,
      cmu: 'L15–L16 Query Optimization',
      read: `
### 플래너는 데이터를 보지 않는다 — 통계를 본다
계획을 세울 때마다 테이블을 세어 볼 수는 없습니다. 대신 [[ANALYZE]]가 미리 표본을 뽑아 만들어 둔 **통계**로 "이 조건에 몇 행이 걸릴까"를 추정합니다. 계획의 [[rows=]]가 그 추정값입니다.

| 어디에 | 무엇이 |
|---|---|
| [[pg_class.reltuples]], [[relpages]] | 테이블의 행 수와 페이지 수 |
| [[pg_stats.null_frac]] | NULL의 비율 |
| [[pg_stats.n_distinct]] | 서로 다른 값의 수 (음수면 행 수에 대한 비율: −1은 전부 다름) |
| [[pg_stats.most_common_vals]], [[most_common_freqs]] | 가장 흔한 값들과 각각의 비율 (MCV) |
| [[pg_stats.histogram_bounds]] | 나머지 값들을 같은 행 수로 나눈 구간의 경계 |
| [[pg_stats.correlation]] | 저장된 물리적 순서와 값의 순서가 얼마나 일치하는가 |

### 추정은 이렇게 계산된다
- [[col = 흔한값]] → 행 수 × 그 값의 MCV 비율
- [[col = 드문값]] → 행 수 × (1 − MCV 비율의 합) ÷ (나머지 값의 종류 수)
- [[col > X]] → 히스토그램에서 X보다 큰 구간이 차지하는 비율
- [[A AND B]] → A의 선택도 × B의 선택도 — **두 조건이 서로 독립이라고 가정**

### 추정이 틀리는 세 가지 이유
1. **낡은 통계** — 대량 적재나 삭제 직후, 아직 ANALYZE가 돌지 않았다.
2. **상관된 컬럼** — 한 조건이 다른 조건을 사실상 포함하는데도 독립이라고 보고 곱해서 **너무 적게** 추정한다. [[CREATE STATISTICS]]로 컬럼 조합의 통계를 따로 만든다.
3. **표현식** — 컬럼을 함수로 감싼 조건은 통계가 없어 고정된 기본값으로 추측한다.

### 왜 중요한가
행 수 추정이 10배, 100배 틀리면 플래너는 조인 방법과 조인 순서를 잘못 고릅니다. "1행인 줄 알고 Nested Loop을 골랐는데 실제로는 10만 행"이 대표적인 사고입니다. **느린 쿼리 진단의 첫걸음은 EXPLAIN ANALYZE에서 추정 rows와 actual rows를 나란히 놓고 보는 것**입니다.

> 운영 환경에서는 autovacuum이 테이블의 약 10%가 바뀌면 ANALYZE를 자동으로 실행합니다(기본 설정). 대량 적재 직후에는 기다리지 말고 직접 [[ANALYZE 테이블이름]]을 실행하세요.
`,
      follow: {
        steps: [
          { say: '플래너가 orders에 대해 알고 있는 것을 직접 봅니다. status 컬럼의 흔한 값과 비율, coupon_code의 NULL 비율을 읽어 보세요.', sql: `SELECT attname, n_distinct, null_frac, most_common_vals, most_common_freqs
FROM pg_stats
WHERE tablename = 'orders' AND attname IN ('status', 'channel', 'coupon_code');` },
          { say: `이 통계로 추정이 만들어집니다. 계획의 rows= 와 실제 건수를 비교하세요. 추정값 = 전체 행 수 × 'pending'의 비율입니다.`, sql: `EXPLAIN SELECT * FROM orders WHERE status = 'pending';
SELECT count(*) AS actual FROM orders WHERE status = 'pending';`, note: '조건이 하나이고 통계가 최신이면 추정은 거의 정확합니다.' },
          { say: '조건이 둘이면 어떨까요? 이 데이터에서 pending 주문은 12월 말에 몰려 있습니다. 실행 전에 예측: 플래너의 추정(rows=)은 실제(actual rows)보다 클까요, 작을까요?', sql: `EXPLAIN ANALYZE
SELECT * FROM orders
WHERE status = 'pending' AND order_ts >= '2025-12-20';`, note: '추정이 실제보다 훨씬 작습니다. 플래너는 두 조건이 독립이라고 보고 "pending 비율 × 12월 20일 이후 비율"을 곱했지만, 실제로는 pending이면 거의 다 그 기간입니다. 이것이 상관된 조건의 과소 추정입니다.' },
          { say: '낡은 통계 실험입니다. 방금 대량 적재된 테이블은 통계가 없습니다. ANALYZE 전후의 추정을 비교하세요. k는 0~9가 고르게 들어 있어 k = 3은 정확히 2,000행입니다.', sql: `DROP TABLE IF EXISTS stale_demo;
CREATE TABLE stale_demo AS
SELECT g AS id, g % 10 AS k FROM generate_series(1, 20000) g;
EXPLAIN SELECT * FROM stale_demo WHERE k = 3;
ANALYZE stale_demo;
EXPLAIN SELECT * FROM stale_demo WHERE k = 3;`, note: '통계가 없을 때 플래너는 고정된 기본 비율로 추측합니다. ANALYZE 뒤에는 실제에 맞는 추정이 나옵니다.' },
          { say: '상관된 컬럼을 고치는 방법입니다. country와 city는 강하게 묶여 있습니다(Seoul이면 반드시 KR). 확장 통계를 만들기 전후의 추정을 비교하세요.', sql: `EXPLAIN SELECT * FROM customers WHERE country = 'KR' AND city = 'Seoul';
CREATE STATISTICS IF NOT EXISTS st_customers_geo (dependencies) ON country, city FROM customers;
ANALYZE customers;
EXPLAIN SELECT * FROM customers WHERE country = 'KR' AND city = 'Seoul';
SELECT count(*) AS actual FROM customers WHERE country = 'KR' AND city = 'Seoul';`, note: '확장 통계는 "city가 정해지면 country도 정해진다"는 종속 관계를 기록합니다. 그 뒤에는 플래너가 두 비율을 무작정 곱하지 않아 추정이 실제와 맞아떨어집니다.' },
          { say: '실습을 정리합니다. 테이블과 확장 통계를 지우고 통계를 원래대로 다시 수집합니다.', sql: `DROP TABLE IF EXISTS stale_demo;
DROP STATISTICS IF EXISTS st_customers_geo;
ANALYZE customers;` },
        ],
      },
      problems: [
        {
          id: 'p06-p1',
          prompt: '플래너가 가진 통계를 조회하세요. orders 테이블의 **컬럼별** 서로 다른 값의 수(n_distinct)와 NULL 비율(null_frac)을 pg_stats에서 가져옵니다. 컬럼 이름순.',
          columns: 'attname, n_distinct, null_frac',
          ordered: true,
          hints: ['pg_stats 뷰의 컬럼: schemaname, tablename, attname, n_distinct, null_frac, …', "WHERE schemaname = 'public' AND tablename = 'orders'", 'ORDER BY attname'],
          solution: `SELECT attname, n_distinct, null_frac
FROM pg_stats
WHERE schemaname = 'public' AND tablename = 'orders'
ORDER BY attname;`,
          explain: 'n_distinct가 양수면 값의 종류 수 그 자체이고(status, channel), 음수면 행 수에 대한 비율입니다. −1은 모든 값이 서로 다르다는 뜻이라 기본키에서 볼 수 있습니다. coupon_code의 null_frac이 큰 것도 확인하세요.',
        },
        {
          id: 'p06-p2',
          prompt: '통계가 맞는지 직접 검증합니다. orders에서 **status별 실제 비율**(frac, 소수 넷째 자리까지 반올림)을 계산하세요. 비율이 큰 순. 결과를 pg_stats의 most_common_freqs와 비교해 보세요.',
          columns: 'status, frac',
          ordered: true,
          hints: ['GROUP BY status', '전체 건수는 (SELECT count(*) FROM orders)', 'round(count(*)::numeric / (전체), 4)'],
          solution: `SELECT status,
       round(count(*)::numeric / (SELECT count(*) FROM orders), 4) AS frac
FROM orders
GROUP BY status
ORDER BY frac DESC;`,
          explain: '이 비율에 전체 행 수를 곱한 값이 곧 플래너의 추정 rows입니다. 테이블이 작아 ANALYZE가 모든 행을 읽었기 때문에 통계와 실제가 거의 일치합니다. 큰 테이블에서는 표본으로 추정하므로 조금씩 차이가 납니다.',
        },
        {
          id: 'p06-p3',
          prompt: `준비: 방금 대량 적재된 테이블 stale_demo(2만 행, 컬럼 k에는 0~9가 고르게 들어 있음)가 있고 통계는 아직 없습니다. **통계를 수집한 뒤** [[EXPLAIN SELECT * FROM stale_demo WHERE k = 3]] 을 실행해 추정 행 수가 실제(2,000행)와 맞게 나오도록 하세요.`,
          setup: `CREATE TABLE stale_demo AS SELECT g AS id, g % 10 AS k FROM generate_series(1, 20000) g;`,
          expect: {
            match: ['Seq Scan on stale_demo.*rows=(19|20)\\d\\d\\b'],
            message: '추정 rows가 아직 2,000 근처가 아닙니다. EXPLAIN 앞에서 ANALYZE stale_demo; 를 먼저 실행하세요.',
          },
          hints: ['통계를 수집하는 명령은 ANALYZE 테이블이름;', '문장 두 개: ANALYZE stale_demo; 그리고 EXPLAIN SELECT …', 'ANALYZE 없이 EXPLAIN만 먼저 실행해 보면 추정이 얼마나 빗나가는지 볼 수 있습니다.'],
          solution: `ANALYZE stale_demo;
EXPLAIN SELECT * FROM stale_demo WHERE k = 3;`,
          explain: '통계가 없으면 플래너는 "등호 조건은 대략 이 정도"라는 고정 비율로 추측합니다. 대량 적재(INSERT … SELECT, COPY, CREATE TABLE AS) 직후에 ANALYZE를 실행하는 것은 데이터 엔지니어와 DBA의 기본 습관입니다.',
          wrong: [`EXPLAIN SELECT * FROM stale_demo WHERE k = 3`],
        },
      ],
      paper: {
        task: `행이 10,000개인 테이블 t의 통계가 아래와 같습니다. 플래너의 추정 행 수를 손으로 계산하세요.

~~~
status:  most_common_vals = {done, open}   most_common_freqs = {0.70, 0.20}   n_distinct = 12   null_frac = 0
city:    most_common_vals = {Seoul}        most_common_freqs = {0.25}
~~~

1. WHERE status = 'done'
2. WHERE status = 'open'
3. WHERE status = 'archived' (MCV 목록에 없는 값)
4. WHERE status = 'done' AND city = 'Seoul'
5. 실제로는 done 행의 절반이 Seoul이라면 4번의 실제 행 수는 얼마인가요? 추정과 몇 배 차이인가요? 이런 오차가 생기는 원인의 이름은?`,
        verify: `SELECT 10000 * 0.70                    AS q1_done,
       10000 * 0.20                    AS q2_open,
       10000 * (1 - 0.90) / (12 - 2)   AS q3_not_in_mcv,
       10000 * 0.70 * 0.25             AS q4_estimate,
       7000 * 0.5                      AS q5_actual,
       '상관된 컬럼 (독립 가정이 깨짐) → 2배 과소 추정' AS q5_cause;`,
      },
      speak: {
        q: 'How does the query planner estimate how many rows a condition will return, and what happens when the estimate is wrong?',
        vocab: [['statistics', '통계'], ['sample', '표본'], ['most common values', '가장 흔한 값들'], ['histogram', '히스토그램'], ['stale / out of date', '낡은, 최신이 아닌'], ['correlated columns', '서로 상관된 컬럼']],
        frames: ['The planner does not … Instead, it uses …', 'With these, it estimates …', 'If … , the estimate can be very wrong. Then …'],
        model: 'The planner does not read the data when it plans a query. Instead, it uses statistics that ANALYZE collects from a sample of each table. For every column, it stores the most common values, a histogram, and the number of distinct values. With these, it estimates how many rows each condition returns. If the statistics are stale, or two columns are correlated, the estimate can be very wrong. Then the planner may choose a nested loop for a huge number of rows. So when a query is slow, I first compare the estimated rows with the actual rows.',
        ko: '플래너는 쿼리를 계획할 때 데이터를 읽지 않습니다. 대신 ANALYZE가 각 테이블의 표본에서 수집한 통계를 사용합니다. 컬럼마다 가장 흔한 값들, 히스토그램, 서로 다른 값의 수를 저장합니다. 이것들로 각 조건이 몇 행을 돌려줄지 추정합니다. 통계가 낡았거나 두 컬럼이 서로 상관되어 있으면 추정이 크게 틀릴 수 있습니다. 그러면 플래너가 엄청나게 많은 행에 중첩 루프를 고를 수도 있습니다. 그래서 쿼리가 느릴 때 저는 먼저 추정 행 수와 실제 행 수를 비교합니다.',
      },
    },

    {
      id: 'p07-tuning-rewrites',
      title: '쿼리 튜닝 실전 — 측정하고, 고치고, 다시 측정한다',
      en: 'Query tuning workflow and rewrites',
      minutes: 45,
      cmu: 'L13–L14 Query Execution · L15–L16 Query Optimization',
      read: `
### 튜닝은 추측이 아니라 측정이다
1. **측정** — [[EXPLAIN (ANALYZE, BUFFERS)]]로 지금의 계획과 숫자를 기록한다. 어떤 쿼리가 느린지 모르면 [[pg_stat_statements]]에서 총 실행 시간이 큰 쿼리부터 본다.
2. **병목 찾기** — 시간이 몰린 노드, 추정과 실제가 어긋난 노드, 많이 읽고 버리는 노드.
3. **가설 하나** — 인덱스가 없다 / 조건이 sargable하지 않다 / 통계가 낡았다 / 필요 이상으로 많이 가져온다.
4. **하나만 바꾼다** — 인덱스를 추가하거나 쿼리를 다시 쓴다.
5. **다시 측정** — 같은 EXPLAIN으로 전후를 비교한다. 나아지지 않았으면 되돌린다.

### 자주 쓰는 재작성
| 문제 | 재작성 |
|---|---|
| 컬럼을 함수·연산으로 감쌌다 | 계산을 상수 쪽으로 옮긴다 (sargable) |
| 서로 다른 컬럼·테이블에 걸친 OR | 조건별 쿼리를 [[UNION ALL]]로 잇는다 (겹치는 행은 조건으로 제외) |
| JOIN 뒤에 DISTINCT로 중복 제거 | [[EXISTS]] (semi-join) |
| NULL이 가능한 컬럼에 NOT IN | [[NOT EXISTS]] (anti-join) |
| 깊은 [[OFFSET]] 페이지 | keyset 페이지네이션 |
| [[SELECT *]] | 필요한 컬럼만 — 전송량이 줄고 index-only scan이 가능해진다 |
| 루프 안에서 행마다 쿼리 (N+1) | JOIN 한 번 |

### OFFSET은 "읽고 버리기"다
[[LIMIT 20 OFFSET 80000]]은 80,020행을 읽어 80,000행을 버립니다. 페이지가 깊어질수록 느려집니다. **Keyset 페이지네이션**은 "마지막으로 본 키 다음부터"를 조건으로 줘서 인덱스에서 그 자리로 바로 갑니다.

~~~sql
-- 다음 페이지: 마지막으로 본 event_id가 60000 이었다면
SELECT … FROM events WHERE event_id > 60000 ORDER BY event_id LIMIT 20;

-- 정렬 키가 유일하지 않으면 유일한 컬럼을 덧붙여 "행 비교"를 쓴다
WHERE (event_time, event_id) < (마지막_시각, 마지막_id)
ORDER BY event_time DESC, event_id DESC LIMIT 20;
~~~

### N+1 문제
애플리케이션이 목록을 한 번 가져온 뒤 항목마다 쿼리를 한 번씩 더 보내면 왕복이 N+1번입니다. 쿼리 하나하나는 빨라도 합치면 느립니다. 데이터베이스는 **집합 단위**로 일할 때 가장 빠릅니다. JOIN 한 번으로 바꿉니다.

> 면접 단골: "운영 중인 쿼리가 갑자기 느려졌습니다. 어떻게 접근하시겠어요?" — 위 5단계를 순서대로 말하면 됩니다.
`,
      follow: {
        steps: [
          { say: '깊은 페이지의 OFFSET 쿼리를 측정합니다. Limit 아래 스캔 노드의 actual rows를 보세요. 20행을 돌려주려고 몇 행을 읽었나요?', sql: `EXPLAIN (ANALYZE, BUFFERS)
SELECT event_id, user_id, event_type FROM events
ORDER BY event_id LIMIT 20 OFFSET 80000;` },
          { say: '같은 페이지를 keyset 방식으로 가져옵니다. 스캔 노드의 actual rows와 Buffers, Execution Time을 방금 것과 비교하세요.', sql: `EXPLAIN (ANALYZE, BUFFERS)
SELECT event_id, user_id, event_type FROM events
WHERE event_id > 80000
ORDER BY event_id LIMIT 20;`, note: '인덱스에서 80000 다음 자리로 바로 내려가 20행만 읽고 끝납니다. 몇 번째 페이지든 비용이 같습니다.' },
          { say: 'IN과 EXISTS는 같은 계획이 될 때가 많습니다. 두 계획에 나오는 조인 노드의 이름을 비교하세요.', sql: `EXPLAIN (COSTS OFF)
SELECT count(*) FROM customers c
WHERE c.customer_id IN (SELECT o.customer_id FROM orders o WHERE o.status = 'refunded');

EXPLAIN (COSTS OFF)
SELECT count(*) FROM customers c
WHERE EXISTS (SELECT 1 FROM orders o
              WHERE o.customer_id = c.customer_id AND o.status = 'refunded');`, note: '둘 다 Semi Join입니다. 옵티마이저가 같은 것으로 바꿔 주므로 성능 때문에 한쪽을 고집할 이유는 없습니다. 의도가 잘 드러나는 쪽을 쓰세요.' },
          { say: 'NOT IN은 다릅니다. NULL이 들어 있을 수 있는 컬럼(referred_by)에 NOT IN을 쓴 계획과 NOT EXISTS의 계획을 비교하세요.', sql: `EXPLAIN (COSTS OFF)
SELECT count(*) FROM customers
WHERE customer_id NOT IN (SELECT referred_by FROM customers);

EXPLAIN (COSTS OFF)
SELECT count(*) FROM customers c
WHERE NOT EXISTS (SELECT 1 FROM customers r WHERE r.referred_by = c.customer_id);`, note: 'NOT IN 쪽은 조인이 아니라 SubPlan을 쓰는 Filter로 남고, NOT EXISTS 쪽은 Anti Join이 됩니다. NULL 때문에 두 쿼리의 의미가 달라서 옵티마이저가 같은 것으로 바꿀 수 없습니다. 결과마저 다릅니다(NOT IN 쪽은 0).' },
          { say: '튜닝 절차를 한 바퀴 돕니다. 인덱스가 있는데도 느린 쿼리를 측정하고, 원인(컬럼을 함수로 감쌈)을 고친 뒤 다시 측정합니다.', sql: `CREATE INDEX IF NOT EXISTS idx_orders_ts ON orders (order_ts);
EXPLAIN ANALYZE
SELECT count(*) FROM orders WHERE to_char(order_ts, 'YYYY-MM') = '2025-06';
EXPLAIN ANALYZE
SELECT count(*) FROM orders WHERE order_ts >= '2025-06-01' AND order_ts < '2025-07-01';`, note: '첫 계획은 Seq Scan에 Rows Removed by Filter가 큽니다. 고친 쿼리는 인덱스에서 6월 구간만 읽습니다. 바꾼 것은 조건의 모양 하나뿐입니다.' },
          { say: 'SELECT * 의 비용을 봅니다. 같은 조건에서 모든 컬럼을 가져올 때와 필요한 컬럼만 가져올 때의 노드 종류와 width를 비교하고, 실습 인덱스를 정리합니다.', sql: `EXPLAIN SELECT * FROM orders WHERE order_ts >= '2025-06-01' AND order_ts < '2025-06-08';
EXPLAIN SELECT order_ts FROM orders WHERE order_ts >= '2025-06-01' AND order_ts < '2025-06-08';
DROP INDEX IF EXISTS idx_orders_ts;`, note: '필요한 컬럼이 인덱스에 다 있으면 Index Only Scan이 가능하고, width(행 크기)도 줄어 네트워크로 보내는 양이 줄어듭니다.' },
        ],
      },
      problems: [
        {
          id: 'p07-p1',
          prompt: '이벤트 피드를 **최신순**(event_id 내림차순)으로 20행씩 보여 줍니다. 사용자가 마지막으로 본 행의 event_id는 60000입니다. **OFFSET 없이** 다음 페이지 20행을 가져오세요.',
          columns: 'event_id, user_id, event_type',
          ordered: true,
          hints: ['"마지막으로 본 키보다 뒤"를 WHERE 조건으로 줍니다.', '내림차순이므로 다음 페이지는 event_id < 60000 입니다.', 'ORDER BY event_id DESC LIMIT 20'],
          solution: `SELECT event_id, user_id, event_type
FROM events
WHERE event_id < 60000
ORDER BY event_id DESC
LIMIT 20;`,
          explain: '기본키 인덱스에서 60000 바로 앞 자리로 내려가 거꾸로 20행만 읽습니다. 정렬 키가 유일하지 않을 때는 (event_time, event_id) < (마지막_시각, 마지막_id) 처럼 유일한 컬럼을 덧붙인 행 비교를 씁니다.',
        },
        {
          id: 'p07-p2',
          prompt: '애플리케이션이 독일(DE) 고객 목록을 가져온 뒤 **고객마다** "가장 최근 주문 시각"을 묻는 쿼리를 따로 보내고 있습니다(N+1). 이것을 **쿼리 하나**로 바꾸세요. 주문이 없는 고객도 last_order_ts가 NULL인 채로 포함되어야 합니다. customer_id순.',
          columns: 'customer_id, name, last_order_ts',
          ordered: true,
          hints: ['customers를 왼쪽에 두고 orders를 LEFT JOIN 합니다.', 'GROUP BY c.customer_id, c.name 후 max(o.order_ts)', "고객 조건 country = 'DE' 는 WHERE에 둡니다(왼쪽 테이블의 조건)."],
          solution: `SELECT c.customer_id, c.name, max(o.order_ts) AS last_order_ts
FROM customers c
LEFT JOIN orders o ON o.customer_id = c.customer_id
WHERE c.country = 'DE'
GROUP BY c.customer_id, c.name
ORDER BY c.customer_id;`,
          explain: '쿼리를 수십 번 보내던 일을 조인 한 번으로 끝냅니다. 네트워크 왕복이 한 번으로 줄고, 데이터베이스는 해시 조인 같은 집합 연산으로 한꺼번에 처리합니다. INNER JOIN을 쓰면 주문이 없는 고객이 사라지므로 LEFT JOIN이어야 합니다.',
          wrong: [`SELECT c.customer_id, c.name, max(o.order_ts) AS last_order_ts FROM customers c JOIN orders o ON o.customer_id = c.customer_id WHERE c.country = 'DE' GROUP BY c.customer_id, c.name ORDER BY c.customer_id`],
        },
        {
          id: 'p07-p3',
          prompt: `준비: orders (order_ts)에 인덱스가 만들어져 있습니다. 아래 "최근 7일 주문" 쿼리는 컬럼에 연산을 붙여서 그 인덱스를 쓰지 못합니다. 컬럼은 그대로 두고 계산을 상수 쪽으로 옮겨 다시 쓴 뒤, **EXPLAIN (COSTS OFF)** 를 붙여 실행하세요.

[[SELECT order_id FROM orders WHERE order_ts + interval '7 days' > timestamp '2025-12-30']]`,
          setup: `CREATE INDEX idx_orders_ts ON orders (order_ts);`,
          expect: {
            match: ['Index', "order_ts > '2025-12-23"],
            notMatch: ['Seq Scan', 'interval'],
            message: "order_ts를 그대로 두고 오른쪽을 timestamp '2025-12-30' - interval '7 days' 로 바꾸세요. 맨 앞에는 EXPLAIN (COSTS OFF).",
          },
          hints: ['양변에서 7일을 빼면 왼쪽에는 order_ts만 남습니다.', "WHERE order_ts > timestamp '2025-12-30' - interval '7 days'", '상수끼리의 계산은 플래너가 미리 해 두므로 계획에는 계산된 날짜가 보입니다.'],
          solution: `EXPLAIN (COSTS OFF)
SELECT order_id FROM orders
WHERE order_ts > timestamp '2025-12-30' - interval '7 days';`,
          explain: '원래 쿼리는 모든 행에 대해 order_ts + 7일을 계산해야 비교할 수 있어서 인덱스의 정렬 순서를 쓰지 못합니다. 고친 쿼리는 상수 쪽 계산이 계획 단계에서 한 번에 끝나고, 인덱스에서 그 시각 이후 구간만 읽습니다.',
          wrong: [`EXPLAIN (COSTS OFF) SELECT order_id FROM orders WHERE order_ts + interval '7 days' > timestamp '2025-12-30'`],
        },
      ],
      paper: {
        task: `1. 튜닝 5단계를 종이를 덮고 외워서 적으세요 (측정 → … → 다시 측정).

2. 아래 쿼리를 keyset 방식으로 고쳐 쓰세요. 마지막으로 본 행은 (order_ts = T, order_id = K)입니다.

~~~sql
SELECT order_id, order_ts FROM orders
ORDER BY order_ts DESC, order_id DESC
LIMIT 20 OFFSET 4000;
~~~

3. 아래 OR 쿼리를 UNION ALL 두 갈래로 고쳐 쓰세요. 두 조건을 모두 만족하는 행이 두 번 나오지 않게 하려면 두 번째 갈래에 무엇을 추가해야 하나요?

~~~sql
SELECT order_id FROM orders WHERE customer_id = 7 OR coupon_code = 'VIP20';
~~~

4. "고객 100명 각각의 주문 건수"를 고객마다 쿼리하는 코드(N+1)를 쿼리 하나로 바꾸는 방법을 한 문장으로 적으세요.`,
        verify: `SELECT * FROM (VALUES
  (1, '측정 → 병목 찾기 → 가설 하나 → 하나만 바꾸기 → 다시 측정'),
  (2, 'WHERE (order_ts, order_id) < (T, K) ORDER BY order_ts DESC, order_id DESC LIMIT 20'),
  (3, '… WHERE customer_id = 7 UNION ALL … WHERE coupon_code = ''VIP20'' AND customer_id <> 7'),
  (4, 'customers LEFT JOIN orders 후 GROUP BY 고객 — 한 번의 왕복으로 끝낸다')
) AS t("문항", "답");
SELECT (SELECT count(*) FROM orders WHERE customer_id = 7 OR coupon_code = 'VIP20') AS or_version,
       (SELECT count(*) FROM (
          SELECT order_id FROM orders WHERE customer_id = 7
          UNION ALL
          SELECT order_id FROM orders WHERE coupon_code = 'VIP20' AND customer_id <> 7
        ) s) AS union_all_version;`,
      },
      speak: {
        q: 'A query is slow in production. Walk me through how you would investigate and fix it.',
        vocab: [['measure', '측정하다'], ['bottleneck', '병목'], ['hypothesis', '가설'], ['keyset pagination', '키셋 페이지네이션'], ['round trip', '(네트워크) 왕복'], ['confirm the improvement', '개선을 확인하다']],
        frames: ['First, I … Then I look for …', 'Maybe … , or … , or …', 'I change only one thing, and then I …'],
        model: 'First, I measure. I run EXPLAIN ANALYZE with BUFFERS to see the real plan and the real numbers. Then I look for the bottleneck: the node with the most time, or a node where the estimated rows and the actual rows are very different. Next, I form one hypothesis. Maybe an index is missing, the condition is not sargable, or the statistics are stale. I change only one thing, and then I measure again to confirm the improvement. I also check the query itself. For example, I replace a deep OFFSET with keyset pagination, and I select only the columns I need.',
        ko: '먼저 측정합니다. EXPLAIN ANALYZE를 BUFFERS와 함께 실행해 실제 계획과 실제 숫자를 봅니다. 그다음 병목을 찾습니다. 시간이 가장 많이 걸리는 노드나, 추정 행 수와 실제 행 수가 크게 다른 노드입니다. 다음으로 가설을 하나 세웁니다. 인덱스가 없을 수도 있고, 조건이 sargable하지 않을 수도 있고, 통계가 낡았을 수도 있습니다. 한 가지만 바꾼 뒤 다시 측정해서 개선을 확인합니다. 쿼리 자체도 점검합니다. 예를 들어 깊은 OFFSET을 키셋 페이지네이션으로 바꾸고, 필요한 컬럼만 선택합니다.',
      },
    },
  ],
};
