// 트랙 1 — 데이터 분석가. 본문 표기: **굵게**, [[인라인 코드]], ~~~sql 코드 블록 ~~~, | 표 |, > 주의
export default {
  id: 't1',
  title: '데이터 분석가',
  en: 'Data Analyst',
  blurb: '윈도우 함수, 날짜, 코호트·퍼널·세션, 그리고 숫자를 틀리게 만드는 지표 함정. 분석가 면접과 실무 쿼리의 대부분이 여기 있습니다.',
  goal: '졸업 기준: 윈도우 함수가 들어간 중급 문제(그룹별 top-N, 전월 대비, 누적 합) 하나를 문서 없이 10분 안에 풀고, 리텐션·퍼널 쿼리를 백지에서 단계별로 설계하며, "조인을 추가했더니 매출이 두 배가 된 이유"를 영어로 1분간 설명할 수 있다.',
  lessons: [
    {
      id: 'a01-window-rank',
      title: '윈도우 함수 1 — 순위와 그룹별 top-N',
      en: 'Window functions: ranking and top-N per group',
      minutes: 35,
      cmu: 'L02 Modern SQL',
      read: `
### GROUP BY는 접고, 윈도우 함수는 접지 않는다
[[GROUP BY]]는 여러 행을 한 행으로 **접습니다**. 윈도우 함수는 행을 그대로 둔 채, 각 행 옆에 "관련된 행들(window)을 보고 계산한 값"을 **붙입니다**.

~~~sql
함수() OVER (PARTITION BY 그룹_기준 ORDER BY 정렬_기준)
~~~
- [[PARTITION BY]] — 어떤 행들끼리 한 묶음으로 볼지 (생략하면 전체가 한 묶음)
- [[ORDER BY]] — 묶음 안에서의 순서 (순위 함수에는 필수)

### 순위 함수 세 가지 — 차이는 "동점" 처리뿐
연봉이 150, 150, 138일 때:

| 함수 | 결과 | 동점 처리 |
|---|---|---|
| [[ROW_NUMBER()]] | 1, 2, 3 | 무조건 고유 번호 (동점 사이 순서는 임의) |
| [[RANK()]] | 1, 1, 3 | 같은 순위, 다음 순위를 **건너뜀** |
| [[DENSE_RANK()]] | 1, 1, 2 | 같은 순위, 건너뛰지 않음 |

### 그룹별 top-N 패턴
윈도우 함수는 논리적으로 **SELECT 단계**에서 계산됩니다(WHERE, GROUP BY, HAVING이 끝난 뒤). 그래서 [[WHERE]]에 직접 쓸 수 없습니다. 항상 두 단계로 씁니다.

~~~sql
WITH ranked AS (
  SELECT ..., row_number() OVER (PARTITION BY 그룹 ORDER BY 값 DESC) AS rn
  FROM ...
)
SELECT * FROM ranked WHERE rn <= 3;
~~~

> 함정: ROW_NUMBER에서 동점이 있으면 누가 1번이 될지 실행마다 달라질 수 있습니다. ORDER BY에 **타이브레이커**(예: id)를 추가해 결과를 결정적으로 만드세요.

> 면접 단골: "부서별 연봉 상위 3명", "RANK와 DENSE_RANK의 차이", "두 번째로 높은 연봉".
`,
      follow: {
        steps: [
          { say: '윈도우 함수는 행을 접지 않습니다. 직원 22명이 그대로 나오고, 각 행 옆에 부서 평균이 붙습니다. GROUP BY였다면 몇 행이 나왔을지 예측해 보세요.', sql: `SELECT name, dept, salary,
       round(avg(salary) OVER (PARTITION BY dept)) AS dept_avg
FROM employees
ORDER BY dept, salary DESC;` },
          { say: '세 순위 함수를 나란히 놓고 비교합니다. Engineering과 Data 부서의 동점 행에서 세 컬럼이 어떻게 달라지는지 보세요.', sql: `SELECT dept, name, salary,
       row_number() OVER (PARTITION BY dept ORDER BY salary DESC, emp_id) AS row_num,
       rank()       OVER (PARTITION BY dept ORDER BY salary DESC) AS rnk,
       dense_rank() OVER (PARTITION BY dept ORDER BY salary DESC) AS dense_rnk
FROM employees
ORDER BY dept, salary DESC, emp_id;` },
          { say: '일부러 틀려 봅니다. "부서별 상위 2명"을 WHERE에서 바로 거르려는 시도입니다. 왜 실패할지 예측하세요.', sql: `SELECT dept, name, salary
FROM employees
WHERE rank() OVER (PARTITION BY dept ORDER BY salary DESC) <= 2;`, expectError: true, note: '오류 문구 "window functions are not allowed in WHERE"를 기억하세요. WHERE는 윈도우 함수보다 먼저 실행됩니다.' },
          { say: 'CTE로 순위를 먼저 계산하고, 바깥 쿼리에서 거릅니다. 이것이 그룹별 top-N의 표준 형태입니다.', sql: `WITH ranked AS (
  SELECT dept, name, salary,
         rank() OVER (PARTITION BY dept ORDER BY salary DESC) AS rnk
  FROM employees
)
SELECT dept, name, salary, rnk
FROM ranked
WHERE rnk <= 2
ORDER BY dept, rnk, name;` },
        ],
      },
      problems: [
        {
          id: 'a01-p1',
          prompt: '모든 직원의 **부서 내 연봉 순위**(rnk)를 구하세요. 동점은 같은 순위이고 다음 순위는 건너뜁니다(RANK). 부서 오름차순, 순위 오름차순, 이름 오름차순.',
          columns: 'dept, name, salary, rnk',
          ordered: true,
          hints: ['rank() OVER (PARTITION BY … ORDER BY …)', '부서별이므로 PARTITION BY dept, 연봉이 높은 사람이 1등이므로 ORDER BY salary DESC.', 'ORDER BY dept, rnk, name'],
          solution: `SELECT dept, name, salary,
       rank() OVER (PARTITION BY dept ORDER BY salary DESC) AS rnk
FROM employees
ORDER BY dept, rnk, name;`,
          explain: '윈도우의 ORDER BY(순위 기준)와 쿼리 맨 끝의 ORDER BY(출력 순서)는 서로 다른 것입니다. 둘 다 써야 합니다.',
        },
        {
          id: 'a01-p2',
          prompt: '**완료 주문** 기준으로 카테고리별 **매출 상위 2개 상품**을 구하세요. 매출 = quantity × unit_price × (1 − discount_pct)의 합, 소수 둘째 자리 반올림. rn은 카테고리 안에서의 매출 순번(1, 2). 카테고리 이름순, rn순.',
          columns: 'category, product, revenue, rn',
          ordered: true,
          hints: ['1단계 CTE: 상품별 매출 (order_items + orders + products + categories 조인, GROUP BY).', '2단계 CTE: row_number() OVER (PARTITION BY category ORDER BY revenue DESC) AS rn', '바깥 쿼리: WHERE rn <= 2 ORDER BY category, rn'],
          solution: `WITH product_rev AS (
  SELECT c.name AS category, p.name AS product,
         round(sum(i.quantity * i.unit_price * (1 - i.discount_pct)), 2) AS revenue
  FROM order_items i
  JOIN orders o     ON o.order_id = i.order_id
  JOIN products p   ON p.product_id = i.product_id
  JOIN categories c ON c.category_id = p.category_id
  WHERE o.status = 'completed'
  GROUP BY c.name, p.name
),
ranked AS (
  SELECT *, row_number() OVER (PARTITION BY category ORDER BY revenue DESC, product) AS rn
  FROM product_rev
)
SELECT category, product, revenue, rn
FROM ranked
WHERE rn <= 2
ORDER BY category, rn;`,
          explain: '"집계 → 순위 → 필터"의 3단계입니다. 상품이 하나뿐인 카테고리는 한 행만 나옵니다. top-N은 "최대 N개"이지 "정확히 N개"가 아닙니다.',
        },
        {
          id: 'a01-p3',
          prompt: '각 부서에서 **두 번째로 높은 연봉 금액**을 받는 직원을 **모두** 구하세요(같은 금액이면 모두 포함). 부서순, 이름순.',
          columns: 'dept, name, salary',
          ordered: true,
          hints: ['"두 번째로 높은 금액"은 사람 수가 아니라 금액의 순서입니다. 1등이 두 명이어도 그 다음 금액이 2등이어야 합니다.', 'dense_rank()는 순위를 건너뛰지 않습니다.', 'WHERE dense_rnk = 2'],
          solution: `WITH ranked AS (
  SELECT dept, name, salary,
         dense_rank() OVER (PARTITION BY dept ORDER BY salary DESC) AS dense_rnk
  FROM employees
)
SELECT dept, name, salary
FROM ranked
WHERE dense_rnk = 2
ORDER BY dept, name;`,
          explain: '"N번째로 높은 값" 문제는 DENSE_RANK입니다. ROW_NUMBER를 쓰면 동점자 중 한 명만 남고, RANK를 쓰면 1등이 두 명일 때 2등이 사라집니다. 직원이 한 명뿐인 부서는 결과에 없습니다.',
          wrong: [`WITH ranked AS (SELECT dept, name, salary, row_number() OVER (PARTITION BY dept ORDER BY salary DESC, emp_id) AS rn FROM employees) SELECT dept, name, salary FROM ranked WHERE rn = 2 ORDER BY dept, name`],
        },
      ],
      paper: {
        task: `점수 내림차순으로 세 가지 순위를 손으로 채우세요. ROW_NUMBER의 동점은 이름순으로 번호를 매깁니다.

| name | score | ROW_NUMBER | RANK | DENSE_RANK |
|---|---|---|---|---|
| A | 90 | | | |
| B | 85 | | | |
| C | 85 | | | |
| D | 80 | | | |
| E | 80 | | | |
| F | 80 | | | |
| G | 70 | | | |

그다음 종이를 덮고 "그룹별 상위 3개" 쿼리의 뼈대(CTE + row_number + WHERE rn <= 3)를 외워서 쓰세요.
마지막으로 한 문장: 왜 윈도우 함수는 WHERE에서 쓸 수 없는가?`,
        verify: `WITH t(name, score) AS (VALUES ('A',90),('B',85),('C',85),('D',80),('E',80),('F',80),('G',70))
SELECT name, score,
       row_number() OVER (ORDER BY score DESC, name) AS row_number,
       rank()       OVER (ORDER BY score DESC) AS rank,
       dense_rank() OVER (ORDER BY score DESC) AS dense_rank
FROM t
ORDER BY score DESC, name;`,
      },
      speak: {
        q: 'What is a window function, and what is the difference between ROW_NUMBER, RANK and DENSE_RANK?',
        vocab: [['window function', '윈도우 함수'], ['collapse rows', '행을 접다(합치다)'], ['tie', '동점'], ['skip', '건너뛰다'], ['partition', '파티션, 묶음으로 나누다'], ['outer query', '바깥 쿼리']],
        frames: ['A window function … , but it does not …', '… gives tied rows the same number and then …', 'To get the top N rows per group, I …'],
        model: 'A window function calculates a value across a set of related rows, but it does not collapse them like GROUP BY does. Every row stays in the result. ROW_NUMBER gives each row a unique number, even when there are ties. RANK gives tied rows the same number and then skips the next numbers. DENSE_RANK also gives ties the same number, but it does not skip. To get the top three rows per group, I compute the rank in a CTE and filter on it in the outer query.',
        ko: '윈도우 함수는 관련된 행들의 집합에 걸쳐 값을 계산하지만, GROUP BY처럼 행을 접지는 않습니다. 모든 행이 결과에 그대로 남습니다. ROW_NUMBER는 동점이 있어도 각 행에 고유한 번호를 줍니다. RANK는 동점 행에 같은 번호를 주고 그다음 번호들을 건너뜁니다. DENSE_RANK도 동점에 같은 번호를 주지만 건너뛰지 않습니다. 그룹별 상위 3개 행을 얻으려면 CTE에서 순위를 계산하고 바깥 쿼리에서 그 순위로 거릅니다.',
      },
    },

    {
      id: 'a02-lag-lead',
      title: '윈도우 함수 2 — LAG / LEAD와 전월 대비',
      en: 'LAG, LEAD and period-over-period growth',
      minutes: 30,
      cmu: 'L02 Modern SQL',
      read: `
### 이전 행을 같은 줄로 끌어온다
"지난달 대비 얼마나 늘었나?"를 구하려면 이번 달 값과 지난달 값이 **같은 행**에 있어야 합니다. 예전에는 self-join으로 했지만 지금은 한 줄입니다.

| 함수 | 가져오는 값 |
|---|---|
| [[LAG(x)]] | 윈도우 순서상 **이전** 행의 x |
| [[LEAD(x)]] | **다음** 행의 x |
| [[LAG(x, 2)]] | 두 행 전 |
| [[LAG(x, 1, 0)]] | 이전 행이 없으면 NULL 대신 0 |
| [[FIRST_VALUE(x)]] | 윈도우의 첫 행의 x (기준 시점 대비 지수 계산) |

### 성장률 공식
~~~sql
round(100.0 * (cur - prev) / prev, 1)     -- (이번 − 이전) ÷ 이전 × 100
~~~
- 첫 행은 이전 값이 없으므로 **NULL**입니다. 이것이 정답입니다. 0으로 채우면 "성장률 무한대" 또는 엉뚱한 차이가 됩니다.
- 이전 값이 0일 수 있으면 [[NULLIF(prev, 0)]]으로 나눕니다.

### 같은 윈도우를 여러 번 쓸 때
~~~sql
SELECT lag(revenue) OVER w, lead(revenue) OVER w
FROM monthly
WINDOW w AS (ORDER BY month);
~~~

### 그룹마다 따로: PARTITION BY
"고객별로 직전 주문과의 간격"처럼 그룹 안에서만 비교하려면 [[PARTITION BY customer_id]]가 반드시 필요합니다. 빠뜨리면 **다른 고객의 주문**과 비교하게 됩니다.

> 함정: LAG는 "이전 **달**"이 아니라 "이전 **행**"을 봅니다. 데이터가 없는 달이 있으면 두 달 전과 비교하게 됩니다. 빈 기간을 채우는 방법은 날짜 레슨(generate_series)에서 다룹니다.
`,
      follow: {
        steps: [
          { say: '먼저 월별 한 행으로 집계하고, LAG로 전월 매출을 옆에 붙입니다. 실행 전에 예측: 첫 달의 prev_revenue에는 무엇이 들어갈까요?', sql: `WITH monthly AS (
  SELECT date_trunc('month', o.order_ts)::date AS month,
         round(sum(i.quantity * i.unit_price * (1 - i.discount_pct)), 2) AS revenue
  FROM orders o
  JOIN order_items i ON i.order_id = o.order_id
  WHERE o.status = 'completed' AND o.order_ts >= '2025-01-01'
  GROUP BY 1
)
SELECT month, revenue,
       lag(revenue) OVER (ORDER BY month) AS prev_revenue
FROM monthly
ORDER BY month;`, note: '첫 달은 이전 행이 없으므로 NULL입니다.' },
          { say: '전월 대비 성장률(MoM)을 계산합니다. 같은 윈도우를 두 번 쓰므로 WINDOW 절로 이름을 붙였습니다.', sql: `WITH monthly AS (
  SELECT date_trunc('month', o.order_ts)::date AS month,
         round(sum(i.quantity * i.unit_price * (1 - i.discount_pct)), 2) AS revenue
  FROM orders o
  JOIN order_items i ON i.order_id = o.order_id
  WHERE o.status = 'completed' AND o.order_ts >= '2025-01-01'
  GROUP BY 1
)
SELECT month, revenue,
       round(100.0 * (revenue - lag(revenue) OVER w) / lag(revenue) OVER w, 1) AS mom_growth_pct
FROM monthly
WINDOW w AS (ORDER BY month)
ORDER BY month;` },
          { say: 'LEAD + PARTITION BY: 고객 2번의 각 주문에서 다음 주문까지 며칠 걸렸는지 봅니다. date − date는 정수(일수)입니다.', sql: `SELECT order_id, order_ts::date AS order_date,
       lead(order_ts::date) OVER w AS next_order_date,
       lead(order_ts::date) OVER w - order_ts::date AS days_to_next
FROM orders
WHERE customer_id = 2
WINDOW w AS (PARTITION BY customer_id ORDER BY order_ts)
ORDER BY order_ts
LIMIT 10;` },
          { say: 'FIRST_VALUE로 "1월 = 100" 기준의 지수를 만듭니다. 기준 시점 대비 몇 배가 되었는지 볼 때 씁니다.', sql: `WITH monthly AS (
  SELECT date_trunc('month', o.order_ts)::date AS month,
         round(sum(i.quantity * i.unit_price * (1 - i.discount_pct)), 2) AS revenue
  FROM orders o
  JOIN order_items i ON i.order_id = o.order_id
  WHERE o.status = 'completed' AND o.order_ts >= '2025-01-01'
  GROUP BY 1
)
SELECT month, revenue,
       round(100.0 * revenue / first_value(revenue) OVER (ORDER BY month), 1) AS index_vs_jan
FROM monthly
ORDER BY month;` },
        ],
      },
      problems: [
        {
          id: 'a02-p1',
          prompt: '**2024년 완료 주문**의 월별 주문 수(orders)와 전월 대비 증감(diff = 이번 달 − 지난달)을 구하세요. month는 그 달의 1일인 **date** 타입(date_trunc 결과를 ::date로 변환). 첫 달의 diff는 NULL이어야 합니다. 월순.',
          columns: 'month, orders, diff',
          ordered: true,
          hints: ["1단계 CTE: date_trunc('month', order_ts)::date 로 묶어 count(*).", 'orders - lag(orders) OVER (ORDER BY month)', '첫 달은 비교 대상이 없으니 NULL 그대로 둡니다. lag의 기본값을 0으로 주지 마세요.'],
          solution: `WITH monthly AS (
  SELECT date_trunc('month', order_ts)::date AS month, count(*) AS orders
  FROM orders
  WHERE status = 'completed'
    AND order_ts >= '2024-01-01' AND order_ts < '2025-01-01'
  GROUP BY 1
)
SELECT month, orders,
       orders - lag(orders) OVER (ORDER BY month) AS diff
FROM monthly
ORDER BY month;`,
          explain: '"집계 먼저, LAG는 그다음"입니다. 첫 달의 증감을 0이나 주문 수 전체로 채우면 보고서를 읽는 사람이 실제 변화로 오해합니다.',
          wrong: [`WITH monthly AS (SELECT date_trunc('month', order_ts)::date AS month, count(*) AS orders FROM orders WHERE status = 'completed' AND order_ts >= '2024-01-01' AND order_ts < '2025-01-01' GROUP BY 1) SELECT month, orders, orders - lag(orders, 1, 0) OVER (ORDER BY month) AS diff FROM monthly ORDER BY month`],
        },
        {
          id: 'a02-p2',
          prompt: '**2024~2025년 완료 주문**의 분기별 매출(revenue, 소수 둘째 자리)과 전 분기 대비 성장률(qoq_pct, %, 소수 첫째 자리)을 구하세요. quarter는 2024-Q1 형식의 문자열. 첫 분기의 qoq_pct는 NULL. 분기순.',
          columns: 'quarter, revenue, qoq_pct',
          ordered: true,
          hints: ['to_char(o.order_ts, \'YYYY"-Q"Q\') 가 2024-Q1 형식을 만듭니다.', '매출은 order_items와 조인해 quantity * unit_price * (1 - discount_pct)의 합.', 'round(100.0 * (revenue - lag(revenue) OVER w) / lag(revenue) OVER w, 1)'],
          solution: `WITH quarterly AS (
  SELECT to_char(o.order_ts, 'YYYY"-Q"Q') AS quarter,
         round(sum(i.quantity * i.unit_price * (1 - i.discount_pct)), 2) AS revenue
  FROM orders o
  JOIN order_items i ON i.order_id = o.order_id
  WHERE o.status = 'completed' AND o.order_ts >= '2024-01-01'
  GROUP BY 1
)
SELECT quarter, revenue,
       round(100.0 * (revenue - lag(revenue) OVER w) / lag(revenue) OVER w, 1) AS qoq_pct
FROM quarterly
WINDOW w AS (ORDER BY quarter)
ORDER BY quarter;`,
          explain: '기간 라벨을 문자열로 만들 때는 정렬해도 시간순이 되는 형식(YYYY-Qn, YYYY-MM)을 고르세요. "Q1 2024" 같은 형식은 문자열 정렬이 시간순과 달라집니다.',
        },
        {
          id: 'a02-p3',
          prompt: '고객 1~5번 각각에 대해 **연속한 두 주문 사이의 평균 간격**(일, 소수 첫째 자리)을 구하세요. 간격은 주문 날짜(order_ts::date)의 차이입니다. 고객 번호순.',
          columns: 'customer_id, avg_gap_days',
          ordered: true,
          hints: ['order_ts::date - lag(order_ts::date) OVER (…) 가 직전 주문과의 간격(일)입니다.', '고객별로 따로 비교해야 합니다: PARTITION BY customer_id ORDER BY order_ts', 'CTE에서 간격을 구한 뒤 바깥에서 GROUP BY customer_id, round(avg(gap_days), 1). avg는 NULL(첫 주문)을 건너뜁니다.'],
          solution: `WITH gaps AS (
  SELECT customer_id,
         order_ts::date - lag(order_ts::date) OVER (PARTITION BY customer_id ORDER BY order_ts) AS gap_days
  FROM orders
  WHERE customer_id BETWEEN 1 AND 5
)
SELECT customer_id, round(avg(gap_days), 1) AS avg_gap_days
FROM gaps
GROUP BY customer_id
ORDER BY customer_id;`,
          explain: '윈도우 함수의 결과를 다시 집계하려면 CTE로 한 단계 나눠야 합니다. PARTITION BY를 빠뜨리면 다른 고객의 주문과 간격을 재게 됩니다.',
          wrong: [`WITH gaps AS (SELECT customer_id, order_ts::date - lag(order_ts::date) OVER (ORDER BY order_ts) AS gap_days FROM orders WHERE customer_id BETWEEN 1 AND 5) SELECT customer_id, round(avg(gap_days), 1) AS avg_gap_days FROM gaps GROUP BY customer_id ORDER BY customer_id`],
        },
      ],
      paper: {
        task: `아래 표의 빈칸을 손으로 채우세요.

| month | revenue | LAG(revenue) | diff | growth % | LEAD(revenue) |
|---|---|---|---|---|---|
| Jan | 100 | | | | |
| Feb | 120 | | | | |
| Mar | 90 | | | | |
| Apr | 90 | | | | |
| May | 135 | | | | |

1. 첫 행의 LAG와 마지막 행의 LEAD에는 무엇이 들어가나요?
2. 만약 Mar 행이 통째로 없다면 Apr의 LAG는 무엇이 되나요? 그 숫자를 "전월 대비"라고 불러도 될까요?
3. 종이를 덮고 MoM 성장률 식을 외워서 쓰세요.`,
        verify: `WITH t(n, month, revenue) AS (VALUES (1,'Jan',100),(2,'Feb',120),(3,'Mar',90),(4,'Apr',90),(5,'May',135))
SELECT month, revenue,
       lag(revenue) OVER w AS lag,
       revenue - lag(revenue) OVER w AS diff,
       round(100.0 * (revenue - lag(revenue) OVER w) / lag(revenue) OVER w, 1) AS growth_pct,
       lead(revenue) OVER w AS lead
FROM t
WINDOW w AS (ORDER BY n)
ORDER BY n;`,
      },
      speak: {
        q: 'How do you calculate month-over-month growth in SQL?',
        vocab: [['month-over-month (MoM)', '전월 대비'], ['previous row', '이전 행'], ['growth rate', '성장률'], ['aggregate to one row per month', '월별 한 행으로 집계하다'], ['divide by', '~로 나누다'], ['missing month', '빠진 달']],
        frames: ['First, I aggregate … to one row per …', 'Then I use LAG to get …', 'I also check that … , because …'],
        model: 'First, I aggregate the data to one row per month. Then I use the LAG window function to get the previous month on the same row. Growth is the current value minus the previous value, divided by the previous value. The first month has no previous row, so the result is NULL, and I keep it as NULL. I also check that no month is missing, because LAG looks at the previous row, not the previous calendar month.',
        ko: '먼저 데이터를 월별 한 행으로 집계합니다. 그다음 LAG 윈도우 함수로 전월 값을 같은 행에 가져옵니다. 성장률은 현재 값에서 이전 값을 뺀 것을 이전 값으로 나눈 것입니다. 첫 달은 이전 행이 없으므로 결과가 NULL이고, 저는 그대로 NULL로 둡니다. 또한 빠진 달이 없는지 확인합니다. LAG는 이전 달력 월이 아니라 이전 행을 보기 때문입니다.',
      },
    },

    {
      id: 'a03-window-frames',
      title: '윈도우 함수 3 — 프레임: 누적 합과 이동 평균',
      en: 'Window frames: running totals and moving averages',
      minutes: 35,
      cmu: 'L02 Modern SQL · L11 Sorting & Aggregation',
      read: `
### 프레임 = "현재 행 기준으로 어디부터 어디까지"
파티션 안에서도 집계에 쓰이는 행의 범위를 더 좁힐 수 있습니다. 이 범위가 **프레임(frame)** 입니다.

~~~sql
sum(x) OVER (ORDER BY day
             ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW)   -- 누적 합
avg(x) OVER (ORDER BY day
             ROWS BETWEEN 6 PRECEDING AND CURRENT ROW)           -- 7행 이동 평균
~~~

| 경계 | 의미 |
|---|---|
| UNBOUNDED PRECEDING | 파티션의 첫 행 |
| n PRECEDING / n FOLLOWING | n행 앞 / n행 뒤 |
| CURRENT ROW | 현재 행 |
| UNBOUNDED FOLLOWING | 파티션의 마지막 행 |

### 기본 프레임 함정 (면접에서 차이를 만드는 지식)
프레임을 생략하면:
- ORDER BY가 **없으면** → 파티션 전체
- ORDER BY가 **있으면** → [[RANGE BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW]]

문제는 **RANGE**입니다. ROWS는 물리적인 행을 세지만, RANGE는 **ORDER BY 값이 같은 행(peer)을 한 덩어리**로 취급합니다. 같은 날짜가 두 행이면 두 행 모두 "둘을 합친 누적 합"을 갖게 됩니다.

| | ROWS | RANGE (기본값) |
|---|---|---|
| 기준 | 행의 개수 | ORDER BY 값 |
| 동점 행 | 한 행씩 따로 누적 | 동점 전체가 같은 값 |

> 습관: 누적 합·이동 평균에는 **항상 ROWS 프레임을 명시**한다.

### 같은 함정의 다른 얼굴: LAST_VALUE
기본 프레임은 현재 행에서 끝나므로 [[last_value(x)]]는 "마지막 행"이 아니라 **현재 행**(또는 그 동점)을 돌려줍니다. [[ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING]]을 명시해야 합니다.

### 이동 평균의 앞부분
7행 이동 평균의 처음 6행은 행이 모자란 채로 계산됩니다. 창에 든 행 수를 [[count(*) OVER (같은 프레임)]]로 함께 보여주면 안전합니다.
`,
      follow: {
        steps: [
          { say: '2025년 월별 매출의 누적 합(YTD)입니다. 프레임을 명시적으로 씁니다.', sql: `WITH monthly AS (
  SELECT date_trunc('month', o.order_ts)::date AS month,
         round(sum(i.quantity * i.unit_price * (1 - i.discount_pct)), 2) AS revenue
  FROM orders o
  JOIN order_items i ON i.order_id = o.order_id
  WHERE o.status = 'completed' AND o.order_ts >= '2025-01-01'
  GROUP BY 1
)
SELECT month, revenue,
       sum(revenue) OVER (ORDER BY month
                          ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS ytd_revenue
FROM monthly
ORDER BY month;` },
          { say: '기본 프레임(RANGE) 함정을 작은 표로 확인합니다. day = 2가 두 행입니다. 실행 전에 예측: default_frame 컬럼에서 day = 2인 두 행의 값은 각각 얼마일까요?', sql: `WITH t(day, amount) AS (VALUES (1,10),(2,20),(2,30),(3,40))
SELECT day, amount,
       sum(amount) OVER (ORDER BY day) AS default_frame,
       sum(amount) OVER (ORDER BY day, amount
                         ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS rows_frame
FROM t
ORDER BY day, amount;`, note: '기본 프레임에서는 day = 2인 두 행이 모두 60입니다. RANGE는 동점 행을 한 덩어리로 보기 때문입니다.' },
          { say: '일별 주문 수의 7일 이동 평균입니다. rows_in_window로 창에 실제로 몇 행이 들어갔는지 함께 봅니다. 처음 6일을 확인하세요.', sql: `WITH daily AS (
  SELECT order_ts::date AS day, count(*) AS orders
  FROM orders
  WHERE order_ts >= '2025-10-01' AND order_ts < '2025-11-01'
  GROUP BY 1
)
SELECT day, orders,
       round(avg(orders) OVER w, 1) AS ma7,
       count(*) OVER w AS rows_in_window
FROM daily
WINDOW w AS (ORDER BY day ROWS BETWEEN 6 PRECEDING AND CURRENT ROW)
ORDER BY day;` },
          { say: 'LAST_VALUE 함정. Data 부서에서 "연봉이 가장 낮은 사람"을 모든 행에 붙이려 합니다. 두 컬럼 중 어느 쪽이 맞을지 예측하세요.', sql: `SELECT name, salary,
       last_value(name) OVER (ORDER BY salary DESC) AS default_frame,
       last_value(name) OVER (ORDER BY salary DESC
                              ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING) AS full_frame
FROM employees
WHERE dept = 'Data'
ORDER BY salary DESC;`, note: '기본 프레임은 현재 행(과 그 동점)에서 끝나므로 default_frame은 사실상 자기 자신을 돌려줍니다.' },
        ],
      },
      problems: [
        {
          id: 'a03-p1',
          prompt: '**2025년 완료 주문**의 월별 매출(revenue)과 연초부터의 누적 매출(ytd_revenue)을 구하세요. 둘 다 소수 둘째 자리. month는 그 달 1일의 date. 월순.',
          columns: 'month, revenue, ytd_revenue',
          ordered: true,
          hints: ['1단계 CTE에서 월별 매출을 구합니다.', 'sum(revenue) OVER (ORDER BY month ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW)'],
          solution: `WITH monthly AS (
  SELECT date_trunc('month', o.order_ts)::date AS month,
         round(sum(i.quantity * i.unit_price * (1 - i.discount_pct)), 2) AS revenue
  FROM orders o
  JOIN order_items i ON i.order_id = o.order_id
  WHERE o.status = 'completed'
    AND o.order_ts >= '2025-01-01' AND o.order_ts < '2026-01-01'
  GROUP BY 1
)
SELECT month, revenue,
       sum(revenue) OVER (ORDER BY month
                          ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS ytd_revenue
FROM monthly
ORDER BY month;`,
          explain: '월이 고유하므로 여기서는 기본 프레임으로도 같은 결과가 나옵니다. 그래도 ROWS를 명시하는 습관이 동점이 있는 데이터에서 당신을 구해 줍니다.',
        },
        {
          id: 'a03-p2',
          prompt: '**2025년 10월**의 일별 주문 수(모든 상태)와 **3일 이동 평균**(ma3: 그날 포함 최근 3행의 평균, 소수 둘째 자리)을 구하세요. 날짜순.',
          columns: 'day, orders, ma3',
          ordered: true,
          hints: ['1단계 CTE: order_ts::date로 묶어 count(*).', '"그날 포함 3행"은 앞의 2행 + 현재 행입니다.', 'avg(orders) OVER (ORDER BY day ROWS BETWEEN 2 PRECEDING AND CURRENT ROW)'],
          solution: `WITH daily AS (
  SELECT order_ts::date AS day, count(*) AS orders
  FROM orders
  WHERE order_ts >= '2025-10-01' AND order_ts < '2025-11-01'
  GROUP BY 1
)
SELECT day, orders,
       round(avg(orders) OVER (ORDER BY day
                               ROWS BETWEEN 2 PRECEDING AND CURRENT ROW), 2) AS ma3
FROM daily
ORDER BY day;`,
          explain: 'N일 이동 평균의 프레임은 "N − 1 PRECEDING"입니다. 가장 흔한 실수가 N PRECEDING으로 써서 N + 1행을 평균 내는 것입니다.',
          wrong: [`WITH daily AS (SELECT order_ts::date AS day, count(*) AS orders FROM orders WHERE order_ts >= '2025-10-01' AND order_ts < '2025-11-01' GROUP BY 1) SELECT day, orders, round(avg(orders) OVER (ORDER BY day ROWS BETWEEN 3 PRECEDING AND CURRENT ROW), 2) AS ma3 FROM daily ORDER BY day`],
        },
        {
          id: 'a03-p3',
          prompt: '부서 안에서 연봉이 높은 순(동점은 emp_id순)으로 **한 사람씩 누적한 연봉 합**(running_salary)과, 그 누적 합이 부서 총 연봉에서 차지하는 비율(cum_pct, %, 소수 첫째 자리)을 구하세요. 부서순, 연봉 내림차순, emp_id순.',
          columns: 'dept, name, salary, running_salary, cum_pct',
          ordered: true,
          hints: ['누적: sum(salary) OVER (PARTITION BY dept ORDER BY salary DESC, emp_id ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW)', '부서 총액: sum(salary) OVER (PARTITION BY dept) — ORDER BY가 없으면 프레임은 파티션 전체입니다.', '동점이 있으므로 기본 프레임(RANGE)에 맡기면 동점자들이 같은 누적 값을 갖게 됩니다.'],
          solution: `SELECT dept, name, salary,
       sum(salary) OVER w AS running_salary,
       round(100.0 * sum(salary) OVER w / sum(salary) OVER (PARTITION BY dept), 1) AS cum_pct
FROM employees
WINDOW w AS (PARTITION BY dept ORDER BY salary DESC, emp_id
             ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW)
ORDER BY dept, salary DESC, emp_id;`,
          explain: '한 쿼리에서 프레임이 다른 두 윈도우를 함께 쓸 수 있습니다: 누적용(ROWS … CURRENT ROW)과 전체용(ORDER BY 없음). 각 부서의 마지막 행은 cum_pct가 100이어야 합니다 — 스스로 검산하는 습관입니다.',
          wrong: [`SELECT dept, name, salary, sum(salary) OVER (PARTITION BY dept ORDER BY salary DESC) AS running_salary, round(100.0 * sum(salary) OVER (PARTITION BY dept ORDER BY salary DESC) / sum(salary) OVER (PARTITION BY dept), 1) AS cum_pct FROM employees ORDER BY dept, salary DESC, emp_id`],
        },
      ],
      paper: {
        task: `아래 5행에 대해 세 컬럼을 손으로 계산하세요. 행 순서는 표에 적힌 그대로입니다(day, amount순).

| day | amount | (a) 누적 합 — ROWS | (b) 누적 합 — 기본 프레임(RANGE) | (c) 3행 이동 평균 |
|---|---|---|---|---|
| 1 | 10 | | | |
| 2 | 20 | | | |
| 2 | 30 | | | |
| 3 | 40 | | | |
| 4 | 50 | | | |

1. (a)와 (b)가 달라지는 행은 어디이고, 왜 그런가요?
2. (c)의 첫 두 행은 몇 개의 행으로 평균을 냈나요?
3. 종이를 덮고 누적 합과 7일 이동 평균의 프레임 절을 각각 외워서 쓰세요.`,
        verify: `WITH t(day, amount) AS (VALUES (1,10),(2,20),(2,30),(3,40),(4,50))
SELECT day, amount,
       sum(amount) OVER (ORDER BY day, amount ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS running_rows,
       sum(amount) OVER (ORDER BY day) AS running_range_default,
       round(avg(amount) OVER (ORDER BY day, amount ROWS BETWEEN 2 PRECEDING AND CURRENT ROW), 1) AS ma3
FROM t
ORDER BY day, amount;`,
      },
      speak: {
        q: 'How do you calculate a running total and a seven-day moving average? What is the difference between ROWS and RANGE?',
        vocab: [['running total', '누적 합'], ['moving average', '이동 평균'], ['frame', '프레임 (집계 범위)'], ['preceding / following', '앞의 / 뒤의'], ['peer rows', '동점 행 (ORDER BY 값이 같은 행)'], ['explicitly', '명시적으로']],
        frames: ['For a running total, I use … with a frame from … to …', 'ROWS counts … , while RANGE works on …', 'That is why I always write … explicitly.'],
        model: 'For a running total, I use SUM as a window function, ordered by date. The frame goes from the first row to the current row. For a seven-day moving average, I use AVG with a frame of six preceding rows and the current row. ROWS counts physical rows. RANGE works on values, so rows with the same ORDER BY value are treated as one group. The default frame is RANGE, so ties can give a surprising running total. That is why I always write the frame explicitly.',
        ko: '누적 합은 날짜순으로 정렬한 윈도우 함수 SUM을 씁니다. 프레임은 첫 행부터 현재 행까지입니다. 7일 이동 평균은 앞의 6행과 현재 행을 프레임으로 하는 AVG를 씁니다. ROWS는 물리적인 행을 셉니다. RANGE는 값을 기준으로 동작하므로 ORDER BY 값이 같은 행들을 한 그룹으로 취급합니다. 기본 프레임이 RANGE라서 동점이 있으면 누적 합이 예상과 다르게 나올 수 있습니다. 그래서 저는 항상 프레임을 명시적으로 씁니다.',
      },
    },

    {
      id: 'a04-dates-series',
      title: '날짜 다루기와 빈 날짜 채우기',
      en: 'Dates, intervals and filling gaps with generate_series',
      minutes: 30,
      cmu: 'L02 Modern SQL',
      read: `
### 시간 버킷 만들기
| 도구 | 예 | 결과 |
|---|---|---|
| [[date_trunc('month', ts)]] | 2025-08-17 14:30 | 2025-08-01 00:00:00 (그 달의 시작) |
| [[ts::date]] | 2025-08-17 14:30 | 2025-08-17 |
| [[extract(dow FROM ts)]] | | 0(일) ~ 6(토) |
| [[to_char(ts, 'YYYY-MM')]] | | 문자열 라벨 |

집계의 키로는 [[date_trunc]]를 쓰세요. 결과가 날짜 타입이라 정렬과 날짜 연산이 그대로 됩니다. [[to_char]]는 마지막에 표시용으로만 씁니다.

### 날짜 연산
- [[date - date]] → 정수(일수)
- [[ts + interval '7 days']], [[date + 1]]
- 월말: [[date_trunc('month', d) + interval '1 month' - interval '1 day']]
- 기간 필터는 반열림 구간: [[ts >= '2025-03-01' AND ts < '2025-04-01']]

> 함정: WHERE 절에서 [[date_trunc('month', order_ts) = '2025-03-01']]처럼 컬럼에 함수를 씌우면 그 컬럼의 인덱스를 쓸 수 없습니다. 범위 조건으로 쓰는 습관이 성능까지 챙깁니다(DBA 트랙에서 다시 봅니다).

### 없는 날짜는 GROUP BY에 나오지 않는다
주문이 0건인 날은 [[orders]]에 행이 없으므로 일별 집계에서 **통째로 사라집니다**. 차트가 끊기고, 평균이 부풀고, LAG가 엉뚱한 날과 비교합니다.

해결: **달력(calendar spine)을 먼저 만들고 거기에 LEFT JOIN** 합니다.

~~~sql
SELECT d::date AS day, count(o.order_id) AS orders
FROM generate_series(date '2024-03-01', date '2024-03-31', interval '1 day') AS d
LEFT JOIN orders o
  ON o.order_ts >= d AND o.order_ts < d + interval '1 day'
 AND o.channel = 'store'          -- 오른쪽 테이블 조건은 ON에!
GROUP BY 1;
~~~

기초 트랙의 LEFT JOIN 규칙 두 가지가 그대로 적용됩니다: [[count(*)]]가 아니라 [[count(o.order_id)]], 그리고 오른쪽 조건은 WHERE가 아니라 ON.
`,
      follow: {
        steps: [
          { say: '날짜 함수들이 같은 시각을 어떻게 바꾸는지 나란히 봅니다.', sql: `SELECT order_ts,
       date_trunc('month', order_ts) AS month_start,
       date_trunc('week', order_ts)::date AS week_start,
       extract(dow FROM order_ts) AS day_of_week,
       to_char(order_ts, 'YYYY-MM') AS ym,
       to_char(order_ts, 'Dy') AS dow_name
FROM orders
ORDER BY order_id
LIMIT 5;` },
          { say: '날짜 연산. 실행 전에 예측: 3월 31일에 한 달을 더하면 며칠이 될까요?', sql: `SELECT date '2025-03-31' + interval '1 month' AS plus_one_month,
       date '2025-12-31' - date '2025-01-01' AS days_between,
       timestamp '2025-03-10 09:00' + interval '36 hours' AS plus_36_hours,
       (date_trunc('month', date '2025-02-14') + interval '1 month' - interval '1 day')::date AS month_end;`, note: '4월에는 31일이 없으므로 4월 30일이 됩니다. 월 단위 연산은 말일에서 조심해야 합니다.' },
          { say: '2024년 3월 store 채널의 일별 주문 수입니다. 3월은 31일인데 결과는 몇 행인지 세어 보세요.', sql: `SELECT order_ts::date AS day, count(*) AS orders
FROM orders
WHERE channel = 'store'
  AND order_ts >= '2024-03-01' AND order_ts < '2024-04-01'
GROUP BY 1
ORDER BY 1;`, note: '주문이 없던 날은 행 자체가 없습니다. 이 결과로 "일 평균 주문 수"를 구하면 실제보다 크게 나옵니다.' },
          { say: 'generate_series로 달력을 만들고 LEFT JOIN 합니다. 이제 31행이 나오고 빈 날은 0입니다.', sql: `SELECT d::date AS day, count(o.order_id) AS orders
FROM generate_series(date '2024-03-01', date '2024-03-31', interval '1 day') AS d
LEFT JOIN orders o
  ON o.order_ts >= d AND o.order_ts < d + interval '1 day'
 AND o.channel = 'store'
GROUP BY 1
ORDER BY 1;` },
        ],
      },
      problems: [
        {
          id: 'a04-p1',
          prompt: '전체 주문을 **요일별**로 세세요. dow는 0(일요일)~6(토요일)의 정수, dow_name은 Sun, Mon 같은 영문 약어(to_char의 Dy). dow순.',
          columns: 'dow, dow_name, orders',
          ordered: true,
          hints: ['extract(dow FROM order_ts)::int', "to_char(order_ts, 'Dy')", 'GROUP BY 1, 2 ORDER BY 1'],
          solution: `SELECT extract(dow FROM order_ts)::int AS dow,
       to_char(order_ts, 'Dy') AS dow_name,
       count(*) AS orders
FROM orders
GROUP BY 1, 2
ORDER BY 1;`,
          explain: '정렬은 숫자(dow)로, 표시는 이름(dow_name)으로 합니다. 이름으로 정렬하면 알파벳순(Fri, Mon, Sat…)이 됩니다.',
        },
        {
          id: 'a04-p2',
          prompt: '**2024년 3월**(31일) 동안 **store 채널** 주문이 한 건도 없었던 날의 수(zero_days)와 주문이 있었던 날의 수(active_days)를 한 행으로 구하세요.',
          columns: 'zero_days, active_days',
          hints: ['generate_series로 31일짜리 달력을 만들고 orders를 LEFT JOIN 합니다.', "channel = 'store' 조건을 WHERE에 쓰면 주문 없는 날이 사라집니다. ON에 두세요.", 'CTE로 일별 주문 수를 만든 뒤 count(*) FILTER (WHERE orders = 0), count(*) FILTER (WHERE orders > 0).'],
          solution: `WITH days AS (
  SELECT d::date AS day, count(o.order_id) AS orders
  FROM generate_series(date '2024-03-01', date '2024-03-31', interval '1 day') AS d
  LEFT JOIN orders o
    ON o.order_ts >= d AND o.order_ts < d + interval '1 day'
   AND o.channel = 'store'
  GROUP BY 1
)
SELECT count(*) FILTER (WHERE orders = 0) AS zero_days,
       count(*) FILTER (WHERE orders > 0) AS active_days
FROM days;`,
          explain: '"없는 것을 센다"는 원본 테이블만으로는 불가능합니다. 있어야 할 전체 목록(달력)을 먼저 만들고 LEFT JOIN 해야 0이 보입니다. 두 수의 합이 31인지 검산하세요.',
          wrong: [`WITH days AS (SELECT d::date AS day, count(o.order_id) AS orders FROM generate_series(date '2024-03-01', date '2024-03-31', interval '1 day') AS d LEFT JOIN orders o ON o.order_ts >= d AND o.order_ts < d + interval '1 day' WHERE o.channel = 'store' GROUP BY 1) SELECT count(*) FILTER (WHERE orders = 0) AS zero_days, count(*) FILTER (WHERE orders > 0) AS active_days FROM days`],
        },
        {
          id: 'a04-p3',
          prompt: '**2024년 3월 store 채널**의 일별 주문 수(orders, 빈 날은 0)와 월초부터의 누적 주문 수(running_orders)를 31행으로 구하세요. 날짜순.',
          columns: 'day, orders, running_orders',
          ordered: true,
          hints: ['앞 문제의 days CTE를 그대로 씁니다.', 'sum(orders) OVER (ORDER BY day ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW)'],
          solution: `WITH days AS (
  SELECT d::date AS day, count(o.order_id) AS orders
  FROM generate_series(date '2024-03-01', date '2024-03-31', interval '1 day') AS d
  LEFT JOIN orders o
    ON o.order_ts >= d AND o.order_ts < d + interval '1 day'
   AND o.channel = 'store'
  GROUP BY 1
)
SELECT day, orders,
       sum(orders) OVER (ORDER BY day
                         ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS running_orders
FROM days
ORDER BY day;`,
          explain: '빈 날을 먼저 채운 뒤에 윈도우 함수를 적용해야 누적 곡선이 끊기지 않고, 이동 평균과 LAG도 달력 기준으로 올바르게 동작합니다.',
        },
      ],
      paper: {
        task: `1. 각 식의 결과를 손으로 적으세요.

| 식 | 내 답 |
|---|---|
| date_trunc('month', timestamp '2025-08-17 14:30') | |
| date '2025-01-31' + interval '1 month' | |
| date '2025-03-01' - date '2025-02-01' | |
| date_trunc('week', date '2025-08-17')::date (주의 시작은 월요일) | |
| extract(quarter FROM date '2025-08-17') | |

2. 종이를 덮고 "빈 날짜 채우기" 패턴을 외워서 쓰세요: generate_series로 달력 만들기 → LEFT JOIN → count(오른쪽_컬럼).
3. 한 문장으로: 오른쪽 테이블 조건을 WHERE에 쓰면 왜 0인 날이 사라지는가?`,
        verify: `SELECT date_trunc('month', timestamp '2025-08-17 14:30') AS trunc_month,
       date '2025-01-31' + interval '1 month' AS jan31_plus_month,
       date '2025-03-01' - date '2025-02-01' AS days_in_feb,
       date_trunc('week', date '2025-08-17')::date AS week_start,
       extract(quarter FROM date '2025-08-17') AS quarter;`,
      },
      speak: {
        q: 'Your daily sales report is missing the days with zero sales. Why does this happen, and how do you fix it?',
        vocab: [['calendar table', '달력 테이블'], ['generate', '생성하다'], ['missing days', '빠진 날짜'], ['empty days', '(주문이) 없는 날'], ['disappear', '사라지다'], ['one row per day', '하루에 한 행']],
        frames: ['GROUP BY only returns … that exist in the data.', 'To fix it, I first build … Then I LEFT JOIN …', 'If I put the filter in WHERE, …'],
        model: 'GROUP BY only returns groups that exist in the data. If a day has no sales, there is no row for that day. To fix it, I first build a calendar with generate_series, one row per day. Then I LEFT JOIN the sales to the calendar and count the sales column, so empty days show zero. Any filter on the sales table must go in the ON clause. If I put it in WHERE, the empty days disappear again.',
        ko: 'GROUP BY는 데이터에 존재하는 그룹만 돌려줍니다. 어떤 날에 판매가 없으면 그날의 행이 없습니다. 고치려면 먼저 generate_series로 하루에 한 행인 달력을 만듭니다. 그다음 판매 데이터를 달력에 LEFT JOIN하고 판매 쪽 컬럼을 세면 빈 날이 0으로 나옵니다. 판매 테이블에 대한 필터는 반드시 ON 절에 두어야 합니다. WHERE에 두면 빈 날이 다시 사라집니다.',
      },
    },

    {
      id: 'a05-cohort-retention',
      title: '코호트 리텐션',
      en: 'Cohort retention analysis',
      minutes: 40,
      cmu: 'L02 Modern SQL',
      read: `
### 코호트와 리텐션
- **코호트(cohort)**: 같은 시기에 같은 "첫 경험"을 한 사용자 묶음. 예: 2025년 1월에 **첫 구매**를 한 사용자.
- **리텐션(retention)**: 그 코호트 중 N개월 뒤에도 **다시 그 행동을 한** 사용자의 비율.

"전체 재구매율" 하나로는 신규 고객이 나아지고 있는지 알 수 없습니다. 코호트로 나누면 시작 시점이 다른 사용자를 **같은 경과 기간**으로 비교할 수 있습니다.

### 쿼리는 항상 3단계
~~~
1. 코호트 배정   사용자별 첫 행동의 월          → (user_id, cohort_month)
2. 활동 기록     사용자별 활동한 월 (중복 제거)   → (user_id, active_month)
3. 조인 + 경과   두 월의 차이 = month_number   → 코호트 × month_number별 사용자 수
~~~

경과 개월 수 계산:
~~~sql
(extract(year  FROM age(active_month, cohort_month)) * 12
 + extract(month FROM age(active_month, cohort_month)))::int AS month_number
~~~

리텐션율 = (month_number = N인 사용자 수) ÷ (코호트 크기 = month_number 0인 사용자 수)

### 분석가가 틀리는 지점
- **단위**: 이벤트 수가 아니라 **사용자 수**입니다. 2단계에서 반드시 (사용자, 월)로 중복을 제거합니다.
- **"활동"의 정의**: "아무 이벤트나"로 정의하면 리텐션이 거의 100%가 되어 아무것도 말해주지 않습니다. 비즈니스 가치와 연결된 행동(구매, 핵심 기능 사용)으로 정의합니다.
- **덜 익은 코호트**: 최근 코호트는 아직 N개월이 지나지 않았습니다. 데이터가 끝나서 0인 것을 "이탈"로 읽으면 안 됩니다.
- 리텐션은 "한 번 떠나면 끝"인 생존 곡선이 아닙니다. 2개월째에 쉬고 3개월째에 돌아올 수 있어서 **값이 다시 올라가기도** 합니다.

> 면접 단골: "월별 리텐션을 어떻게 계산하겠습니까?" → 위 3단계를 말로 설명하면 됩니다.
`,
      follow: {
        steps: [
          { say: '1단계: 코호트 배정. 사용자별 첫 구매 월을 구하고 코호트 크기를 봅니다.', sql: `WITH first_purchase AS (
  SELECT user_id, date_trunc('month', min(event_time))::date AS cohort_month
  FROM events
  WHERE event_type = 'purchase'
  GROUP BY user_id
)
SELECT cohort_month, count(*) AS cohort_size
FROM first_purchase
GROUP BY 1
ORDER BY 1;` },
          { say: '2단계: 활동 기록. 한 사용자가 한 달에 여러 번 구매해도 (사용자, 월)은 한 행이어야 합니다. DISTINCT가 그 일을 합니다.', sql: `SELECT DISTINCT user_id, date_trunc('month', event_time)::date AS active_month
FROM events
WHERE event_type = 'purchase'
ORDER BY user_id, active_month
LIMIT 12;` },
          { say: '3단계: 둘을 조인하고 경과 개월 수(month_number)를 계산합니다. month_number = 0은 첫 구매를 한 바로 그 달입니다.', sql: `WITH first_purchase AS (
  SELECT user_id, date_trunc('month', min(event_time))::date AS cohort_month
  FROM events WHERE event_type = 'purchase' GROUP BY user_id
),
activity AS (
  SELECT DISTINCT user_id, date_trunc('month', event_time)::date AS active_month
  FROM events WHERE event_type = 'purchase'
)
SELECT f.cohort_month,
       (extract(year FROM age(a.active_month, f.cohort_month)) * 12
        + extract(month FROM age(a.active_month, f.cohort_month)))::int AS month_number,
       count(*) AS users
FROM first_purchase f
JOIN activity a USING (user_id)
GROUP BY 1, 2
ORDER BY 1, 2
LIMIT 15;` },
          { say: '리텐션 매트릭스: 코호트를 행으로, 경과 개월을 열로 피벗합니다. 아래쪽(최근) 코호트의 뒤쪽 칸이 왜 0인지 생각해 보세요.', sql: `WITH first_purchase AS (
  SELECT user_id, date_trunc('month', min(event_time))::date AS cohort_month
  FROM events WHERE event_type = 'purchase' GROUP BY user_id
),
activity AS (
  SELECT DISTINCT user_id, date_trunc('month', event_time)::date AS active_month
  FROM events WHERE event_type = 'purchase'
)
SELECT f.cohort_month,
       count(*) FILTER (WHERE a.active_month = f.cohort_month) AS size,
       round(100.0 * count(*) FILTER (WHERE a.active_month = f.cohort_month + interval '1 month')
             / count(*) FILTER (WHERE a.active_month = f.cohort_month), 1) AS m1_pct,
       round(100.0 * count(*) FILTER (WHERE a.active_month = f.cohort_month + interval '2 months')
             / count(*) FILTER (WHERE a.active_month = f.cohort_month), 1) AS m2_pct,
       round(100.0 * count(*) FILTER (WHERE a.active_month = f.cohort_month + interval '3 months')
             / count(*) FILTER (WHERE a.active_month = f.cohort_month), 1) AS m3_pct
FROM first_purchase f
JOIN activity a USING (user_id)
GROUP BY f.cohort_month
ORDER BY f.cohort_month;`, note: '데이터가 2025년 12월에서 끝나므로 늦은 코호트는 아직 관측할 수 없는 칸이 0으로 보입니다. 이것은 이탈이 아니라 "아직 모름"입니다.' },
          { say: '"활동"의 정의를 구매가 아니라 "아무 이벤트"로 바꾸면 어떻게 될까요? 실행 전에 m1_pct를 예측하세요.', sql: `WITH first_seen AS (
  SELECT user_id, date_trunc('month', min(event_time))::date AS cohort_month
  FROM events GROUP BY user_id
),
activity AS (
  SELECT DISTINCT user_id, date_trunc('month', event_time)::date AS active_month
  FROM events
)
SELECT f.cohort_month,
       count(*) FILTER (WHERE a.active_month = f.cohort_month) AS size,
       round(100.0 * count(*) FILTER (WHERE a.active_month = f.cohort_month + interval '1 month')
             / count(*) FILTER (WHERE a.active_month = f.cohort_month), 1) AS m1_pct
FROM first_seen f
JOIN activity a USING (user_id)
GROUP BY f.cohort_month
ORDER BY f.cohort_month;`, note: '거의 모두가 "유지"된 것으로 나옵니다. 정의가 느슨하면 지표가 항상 좋아 보이고, 아무 결정도 도와주지 못합니다.' },
        ],
      },
      problems: [
        {
          id: 'a05-p1',
          prompt: '**첫 구매 월** 코호트별로 코호트 크기(cohort_size), 첫 구매 **다음 달에도 구매한** 사용자 수(retained_m1), 리텐션율(m1_pct, %, 소수 첫째 자리)을 구하세요. 2025년 1월~6월 코호트만. cohort_month는 그 달 1일의 date. 코호트순.',
          columns: 'cohort_month, cohort_size, retained_m1, m1_pct',
          ordered: true,
          hints: ["1단계 first_purchase: 사용자별 date_trunc('month', min(event_time))::date (purchase 이벤트만).", '2단계 activity: SELECT DISTINCT user_id, 월 — 이벤트가 아니라 (사용자, 월) 단위로.', "조인 후 count(*) FILTER (WHERE a.active_month = f.cohort_month + interval '1 month')"],
          solution: `WITH first_purchase AS (
  SELECT user_id, date_trunc('month', min(event_time))::date AS cohort_month
  FROM events
  WHERE event_type = 'purchase'
  GROUP BY user_id
),
activity AS (
  SELECT DISTINCT user_id, date_trunc('month', event_time)::date AS active_month
  FROM events
  WHERE event_type = 'purchase'
)
SELECT f.cohort_month,
       count(*) FILTER (WHERE a.active_month = f.cohort_month) AS cohort_size,
       count(*) FILTER (WHERE a.active_month = f.cohort_month + interval '1 month') AS retained_m1,
       round(100.0 * count(*) FILTER (WHERE a.active_month = f.cohort_month + interval '1 month')
             / count(*) FILTER (WHERE a.active_month = f.cohort_month), 1) AS m1_pct
FROM first_purchase f
JOIN activity a USING (user_id)
WHERE f.cohort_month <= date '2025-06-01'
GROUP BY f.cohort_month
ORDER BY f.cohort_month;`,
          explain: 'activity가 (사용자, 월)당 한 행이므로 count(*)가 곧 사용자 수입니다. 분모는 항상 코호트 크기(0개월째)입니다.',
          wrong: [`WITH first_purchase AS (SELECT user_id, date_trunc('month', min(event_time))::date AS cohort_month FROM events WHERE event_type = 'purchase' GROUP BY user_id) SELECT f.cohort_month, count(*) FILTER (WHERE date_trunc('month', e.event_time) = f.cohort_month) AS cohort_size, count(*) FILTER (WHERE date_trunc('month', e.event_time) = f.cohort_month + interval '1 month') AS retained_m1, round(100.0 * count(*) FILTER (WHERE date_trunc('month', e.event_time) = f.cohort_month + interval '1 month') / count(*) FILTER (WHERE date_trunc('month', e.event_time) = f.cohort_month), 1) AS m1_pct FROM first_purchase f JOIN events e USING (user_id) WHERE e.event_type = 'purchase' AND f.cohort_month <= date '2025-06-01' GROUP BY f.cohort_month ORDER BY f.cohort_month`],
        },
        {
          id: 'a05-p2',
          prompt: '**2025년 1월 첫 구매 코호트**의 리텐션 곡선을 세로 형태로 구하세요. 경과 개월(month_number) 0~6 각각에 대해 그 달에 구매한 사용자 수(users)와 코호트 크기 대비 비율(pct, %, 소수 첫째 자리). month_number순.',
          columns: 'month_number, users, pct',
          ordered: true,
          hints: ['first_purchase와 activity를 조인하고 cohort_month = 2025-01-01 인 코호트만 남깁니다.', 'month_number = (extract(year FROM age(active_month, cohort_month)) * 12 + extract(month FROM age(active_month, cohort_month)))::int', '분모(코호트 크기)는 month_number = 0 행의 users입니다: first_value(count(*)) OVER (ORDER BY month_number)'],
          solution: `WITH first_purchase AS (
  SELECT user_id, date_trunc('month', min(event_time))::date AS cohort_month
  FROM events
  WHERE event_type = 'purchase'
  GROUP BY user_id
),
activity AS (
  SELECT DISTINCT user_id, date_trunc('month', event_time)::date AS active_month
  FROM events
  WHERE event_type = 'purchase'
),
joined AS (
  SELECT (extract(year FROM age(a.active_month, f.cohort_month)) * 12
          + extract(month FROM age(a.active_month, f.cohort_month)))::int AS month_number
  FROM first_purchase f
  JOIN activity a USING (user_id)
  WHERE f.cohort_month = date '2025-01-01'
)
SELECT month_number,
       count(*) AS users,
       round(100.0 * count(*) / first_value(count(*)) OVER (ORDER BY month_number), 1) AS pct
FROM joined
WHERE month_number <= 6
GROUP BY month_number
ORDER BY month_number;`,
          explain: '윈도우 함수는 GROUP BY가 끝난 뒤에 계산되므로 집계 결과(count(*)) 위에 다시 윈도우를 얹을 수 있습니다. 0개월째는 항상 100%입니다.',
        },
      ],
      paper: {
        task: `다섯 사용자의 구매 월입니다 (1 = 1월, 2 = 2월, 3 = 3월).

| user | 구매한 월 |
|---|---|
| A | 1, 2, 3 |
| B | 1, 3 |
| C | 1 |
| D | 2, 3 |
| E | 2 |

1. 각 사용자의 코호트(첫 구매 월)를 적으세요.
2. 아래 표를 손으로 채우세요.

| cohort | month_number | users | pct |
|---|---|---|---|
| 1월 | 0 | | |
| 1월 | 1 | | |
| 1월 | 2 | | |
| 2월 | 0 | | |
| 2월 | 1 | | |

3. 1월 코호트에서 2개월째 리텐션이 1개월째보다 **높은** 이유는 무엇인가요?
4. 종이를 덮고 리텐션 쿼리의 3단계(코호트 배정 → 활동 기록 → 조인 + 경과)를 CTE 이름과 함께 적으세요.`,
        verify: `WITH p(user_id, m) AS (VALUES ('A',1),('A',2),('A',3),('B',1),('B',3),('C',1),('D',2),('D',3),('E',2)),
f AS (SELECT user_id, min(m) AS cohort FROM p GROUP BY user_id)
SELECT f.cohort, p.m - f.cohort AS month_number, count(*) AS users,
       round(100.0 * count(*) / max(count(*)) OVER (PARTITION BY f.cohort), 1) AS pct
FROM f
JOIN p USING (user_id)
GROUP BY f.cohort, p.m - f.cohort
ORDER BY 1, 2;`,
      },
      speak: {
        q: 'How would you calculate monthly cohort retention in SQL?',
        vocab: [['cohort', '코호트 (같은 시기에 시작한 사용자 묶음)'], ['retention', '리텐션, 유지율'], ['first purchase', '첫 구매'], ['come back / return', '돌아오다'], ['cohort size', '코호트 크기'], ['definition of active', '"활동"의 정의']],
        frames: ['First, I define … For each user, I find …', 'Second, … Third, …', 'Then I divide … by …'],
        model: 'First, I define the cohort. For each user, I find the month of their first purchase. Second, I build an activity table with one row per user per active month. Third, I join the two and calculate the number of months between the cohort month and the active month. Then I count the users for each cohort and month number, and divide by the cohort size. I also check the definition of active, because a weak definition makes retention look close to one hundred percent.',
        ko: '먼저 코호트를 정의합니다. 사용자마다 첫 구매를 한 월을 찾습니다. 둘째, 사용자별 활동 월마다 한 행인 활동 테이블을 만듭니다. 셋째, 둘을 조인해 코호트 월과 활동 월 사이의 개월 수를 계산합니다. 그다음 코호트와 경과 개월별로 사용자를 세고 코호트 크기로 나눕니다. 또한 "활동"의 정의를 확인합니다. 정의가 느슨하면 리텐션이 100퍼센트에 가깝게 보이기 때문입니다.',
      },
    },

    {
      id: 'a06-funnel',
      title: '퍼널 분석',
      en: 'Funnel analysis and conversion rates',
      minutes: 35,
      cmu: 'L02 Modern SQL',
      read: `
### 퍼널 = 순서가 있는 단계별 "도달 인원"
[[view → add_to_cart → checkout → purchase]] 각 단계에 **몇 명이 도달했는지** 세고, 단계 사이에서 얼마나 빠져나가는지 봅니다.

- **단계 전환율** = 이번 단계 ÷ 직전 단계 → 어디서 가장 많이 이탈하는가
- **전체 전환율** = 마지막 단계 ÷ 첫 단계

### 첫 번째 결정: 무엇을 세는가 (단위)
| 단위 | 세는 것 | 주의 |
|---|---|---|
| 이벤트 | 행의 수 | 한 사람이 10번 보면 10. **퍼널에는 부적절** |
| 사용자 | count(DISTINCT user_id) | 기간이 길수록 전환율이 높게 나옴 |
| 사용자-일, 세션 | count(DISTINCT (user_id, day)) | "방문 한 번당" 전환율 |

같은 데이터라도 단위에 따라 전환율이 전혀 다릅니다. 숫자를 말할 때는 항상 단위와 기간을 함께 말합니다.

### 조건부 DISTINCT 집계로 한 번에
~~~sql
SELECT count(DISTINCT user_id) FILTER (WHERE event_type = 'view')     AS viewed,
       count(DISTINCT user_id) FILTER (WHERE event_type = 'purchase') AS purchased
FROM events
WHERE event_time >= '2025-03-01' AND event_time < '2025-04-01';
~~~

### 느슨한 퍼널 vs 엄격한 퍼널
위 방법은 "기간 안에 그 이벤트를 한 적이 있는가"만 봅니다(느슨한 퍼널). 순서까지 강제하려면 사용자별로 각 단계의 **첫 시각**을 구한 뒤 [[t_cart >= t_view]]처럼 비교합니다(엄격한 퍼널).

> 함정: 비율 계산의 정수 나눗셈(100.0을 곱한다), 그리고 세그먼트(기기, 채널)별로 나누지 않고 전체 숫자만 보는 것. 문제는 대개 특정 세그먼트에 숨어 있습니다.
`,
      follow: {
        steps: [
          { say: '단위의 차이부터 봅니다. 2025년 3월의 이벤트 수와 고유 사용자 수를 나란히 놓습니다. 어느 쪽으로 퍼널을 그려야 할까요?', sql: `SELECT event_type, count(*) AS events, count(DISTINCT user_id) AS users
FROM events
WHERE event_time >= '2025-03-01' AND event_time < '2025-04-01'
GROUP BY event_type
ORDER BY users DESC;` },
          { say: '조건부 DISTINCT 집계로 퍼널을 한 행에 가로로 만듭니다.', sql: `SELECT count(DISTINCT user_id) FILTER (WHERE event_type = 'view') AS viewed,
       count(DISTINCT user_id) FILTER (WHERE event_type = 'add_to_cart') AS added,
       count(DISTINCT user_id) FILTER (WHERE event_type = 'checkout') AS checked_out,
       count(DISTINCT user_id) FILTER (WHERE event_type = 'purchase') AS purchased
FROM events
WHERE event_time >= '2025-03-01' AND event_time < '2025-04-01';` },
          { say: '세로 형태로 바꾸고 LAG로 단계 전환율을 계산합니다. array_position으로 단계 순서를 부여했습니다. 어느 단계에서 가장 많이 빠져나가는지 보세요.', sql: `WITH steps AS (
  SELECT array_position(array['view','add_to_cart','checkout','purchase'], event_type) AS step_no,
         event_type,
         count(DISTINCT user_id) AS users
  FROM events
  WHERE event_time >= '2025-03-01' AND event_time < '2025-04-01'
  GROUP BY event_type
)
SELECT step_no, event_type, users,
       round(100.0 * users / lag(users) OVER (ORDER BY step_no), 1) AS step_conv_pct,
       round(100.0 * users / first_value(users) OVER (ORDER BY step_no), 1) AS overall_pct
FROM steps
ORDER BY step_no;` },
          { say: '세그먼트로 쪼갭니다. 기기별 전체 전환율을 비교하세요. 실행 전에 예측: 어느 기기가 가장 높을까요?', sql: `SELECT device,
       count(DISTINCT user_id) FILTER (WHERE event_type = 'view') AS viewed,
       count(DISTINCT user_id) FILTER (WHERE event_type = 'purchase') AS purchased,
       round(100.0 * count(DISTINCT user_id) FILTER (WHERE event_type = 'purchase')
             / count(DISTINCT user_id) FILTER (WHERE event_type = 'view'), 1) AS view_to_purchase_pct
FROM events
WHERE event_time >= '2025-03-01' AND event_time < '2025-04-01'
GROUP BY device
ORDER BY device;` },
          { say: '엄격한 퍼널: 사용자별로 각 단계의 첫 시각을 구하고 순서를 비교합니다. count(t_view)는 NULL이 아닌 것만 센다는 점을 이용했습니다.', sql: `WITH t AS (
  SELECT user_id,
         min(event_time) FILTER (WHERE event_type = 'view') AS t_view,
         min(event_time) FILTER (WHERE event_type = 'add_to_cart') AS t_cart,
         min(event_time) FILTER (WHERE event_type = 'purchase') AS t_purchase
  FROM events
  WHERE event_time >= '2025-03-01' AND event_time < '2025-04-01'
  GROUP BY user_id
)
SELECT count(t_view) AS viewed,
       count(*) FILTER (WHERE t_cart >= t_view) AS then_added,
       count(*) FILTER (WHERE t_cart >= t_view AND t_purchase >= t_cart) AS then_purchased
FROM t;` },
        ],
      },
      problems: [
        {
          id: 'a06-p1',
          prompt: '**2025년 6월**의 **기기별 퍼널**을 구하세요. 각 단계는 그 이벤트를 한 **고유 사용자 수**입니다. 기기 이름순.',
          columns: 'device, viewed, added, checked_out, purchased',
          ordered: true,
          hints: ["count(DISTINCT user_id) FILTER (WHERE event_type = 'view')", '네 단계 각각에 같은 식을 쓰고 GROUP BY device.', "기간: event_time >= '2025-06-01' AND event_time < '2025-07-01'"],
          solution: `SELECT device,
       count(DISTINCT user_id) FILTER (WHERE event_type = 'view') AS viewed,
       count(DISTINCT user_id) FILTER (WHERE event_type = 'add_to_cart') AS added,
       count(DISTINCT user_id) FILTER (WHERE event_type = 'checkout') AS checked_out,
       count(DISTINCT user_id) FILTER (WHERE event_type = 'purchase') AS purchased
FROM events
WHERE event_time >= '2025-06-01' AND event_time < '2025-07-01'
GROUP BY device
ORDER BY device;`,
          explain: '퍼널 = 피벗 + DISTINCT입니다. 각 열의 숫자가 왼쪽에서 오른쪽으로 줄어드는지 확인하는 것이 첫 번째 검산입니다.',
          wrong: [`SELECT device, count(*) FILTER (WHERE event_type = 'view') AS viewed, count(*) FILTER (WHERE event_type = 'add_to_cart') AS added, count(*) FILTER (WHERE event_type = 'checkout') AS checked_out, count(*) FILTER (WHERE event_type = 'purchase') AS purchased FROM events WHERE event_time >= '2025-06-01' AND event_time < '2025-07-01' GROUP BY device ORDER BY device`],
        },
        {
          id: 'a06-p2',
          prompt: '**2025년 6월** 전체 퍼널을 세로 형태로 구하세요. step_no는 1(view)~4(purchase), users는 고유 사용자 수, step_conv_pct는 **직전 단계 대비** 전환율(%, 소수 첫째 자리, 첫 단계는 NULL). step_no순.',
          columns: 'step_no, event_type, users, step_conv_pct',
          ordered: true,
          hints: ["array_position(array['view','add_to_cart','checkout','purchase'], event_type) 로 단계 번호를 만듭니다 (CASE로 해도 됩니다).", 'CTE에서 event_type별 count(DISTINCT user_id)를 구합니다.', 'round(100.0 * users / lag(users) OVER (ORDER BY step_no), 1)'],
          solution: `WITH steps AS (
  SELECT array_position(array['view','add_to_cart','checkout','purchase'], event_type) AS step_no,
         event_type,
         count(DISTINCT user_id) AS users
  FROM events
  WHERE event_time >= '2025-06-01' AND event_time < '2025-07-01'
  GROUP BY event_type
)
SELECT step_no, event_type, users,
       round(100.0 * users / lag(users) OVER (ORDER BY step_no), 1) AS step_conv_pct
FROM steps
ORDER BY step_no;`,
          explain: '단계 전환율이 가장 낮은 곳이 "가장 큰 이탈 지점"입니다. 세로 형태 + LAG는 단계 수가 바뀌어도 쿼리를 고칠 필요가 없다는 장점이 있습니다.',
        },
        {
          id: 'a06-p3',
          prompt: '단위를 **사용자-일**(한 사용자의 하루)로 바꿔 보세요. **2025년 6월**에 view가 있었던 사용자-일 수(view_days), purchase가 있었던 사용자-일 수(purchase_days), 그 비율(conv_pct, %, 소수 첫째 자리)을 한 행으로.',
          columns: 'view_days, purchase_days, conv_pct',
          hints: ['PostgreSQL에서는 여러 컬럼의 조합을 count(DISTINCT (a, b))로 셀 수 있습니다.', "count(DISTINCT (user_id, event_time::date)) FILTER (WHERE event_type = 'view')", '비율은 100.0을 곱해 정수 나눗셈을 피합니다.'],
          solution: `SELECT count(DISTINCT (user_id, event_time::date)) FILTER (WHERE event_type = 'view') AS view_days,
       count(DISTINCT (user_id, event_time::date)) FILTER (WHERE event_type = 'purchase') AS purchase_days,
       round(100.0 * count(DISTINCT (user_id, event_time::date)) FILTER (WHERE event_type = 'purchase')
             / count(DISTINCT (user_id, event_time::date)) FILTER (WHERE event_type = 'view'), 1) AS conv_pct
FROM events
WHERE event_time >= '2025-06-01' AND event_time < '2025-07-01';`,
          explain: '같은 6월 데이터인데 사용자 단위 전환율(앞 문제)과 사용자-일 단위 전환율이 크게 다릅니다. "전환율이 몇 %다"라는 말은 단위와 기간 없이는 의미가 없습니다.',
        },
      ],
      paper: {
        task: `네 사용자의 이벤트 로그입니다 (시간순).

| user | 이벤트 |
|---|---|
| U1 | view, view, add_to_cart, checkout, purchase |
| U2 | view, add_to_cart |
| U3 | view, view, view |
| U4 | view, add_to_cart, checkout |

1. 아래 표를 손으로 채우세요.

| step | events (행 수) | users (고유 사용자) | 단계 전환율 (users 기준) |
|---|---|---|---|
| view | | | – |
| add_to_cart | | | |
| checkout | | | |
| purchase | | | |

2. 이벤트 수로 "view → add_to_cart 전환율"을 계산하면 얼마가 되나요? 사용자 기준과 왜 다른가요?
3. 가장 큰 이탈 지점은 어느 단계인가요?`,
        verify: `WITH e(user_id, event_type) AS (VALUES
  ('U1','view'),('U1','view'),('U1','add_to_cart'),('U1','checkout'),('U1','purchase'),
  ('U2','view'),('U2','add_to_cart'),
  ('U3','view'),('U3','view'),('U3','view'),
  ('U4','view'),('U4','add_to_cart'),('U4','checkout')),
s AS (
  SELECT array_position(array['view','add_to_cart','checkout','purchase'], event_type) AS step_no,
         event_type, count(*) AS events, count(DISTINCT user_id) AS users
  FROM e GROUP BY event_type)
SELECT step_no, event_type, events, users,
       round(100.0 * users / lag(users) OVER (ORDER BY step_no), 1) AS step_conv_pct
FROM s
ORDER BY step_no;`,
      },
      speak: {
        q: 'How do you build a conversion funnel in SQL, and how do you find the biggest drop-off?',
        vocab: [['funnel', '퍼널 (단계별 전환 분석)'], ['conversion rate', '전환율'], ['drop-off', '이탈'], ['distinct users', '고유 사용자'], ['segment', '세그먼트, 집단으로 나누다'], ['previous step', '직전 단계']],
        frames: ['A funnel is a list of ordered steps, like …', 'For each step, I count … , not … , because …', 'The step with the lowest rate is …'],
        model: 'A funnel is a list of ordered steps, like view, add to cart, checkout and purchase. For each step, I count distinct users, not events, because one user can view many times. I use COUNT DISTINCT with a FILTER for each step. Then I divide each step by the previous step to get the step conversion rate. The step with the lowest rate is the biggest drop-off. Finally, I split the funnel by a segment such as device to see where the problem is.',
        ko: '퍼널은 조회, 장바구니 담기, 결제 진행, 구매처럼 순서가 있는 단계의 목록입니다. 각 단계에서 이벤트가 아니라 고유 사용자를 셉니다. 한 사용자가 여러 번 조회할 수 있기 때문입니다. 단계마다 FILTER를 붙인 COUNT DISTINCT를 씁니다. 그다음 각 단계를 직전 단계로 나누어 단계 전환율을 구합니다. 전환율이 가장 낮은 단계가 가장 큰 이탈 지점입니다. 마지막으로 기기 같은 세그먼트로 퍼널을 나누어 문제가 어디에 있는지 봅니다.',
      },
    },

    {
      id: 'a07-sessions-islands',
      title: '세션화와 Gaps & Islands',
      en: 'Sessionization and gaps-and-islands',
      minutes: 40,
      cmu: 'L02 Modern SQL · L11 Sorting & Aggregation',
      read: `
### 두 문제, 하나의 아이디어
- **세션화**: 로그에는 세션 ID가 없다. "30분 넘게 조용하면 새 세션"이라는 규칙으로 직접 만든다.
- **Gaps & Islands**: 연속된 날짜(또는 번호)의 덩어리(island)를 찾는다. 예: 연속 접속일 streak.

둘 다 **"끊기는 지점에서 값이 바뀌는 그룹 키"** 를 만든 다음 그 키로 GROUP BY 하는 문제입니다.

### 세션화 3단계
~~~
1. LAG로 직전 이벤트 시각을 가져온다          (사용자별: PARTITION BY user_id)
2. 간격 > 30분 이거나 첫 이벤트면 is_new = 1, 아니면 0
3. is_new의 누적 합 = 세션 번호
~~~

| 시각 | 간격 | is_new | 누적 합 = session_no |
|---|---|---|---|
| 10:00 | – | 1 | 1 |
| 10:10 | 10분 | 0 | 1 |
| 10:50 | 40분 | 1 | 2 |
| 11:05 | 15분 | 0 | 2 |

첫 이벤트는 LAG가 NULL이라 비교 결과도 NULL입니다. [[CASE WHEN 간격 <= 30분 THEN 0 ELSE 1 END]]로 쓰면 NULL이 ELSE로 떨어져 자연스럽게 1이 됩니다.

### Islands: 날짜 − row_number
연속된 날짜에 순번을 매기면 날짜도 1씩, 순번도 1씩 늘어납니다. 그래서 **둘의 차이가 일정**합니다. 하루를 건너뛰면 차이가 바뀝니다.

| day | rn | day − rn |
|---|---|---|
| 1 | 1 | 0 |
| 2 | 2 | 0 |
| 3 | 3 | 0 |
| 5 | 4 | 1 |
| 6 | 5 | 1 |

[[day − rn]]이 같은 행끼리가 하나의 island입니다. 이 값으로 GROUP BY 하면 시작일, 종료일, 길이가 나옵니다.

> 함정 ①: 사용자별로 해야 합니다 — PARTITION BY user_id를 빠뜨리면 다른 사람의 이벤트와 이어 붙습니다.
> 함정 ②: islands 기법은 **하루에 한 행**일 때만 성립합니다. 먼저 DISTINCT로 (사용자, 날짜)를 만드세요.
`,
      follow: {
        steps: [
          { say: '1단계: 사용자 300번의 이벤트에 직전 이벤트와의 간격을 붙입니다. 간격이 큰 곳이 세션의 경계입니다.', sql: `SELECT event_time, event_type,
       event_time - lag(event_time) OVER (ORDER BY event_time, event_id) AS gap
FROM events
WHERE user_id = 300
ORDER BY event_time, event_id
LIMIT 15;` },
          { say: '2~3단계: 새 세션 표시(is_new)와 그 누적 합(session_no). 실행 전에 예측: 첫 행의 is_new는 0일까요 1일까요?', sql: `WITH flagged AS (
  SELECT event_id, event_time, event_type,
         CASE WHEN event_time - lag(event_time) OVER (ORDER BY event_time, event_id)
                   <= interval '30 minutes'
              THEN 0 ELSE 1 END AS is_new
  FROM events
  WHERE user_id = 300
)
SELECT event_time, event_type, is_new,
       sum(is_new) OVER (ORDER BY event_time, event_id
                         ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS session_no
FROM flagged
ORDER BY event_time, event_id
LIMIT 15;`, note: '첫 행은 LAG가 NULL → 비교가 NULL → ELSE로 가서 1입니다.' },
          { say: '세션 번호로 묶으면 세션 테이블이 됩니다: 시작 시각, 이벤트 수, 길이.', sql: `WITH flagged AS (
  SELECT event_id, event_time, event_type,
         CASE WHEN event_time - lag(event_time) OVER (ORDER BY event_time, event_id)
                   <= interval '30 minutes'
              THEN 0 ELSE 1 END AS is_new
  FROM events
  WHERE user_id = 300
),
sessions AS (
  SELECT *, sum(is_new) OVER (ORDER BY event_time, event_id
                              ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS session_no
  FROM flagged
)
SELECT session_no,
       min(event_time) AS started_at,
       count(*) AS events,
       max(event_time) - min(event_time) AS duration
FROM sessions
GROUP BY session_no
ORDER BY session_no
LIMIT 10;` },
          { say: '이제 islands. 사용자 20번의 활동일에 순번을 매기고 날짜에서 뺍니다. island_key가 같은 날들이 연속 구간입니다.', sql: `WITH days AS (
  SELECT DISTINCT event_time::date AS day
  FROM events
  WHERE user_id = 20
)
SELECT day,
       row_number() OVER (ORDER BY day) AS rn,
       day - (row_number() OVER (ORDER BY day))::int AS island_key
FROM days
ORDER BY day
LIMIT 15;` },
          { say: 'island_key로 묶어 연속 활동 구간(streak)을 구합니다.', sql: `WITH days AS (
  SELECT DISTINCT event_time::date AS day
  FROM events
  WHERE user_id = 20
),
keyed AS (
  SELECT day, day - (row_number() OVER (ORDER BY day))::int AS island_key
  FROM days
)
SELECT min(day) AS streak_start, max(day) AS streak_end, count(*) AS days
FROM keyed
GROUP BY island_key
ORDER BY days DESC, streak_start
LIMIT 5;` },
        ],
      },
      problems: [
        {
          id: 'a07-p1',
          prompt: '**사용자 300번**의 이벤트를 30분 기준으로 세션화한 뒤, 한 행으로 요약하세요: 세션 수(sessions), 세션당 평균 이벤트 수(avg_events, 소수 둘째 자리), purchase 이벤트가 포함된 세션 수(purchase_sessions).',
          columns: 'sessions, avg_events, purchase_sessions',
          hints: ['따라하기의 flagged → sessions CTE를 그대로 쓰고, 세션별 집계 CTE를 하나 더 만듭니다.', "세션별: count(*) AS events, bool_or(event_type = 'purchase') AS has_purchase", '마지막: count(*), round(avg(events), 2), count(*) FILTER (WHERE has_purchase)'],
          solution: `WITH flagged AS (
  SELECT event_id, event_time, event_type,
         CASE WHEN event_time - lag(event_time) OVER (ORDER BY event_time, event_id)
                   <= interval '30 minutes'
              THEN 0 ELSE 1 END AS is_new
  FROM events
  WHERE user_id = 300
),
sessions AS (
  SELECT *, sum(is_new) OVER (ORDER BY event_time, event_id
                              ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS session_no
  FROM flagged
),
per_session AS (
  SELECT session_no, count(*) AS events,
         bool_or(event_type = 'purchase') AS has_purchase
  FROM sessions
  GROUP BY session_no
)
SELECT count(*) AS sessions,
       round(avg(events), 2) AS avg_events,
       count(*) FILTER (WHERE has_purchase) AS purchase_sessions
FROM per_session;`,
          explain: '이벤트 → 세션 → 요약, 세 번의 grain 변화가 있습니다. 각 CTE의 한 행이 무엇인지 말할 수 있으면 쿼리가 길어도 길을 잃지 않습니다.',
        },
        {
          id: 'a07-p2',
          prompt: '**모든 사용자**의 이벤트를 30분 기준으로 세션화하고, 세션이 **시작된 월**별로 세션 수(sessions)와 세션당 평균 이벤트 수(avg_events, 소수 둘째 자리)를 구하세요. month는 그 달 1일의 date. 월순.',
          columns: 'month, sessions, avg_events',
          ordered: true,
          hints: ['이번에는 사용자가 여럿입니다. LAG와 누적 합 모두에 PARTITION BY user_id가 필요합니다.', '세션의 키는 (user_id, session_no)입니다. 이 둘로 GROUP BY 해서 min(event_time), count(*)를 구합니다.', "마지막: date_trunc('month', started_at)::date 로 묶어 count(*), round(avg(events), 2)"],
          solution: `WITH flagged AS (
  SELECT user_id, event_id, event_time,
         CASE WHEN event_time - lag(event_time) OVER (PARTITION BY user_id ORDER BY event_time, event_id)
                   <= interval '30 minutes'
              THEN 0 ELSE 1 END AS is_new
  FROM events
),
sessions AS (
  SELECT *, sum(is_new) OVER (PARTITION BY user_id ORDER BY event_time, event_id
                              ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS session_no
  FROM flagged
),
per_session AS (
  SELECT user_id, session_no, min(event_time) AS started_at, count(*) AS events
  FROM sessions
  GROUP BY user_id, session_no
)
SELECT date_trunc('month', started_at)::date AS month,
       count(*) AS sessions,
       round(avg(events), 2) AS avg_events
FROM per_session
GROUP BY 1
ORDER BY 1;`,
          explain: 'PARTITION BY user_id가 없으면 서로 다른 사용자의 이벤트가 시간순으로 섞여, 남의 이벤트와 이어 붙은 길고 엉뚱한 세션이 만들어집니다. 세션 수가 터무니없이 적고 세션당 이벤트 수가 비정상적으로 크면 이것을 의심하세요.',
          wrong: [`WITH flagged AS (SELECT user_id, event_id, event_time, CASE WHEN event_time - lag(event_time) OVER (ORDER BY event_time, event_id) <= interval '30 minutes' THEN 0 ELSE 1 END AS is_new FROM events), sessions AS (SELECT *, sum(is_new) OVER (ORDER BY event_time, event_id ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS session_no FROM flagged), per_session AS (SELECT session_no, min(event_time) AS started_at, count(*) AS events FROM sessions GROUP BY session_no) SELECT date_trunc('month', started_at)::date AS month, count(*) AS sessions, round(avg(events), 2) AS avg_events FROM per_session GROUP BY 1 ORDER BY 1`],
        },
        {
          id: 'a07-p3',
          prompt: '**사용자 1번**의 **연속 활동일**(이벤트가 하루도 빠지지 않고 이어진 구간) 중 가장 긴 3개를 구하세요. 길이(days) 내림차순, 같으면 시작일이 빠른 순.',
          columns: 'streak_start, streak_end, days',
          ordered: true,
          hints: ['먼저 SELECT DISTINCT event_time::date AS day 로 하루에 한 행을 만듭니다.', 'day - (row_number() OVER (ORDER BY day))::int 가 island 키입니다.', '그 키로 GROUP BY 해서 min(day), max(day), count(*). ORDER BY days DESC, streak_start LIMIT 3'],
          solution: `WITH days AS (
  SELECT DISTINCT event_time::date AS day
  FROM events
  WHERE user_id = 1
),
keyed AS (
  SELECT day, day - (row_number() OVER (ORDER BY day))::int AS island_key
  FROM days
)
SELECT min(day) AS streak_start, max(day) AS streak_end, count(*) AS days
FROM keyed
GROUP BY island_key
ORDER BY days DESC, streak_start
LIMIT 3;`,
          explain: '하루에 이벤트가 여러 개이므로 DISTINCT로 날짜를 먼저 추려야 합니다. 그러지 않으면 같은 날짜에 순번이 여러 번 매겨져 day − rn이 날마다 달라지고 island가 산산조각 납니다.',
          wrong: [`WITH keyed AS (SELECT event_time::date AS day, event_time::date - (row_number() OVER (ORDER BY event_time))::int AS island_key FROM events WHERE user_id = 1) SELECT min(day) AS streak_start, max(day) AS streak_end, count(*) AS days FROM keyed GROUP BY island_key ORDER BY days DESC, streak_start LIMIT 3`],
        },
      ],
      paper: {
        task: `**A. Islands** — 접속한 날짜가 1, 2, 3, 5, 6, 9일입니다.

| day | rn | day − rn |
|---|---|---|
| 1 | | |
| 2 | | |
| 3 | | |
| 5 | | |
| 6 | | |
| 9 | | |

연속 구간은 몇 개이고, 가장 긴 구간은 며칠인가요?

**B. 세션화** — 한 사용자의 이벤트 시각입니다. 30분 규칙으로 채우세요.

| 시각 | 직전과의 간격 | is_new | session_no |
|---|---|---|---|
| 10:00 | | | |
| 10:10 | | | |
| 10:50 | | | |
| 11:05 | | | |
| 13:00 | | | |

**C.** 한 문장으로: 두 기법의 공통 아이디어는 무엇인가요?`,
        verify: `WITH d(day) AS (VALUES (1),(2),(3),(5),(6),(9))
SELECT day, row_number() OVER (ORDER BY day) AS rn,
       day - row_number() OVER (ORDER BY day) AS island_key
FROM d
ORDER BY day;
WITH e(t) AS (VALUES (time '10:00'),(time '10:10'),(time '10:50'),(time '11:05'),(time '13:00')),
f AS (
  SELECT t, t - lag(t) OVER (ORDER BY t) AS gap,
         CASE WHEN t - lag(t) OVER (ORDER BY t) <= interval '30 minutes' THEN 0 ELSE 1 END AS is_new
  FROM e)
SELECT t, gap, is_new, sum(is_new) OVER (ORDER BY t) AS session_no
FROM f
ORDER BY t;`,
      },
      speak: {
        q: "How would you find each user's longest streak of consecutive active days?",
        vocab: [['streak', '연속 기록'], ['consecutive days', '연속된 날'], ['gaps and islands', '갭과 아일랜드 (끊김과 덩어리)'], ['subtract', '빼다'], ['group key', '그룹 키'], ['running sum', '누적 합']],
        frames: ['This is a … problem.', 'If I subtract … from … , consecutive days give the same result.', '… uses the same idea: …'],
        model: 'This is a gaps and islands problem. First, I get one row per user per active day. Then I number the days with ROW_NUMBER, ordered by date. If I subtract the row number from the date, consecutive days give the same result. So that value works as a group key for each streak. I group by user and that key, count the days, and take the maximum. Sessionization uses the same idea: I flag a new session when the gap is more than thirty minutes, and take a running sum of the flags.',
        ko: '이것은 갭과 아일랜드 문제입니다. 먼저 사용자별 활동일마다 한 행을 만듭니다. 그다음 날짜순으로 ROW_NUMBER를 매깁니다. 날짜에서 행 번호를 빼면 연속된 날들은 같은 결과가 나옵니다. 그래서 그 값이 각 연속 구간의 그룹 키 역할을 합니다. 사용자와 그 키로 묶어 날짜 수를 세고 최댓값을 구합니다. 세션화도 같은 아이디어를 씁니다. 간격이 30분을 넘으면 새 세션으로 표시하고, 그 표시의 누적 합을 구합니다.',
      },
    },

    {
      id: 'a08-percentiles',
      title: '중앙값·백분위·분포',
      en: 'Median, percentiles and distributions',
      minutes: 30,
      cmu: 'L11 Sorting & Aggregation',
      read: `
### 평균은 거짓말을 한다
주문 금액, 소득, 응답 시간처럼 **오른쪽으로 꼬리가 긴** 분포에서는 소수의 큰 값이 평균을 끌어올립니다. "평균 주문 금액"은 대부분의 주문보다 큽니다. 그래서 분석가는 **중앙값(median)** 과 백분위(p90, p95)를 함께 봅니다.

### 순서 집합 집계 (ordered-set aggregate)
~~~sql
percentile_cont(0.5) WITHIN GROUP (ORDER BY total)   -- 중앙값
percentile_cont(0.9) WITHIN GROUP (ORDER BY total)   -- p90
~~~

| 함수 | 뜻 |
|---|---|
| [[percentile_cont(p)]] | 연속: 두 값 사이를 **보간**한다 (10, 20의 중앙값 = 15) |
| [[percentile_disc(p)]] | 이산: 실제로 존재하는 값 중 하나를 고른다 |
| [[mode()]] | 최빈값 |

> PostgreSQL 함정: [[percentile_cont]]는 double precision을 돌려주는데 [[round(값, 2)]]는 numeric만 받습니다. [[::numeric]]으로 변환한 뒤 반올림하세요.

### NTILE — 같은 크기의 그룹으로 나누기
[[ntile(4) OVER (ORDER BY revenue DESC)]]는 행을 순서대로 4등분해 1~4 번호를 붙입니다(사분위). 고객 등급 나누기, "상위 10% 고객이 매출의 몇 %인가"에 씁니다. 기준은 **행의 수**이지 값의 범위가 아닙니다.

### width_bucket — 같은 폭의 구간(히스토그램)
[[width_bucket(x, 0, 5000, 10)]]은 0~5000을 10칸으로 나눠 x가 몇 번째 칸인지 돌려줍니다.
- 하한 미만은 **0번**, 상한 이상은 **n+1번** 칸(넘침 칸)으로 갑니다.
- 값이 하나도 없는 칸은 결과에 행이 없습니다(GROUP BY는 없는 그룹을 만들지 않는다).

| | NTILE | width_bucket |
|---|---|---|
| 같게 맞추는 것 | 그룹당 **행 수** | 구간의 **폭** |
| 용도 | 등급, 분위 | 히스토그램, 분포 모양 |

> 면접 단골: "왜 평균 대신 중앙값을 보고합니까?", "percentile 함수 없이 중앙값을 구해 보세요"(ROW_NUMBER로 가운데 행 찾기).
`,
      follow: {
        steps: [
          { say: '완료 주문 금액의 평균과 중앙값, p90, 최댓값입니다. 실행 전에 예측: 평균과 중앙값 중 어느 쪽이 클까요?', sql: `WITH order_totals AS (
  SELECT o.order_id,
         sum(i.quantity * i.unit_price * (1 - i.discount_pct)) AS total
  FROM orders o
  JOIN order_items i ON i.order_id = o.order_id
  WHERE o.status = 'completed'
  GROUP BY o.order_id
)
SELECT round(avg(total), 2) AS mean,
       round(percentile_cont(0.5) WITHIN GROUP (ORDER BY total)::numeric, 2) AS median,
       round(percentile_cont(0.9) WITHIN GROUP (ORDER BY total)::numeric, 2) AS p90,
       round(max(total), 2) AS max
FROM order_totals;`, note: '평균이 중앙값보다 훨씬 큽니다. 소수의 큰 주문이 평균을 끌어올린 것입니다.' },
          { say: '일부러 틀려 봅니다. ::numeric 변환 없이 반올림하면?', sql: `SELECT round(percentile_cont(0.5) WITHIN GROUP (ORDER BY salary), 2) AS median_salary
FROM employees;`, expectError: true, note: 'PostgreSQL에서 가장 자주 보는 오류 중 하나입니다: "function round(double precision, integer) does not exist". 해결은 ::numeric.' },
          { say: 'cont와 disc의 차이. 직원은 22명(짝수)이라 가운데 값이 둘입니다. 두 결과가 어떻게 다른지 보세요.', sql: `SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY salary) AS median_cont,
       percentile_disc(0.5) WITHIN GROUP (ORDER BY salary) AS median_disc,
       mode() WITHIN GROUP (ORDER BY salary) AS most_common
FROM employees;` },
          { say: 'NTILE로 고객을 매출 사분위로 나누고, 각 분위가 전체 매출의 몇 %를 차지하는지 봅니다. 1분위(상위 25%)의 점유율을 예측해 보세요.', sql: `WITH customer_rev AS (
  SELECT o.customer_id,
         sum(i.quantity * i.unit_price * (1 - i.discount_pct)) AS revenue
  FROM orders o
  JOIN order_items i ON i.order_id = o.order_id
  WHERE o.status = 'completed'
  GROUP BY o.customer_id
),
q AS (
  SELECT *, ntile(4) OVER (ORDER BY revenue DESC) AS quartile
  FROM customer_rev
)
SELECT quartile, count(*) AS customers,
       round(sum(revenue), 2) AS revenue,
       round(100.0 * sum(revenue) / sum(sum(revenue)) OVER (), 1) AS revenue_share_pct
FROM q
GROUP BY quartile
ORDER BY quartile;` },
          { say: 'width_bucket으로 주문 금액 히스토그램을 그립니다. 11번 칸은 5000 이상인 "넘침 칸"입니다.', sql: `WITH order_totals AS (
  SELECT o.order_id,
         sum(i.quantity * i.unit_price * (1 - i.discount_pct)) AS total
  FROM orders o
  JOIN order_items i ON i.order_id = o.order_id
  WHERE o.status = 'completed'
  GROUP BY o.order_id
)
SELECT width_bucket(total, 0, 5000, 10) AS bucket,
       (width_bucket(total, 0, 5000, 10) - 1) * 500 AS bucket_from,
       count(*) AS orders,
       repeat('#', (count(*) / 50)::int) AS bar
FROM order_totals
GROUP BY 1
ORDER BY 1;` },
        ],
      },
      problems: [
        {
          id: 'a08-p1',
          prompt: '**완료 주문**의 주문 금액(라인 매출의 합)에 대해 채널별 주문 수(orders), 평균(mean), 중앙값(median), 90번째 백분위(p90)를 구하세요. 금액은 모두 소수 둘째 자리. 채널 이름순.',
          columns: 'channel, orders, mean, median, p90',
          ordered: true,
          hints: ['CTE: 주문별 금액 (order_id, channel, total).', 'percentile_cont(0.5) WITHIN GROUP (ORDER BY total)', '반올림하려면 ::numeric으로 변환: round(percentile_cont(…) WITHIN GROUP (ORDER BY total)::numeric, 2)'],
          solution: `WITH order_totals AS (
  SELECT o.order_id, o.channel,
         sum(i.quantity * i.unit_price * (1 - i.discount_pct)) AS total
  FROM orders o
  JOIN order_items i ON i.order_id = o.order_id
  WHERE o.status = 'completed'
  GROUP BY o.order_id, o.channel
)
SELECT channel,
       count(*) AS orders,
       round(avg(total), 2) AS mean,
       round(percentile_cont(0.5) WITHIN GROUP (ORDER BY total)::numeric, 2) AS median,
       round(percentile_cont(0.9) WITHIN GROUP (ORDER BY total)::numeric, 2) AS p90
FROM order_totals
GROUP BY channel
ORDER BY channel;`,
          explain: '순서 집합 집계도 보통 집계 함수처럼 GROUP BY와 함께 씁니다. 평균만 보고하면 채널 간 차이가 "전형적인 주문"의 차이인지 "몇 건의 큰 주문" 때문인지 알 수 없습니다.',
        },
        {
          id: 'a08-p2',
          prompt: '완료 주문 매출 기준으로 고객을 **10분위**(decile, 1 = 매출 최상위 10%)로 나누고, 분위별 고객 수(customers), 그 분위의 최소 매출(min_revenue, 소수 둘째 자리), 전체 매출 대비 점유율(share_pct, %, 소수 첫째 자리)을 구하세요. 분위순.',
          columns: 'decile, customers, min_revenue, share_pct',
          ordered: true,
          hints: ['1단계 CTE: 고객별 매출.', '2단계 CTE: ntile(10) OVER (ORDER BY revenue DESC) AS decile', '점유율의 분모는 전체 합: sum(sum(revenue)) OVER () — 집계 결과 위의 윈도우 함수입니다.'],
          solution: `WITH customer_rev AS (
  SELECT o.customer_id,
         sum(i.quantity * i.unit_price * (1 - i.discount_pct)) AS revenue
  FROM orders o
  JOIN order_items i ON i.order_id = o.order_id
  WHERE o.status = 'completed'
  GROUP BY o.customer_id
),
d AS (
  SELECT *, ntile(10) OVER (ORDER BY revenue DESC) AS decile
  FROM customer_rev
)
SELECT decile,
       count(*) AS customers,
       round(min(revenue), 2) AS min_revenue,
       round(100.0 * sum(revenue) / sum(sum(revenue)) OVER (), 1) AS share_pct
FROM d
GROUP BY decile
ORDER BY decile;`,
          explain: '상위 10% 고객이 매출의 얼마를 만드는지(파레토)가 한눈에 보입니다. 완료 주문이 없는 고객은 customer_rev에 없으므로 분위에 포함되지 않는다는 점도 보고할 때 밝혀야 합니다.',
        },
        {
          id: 'a08-p3',
          prompt: '직원 연봉 히스토그램을 만드세요. 50,000 이상 250,000 미만을 폭 50,000의 **4개 구간**으로 나눕니다: width_bucket(salary, 50000, 250000, 4). bucket 번호, 구간 시작값(range_from = 50000 + (bucket − 1) × 50000), 직원 수(employees). bucket순.',
          columns: 'bucket, range_from, employees',
          ordered: true,
          hints: ['width_bucket(salary, 50000, 250000, 4) AS bucket', 'GROUP BY 1 ORDER BY 1', '결과에 없는 bucket 번호와 4보다 큰 bucket 번호가 있는지 살펴보세요.'],
          solution: `SELECT width_bucket(salary, 50000, 250000, 4) AS bucket,
       50000 + (width_bucket(salary, 50000, 250000, 4) - 1) * 50000 AS range_from,
       count(*) AS employees
FROM employees
GROUP BY 1
ORDER BY 1;`,
          explain: '두 가지를 확인하세요. ① 4번 구간(200,000~250,000)에는 아무도 없어서 행이 없습니다. ② 상한과 정확히 같은 250,000은 구간 밖이라 5번(넘침 칸)으로 갑니다. 히스토그램을 그릴 때 빈 칸과 넘침 칸을 놓치면 분포를 잘못 읽습니다.',
        },
      ],
      paper: {
        task: `1. 다섯 값 10, 20, 30, 40, 1000 의 평균과 중앙값을 손으로 구하세요. 어느 쪽이 "전형적인 값"을 더 잘 나타내나요?
2. 네 값 10, 20, 30, 40 에 대해 percentile_cont(0.5)와 percentile_disc(0.5)를 각각 구하세요.
3. 1부터 7까지 7개 행에 ntile(3) OVER (ORDER BY x)를 적용하면 각 행의 번호는? (그룹 크기가 어떻게 나뉘는지 주목)
4. width_bucket(37, 0, 100, 4)는 몇 번 칸인가요?
5. 한 문장으로: NTILE과 width_bucket의 차이는?`,
        verify: `SELECT (SELECT round(avg(x), 1) FROM (VALUES (10),(20),(30),(40),(1000)) t(x)) AS mean_of_5,
       (SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY x) FROM (VALUES (10),(20),(30),(40),(1000)) t(x)) AS median_of_5,
       (SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY x) FROM (VALUES (10),(20),(30),(40)) t(x)) AS cont_of_4,
       (SELECT percentile_disc(0.5) WITHIN GROUP (ORDER BY x) FROM (VALUES (10),(20),(30),(40)) t(x)) AS disc_of_4,
       width_bucket(37, 0, 100, 4) AS bucket_of_37;
SELECT x, ntile(3) OVER (ORDER BY x) AS ntile_3 FROM generate_series(1, 7) AS x;`,
      },
      speak: {
        q: 'Why would you report the median instead of the average, and how do you calculate it in SQL?',
        vocab: [['median', '중앙값'], ['outlier', '이상치 (극단적인 값)'], ['skewed', '한쪽으로 치우친'], ['robust', '(이상치에) 강건한'], ['percentile', '백분위'], ['typical', '전형적인']],
        frames: ['The average is sensitive to …', '… is more robust for skewed data like …', 'In PostgreSQL, I use …'],
        model: 'The average is sensitive to outliers. A few very large orders can pull it up, so it does not describe a typical order. The median is the middle value, so it is more robust for skewed data like revenue or response time. In PostgreSQL, I use PERCENTILE_CONT of 0.5 WITHIN GROUP, ordered by the value. I usually report the median together with the ninetieth percentile. To split customers into equal groups, such as quartiles, I use NTILE.',
        ko: '평균은 이상치에 민감합니다. 아주 큰 주문 몇 건이 평균을 끌어올릴 수 있어서 전형적인 주문을 설명하지 못합니다. 중앙값은 가운데 값이므로 매출이나 응답 시간처럼 치우친 데이터에 더 강건합니다. PostgreSQL에서는 값으로 정렬한 PERCENTILE_CONT 0.5 WITHIN GROUP을 씁니다. 보통 중앙값을 90번째 백분위와 함께 보고합니다. 고객을 사분위처럼 같은 크기의 그룹으로 나눌 때는 NTILE을 씁니다.',
      },
    },

    {
      id: 'a09-dedup-latest',
      title: '중복 제거와 "키별 최신 한 행"',
      en: 'Deduplication and latest record per key',
      minutes: 30,
      cmu: 'L11 Sorting & Aggregation',
      read: `
### 같은 문제의 두 이름
- "고객별 **가장 최근** 주문 한 건"
- "같은 주문 번호가 여러 번 적재됐다. **하나만** 남겨라"

둘 다 **"그룹마다 규칙에 따라 한 행을 고른다"** 는 문제입니다.

### 왜 GROUP BY + max()로는 안 되나
[[SELECT customer_id, max(order_ts)]]는 최신 **시각**은 주지만, 그 주문의 **다른 컬럼**(status, channel)은 주지 못합니다. 집계는 행을 고르는 것이 아니라 값을 계산하는 것이기 때문입니다.

### 방법 1 — ROW_NUMBER (어느 DB에서나)
~~~sql
WITH ranked AS (
  SELECT *, row_number() OVER (PARTITION BY 키 ORDER BY 시각 DESC, id DESC) AS rn
  FROM t
)
SELECT * FROM ranked WHERE rn = 1;
~~~

### 방법 2 — DISTINCT ON (PostgreSQL 전용, 짧다)
~~~sql
SELECT DISTINCT ON (키) *
FROM t
ORDER BY 키, 시각 DESC, id DESC;
~~~
[[DISTINCT ON (키)]]는 키가 같은 행 중 **ORDER BY 순서상 첫 행**만 남깁니다. 규칙: ORDER BY는 반드시 DISTINCT ON에 쓴 식으로 **시작**해야 합니다.

### 꼭 지킬 것
- **타이브레이커**: 시각이 같은 행이 있으면 어느 것이 남을지 실행마다 달라집니다. 고유한 컬럼(id)을 ORDER BY 끝에 추가합니다.
- **키 정규화**: 'a-1010'과 'A-1010', 앞뒤 공백은 다른 키로 취급됩니다. [[upper(trim(key))]]로 맞춘 뒤 중복을 판단합니다.
- [[SELECT DISTINCT]]는 **행 전체**가 같을 때만 지웁니다. 적재 시각이 다르면 중복으로 보지 않습니다.

> 실제로 테이블에서 지울 때: [[DELETE FROM t WHERE id IN (SELECT id FROM ranked WHERE rn > 1)]]. 지우기 전에 같은 조건으로 SELECT count(*)부터 실행하는 습관을 들이세요.
`,
      follow: {
        steps: [
          { say: '먼저 중복이 있는지 확인합니다. "키별 건수가 1보다 큰 것"이 중복 탐지의 기본 쿼리입니다.', sql: `SELECT order_ref, count(*) AS copies
FROM raw_orders_feed
GROUP BY order_ref
HAVING count(*) > 1
ORDER BY order_ref;` },
          { say: '중복된 주문 번호의 행들을 펼쳐 봅니다. rn = 1이 "남길 행"입니다. A-1002는 금액이 나중에 정정되었고, A-1014는 같은 시각에 두 번 들어왔습니다.', sql: `SELECT raw_id, order_ref, amount_text, loaded_at,
       row_number() OVER (PARTITION BY order_ref ORDER BY loaded_at DESC, raw_id DESC) AS rn
FROM raw_orders_feed
WHERE order_ref IN ('A-1001', 'A-1002', 'A-1014')
ORDER BY order_ref, rn;` },
          { say: '일부러 틀려 봅니다. GROUP BY와 max()로 "최신 행의 금액"까지 가져오려는 시도입니다.', sql: `SELECT order_ref, max(loaded_at), amount_text
FROM raw_orders_feed
GROUP BY order_ref;`, expectError: true, note: 'amount_text는 그룹 안에 값이 여러 개일 수 있어 어느 것을 보여줄지 정할 수 없습니다. 집계는 행을 "고르지" 않습니다.' },
          { say: 'DISTINCT ON으로 주문 번호별 최신 한 행만 남깁니다. ORDER BY가 DISTINCT ON의 컬럼으로 시작한다는 점을 보세요.', sql: `SELECT DISTINCT ON (order_ref) order_ref, raw_id, amount_text, loaded_at
FROM raw_orders_feed
WHERE order_ref IS NOT NULL
ORDER BY order_ref, loaded_at DESC, raw_id DESC;` },
          { say: '같은 기법을 큰 테이블에: 고객별 가장 최근 주문 한 건.', sql: `SELECT DISTINCT ON (customer_id) customer_id, order_id, order_ts, status
FROM orders
ORDER BY customer_id, order_ts DESC, order_id DESC
LIMIT 10;` },
        ],
      },
      problems: [
        {
          id: 'a09-p1',
          prompt: '[[raw_orders_feed]]의 중복을 제거하세요. order_ref가 NULL인 행은 제외하고, order_ref는 **대문자로 통일**(upper)한 뒤, 같은 order_ref 중 loaded_at이 가장 늦은 행(같으면 raw_id가 큰 행) **하나만** 남깁니다. order_ref순.',
          columns: 'order_ref, raw_id, amount_text',
          ordered: true,
          hints: ['PARTITION BY upper(order_ref) — 키를 정규화한 값으로 묶습니다.', 'row_number() OVER (PARTITION BY upper(order_ref) ORDER BY loaded_at DESC, raw_id DESC) AS rn', '바깥 쿼리에서 WHERE rn = 1. (DISTINCT ON (upper(order_ref))로도 풀 수 있습니다.)'],
          solution: `SELECT order_ref, raw_id, amount_text
FROM (
  SELECT upper(order_ref) AS order_ref, raw_id, amount_text,
         row_number() OVER (PARTITION BY upper(order_ref)
                            ORDER BY loaded_at DESC, raw_id DESC) AS rn
  FROM raw_orders_feed
  WHERE order_ref IS NOT NULL
) s
WHERE rn = 1
ORDER BY order_ref;`,
          explain: '중복 제거는 "키 정규화 → 순번 → rn = 1"입니다. SELECT DISTINCT는 행 전체가 같아야 지우므로 raw_id나 적재 시각이 다른 중복은 그대로 남습니다.',
          wrong: [`SELECT DISTINCT upper(order_ref) AS order_ref, raw_id, amount_text FROM raw_orders_feed WHERE order_ref IS NOT NULL ORDER BY order_ref`],
        },
        {
          id: 'a09-p2',
          prompt: 'customer_id가 20 이하인 고객 각각의 **가장 최근 완료(completed) 주문** 한 건을 구하세요. 시각이 같으면 order_id가 큰 것. 고객 번호순.',
          columns: 'customer_id, order_id, order_ts',
          ordered: true,
          hints: ['DISTINCT ON (customer_id) … ORDER BY customer_id, order_ts DESC, order_id DESC', "필터(status = 'completed', customer_id <= 20)는 WHERE에 둡니다. 필터가 먼저 적용되고 그 안에서 최신을 고릅니다.", '완료 주문이 없는 고객은 결과에 나오지 않습니다.'],
          solution: `SELECT DISTINCT ON (customer_id) customer_id, order_id, order_ts
FROM orders
WHERE status = 'completed' AND customer_id <= 20
ORDER BY customer_id, order_ts DESC, order_id DESC;`,
          explain: '"최신 주문을 고른 뒤 완료인지 본다"와 "완료 주문 중 최신을 고른다"는 다른 질문입니다. 조건을 WHERE에 두면 후자입니다. 질문을 정확히 읽는 것이 쿼리보다 먼저입니다.',
        },
        {
          id: 'a09-p3',
          prompt: '고객마다 **첫 주문의 채널**과 **가장 최근 주문의 채널**을 비교하세요. 주문이 2건 이상인 고객 수(multi_order_customers)와, 그중 첫 채널과 최근 채널이 **다른** 고객 수(changed)를 한 행으로 구하세요. (동시각이면 order_id로 순서를 정합니다.)',
          columns: 'multi_order_customers, changed',
          hints: ['같은 파티션에 순번을 두 번 매깁니다: 오름차순(rn_first)과 내림차순(rn_last).', 'max(channel) FILTER (WHERE rn_first = 1) AS first_channel, max(channel) FILTER (WHERE rn_last = 1) AS last_channel — 고객별 한 행으로 접습니다.', '마지막: count(*) FILTER (WHERE n >= 2), count(*) FILTER (WHERE n >= 2 AND first_channel <> last_channel)'],
          solution: `WITH ranked AS (
  SELECT customer_id, channel,
         row_number() OVER (PARTITION BY customer_id ORDER BY order_ts, order_id) AS rn_first,
         row_number() OVER (PARTITION BY customer_id ORDER BY order_ts DESC, order_id DESC) AS rn_last
  FROM orders
),
per_customer AS (
  SELECT customer_id,
         count(*) AS n,
         max(channel) FILTER (WHERE rn_first = 1) AS first_channel,
         max(channel) FILTER (WHERE rn_last = 1) AS last_channel
  FROM ranked
  GROUP BY customer_id
)
SELECT count(*) FILTER (WHERE n >= 2) AS multi_order_customers,
       count(*) FILTER (WHERE n >= 2 AND first_channel <> last_channel) AS changed
FROM per_customer;`,
          explain: '"첫 행"과 "마지막 행"을 한 번에 얻으려면 정렬 방향이 반대인 ROW_NUMBER 두 개를 씁니다. 조건부 집계(FILTER)로 고객당 한 행으로 접으면 두 값을 나란히 비교할 수 있습니다.',
        },
      ],
      paper: {
        task: `구독 변경 이력입니다. 사용자별로 **가장 최근 행**을 고르려 합니다 (ts 내림차순, 같으면 id 내림차순).

| id | user | ts | plan |
|---|---|---|---|
| 1 | A | 09:00 | free |
| 2 | A | 11:00 | pro |
| 3 | B | 10:00 | free |
| 4 | A | 11:00 | team |
| 5 | B | 08:00 | pro |

1. 각 행의 rn(row_number)을 손으로 적고, 남는 행(rn = 1)에 동그라미를 치세요.
2. 타이브레이커(id DESC)가 없다면 사용자 A에서 어떤 일이 생길 수 있나요?
3. 종이를 덮고 같은 쿼리를 두 가지로 쓰세요: ROW_NUMBER 방식과 DISTINCT ON 방식.
4. 한 문장으로: GROUP BY user + max(ts)만으로는 왜 plan을 가져올 수 없나요?`,
        verify: `WITH t(id, usr, ts, plan) AS (VALUES
  (1,'A',time '09:00','free'),(2,'A',time '11:00','pro'),(3,'B',time '10:00','free'),
  (4,'A',time '11:00','team'),(5,'B',time '08:00','pro'))
SELECT id, usr, ts, plan,
       row_number() OVER (PARTITION BY usr ORDER BY ts DESC, id DESC) AS rn
FROM t
ORDER BY usr, rn;`,
      },
      speak: {
        q: 'How do you get the latest record for each user from a table that has many versions per user?',
        vocab: [['latest record', '가장 최근 레코드'], ['duplicate', '중복 (행)'], ['tie-breaker', '타이브레이커 (동점을 가르는 기준)'], ['deterministic', '결정적인 (항상 같은 결과)'], ['descending', '내림차순'], ['keep only', '~만 남기다']],
        frames: ['I use ROW_NUMBER with PARTITION BY … and ORDER BY …', 'I always add … so the result is deterministic.', '… is not enough, because …'],
        model: 'I use ROW_NUMBER with PARTITION BY the user and ORDER BY the timestamp descending. Then I keep only the rows where the row number is one. I always add a tie-breaker column to the ORDER BY, so the result is deterministic. In PostgreSQL, I can also use DISTINCT ON, which is shorter. A simple GROUP BY with MAX is not enough, because it returns the latest timestamp but not the other columns of that row. Removing duplicates is the same pattern.',
        ko: '사용자로 PARTITION BY 하고 타임스탬프 내림차순으로 ORDER BY 한 ROW_NUMBER를 씁니다. 그다음 행 번호가 1인 행만 남깁니다. 결과가 결정적이 되도록 항상 ORDER BY에 타이브레이커 컬럼을 추가합니다. PostgreSQL에서는 더 짧은 DISTINCT ON도 쓸 수 있습니다. 단순한 GROUP BY와 MAX로는 충분하지 않습니다. 최신 타임스탬프는 돌려주지만 그 행의 다른 컬럼은 주지 않기 때문입니다. 중복 제거도 같은 패턴입니다.',
      },
    },

    {
      id: 'a10-metric-traps',
      title: '지표 함정 — fan-out, 평균의 평균, 소계',
      en: 'Metric traps: fan-out, average of averages, and subtotals',
      minutes: 40,
      cmu: 'L12 Join Algorithms',
      read: `
### 함정 1 — fan-out: 조인이 행을 부풀린다
주문 1건에 상품 라인이 3줄, 결제가 2건이면 세 테이블을 한꺼번에 조인한 결과는 **3 × 2 = 6행**입니다. 그 위에서 [[sum(payment.amount)]]를 하면 결제 금액이 3번씩, [[sum(라인 매출)]]은 2번씩 더해집니다.

오류가 나지 않고 **그럴듯한 큰 숫자**가 나오기 때문에 가장 위험한 버그입니다.

**규칙: 자식 테이블은 부모의 grain으로 먼저 집계한 뒤 조인한다.**

~~~sql
WITH items AS (SELECT order_id, sum(...) AS items_total FROM order_items GROUP BY order_id),
     pays  AS (SELECT order_id, sum(amount) AS paid   FROM payments    GROUP BY order_id)
SELECT ...
FROM orders o
JOIN items USING (order_id)     -- 1:1
JOIN pays  USING (order_id);    -- 1:1
~~~

진단법: 조인 전후로 [[count(*)]]와 [[count(DISTINCT order_id)]]를 비교한다. 둘이 다르면 fan-out입니다.

> [[sum(DISTINCT amount)]]나 SELECT DISTINCT로 덮지 마세요. 금액이 우연히 같은 정상 행까지 지워져서 이번에는 **작게** 틀립니다.

### 함정 2 — 평균의 평균
채널별 평균 주문 금액 세 개를 다시 평균 내면 전체 평균이 **아닙니다**. 주문이 100건인 채널과 10,000건인 채널에 같은 무게를 주기 때문입니다. 전체 평균은 원본 행에서 다시 계산하거나 [[sum(합계) / sum(건수)]]로 구합니다. 비율(전환율, 취소율)도 마찬가지입니다.

### 소계와 총계를 한 번에: ROLLUP / GROUPING SETS
~~~sql
GROUP BY ROLLUP (channel)                    -- 채널별 + 전체
GROUP BY ROLLUP (channel, status)            -- (채널, 상태) + 채널 소계 + 전체
GROUP BY GROUPING SETS ((channel), (status), ())   -- 원하는 조합만
~~~
- 소계 행에서는 묶이지 않은 컬럼이 **NULL**로 나옵니다. [[coalesce(channel, 'ALL')]]로 라벨을 붙입니다.
- [[grouping(channel)]]은 그 행이 소계 행이면 1입니다. 정렬(소계를 맨 아래로)과, 원래 NULL인 데이터와의 구분에 씁니다.
- 소계는 **원본 행에서 다시 집계**되므로 평균의 평균 함정이 없습니다.

### 숫자를 내보내기 전 체크리스트
1. 각 테이블의 한 행은 무엇인가(grain)?
2. 조인마다 1:1인가 1:N인가?
3. 총합이 신뢰하는 숫자(원본 테이블 단독 합계)와 맞는가?
`,
      follow: {
        steps: [
          { say: '기준이 되는 "진짜 숫자"부터 구합니다. 승인(captured)된 결제 금액의 총합입니다. 이 숫자를 기억하세요.', sql: `SELECT round(sum(amount), 2) AS paid_true, count(*) AS payments
FROM payments
WHERE status = 'captured';` },
          { say: '이제 주문·주문상세·결제를 한꺼번에 조인해서 같은 합계를 구합니다. 실행 전에 예측: 숫자가 같을까요, 커질까요, 작아질까요?', sql: `SELECT round(sum(p.amount), 2) AS paid_wrong, count(*) AS joined_rows
FROM orders o
JOIN order_items i ON i.order_id = o.order_id
JOIN payments p    ON p.order_id = o.order_id
WHERE p.status = 'captured';`, note: '몇 배로 커졌습니다. 오류 메시지는 없습니다. 이것이 fan-out입니다.' },
          { say: '주문 한 건으로 원인을 눈으로 확인합니다. 분할 결제된 주문 하나를 골라 조인 결과를 펼칩니다. 같은 결제 금액이 몇 번 반복되나요?', sql: `SELECT o.order_id, i.line_no, p.payment_id, p.amount
FROM orders o
JOIN order_items i ON i.order_id = o.order_id
JOIN payments p    ON p.order_id = o.order_id
WHERE o.order_id = (
  SELECT p2.order_id
  FROM payments p2
  JOIN order_items i2 ON i2.order_id = p2.order_id
  GROUP BY p2.order_id
  HAVING count(DISTINCT p2.payment_id) > 1 AND count(DISTINCT i2.line_no) > 1
  ORDER BY p2.order_id
  LIMIT 1
)
ORDER BY i.line_no, p.payment_id;`, note: '라인 수 × 결제 수만큼 행이 생기고, 같은 결제 금액이 라인 수만큼 반복됩니다. 분할 결제는 두 금액이 같은 경우가 많아서 sum(DISTINCT amount)로 "고치면" 이번에는 정상 결제 하나가 통째로 사라집니다.' },
          { say: '고칩니다. 자식 테이블을 주문 단위로 먼저 집계하고 1:1로 조인합니다. paid가 1단계의 숫자와 같은지 확인하세요.', sql: `WITH items AS (
  SELECT order_id, sum(quantity * unit_price * (1 - discount_pct)) AS items_total
  FROM order_items
  GROUP BY order_id
),
pays AS (
  SELECT order_id, sum(amount) AS paid
  FROM payments
  WHERE status = 'captured'
  GROUP BY order_id
)
SELECT count(*) AS orders,
       round(sum(items.items_total), 2) AS items_total,
       round(sum(pays.paid), 2) AS paid
FROM orders o
JOIN items USING (order_id)
JOIN pays  USING (order_id);` },
          { say: '평균의 평균과 ROLLUP. 주문의 라인 수(장바구니 크기)별 평균 주문 금액과 전체(ALL) 행을 한 번에 구하고, 이어서 "그룹 평균들의 평균"과 "주문 수로 가중한 평균"을 나란히 계산합니다. 실행 전에 예측: 두 값 중 어느 쪽이 ALL 행과 같을까요?', sql: `WITH order_totals AS (   -- 한 행 = 완료 주문 1건
  SELECT o.order_id, count(*) AS lines,
         sum(i.quantity * i.unit_price * (1 - i.discount_pct)) AS total
  FROM orders o
  JOIN order_items i ON i.order_id = o.order_id
  WHERE o.status = 'completed'
  GROUP BY o.order_id
)
SELECT coalesce(lines::text, 'ALL') AS lines,
       count(*) AS orders,
       round(avg(total), 2) AS avg_order_value
FROM order_totals
GROUP BY ROLLUP (lines)
ORDER BY grouping(lines), lines;

WITH order_totals AS (
  SELECT o.order_id, count(*) AS lines,
         sum(i.quantity * i.unit_price * (1 - i.discount_pct)) AS total
  FROM orders o
  JOIN order_items i ON i.order_id = o.order_id
  WHERE o.status = 'completed'
  GROUP BY o.order_id
),
per_group AS (
  SELECT lines, count(*) AS orders, avg(total) AS avg_total
  FROM order_totals
  GROUP BY lines
)
SELECT round(avg(avg_total), 2) AS average_of_averages,
       round(sum(orders * avg_total) / sum(orders), 2) AS weighted_average
FROM per_group;`, note: '가중 평균만 ALL 행과 일치합니다. 평균의 평균은 주문 수가 적은 그룹(라인이 많은 큰 주문)에도 같은 무게를 주기 때문에 전체 평균을 과대평가합니다.' },
        ],
      },
      problems: [
        {
          id: 'a10-p1',
          prompt: '**완료 주문**에 대해 채널별로 주문 수(orders), 상품 금액 합계(items_total), 결제 금액 합계(paid)를 구하세요. 금액은 소수 둘째 자리. fan-out이 없어야 합니다. 채널 이름순.',
          columns: 'channel, orders, items_total, paid',
          ordered: true,
          hints: ['order_items와 payments를 각각 order_id 단위로 먼저 집계하는 CTE 두 개를 만듭니다.', '그다음 orders에 두 CTE를 조인합니다 (둘 다 1:1).', '검산: paid는 items_total보다 배송비만큼만 커야 합니다. 몇 배씩 차이 나면 fan-out입니다.'],
          solution: `WITH items AS (
  SELECT order_id, sum(quantity * unit_price * (1 - discount_pct)) AS items_total
  FROM order_items
  GROUP BY order_id
),
pays AS (
  SELECT order_id, sum(amount) AS paid
  FROM payments
  GROUP BY order_id
)
SELECT o.channel,
       count(*) AS orders,
       round(sum(items.items_total), 2) AS items_total,
       round(sum(pays.paid), 2) AS paid
FROM orders o
JOIN items USING (order_id)
JOIN pays  USING (order_id)
WHERE o.status = 'completed'
GROUP BY o.channel
ORDER BY o.channel;`,
          explain: '사전 집계 후 조인하면 한 주문이 정확히 한 행이므로 count(*)가 곧 주문 수이고 합계도 부풀지 않습니다. 직접 조인하고 count(DISTINCT)로 건수만 맞추는 것은 합계의 오류를 숨길 뿐입니다.',
          wrong: [`SELECT o.channel, count(DISTINCT o.order_id) AS orders, round(sum(i.quantity * i.unit_price * (1 - i.discount_pct)), 2) AS items_total, round(sum(p.amount), 2) AS paid FROM orders o JOIN order_items i ON i.order_id = o.order_id JOIN payments p ON p.order_id = o.order_id WHERE o.status = 'completed' GROUP BY o.channel ORDER BY o.channel`],
        },
        {
          id: 'a10-p2',
          prompt: '**완료 주문**의 국가별(고객의 country) 주문 수(orders)와 평균 주문 금액(avg_order_value, 소수 둘째 자리)을 구하고, 맨 아래에 전체를 나타내는 행(country = \'ALL\')을 추가하세요. 국가 코드순, ALL은 마지막.',
          columns: 'country, orders, avg_order_value',
          ordered: true,
          hints: ['CTE: 주문별 금액과 그 고객의 country (한 행 = 주문 1건).', "GROUP BY ROLLUP (country) 와 coalesce(country, 'ALL')", 'ORDER BY grouping(country), country — 소계 행(grouping = 1)이 맨 아래로 갑니다.'],
          solution: `WITH order_totals AS (
  SELECT o.order_id, c.country,
         sum(i.quantity * i.unit_price * (1 - i.discount_pct)) AS total
  FROM orders o
  JOIN customers c   ON c.customer_id = o.customer_id
  JOIN order_items i ON i.order_id = o.order_id
  WHERE o.status = 'completed'
  GROUP BY o.order_id, c.country
)
SELECT coalesce(country, 'ALL') AS country,
       count(*) AS orders,
       round(avg(total), 2) AS avg_order_value
FROM order_totals
GROUP BY ROLLUP (country)
ORDER BY grouping(country), country;`,
          explain: 'ROLLUP의 전체 행은 원본 주문에서 다시 평균을 내므로 주문 수로 가중된 올바른 평균입니다. 국가별 평균 다섯 개를 평균 내면 주문이 적은 국가가 과대 대표됩니다.',
          wrong: [`WITH order_totals AS (SELECT o.order_id, c.country, sum(i.quantity * i.unit_price * (1 - i.discount_pct)) AS total FROM orders o JOIN customers c ON c.customer_id = o.customer_id JOIN order_items i ON i.order_id = o.order_id WHERE o.status = 'completed' GROUP BY o.order_id, c.country), per_country AS (SELECT country, count(*) AS orders, avg(total) AS a FROM order_totals GROUP BY country) SELECT country, orders, avg_order_value FROM (SELECT country, orders, round(a, 2) AS avg_order_value, 0 AS is_total FROM per_country UNION ALL SELECT 'ALL', sum(orders), round(avg(a), 2), 1 FROM per_country) s ORDER BY is_total, country`],
        },
        {
          id: 'a10-p3',
          prompt: '**2025년 주문**(모든 상태)의 건수를 한 쿼리로 세 가지 수준에서 구하세요: (channel, status) 조합별, channel별 소계, 전체 합계. 소계·합계 행에서 비는 칸은 \'ALL\'로 채웁니다. 행 순서는 상관없습니다.',
          columns: 'channel, status, orders',
          hints: ['GROUP BY ROLLUP (channel, status)는 (channel, status), (channel), () 세 수준을 만듭니다.', "coalesce(channel, 'ALL'), coalesce(status, 'ALL')", "기간: order_ts >= '2025-01-01' AND order_ts < '2026-01-01'"],
          solution: `SELECT coalesce(channel, 'ALL') AS channel,
       coalesce(status, 'ALL') AS status,
       count(*) AS orders
FROM orders
WHERE order_ts >= '2025-01-01' AND order_ts < '2026-01-01'
GROUP BY ROLLUP (channel, status);`,
          explain: 'ROLLUP (a, b)는 오른쪽부터 계층적으로 접습니다: (a, b) → (a) → (). status별 소계까지 원하면 CUBE (a, b)나 GROUPING SETS로 조합을 직접 지정합니다. UNION ALL 세 번보다 짧고 테이블을 한 번만 읽습니다.',
        },
      ],
      paper: {
        task: `**A. fan-out** — 주문 O1 하나에 상품 라인 2줄과 결제 2건이 있습니다.

| items: order | amount |
|---|---|
| O1 | 10 |
| O1 | 20 |

| pays: order | amount |
|---|---|
| O1 | 15 |
| O1 | 15 |

1. items JOIN pays ON order 의 결과 행을 모두 적으세요. 몇 행인가요?
2. 그 결과에서 sum(items.amount)와 sum(pays.amount)를 계산하세요. 진짜 값(30, 30)과 비교하면?
3. sum(DISTINCT pays.amount)로 "고치면" 결제 합계는 얼마가 되나요? 왜 이것도 틀렸나요?

**B. 평균의 평균** — A 채널: 주문 2건, 평균 100. B 채널: 주문 8건, 평균 50.

4. 두 평균의 평균은? 전체 주문 10건의 진짜 평균은?
5. 종이를 덮고 "사전 집계 후 조인" 패턴(CTE 두 개 + 조인)을 외워서 쓰세요.`,
        verify: `WITH items(order_id, amount) AS (VALUES ('O1',10),('O1',20)),
     pays(order_id, amount)  AS (VALUES ('O1',15),('O1',15))
SELECT count(*) AS joined_rows,
       sum(i.amount) AS items_sum_wrong,
       sum(p.amount) AS paid_sum_wrong,
       sum(DISTINCT p.amount) AS paid_sum_distinct,
       (SELECT sum(amount) FROM items) AS items_true,
       (SELECT sum(amount) FROM pays) AS paid_true
FROM items i
JOIN pays p USING (order_id);
WITH g(channel, orders, avg_value) AS (VALUES ('A',2,100.0),('B',8,50.0))
SELECT avg(avg_value) AS average_of_averages,
       sum(orders * avg_value) / sum(orders) AS true_average
FROM g;`,
      },
      speak: {
        q: 'After you added a join to your revenue query, the total doubled. What happened, and how do you fix it?',
        vocab: [['fan-out', '팬아웃 (조인으로 행이 불어남)'], ['grain', '그레인 (한 행이 나타내는 단위)'], ['repeat / duplicate', '반복하다 / 중복시키다'], ['aggregate first', '먼저 집계하다'], ['row count', '행 수'], ['hide the problem', '문제를 가리다']],
        frames: ['This is a … problem. The new table has …', 'To find it, I compare … before and after …', 'To fix it, I … first, and then I join.'],
        model: 'This is a fan-out problem. The new table has several rows for each order, so the join repeats every order row. When I sum the repeated rows, the total is too high. To find it, I compare the row count before and after the join. To fix it, I aggregate the child table to one row per order first, and then I join. I do not use DISTINCT to hide the problem. In general, I always check the grain of each table before I join.',
        ko: '이것은 팬아웃 문제입니다. 새 테이블에는 주문마다 여러 행이 있어서 조인이 모든 주문 행을 반복시킵니다. 반복된 행을 합산하면 총합이 너무 커집니다. 찾아내려면 조인 전후의 행 수를 비교합니다. 고치려면 자식 테이블을 먼저 주문당 한 행으로 집계한 다음 조인합니다. DISTINCT로 문제를 가리지 않습니다. 일반적으로 저는 조인하기 전에 항상 각 테이블의 그레인을 확인합니다.',
      },
    },
  ],
};
