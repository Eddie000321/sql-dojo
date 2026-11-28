// 트랙 2 — 데이터 엔지니어. 본문 표기: **굵게**, [[인라인 코드]], ~~~sql 코드 블록 ~~~, | 표 |, > 주의

// 제약 동작을 "행동"으로 검사하기 위한 도우미: 문장을 실행해 보고 성공/위반 종류를 돌려줍니다.
const TRY_SQL = `
CREATE FUNCTION try_sql(stmt text) RETURNS text LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE stmt;
  RETURN 'ok';
EXCEPTION WHEN OTHERS THEN
  RETURN CASE SQLSTATE
    WHEN '23502' THEN 'not_null_violation'
    WHEN '23503' THEN 'foreign_key_violation'
    WHEN '23505' THEN 'unique_violation'
    WHEN '23514' THEN 'check_violation'
    ELSE 'error ' || SQLSTATE END;
END $$;
`;

const ENROLL_DDL = `
CREATE TABLE enrollments_wide (
  student_id int, student_name text,
  course_id text, course_title text,
  instructor text, instructor_office text,
  grade text
);
`;

// 스타 스키마 문제용 준비: 날짜 차원, 상품 차원, 주문 라인 grain의 팩트
const STAR_SETUP = `
CREATE TABLE dim_date AS
SELECT d::date AS date_key,
       extract(year FROM d)::int AS year,
       extract(quarter FROM d)::int AS quarter,
       extract(month FROM d)::int AS month,
       extract(isodow FROM d) IN (6, 7) AS is_weekend
FROM generate_series(date '2023-01-01', date '2025-12-31', interval '1 day') AS d;

CREATE TABLE dim_product AS
SELECT p.product_id, p.name AS product_name, c.name AS category,
       coalesce(c2.name, c1.name, c.name) AS department
FROM products p
JOIN categories c ON c.category_id = p.category_id
LEFT JOIN categories c1 ON c1.category_id = c.parent_id
LEFT JOIN categories c2 ON c2.category_id = c1.parent_id;

CREATE TABLE fact_sales AS
SELECT i.order_id, i.line_no, o.order_ts::date AS date_key,
       o.customer_id, i.product_id, i.quantity,
       round(i.quantity * i.unit_price * (1 - i.discount_pct), 2) AS revenue
FROM order_items i
JOIN orders o ON o.order_id = i.order_id
WHERE o.status = 'completed';
`;

const DW_DDL = `
CREATE TABLE orders_dw (
  order_id int PRIMARY KEY, customer_id int NOT NULL,
  order_ts timestamp NOT NULL, status text NOT NULL
);
CREATE TABLE etl_watermark (pipeline text PRIMARY KEY, last_ts timestamp NOT NULL);
`;

const EVENTS_P_SETUP = `
CREATE TABLE events_p (
  event_id bigint NOT NULL, user_id int NOT NULL,
  event_time timestamp NOT NULL, event_type text NOT NULL
) PARTITION BY RANGE (event_time);
CREATE TABLE events_p_2025_q1 PARTITION OF events_p FOR VALUES FROM ('2025-01-01') TO ('2025-04-01');
CREATE TABLE events_p_2025_q2 PARTITION OF events_p FOR VALUES FROM ('2025-04-01') TO ('2025-07-01');
CREATE TABLE events_p_2025_q3 PARTITION OF events_p FOR VALUES FROM ('2025-07-01') TO ('2025-10-01');
CREATE TABLE events_p_2025_q4 PARTITION OF events_p FOR VALUES FROM ('2025-10-01') TO ('2026-01-01');
INSERT INTO events_p SELECT event_id, user_id, event_time, event_type FROM events;
`;

export default {
  id: 't2',
  title: '데이터 엔지니어',
  en: 'Data Engineer',
  blurb: '테이블 설계, 정제, 멱등 적재, 이력 관리, 데이터 테스트. "쿼리를 쓰는 사람"에서 "믿을 수 있는 테이블을 만드는 사람"으로.',
  goal: '졸업 기준: 더러운 원천 테이블을 받아 ① 정제 쿼리 ② 제약이 걸린 타깃 테이블 ③ 두 번 실행해도 안전한 upsert 적재 ④ 데이터 테스트 3개를 문서 없이 30분 안에 작성하고, 멱등성·증분 적재·SCD Type 2·스타 스키마를 영어로 각 1분씩 설명할 수 있다.',
  lessons: [
    {
      id: 'e01-ddl-constraints',
      title: '타입과 제약조건 — 데이터 품질의 첫 방어선',
      en: 'Data types and constraints',
      minutes: 35,
      cmu: 'L01 Relational Model',
      read: `
### 타입 선택이 첫 번째 품질 결정이다
| 담을 것 | 권장 타입 | 흔한 실수 |
|---|---|---|
| 돈, 정확한 소수 | [[numeric(12,2)]] | [[float]] — 0.1을 정확히 표현하지 못한다 |
| 시각 | [[timestamp]] / [[timestamptz]] | text로 저장 → 정렬·범위 조건이 깨진다 |
| 날짜 | [[date]] | 'YYYYMMDD' 정수 |
| 참/거짓 | [[boolean]] | 'Y' / 'N' 문자열 |
| 식별자 | [[int]] / [[bigint]] | 이메일처럼 바뀔 수 있는 값을 키로 |

### 다섯 가지 제약
| 제약 | 보장하는 것 | 꼭 기억할 점 |
|---|---|---|
| [[NOT NULL]] | 값이 반드시 있다 | |
| [[PRIMARY KEY]] | 행을 유일하게 식별 | UNIQUE + NOT NULL, 테이블당 하나 |
| [[UNIQUE]] | 중복이 없다 | **NULL은 여러 개 허용** |
| [[FOREIGN KEY]] | 가리키는 행이 실제로 존재 (참조 무결성) | 참조하는 쪽 컬럼에 인덱스를 자동으로 만들어 주지 않는다 |
| [[CHECK]] | 행 단위 규칙 | **조건이 NULL이면 통과** |

### 왜 애플리케이션 코드가 아니라 DB에 거는가
코드의 검증은 "그 코드를 지나간 쓰기"만 막습니다. 제약은 배치 작업, 수동 UPDATE, 다른 서비스까지 **모든 경로**를 막습니다. 나쁜 데이터는 들어온 뒤에 찾아 고치는 것보다, 못 들어오게 하는 편이 훨씬 쌉니다.

> 면접 단골: "PRIMARY KEY와 UNIQUE의 차이는?" — NULL 허용 여부, 테이블당 개수, 그리고 FK가 기본으로 참조하는 대상이라는 점.

> 분석용 웨어하우스(BigQuery, Snowflake, Redshift)는 PK/FK를 선언만 받고 **강제하지 않는** 경우가 많습니다. 그래서 e10 레슨의 데이터 테스트가 필요합니다.
`,
      follow: {
        steps: [
          { say: '제약을 갖춘 쿠폰 테이블을 만듭니다. 컬럼 제약(한 컬럼)과 테이블 제약(여러 컬럼, 마지막 CHECK)의 위치 차이를 보세요.', sql: `CREATE TABLE coupons (
  coupon_code  text PRIMARY KEY,
  discount_pct numeric(4,2) NOT NULL CHECK (discount_pct > 0 AND discount_pct < 1),
  valid_from   date NOT NULL,
  valid_to     date NOT NULL,
  max_uses     int CHECK (max_uses > 0),
  CHECK (valid_to >= valid_from)
);` },
          { say: '정상 데이터를 넣습니다. 첫 행의 max_uses는 NULL입니다. 실행 전에 예측: CHECK (max_uses > 0)를 통과할까요?', sql: `INSERT INTO coupons VALUES
  ('WELCOME10', 0.10, '2023-06-01', '2026-12-31', NULL),
  ('SUMMER15',  0.15, '2025-06-01', '2025-08-31', 5000);

SELECT * FROM coupons;`, note: '통과합니다. NULL > 0 은 UNKNOWN이고, CHECK는 FALSE일 때만 거부합니다. "값이 있어야 한다"는 NOT NULL이 따로 맡습니다.' },
          { say: '규칙을 어겨 봅니다. 할인율 150%.', sql: `INSERT INTO coupons VALUES ('BAD150', 1.50, '2025-01-01', '2025-12-31', 10);`, expectError: true, note: '오류 메시지에 위반한 제약의 이름(coupons_discount_pct_check)이 나옵니다. 제약에 이름이 있으면 장애 때 원인을 바로 알 수 있습니다.' },
          { say: 'FOREIGN KEY: 존재하지 않는 고객의 주문은 들어갈 수 없습니다.', sql: `INSERT INTO orders (order_id, customer_id, order_ts, status, channel)
VALUES (900001, 999999, '2025-12-31 10:00', 'completed', 'web');`, expectError: true },
          { say: '돈을 float에 담으면 안 되는 이유. 실행 전에 예측: 0.1 + 0.2 = 0.3 일까요?', sql: `SELECT 0.1::float8 + 0.2::float8 AS float_sum,
       0.1::numeric + 0.2::numeric AS numeric_sum,
       (0.1::float8 + 0.2::float8 = 0.3::float8) AS float_equal;` },
        ],
      },
      problems: [
        {
          id: 'e01-p1',
          prompt: `상품 리뷰 테이블 **reviews**를 만드세요.

- review_id — 정수, 기본 키 (값은 직접 넣습니다)
- product_id — products 참조, 필수
- customer_id — customers 참조, 필수
- rating — 1~5 정수, 필수
- body — 텍스트, 없어도 됨
- created_at — timestamp, 필수
- 한 고객은 한 상품에 리뷰를 **하나만** 쓸 수 있습니다.

채점은 테이블에 여러 INSERT를 시도해 각 제약이 실제로 막는지 확인합니다.`,
          setup: TRY_SQL,
          check: `SELECT label, try_sql(stmt) AS result
FROM (VALUES
  (1, 'valid row',                 'INSERT INTO reviews (review_id, product_id, customer_id, rating, body, created_at) VALUES (1, 1, 1, 5, ''great'', ''2025-01-01'')'),
  (2, 'body is NULL',              'INSERT INTO reviews (review_id, product_id, customer_id, rating, body, created_at) VALUES (2, 2, 1, 4, NULL, ''2025-01-02'')'),
  (3, 'duplicate review_id',       'INSERT INTO reviews (review_id, product_id, customer_id, rating, body, created_at) VALUES (1, 3, 1, 4, NULL, ''2025-01-03'')'),
  (4, 'rating 6',                  'INSERT INTO reviews (review_id, product_id, customer_id, rating, body, created_at) VALUES (3, 3, 1, 6, NULL, ''2025-01-03'')'),
  (5, 'rating 0',                  'INSERT INTO reviews (review_id, product_id, customer_id, rating, body, created_at) VALUES (4, 3, 1, 0, NULL, ''2025-01-03'')'),
  (6, 'unknown product',           'INSERT INTO reviews (review_id, product_id, customer_id, rating, body, created_at) VALUES (5, 9999, 1, 3, NULL, ''2025-01-03'')'),
  (7, 'unknown customer',          'INSERT INTO reviews (review_id, product_id, customer_id, rating, body, created_at) VALUES (6, 1, 99999, 3, NULL, ''2025-01-03'')'),
  (8, 'rating is NULL',            'INSERT INTO reviews (review_id, product_id, customer_id, rating, body, created_at) VALUES (7, 4, 1, NULL, NULL, ''2025-01-03'')'),
  (9, 'second review, same pair',  'INSERT INTO reviews (review_id, product_id, customer_id, rating, body, created_at) VALUES (8, 1, 1, 2, NULL, ''2025-01-04'')')
) AS t(n, label, stmt)
ORDER BY n;`,
          ordered: true,
          hints: ['컬럼 제약: review_id int PRIMARY KEY, product_id int NOT NULL REFERENCES products(product_id)', 'rating int NOT NULL CHECK (rating BETWEEN 1 AND 5)', '"한 고객·한 상품에 하나"는 두 컬럼에 걸리는 테이블 제약: UNIQUE (product_id, customer_id)'],
          solution: `CREATE TABLE reviews (
  review_id   int PRIMARY KEY,
  product_id  int NOT NULL REFERENCES products(product_id),
  customer_id int NOT NULL REFERENCES customers(customer_id),
  rating      int NOT NULL CHECK (rating BETWEEN 1 AND 5),
  body        text,
  created_at  timestamp NOT NULL,
  UNIQUE (product_id, customer_id)
);`,
          explain: '업무 규칙 한 줄이 제약 하나가 됩니다. rating에 NOT NULL이 없으면 CHECK는 NULL을 통과시킨다는 점(8번 시도)을 확인하세요.',
          wrong: [`CREATE TABLE reviews (review_id int PRIMARY KEY, product_id int REFERENCES products(product_id), customer_id int REFERENCES customers(customer_id), rating int CHECK (rating BETWEEN 1 AND 5), body text, created_at timestamp)`],
        },
        {
          id: 'e01-p2',
          prompt: '이미 있는 **products** 테이블에 "원가(cost)는 가격(price)보다 클 수 없다"는 규칙을 제약으로 추가하세요. 원가와 가격이 **같은 것은 허용**합니다.',
          setup: TRY_SQL,
          check: `SELECT label, try_sql(stmt) AS result
FROM (VALUES
  (1, 'cost below price',    'UPDATE products SET cost = price - 1 WHERE product_id = 1'),
  (2, 'cost equal to price', 'UPDATE products SET cost = price WHERE product_id = 2'),
  (3, 'cost above price',    'UPDATE products SET cost = price + 1 WHERE product_id = 3')
) AS t(n, label, stmt)
ORDER BY n;`,
          ordered: true,
          hints: ['ALTER TABLE products ADD CONSTRAINT 이름 CHECK (조건);', '제약을 추가하는 순간 기존 행 전체가 검사됩니다. 위반 행이 있으면 ALTER가 실패합니다.', '같은 것은 허용이므로 <= 입니다.'],
          solution: `ALTER TABLE products
  ADD CONSTRAINT products_cost_le_price CHECK (cost <= price);`,
          explain: '제약에 직접 이름을 붙이면 오류 메시지와 마이그레이션에서 다루기 쉽습니다. 운영 중인 큰 테이블에서는 NOT VALID로 먼저 추가하고 나중에 VALIDATE 하는 방법으로 잠금 시간을 줄입니다.',
          wrong: [`ALTER TABLE products ADD CONSTRAINT c CHECK (cost < price)`],
        },
      ],
      paper: {
        task: `1. 종이를 덮고 다음 두 테이블의 CREATE TABLE 문을 써 보세요. 다섯 가지 제약이 모두 한 번 이상 나와야 합니다.
   - authors(author_id, name, email) — 이메일은 중복 불가
   - books(book_id, author_id, title, price, published_on) — 가격은 0보다 커야 함

2. 아래 질문에 한 문장씩 답하세요.
   - UNIQUE 컬럼에 NULL을 두 번 넣으면 어떻게 되는가?
   - CHECK (price > 0) 인 컬럼에 NULL을 넣으면 어떻게 되는가?
   - PRIMARY KEY와 UNIQUE NOT NULL은 무엇이 다른가?

3. "손으로 푼 답 확인"을 실행해 2번의 처음 두 답을 확인하세요.`,
        verify: `SELECT (NULL > 0) AS check_condition_for_null,
       (NULL = NULL) AS are_two_nulls_equal,
       count(*) AS customers, count(email) AS non_null_emails, count(DISTINCT email) AS distinct_emails
FROM customers;`,
      },
      speak: {
        q: 'What kinds of constraints can you put on a table, and why should they live in the database and not only in application code?',
        vocab: [['constraint', '제약조건'], ['referential integrity', '참조 무결성'], ['enforce', '강제하다'], ['reject', '거부하다'], ['write path', '쓰기 경로'], ['duplicate', '중복']],
        frames: ['There are five main kinds: …', '… makes sure that …', 'I put these rules in the database because …'],
        model: 'There are five main kinds of constraints. NOT NULL means a value is required. A primary key identifies each row, so it is unique and not null. A unique constraint prevents duplicates, and a foreign key makes sure that the referenced row exists. A check constraint enforces a simple rule, for example that a price is positive. I put these rules in the database because every write path has to pass them, not only my application. It is much cheaper to reject bad data than to clean it later.',
        ko: '제약조건에는 크게 다섯 가지가 있습니다. NOT NULL은 값이 반드시 필요하다는 뜻입니다. 기본 키는 각 행을 식별하므로 유일하고 NULL이 아닙니다. UNIQUE 제약은 중복을 막고, 외래 키는 참조되는 행이 존재함을 보장합니다. CHECK 제약은 가격이 양수여야 한다는 것 같은 단순한 규칙을 강제합니다. 저는 이런 규칙을 데이터베이스에 둡니다. 제 애플리케이션뿐 아니라 모든 쓰기 경로가 그 규칙을 통과해야 하기 때문입니다. 나쁜 데이터는 나중에 정제하는 것보다 거부하는 편이 훨씬 쌉니다.',
      },
    },

    {
      id: 'e02-normalization',
      title: '정규화 — 한 사실은 한 곳에만',
      en: 'Normalization and functional dependencies',
      minutes: 40,
      read: `
### 중복 저장이 만드는 세 가지 이상 현상 (anomaly)
주문 줄마다 고객의 도시가 복사되어 있는 넓은 테이블을 떠올리세요.
- **갱신 이상(update anomaly)** — 고객이 이사하면 모든 줄을 고쳐야 한다. 하나라도 빠지면 같은 고객의 도시가 두 개가 된다.
- **삽입 이상(insert anomaly)** — 아직 주문이 없는 고객은 저장할 자리가 없다.
- **삭제 이상(delete anomaly)** — 마지막 주문을 지우면 고객 정보까지 사라진다.

### 함수 종속 (functional dependency)
[[X → Y]]: X 값이 같으면 Y 값도 반드시 같다. 예: [[customer_id → city]]. 정규화는 "키가 아닌 것에 종속된 컬럼"을 찾아 **그 결정자를 키로 하는 테이블로 떼어내는** 작업입니다.

| 정규형 | 규칙 | 위반 예 |
|---|---|---|
| 1NF | 한 칸에 값 하나, 반복 그룹 없음 | tags = 'a,b,c' / phone1, phone2 컬럼 |
| 2NF | 복합 키의 **일부**에만 종속된 컬럼이 없다 | 키가 (order_id, line_no)인데 order_ts는 order_id만으로 정해짐 |
| 3NF | 키가 아닌 컬럼끼리 종속이 없다 (이행 종속) | customer_id → city → country |
| BCNF | 모든 결정자가 후보 키다 | 3NF의 엄격한 버전 |

외우는 문장: **"The key, the whole key, and nothing but the key."** (키에, 키 전체에, 오직 키에만 종속)

### 데이터로 FD 확인하기
~~~sql
SELECT x FROM t GROUP BY x HAVING count(DISTINCT y) > 1;
-- 0행이면 현재 데이터에서 X → Y 가 성립
~~~
> 데이터는 FD를 **반증**할 수만 있습니다. FD 자체는 업무 규칙에서 나옵니다("한 고객의 도시는 하나다").

### 분해는 무손실이어야 한다
쪼갠 테이블을 다시 조인했을 때 원래 테이블이 **정확히** 복원되어야 합니다(lossless join). 행이 늘거나 줄면 잘못된 분해입니다.

> 정규화가 항상 정답은 아닙니다. 쓰기가 많은 OLTP는 정규화하고, 읽기 위주의 분석 모델은 일부러 비정규화합니다(다음 레슨).
`,
      follow: {
        steps: [
          { say: '정규화된 테이블 네 개를 조인해 "엑셀 같은" 넓은 테이블을 만듭니다. 어떤 값들이 반복되는지 눈으로 보세요.', sql: `CREATE TABLE order_lines_wide AS
SELECT i.order_id, i.line_no, o.order_ts,
       o.customer_id, c.name AS customer_name, c.city AS customer_city,
       i.product_id, p.name AS product_name, p.price AS list_price, i.quantity
FROM order_items i
JOIN orders o    ON o.order_id = i.order_id
JOIN customers c ON c.customer_id = o.customer_id
JOIN products p  ON p.product_id = i.product_id
WHERE o.order_id <= 200;

SELECT * FROM order_lines_wide ORDER BY order_id, line_no LIMIT 8;` },
          { say: '중복의 크기를 셉니다. 한 고객의 도시가 몇 번 저장되어 있나요?', sql: `SELECT customer_id, customer_city, count(*) AS copies
FROM order_lines_wide
GROUP BY customer_id, customer_city
ORDER BY copies DESC
LIMIT 5;` },
          { say: '갱신 이상을 일으킵니다. 고객 1번의 줄 하나만 도시를 바꾼 뒤 FD 검사 쿼리를 돌립니다. 실행 전에 예측: 검사 쿼리는 몇 행을 돌려줄까요?', sql: `UPDATE order_lines_wide
SET customer_city = 'Jeju'
WHERE (order_id, line_no) = (
  SELECT order_id, line_no FROM order_lines_wide
  WHERE customer_id = 1 ORDER BY order_id, line_no LIMIT 1
);

SELECT customer_id, count(DISTINCT customer_city) AS cities
FROM order_lines_wide
GROUP BY customer_id
HAVING count(DISTINCT customer_city) > 1;`, note: '한 행이 나옵니다. 이제 "고객 1번은 어디에 사는가?"에 테이블이 두 가지 답을 합니다. 정규화된 customers 테이블이라면 한 행만 고치면 끝입니다.' },
          { say: '무손실 분해 확인: 넓은 테이블의 행 수와, 정규화된 네 테이블을 다시 조인한 행 수가 같습니다.', sql: `SELECT count(*) AS wide_rows FROM order_lines_wide;

SELECT count(*) AS rejoined_rows
FROM order_items i
JOIN orders o    ON o.order_id = i.order_id
JOIN customers c ON c.customer_id = o.customer_id
JOIN products p  ON p.product_id = i.product_id
WHERE o.order_id <= 200;` },
        ],
      },
      problems: [
        {
          id: 'e02-p1',
          prompt: `준비된 **enrollments_wide** 테이블(수강 기록)에서 함수 종속 **course_id → course_title** 을 검사하세요. 이 종속을 위반하는 course_id와, 그 과목에 붙어 있는 서로 다른 제목의 수(titles)를 구합니다. course_id순.`,
          columns: 'course_id, titles',
          ordered: true,
          setup: ENROLL_DDL + `
INSERT INTO enrollments_wide VALUES
  (1,'Mina','DB101','Databases','Dr. Stone','Hall 201','A'),
  (1,'Mina','OS201','Operating Systems','Dr. Rivera','Hall 305','B'),
  (2,'Joon','DB101','Databases','Dr. Stone','Hall 201','B'),
  (3,'Hana','DB101','Database Systems','Dr. Stone','Hall 201','A'),
  (3,'Hana','ML301','Machine Learning','Dr. Okafor','Hall 410','A'),
  (4,'Leo','OS201','Operating Systems','Dr. Rivera','Hall 305','C'),
  (2,'Joon','ML301','Machine learning','Dr. Okafor','Hall 410','B'),
  (4,'Leo','AL150','Algorithms','Dr. Stone','Hall 201','B');`,
          hints: ['결정자(course_id)로 GROUP BY 합니다.', 'HAVING count(DISTINCT course_title) > 1', '대소문자만 다른 제목도 다른 값입니다.'],
          solution: `SELECT course_id, count(DISTINCT course_title) AS titles
FROM enrollments_wide
GROUP BY course_id
HAVING count(DISTINCT course_title) > 1
ORDER BY course_id;`,
          explain: '갱신 이상이 이미 일어난 테이블입니다. 과목 제목이 수강 기록마다 복사되어 있으니 누군가 일부만 고쳤습니다. courses 테이블로 분리하면 구조적으로 불가능해집니다.',
        },
        {
          id: 'e02-p2',
          prompt: `준비된 **enrollments_wide**(이번에는 모순 없는 데이터)를 3NF로 분해하세요. 다음 네 테이블을 CREATE TABLE … AS SELECT 로 만듭니다.

- **students**(student_id, student_name)
- **instructors**(instructor, instructor_office)
- **courses**(course_id, course_title, instructor)
- **enrollments**(student_id, course_id, grade)

채점은 각 테이블의 행 수와, 네 테이블을 다시 조인했을 때 원본이 빠짐없이 복원되는지(rows_lost = 0)를 확인합니다.`,
          setup: ENROLL_DDL + `
INSERT INTO enrollments_wide VALUES
  (1,'Mina','DB101','Databases','Dr. Stone','Hall 201','A'),
  (1,'Mina','OS201','Operating Systems','Dr. Rivera','Hall 305','B'),
  (2,'Joon','DB101','Databases','Dr. Stone','Hall 201','B'),
  (3,'Hana','DB101','Databases','Dr. Stone','Hall 201','A'),
  (3,'Hana','ML301','Machine Learning','Dr. Okafor','Hall 410','A'),
  (4,'Leo','OS201','Operating Systems','Dr. Rivera','Hall 305','C'),
  (2,'Joon','ML301','Machine Learning','Dr. Okafor','Hall 410','B'),
  (4,'Leo','AL150','Algorithms','Dr. Stone','Hall 201','B');`,
          check: `SELECT (SELECT count(*) FROM students)    AS students,
       (SELECT count(*) FROM instructors) AS instructors,
       (SELECT count(*) FROM courses)     AS courses,
       (SELECT count(*) FROM enrollments) AS enrollments,
       (SELECT count(*) FROM (
          SELECT student_id, student_name, course_id, course_title, instructor, instructor_office, grade
          FROM enrollments_wide
          EXCEPT
          SELECT e.student_id, s.student_name, e.course_id, c.course_title, c.instructor, i.instructor_office, e.grade
          FROM enrollments e
          JOIN students s    ON s.student_id = e.student_id
          JOIN courses c     ON c.course_id = e.course_id
          JOIN instructors i ON i.instructor = c.instructor
        ) x) AS rows_lost;`,
          hints: ['각 테이블은 "결정자 + 그것이 결정하는 컬럼"입니다: student_id → student_name, course_id → course_title·instructor, instructor → instructor_office', '같은 학생이 여러 번 나오므로 SELECT DISTINCT가 필요합니다.', 'enrollments의 키는 (student_id, course_id)이고 grade는 그 키 전체에 종속됩니다.'],
          solution: `CREATE TABLE students AS
SELECT DISTINCT student_id, student_name FROM enrollments_wide;

CREATE TABLE instructors AS
SELECT DISTINCT instructor, instructor_office FROM enrollments_wide;

CREATE TABLE courses AS
SELECT DISTINCT course_id, course_title, instructor FROM enrollments_wide;

CREATE TABLE enrollments AS
SELECT student_id, course_id, grade FROM enrollments_wide;`,
          explain: 'student_name은 키의 일부(student_id)에만 종속 → 2NF 위반. instructor_office는 키가 아닌 instructor에 종속 → 3NF 위반(이행 종속). 결정자마다 테이블 하나씩 떼어내면 됩니다. 실무에서는 여기에 PK와 FK를 추가합니다.',
          wrong: [`CREATE TABLE students AS SELECT student_id, student_name FROM enrollments_wide;
CREATE TABLE instructors AS SELECT instructor, instructor_office FROM enrollments_wide;
CREATE TABLE courses AS SELECT course_id, course_title, instructor FROM enrollments_wide;
CREATE TABLE enrollments AS SELECT student_id, course_id, grade FROM enrollments_wide`],
        },
        {
          id: 'e02-p3',
          prompt: '실습 DB의 **customers** 테이블에는 이행 종속 customer_id → city → country 가 숨어 있습니다(도시가 정해지면 국가가 정해짐). 3NF로 분해한다면 새로 생길 **cities 테이블의 내용**을 구하세요. city순.',
          columns: 'city, country',
          ordered: true,
          hints: ['결정자(city)와 그것이 결정하는 컬럼(country)만 뽑습니다.', 'SELECT DISTINCT city, country', '먼저 FD 검사 쿼리로 city → country가 정말 성립하는지 확인해 보세요.'],
          solution: `SELECT DISTINCT city, country
FROM customers
ORDER BY city;`,
          explain: '고객 행마다 반복 저장되던 "도시의 국가"라는 사실이 도시당 한 행으로 줄어듭니다. 다만 이 정도 중복은 실무에서 편의상 남겨 두기도 합니다 — 정규화는 규칙이 아니라 비용과 이득의 판단입니다.',
        },
      ],
      paper: {
        task: `테이블 R(order_id, line_no, product_id, product_name, customer_id, customer_city, quantity) 가 있고 키는 (order_id, line_no) 입니다. 성립하는 함수 종속은 다음과 같습니다.

~~~
(order_id, line_no) → product_id, quantity
order_id            → customer_id
customer_id         → customer_city
product_id          → product_name
~~~

1. 2NF를 위반하는 종속에 동그라미, 3NF를 위반하는 종속에 세모를 치세요.
2. 3NF 테이블들로 분해해 각 테이블의 컬럼과 키를 적으세요.
3. 갱신·삽입·삭제 이상의 예를 이 테이블로 하나씩 한 문장으로 쓰세요.
4. "The key, the whole key, and nothing but the key"를 적고 각 구절이 몇 정규형인지 표시하세요.

정답 구조는 실습 DB에 이미 있습니다: order_items, orders, customers, products. "손으로 푼 답 확인"으로 네 테이블의 컬럼을 보고 비교하세요.`,
        verify: `SELECT table_name, string_agg(column_name, ', ' ORDER BY ordinal_position) AS columns
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name IN ('order_items', 'orders', 'customers', 'products')
GROUP BY table_name
ORDER BY table_name;`,
      },
      speak: {
        q: 'What is normalization, and what problems does it solve?',
        vocab: [['redundancy', '중복 저장'], ['anomaly', '이상 현상'], ['functional dependency', '함수 종속'], ['depend on', '~에 종속되다'], ['split / decompose', '분해하다'], ['inconsistent', '모순된, 일관되지 않은']],
        frames: ['Normalization means … so that each fact is stored only once.', 'Without it, we get …', 'The rule of thumb is: …'],
        model: 'Normalization means organizing tables so that each fact is stored only once. If the same fact is copied into many rows, an update can change some copies and miss others. Then the data becomes inconsistent. This is called an update anomaly, and there are also insert and delete anomalies. To normalize, I look at functional dependencies and split the table so that every column depends on the key, the whole key, and nothing but the key. For analytics, however, we often denormalize on purpose, because reading is more important than writing there.',
        ko: '정규화는 각 사실이 한 번만 저장되도록 테이블을 구성하는 것입니다. 같은 사실이 여러 행에 복사되어 있으면, 갱신이 일부 사본만 바꾸고 나머지를 놓칠 수 있습니다. 그러면 데이터가 모순됩니다. 이것을 갱신 이상이라고 하며, 삽입 이상과 삭제 이상도 있습니다. 정규화하려면 함수 종속을 살펴보고, 모든 컬럼이 키에, 키 전체에, 오직 키에만 종속되도록 테이블을 분해합니다. 하지만 분석용으로는 일부러 비정규화하는 경우가 많습니다. 거기서는 쓰기보다 읽기가 더 중요하기 때문입니다.',
      },
    },

    {
      id: 'e03-star-schema',
      title: '차원 모델링 — 스타 스키마와 grain',
      en: 'Dimensional modeling: star schema, facts, dimensions and grain',
      minutes: 45,
      cmu: 'L06 Storage Models & Compression',
      read: `
### OLTP와 OLAP은 목표가 다르다
| | OLTP (운영) | OLAP (분석) |
|---|---|---|
| 일 | 주문 1건 쓰기/읽기 | 2년치 주문 집계 |
| 설계 | 정규화 (쓰기 정합성) | 비정규화 (읽기 단순·빠름) |
| 쿼리 | 짧고 많다 | 길고 적다 |
| 저장 | 행 지향 | 열 지향이 유리 |

### 스타 스키마
가운데에 **팩트(fact) 테이블**, 둘레에 **차원(dimension) 테이블**.
- **팩트** = 일어난 사건의 측정값. 숫자(수량, 금액)와 차원으로 가는 키. 길고 좁다.
- **차원** = 사건의 맥락. 누가, 무엇을, 언제, 어디서. 짧고 넓다. 계층(카테고리 → 부서)을 **미리 펼쳐서** 컬럼으로 둔다.

~~~
            dim_date
               |
dim_customer — fact_sales — dim_product
               |
           dim_channel
~~~

### 가장 중요한 한 문장: grain
**"이 팩트 테이블의 한 행은 무엇인가?"** 를 먼저 한 문장으로 선언합니다. 예: "완료된 주문의 상품 라인 1줄".
- grain이 정해져야 어떤 차원과 측정값이 들어갈 수 있는지 정해집니다.
- 한 테이블에 grain을 섞으면(주문 단위 배송비를 라인마다 반복) 합계가 틀립니다.

Kimball의 4단계: ① 업무 프로세스 선택 → ② **grain 선언** → ③ 차원 결정 → ④ 측정값 결정.

### 알아둘 용어
- **대리 키(surrogate key)** — 원천 시스템의 키 대신 웨어하우스가 붙인 의미 없는 정수 키. 이력 관리(e07)에 필요.
- **날짜 차원** — 날짜마다 한 행. 요일, 분기, 공휴일 여부를 미리 계산해 둔다.
- **가산성** — 금액·수량은 어떤 차원으로 더해도 된다(additive). 잔고·재고는 시간으로 더하면 안 된다(semi-additive). 비율은 더하면 안 된다.

> 면접 단골: "팩트와 차원의 차이는? grain이란?" — 위 세 문단을 말하면 됩니다.
`,
      follow: {
        steps: [
          { say: '날짜 차원을 만듭니다. generate_series로 하루에 한 행씩, 분석에 쓸 속성을 미리 계산해 둡니다.', sql: `CREATE TABLE dim_date AS
SELECT d::date AS date_key,
       extract(year FROM d)::int AS year,
       extract(quarter FROM d)::int AS quarter,
       extract(month FROM d)::int AS month,
       extract(isodow FROM d) IN (6, 7) AS is_weekend
FROM generate_series(date '2023-01-01', date '2025-12-31', interval '1 day') AS d;

SELECT * FROM dim_date ORDER BY date_key LIMIT 5;` },
          { say: '상품 차원: 카테고리 계층(최대 3단계)을 펼쳐서 department 컬럼으로 둡니다. 분석 쿼리가 계층을 매번 따라갈 필요가 없어집니다.', sql: `CREATE TABLE dim_product AS
SELECT p.product_id, p.name AS product_name, c.name AS category,
       coalesce(c2.name, c1.name, c.name) AS department
FROM products p
JOIN categories c ON c.category_id = p.category_id
LEFT JOIN categories c1 ON c1.category_id = c.parent_id
LEFT JOIN categories c2 ON c2.category_id = c1.parent_id;

SELECT department, category, count(*) AS products
FROM dim_product GROUP BY 1, 2 ORDER BY 1, 2;` },
          { say: '팩트 테이블. grain 선언: "완료된 주문의 상품 라인 1줄". 측정값(quantity, revenue)과 차원 키만 담습니다.', sql: `CREATE TABLE fact_sales AS
SELECT i.order_id, i.line_no, o.order_ts::date AS date_key,
       o.customer_id, i.product_id, i.quantity,
       round(i.quantity * i.unit_price * (1 - i.discount_pct), 2) AS revenue
FROM order_items i
JOIN orders o ON o.order_id = i.order_id
WHERE o.status = 'completed';` },
          { say: 'grain 검증: 행 수와 grain 키의 종류 수가 같아야 합니다. 실행 전에 예측: 두 숫자가 다르다면 무엇이 잘못된 것일까요?', sql: `SELECT count(*) AS fact_rows,
       count(DISTINCT (order_id, line_no)) AS grain_keys
FROM fact_sales;`, note: '다르다면 조인이 행을 부풀렸거나(fan-out) grain 선언이 틀린 것입니다. 팩트 테이블을 만들면 가장 먼저 돌리는 검사입니다.' },
          { say: '스타 조인: 팩트를 가운데 두고 차원을 붙여 집계합니다. 모든 조인이 N:1이라 행이 늘지 않습니다.', sql: `SELECT d.year, p.department,
       sum(f.quantity) AS units, sum(f.revenue) AS revenue
FROM fact_sales f
JOIN dim_date d    ON d.date_key = f.date_key
JOIN dim_product p ON p.product_id = f.product_id
GROUP BY d.year, p.department
ORDER BY d.year, revenue DESC;` },
        ],
      },
      problems: [
        {
          id: 'e03-p1',
          prompt: `팩트 테이블 **fact_sales**를 직접 만드세요. grain은 "**완료된 주문**의 상품 라인 1줄"입니다.

컬럼: order_id, line_no, date_key (**date 타입**, 주문 날짜), customer_id, product_id, quantity, revenue (quantity × unit_price × (1 − discount_pct), 소수 2자리)

채점은 행 수, grain 키 수, 총 수량, 총 매출, 첫 날짜와 마지막 날짜를 확인합니다.`,
          check: `SELECT count(*) AS fact_rows,
       count(DISTINCT (order_id, line_no)) AS grain_keys,
       sum(quantity) AS units,
       round(sum(revenue), 2) AS revenue,
       min(date_key) AS first_day,
       max(date_key) AS last_day
FROM fact_sales;`,
          hints: ['CREATE TABLE fact_sales AS SELECT … FROM order_items i JOIN orders o …', "grain에 '완료된 주문'이 들어 있습니다: WHERE o.status = 'completed'", 'order_ts는 timestamp입니다. 날짜 차원과 조인하려면 o.order_ts::date 로 바꿉니다.'],
          solution: `CREATE TABLE fact_sales AS
SELECT i.order_id, i.line_no, o.order_ts::date AS date_key,
       o.customer_id, i.product_id, i.quantity,
       round(i.quantity * i.unit_price * (1 - i.discount_pct), 2) AS revenue
FROM order_items i
JOIN orders o ON o.order_id = i.order_id
WHERE o.status = 'completed';`,
          explain: 'order_items가 grain을 결정하고, orders는 N:1로 속성을 붙일 뿐이라 행 수가 변하지 않습니다. 반대로 payments를 여기에 조인하면 분할 결제 때문에 grain이 깨집니다.',
          wrong: [`CREATE TABLE fact_sales AS SELECT i.order_id, i.line_no, o.order_ts::date AS date_key, o.customer_id, i.product_id, i.quantity, round(i.quantity * i.unit_price * (1 - i.discount_pct), 2) AS revenue FROM order_items i JOIN orders o ON o.order_id = i.order_id`],
        },
        {
          id: 'e03-p2',
          prompt: '준비된 스타 스키마(**fact_sales**, **dim_date**, **dim_product**)로 **2025년 분기별 · 부서(department)별 매출**을 구하세요. 분기순, 같은 분기 안에서는 매출이 큰 순.',
          columns: 'quarter, department, revenue',
          ordered: true,
          setup: STAR_SETUP,
          hints: ['팩트를 FROM에 두고 두 차원을 조인합니다.', '연도 조건과 분기는 dim_date의 컬럼을 씁니다: WHERE d.year = 2025', 'GROUP BY d.quarter, p.department'],
          solution: `SELECT d.quarter, p.department, sum(f.revenue) AS revenue
FROM fact_sales f
JOIN dim_date d    ON d.date_key = f.date_key
JOIN dim_product p ON p.product_id = f.product_id
WHERE d.year = 2025
GROUP BY d.quarter, p.department
ORDER BY d.quarter, revenue DESC;`,
          explain: '스타 스키마에서는 모든 분석 쿼리가 같은 모양입니다: 팩트 + 필요한 차원 조인 + 차원 속성으로 필터와 그룹핑. 날짜 함수나 카테고리 계층 탐색이 쿼리에서 사라진 것을 보세요.',
        },
        {
          id: 'e03-p3',
          prompt: '같은 스타 스키마로 **주말과 평일**의 주문 수(orders)와 매출(revenue)을 비교하세요. is_weekend순(false 먼저). 주문 수는 **주문 건수**입니다(라인 수가 아님).',
          columns: 'is_weekend, orders, revenue',
          ordered: true,
          setup: STAR_SETUP,
          hints: ['dim_date.is_weekend로 GROUP BY 합니다.', '팩트의 grain은 라인입니다. 주문 건수는 count(DISTINCT f.order_id).'],
          solution: `SELECT d.is_weekend,
       count(DISTINCT f.order_id) AS orders,
       sum(f.revenue) AS revenue
FROM fact_sales f
JOIN dim_date d ON d.date_key = f.date_key
GROUP BY d.is_weekend
ORDER BY d.is_weekend;`,
          explain: 'grain을 알고 있으면 count(*)가 "라인 수"라는 것을 바로 압니다. grain보다 큰 단위(주문)를 셀 때는 DISTINCT가 필요합니다.',
          wrong: [`SELECT d.is_weekend, count(*) AS orders, sum(f.revenue) AS revenue FROM fact_sales f JOIN dim_date d ON d.date_key = f.date_key GROUP BY d.is_weekend ORDER BY d.is_weekend`],
        },
      ],
      paper: {
        task: `**행동 로그(events)** 를 분석하는 스타 스키마를 종이에 설계하세요.

1. grain을 한 문장으로 선언하세요. ("fact_events의 한 행은 …이다")
2. 가운데에 팩트, 둘레에 차원 3~4개를 그리고 선으로 잇습니다. 각 차원에 속성 3개씩 적으세요.
3. 팩트에 들어갈 측정값을 적으세요. 이벤트에는 금액이 없습니다 — 무엇을 세나요? (이런 팩트를 factless fact라고 합니다)
4. 실습 DB의 각 테이블(orders, order_items, payments, events)의 grain을 한 줄씩 적으세요.
5. order_items와 payments를 order_id로 바로 조인하면 왜 매출이 틀리는지 grain으로 설명하세요.`,
      },
      speak: {
        q: 'What is a star schema? Explain the difference between a fact table and a dimension table, and what "grain" means.',
        vocab: [['fact table', '팩트 테이블 (측정값)'], ['dimension table', '차원 테이블 (맥락)'], ['grain', '한 행이 나타내는 단위'], ['measure', '측정값'], ['denormalized', '비정규화된'], ['declare', '선언하다']],
        frames: ['A star schema has … in the center and … around it.', 'The grain is … In my example, one row is …', 'I always … first, because …'],
        model: 'A star schema is a simple design for analytics. It has one fact table in the center and several dimension tables around it. The fact table stores measurements of events, like quantity and revenue, and it is long and narrow. The dimension tables store the context, such as the customer, the product and the date, and they are short and wide. The grain is what one row of the fact table means, for example one line of a completed order. I always declare the grain first, because mixing different grains in one table gives wrong totals.',
        ko: '스타 스키마는 분석을 위한 단순한 설계입니다. 가운데에 팩트 테이블 하나가 있고 그 둘레에 차원 테이블 여러 개가 있습니다. 팩트 테이블은 수량과 매출 같은 사건의 측정값을 저장하며 길고 좁습니다. 차원 테이블은 고객, 상품, 날짜 같은 맥락을 저장하며 짧고 넓습니다. grain은 팩트 테이블의 한 행이 무엇을 뜻하는가입니다. 예를 들어 완료된 주문의 라인 한 줄입니다. 저는 항상 grain을 먼저 선언합니다. 한 테이블에 서로 다른 grain을 섞으면 합계가 틀리기 때문입니다.',
      },
    },

    {
      id: 'e04-cleaning',
      title: '데이터 정제 — 더러운 원천을 타입 있는 테이블로',
      en: 'Cleaning raw data',
      minutes: 40,
      read: `
### 원칙: 원천은 건드리지 않는다
외부에서 온 데이터는 **전부 text 컬럼**인 원천(raw) 테이블에 그대로 받습니다. 타입 변환에 실패해 적재 자체가 멈추면 안 되기 때문입니다. 정제는 그 위에 쿼리(뷰나 다음 단계 테이블)로 합니다. 원천이 남아 있어야 규칙이 틀렸을 때 다시 돌릴 수 있습니다.

~~~
raw (전부 text, 불변)  →  staging (정제·타입 변환)  →  mart (업무 모델)
~~~

### 더러움의 종류와 도구
| 문제 | 예 | 도구 |
|---|---|---|
| 공백·대소문자 | '  Emma@X.com ' | [[trim()]], [[lower()]] |
| 빈 값의 여러 표현 | '', 'N/A', '-' | [[NULLIF(x, '')]], CASE |
| 서식 있는 숫자 | '$1,200.00' | [[regexp_replace(x, '[^0-9.-]', '', 'g')]] |
| 제각각인 코드 | 'usa', 'U.S.', 'US' | CASE 매핑 (또는 매핑 테이블) |
| 잘못된 날짜 | '2025-13-01' | 검증 후 변환 |
| 중복 | 같은 키가 두 번 | 키별 최신 한 행만 (e05) |

### 형변환은 한 행만 실패해도 전체가 실패한다
[[amount_text::numeric]]은 한 행이라도 변환할 수 없으면 **쿼리 전체가 오류**로 끝납니다. 그래서 변환 전에 **먼저 정리하거나 검증**합니다.

~~~sql
-- 정리 후 변환: 숫자·점·부호만 남기고, 빈 문자열은 NULL로
NULLIF(regexp_replace(amount_text, '[^0-9.-]', '', 'g'), '')::numeric

-- 검증 후 변환 (PostgreSQL 16+): 변환 가능할 때만 변환
CASE WHEN pg_input_is_valid(order_date_text, 'date')
     THEN order_date_text::date END
~~~

> 정제는 **버리는 것이 아니라 표시하는 것**입니다. 변환 실패는 NULL로 두고 원문 컬럼을 같이 남기면, 나중에 "왜 NULL인가?"를 추적할 수 있습니다.

> 면접 단골: "잘못된 값이 섞인 문자열 컬럼을 숫자로 바꾸려면?" — 다른 DB의 TRY_CAST에 해당하는 것을 PostgreSQL에서는 pg_input_is_valid 또는 정규식 검증으로 한다고 답합니다.
`,
      follow: {
        steps: [
          { say: '원천을 통째로 봅니다. 20행뿐이니 어떤 종류의 더러움이 있는지 직접 세어 보세요.', sql: `SELECT * FROM raw_orders_feed ORDER BY raw_id;` },
          { say: '일단 그냥 변환해 봅니다. 실행 전에 예측: 몇 번째 행에서 무엇 때문에 실패할까요?', sql: `SELECT order_ref, amount_text::numeric AS amount
FROM raw_orders_feed;`, expectError: true, note: '한 행의 "$35.00" 때문에 20행 전체가 실패합니다. 운영 배치라면 새벽에 파이프라인이 멈추는 순간입니다.' },
          { say: '정리 후 변환: 숫자, 점, 마이너스 부호만 남기고 빈 문자열은 NULL로 바꾼 뒤 numeric으로.', sql: `SELECT raw_id, amount_text,
       NULLIF(regexp_replace(amount_text, '[^0-9.-]', '', 'g'), '')::numeric AS amount
FROM raw_orders_feed
ORDER BY raw_id;` },
          { say: '검증 후 변환: 날짜로 바꿀 수 있는 값만 바꾸고 나머지는 NULL. 원문 컬럼을 옆에 남겨 둡니다.', sql: `SELECT raw_id, order_date_text,
       pg_input_is_valid(order_date_text, 'date') AS is_valid,
       CASE WHEN pg_input_is_valid(order_date_text, 'date')
            THEN order_date_text::date END AS order_date
FROM raw_orders_feed
ORDER BY raw_id;` },
          { say: '코드 표준화: 글자만 남기고 대문자로 만든 뒤 알려진 변형을 매핑합니다. 어떤 원문이 어떤 코드로 가는지 한눈에 확인합니다.', sql: `SELECT DISTINCT country_text,
       CASE upper(regexp_replace(country_text, '[^A-Za-z]', '', 'g'))
         WHEN 'KOREA' THEN 'KR' WHEN 'SOUTHKOREA' THEN 'KR'
         WHEN 'USA' THEN 'US'
         ELSE upper(regexp_replace(country_text, '[^A-Za-z]', '', 'g'))
       END AS country
FROM raw_orders_feed
ORDER BY country, country_text;` },
        ],
      },
      problems: [
        {
          id: 'e04-p1',
          prompt: '**raw_orders_feed**의 이메일을 정제하세요: 앞뒤 공백 제거 + 전부 소문자. 모든 행을 raw_id순으로. (이메일이 NULL이면 NULL 그대로)',
          columns: 'raw_id, email',
          ordered: true,
          hints: ['lower(trim(customer_email))', '함수에 NULL이 들어가면 결과도 NULL입니다. 따로 처리할 필요가 없습니다.'],
          solution: `SELECT raw_id, lower(trim(customer_email)) AS email
FROM raw_orders_feed
ORDER BY raw_id;`,
          explain: '이메일은 대소문자를 구분하지 않으므로 소문자로 통일해야 조인과 중복 검사가 맞습니다. 정제 전에는 2번과 10번 행이 서로 다른 고객으로 보입니다.',
          wrong: [`SELECT raw_id, lower(customer_email) AS email FROM raw_orders_feed ORDER BY raw_id`],
        },
        {
          id: 'e04-p2',
          prompt: `**amount_text**를 numeric 금액으로 바꾸세요. 통화 기호·쉼표·공백은 제거하고, 'N/A'와 빈 문자열은 NULL로 봅니다. 그 다음 금액이 **NULL이거나 0 이하인 행은 제외**하고 raw_id순으로 보여주세요.`,
          columns: 'raw_id, amount',
          ordered: true,
          hints: ["regexp_replace(amount_text, '[^0-9.-]', '', 'g') — 숫자·점·부호만 남깁니다.", "빈 문자열은 numeric으로 바꿀 수 없습니다. NULLIF(…, '')로 먼저 NULL로 만드세요.", '변환한 값을 다시 조건에 쓰려면 CTE나 서브쿼리로 한 단계 감쌉니다. amount > 0 은 NULL도 함께 걸러 줍니다.'],
          solution: `WITH cleaned AS (
  SELECT raw_id,
         NULLIF(regexp_replace(amount_text, '[^0-9.-]', '', 'g'), '')::numeric AS amount
  FROM raw_orders_feed
)
SELECT raw_id, amount
FROM cleaned
WHERE amount > 0
ORDER BY raw_id;`,
          explain: '"정리 → 변환 → 업무 규칙으로 필터"를 단계로 나누면 각 단계를 따로 검증할 수 있습니다. WHERE amount > 0 에서 NULL은 UNKNOWN이라 자동으로 탈락합니다.',
        },
        {
          id: 'e04-p3',
          prompt: `정제된 주문 목록을 만드세요. **order_ref가 NULL인 행은 제외**, raw_id순.

- order_ref — 앞뒤 공백 제거, 대문자
- email — 앞뒤 공백 제거, 소문자
- amount — numeric ('N/A'·빈 문자열은 NULL, 기호·쉼표 제거. 음수와 0은 그대로 둡니다)
- order_date — date 타입. 날짜로 바꿀 수 없으면 NULL
- country — 두 글자 대문자 코드. 'Korea'·'South Korea' → KR, 'usa'·'U.S.' → US, 나머지는 글자만 남겨 대문자로`,
          columns: 'raw_id, order_ref, email, amount, order_date, country',
          ordered: true,
          hints: ['따라하기 3·4·5단계의 식을 한 SELECT에 모읍니다.', "날짜: CASE WHEN pg_input_is_valid(order_date_text, 'date') THEN order_date_text::date END", "국가: 먼저 regexp_replace(country_text, '[^A-Za-z]', '', 'g')로 글자만 남기고 upper(), 그 결과를 CASE로 매핑합니다."],
          solution: `SELECT raw_id,
       upper(trim(order_ref)) AS order_ref,
       lower(trim(customer_email)) AS email,
       NULLIF(regexp_replace(amount_text, '[^0-9.-]', '', 'g'), '')::numeric AS amount,
       CASE WHEN pg_input_is_valid(order_date_text, 'date')
            THEN order_date_text::date END AS order_date,
       CASE upper(regexp_replace(country_text, '[^A-Za-z]', '', 'g'))
         WHEN 'KOREA' THEN 'KR' WHEN 'SOUTHKOREA' THEN 'KR'
         WHEN 'USA' THEN 'US'
         ELSE upper(regexp_replace(country_text, '[^A-Za-z]', '', 'g'))
       END AS country
FROM raw_orders_feed
WHERE order_ref IS NOT NULL
ORDER BY raw_id;`,
          explain: '이 SELECT가 곧 staging 모델입니다. 실무에서는 이것을 뷰나 테이블로 저장하고, 매핑 규칙이 길어지면 CASE 대신 매핑 테이블과 조인합니다. 아직 중복 주문(같은 order_ref)이 남아 있다는 점에 주의하세요 — 다음 레슨에서 처리합니다.',
        },
      ],
      paper: {
        task: `아래 다섯 개 원문에 식 NULLIF(regexp_replace(x, '[^0-9.-]', '', 'g'), '') 를 적용한 결과를 손으로 적으세요. 그 결과를 numeric으로 바꿀 수 있는지도 O / X로 표시합니다.

| 원문 x | 정리 결과 | numeric 변환 |
|---|---|---|
| ' 1,200.50 ' | | |
| '$35' | | |
| 'N/A' | | |
| '' | | |
| '-7.5' | | |
| '12-34' | | |

마지막 행은 함정입니다. 이 식이 걸러내지 못하는 입력이 무엇인지, 어떻게 보완할지 한 문장으로 적으세요.`,
        verify: `SELECT x AS raw_text,
       NULLIF(regexp_replace(x, '[^0-9.-]', '', 'g'), '') AS cleaned,
       pg_input_is_valid(NULLIF(regexp_replace(x, '[^0-9.-]', '', 'g'), ''), 'numeric') AS castable
FROM (VALUES (' 1,200.50 '), ('$35'), ('N/A'), (''), ('-7.5'), ('12-34')) AS t(x);`,
      },
      speak: {
        q: 'How do you clean messy text data in SQL before loading it into a typed table?',
        vocab: [['raw data', '원천 데이터'], ['whitespace', '공백'], ['placeholder', '자리 표시 값 (N/A 등)'], ['cast', '형변환하다'], ['validate', '검증하다'], ['standardize', '표준화하다']],
        frames: ['First, I keep … unchanged.', 'Before I cast, I …', 'If a value cannot be converted, I … instead of …'],
        model: 'First, I keep the raw data unchanged in a table where every column is text. Then I clean it in a separate step. I trim whitespace and fix the letter case. I turn placeholders like N/A or empty strings into NULL. For numbers, I remove currency symbols and commas before I cast. One bad value makes the whole cast fail, so I validate each value before I convert it. If a value cannot be converted, I store NULL and keep the original text, so I can investigate it later.',
        ko: '먼저 원천 데이터는 모든 컬럼이 text인 테이블에 바꾸지 않고 그대로 둡니다. 그런 다음 별도의 단계에서 정제합니다. 공백을 제거하고 대소문자를 맞춥니다. N/A나 빈 문자열 같은 자리 표시 값은 NULL로 바꿉니다. 숫자는 형변환하기 전에 통화 기호와 쉼표를 제거합니다. 잘못된 값 하나가 형변환 전체를 실패하게 만들기 때문에, 변환하기 전에 각 값을 검증합니다. 변환할 수 없는 값은 NULL로 저장하고 원문을 남겨 두어 나중에 조사할 수 있게 합니다.',
      },
    },

    {
      id: 'e05-upsert-idempotent',
      title: 'UPSERT와 멱등성 — 두 번 돌려도 안전한 적재',
      en: 'Upserts and idempotent loads',
      minutes: 40,
      read: `
### 멱등성(idempotency): 몇 번을 실행해도 결과가 같다
파이프라인은 반드시 재실행됩니다. 중간에 죽어서, 재시도 정책 때문에, 과거 구간을 다시 채우느라(backfill). 그때 **행이 두 배가 되거나 합계가 두 번 더해지면** 그 파이프라인은 믿을 수 없습니다.

> 설계 질문은 항상 하나입니다: **"이 작업을 지금 한 번 더 실행하면 무슨 일이 일어나는가?"**

### 멱등 적재의 네 가지 패턴
| 패턴 | 방법 | 쓰는 곳 |
|---|---|---|
| Upsert | [[INSERT … ON CONFLICT (키) DO UPDATE]] | 키가 있는 행 단위 적재 |
| MERGE | [[MERGE INTO t USING s ON … WHEN MATCHED …]] | 갱신·삽입·삭제를 한 문장으로 |
| 구간 교체 | 한 트랜잭션에서 그 날짜 DELETE 후 INSERT | 파티션 단위 배치 |
| 전체 교체 | 새 테이블을 만들어 이름 바꾸기 | 작은 테이블 |

### ON CONFLICT
~~~sql
INSERT INTO target (id, val)
SELECT id, val FROM source
ON CONFLICT (id) DO UPDATE
SET val = EXCLUDED.val;       -- EXCLUDED = 넣으려다 충돌한 새 행
~~~
- 충돌 대상 컬럼에 **UNIQUE 제약(또는 PK)** 이 있어야 합니다.
- [[DO NOTHING]]은 기존 행을 그대로 둡니다(먼저 온 것이 이김).
- [[SET n = target.n + EXCLUDED.n]]처럼 **누적하는 갱신은 멱등이 아닙니다.** 다시 돌리면 또 더해집니다. 항상 "최종 값으로 덮어쓰기"로 설계하세요.

### 함정: 한 배치 안의 중복 키
같은 키가 입력에 두 번 있으면 [[ON CONFLICT DO UPDATE]]는 오류를 냅니다("cannot affect row a second time"). 적재 전에 **키별로 한 행만** 남겨야 합니다.

~~~sql
SELECT DISTINCT ON (key) key, val, loaded_at   -- 키별 첫 행만
FROM source
ORDER BY key, loaded_at DESC;                  -- "첫 행" = 가장 최근 것
~~~

### MERGE (표준 SQL, PostgreSQL 15+)
조건별로 UPDATE / DELETE / INSERT를 나눌 수 있어 표현력이 좋습니다. 다만 동시에 여러 세션이 같은 키를 넣을 때는 ON CONFLICT 쪽이 더 안전합니다(유일 인덱스로 원자적으로 판정).
`,
      follow: {
        steps: [
          { say: '타깃 테이블을 만들고 1차 적재를 합니다(상품 1~5번).', sql: `CREATE TABLE product_prices (
  product_id int PRIMARY KEY,
  price      numeric(10,2) NOT NULL
);

INSERT INTO product_prices
SELECT product_id, price FROM products WHERE product_id <= 5;

SELECT count(*) FROM product_prices;` },
          { say: '다음 배치는 1~8번을 가져왔습니다. 그냥 INSERT 하면? 실행 전에 예측하세요.', sql: `INSERT INTO product_prices
SELECT product_id, price FROM products WHERE product_id <= 8;`, expectError: true, note: 'PK가 중복을 막아 준 것입니다. PK가 없었다면 조용히 13행이 되었을 것이고, 그게 더 나쁩니다.' },
          { say: 'Upsert로 바꿉니다. 이 문장은 몇 번을 실행해도 결과가 같습니다. 두 번 실행해서 행 수와 합계가 그대로인지 확인하세요.', sql: `INSERT INTO product_prices
SELECT product_id, price FROM products WHERE product_id <= 8
ON CONFLICT (product_id) DO UPDATE
SET price = EXCLUDED.price;

SELECT count(*) AS row_count, sum(price) AS total FROM product_prices;` },
          { say: '함정: 한 배치 안에 같은 키가 두 번 있으면 어떻게 될까요?', sql: `INSERT INTO product_prices VALUES (1, 100), (1, 200)
ON CONFLICT (product_id) DO UPDATE
SET price = EXCLUDED.price;`, expectError: true, note: '"cannot affect row a second time" — 어느 값이 이겨야 하는지 DB가 정할 수 없기 때문입니다. 적재 전에 키별로 한 행만 남기는 것은 여러분의 책임입니다.' },
          { say: '같은 일을 MERGE로. 값이 실제로 다를 때만 UPDATE 하도록 조건을 붙였습니다.', sql: `MERGE INTO product_prices t
USING (SELECT product_id, round(price * 1.1, 2) AS price
       FROM products WHERE product_id <= 10) s
ON t.product_id = s.product_id
WHEN MATCHED AND t.price IS DISTINCT FROM s.price THEN
  UPDATE SET price = s.price
WHEN NOT MATCHED THEN
  INSERT (product_id, price) VALUES (s.product_id, s.price);

SELECT * FROM product_prices ORDER BY product_id;` },
        ],
      },
      problems: [
        {
          id: 'e05-p1',
          prompt: `고객별 요약 테이블 **customer_stats**(customer_id PK, orders, last_order_ts)에는 2025년 6월까지의 주문만 반영되어 있습니다. **orders 전체**를 기준으로 이 테이블을 최신화하는 문장 **하나**를 쓰세요.

- 이미 있는 고객은 값을 갱신, 없는 고객은 새로 추가
- 같은 문장을 다시 실행해도 결과가 달라지면 안 됩니다(멱등)`,
          setup: `CREATE TABLE customer_stats (
  customer_id int PRIMARY KEY,
  orders int NOT NULL,
  last_order_ts timestamp NOT NULL
);
INSERT INTO customer_stats
SELECT customer_id, count(*), max(order_ts)
FROM orders WHERE order_ts < '2025-07-01'
GROUP BY customer_id;`,
          check: `SELECT count(*) AS customers,
       sum(orders) AS total_orders,
       max(last_order_ts) AS latest_order,
       count(*) FILTER (WHERE last_order_ts >= '2025-07-01') AS refreshed
FROM customer_stats;`,
          hints: ['INSERT INTO customer_stats (…) SELECT customer_id, count(*), max(order_ts) FROM orders GROUP BY customer_id', 'ON CONFLICT (customer_id) DO UPDATE SET …', 'SET orders = EXCLUDED.orders — 더하는 것이 아니라 최종 값으로 덮어씁니다.'],
          solution: `INSERT INTO customer_stats (customer_id, orders, last_order_ts)
SELECT customer_id, count(*), max(order_ts)
FROM orders
GROUP BY customer_id
ON CONFLICT (customer_id) DO UPDATE
SET orders = EXCLUDED.orders,
    last_order_ts = EXCLUDED.last_order_ts;`,
          explain: '원천 전체에서 최종 값을 다시 계산해 덮어쓰므로 몇 번을 실행해도 같습니다. "기존 값 + 새 값"으로 쓰면 재실행할 때마다 주문 수가 불어납니다.',
          wrong: [
            `INSERT INTO customer_stats (customer_id, orders, last_order_ts) SELECT customer_id, count(*), max(order_ts) FROM orders GROUP BY customer_id ON CONFLICT (customer_id) DO NOTHING`,
            `INSERT INTO customer_stats (customer_id, orders, last_order_ts) SELECT customer_id, count(*), max(order_ts) FROM orders GROUP BY customer_id ON CONFLICT (customer_id) DO UPDATE SET orders = customer_stats.orders + EXCLUDED.orders, last_order_ts = EXCLUDED.last_order_ts`,
          ],
        },
        {
          id: 'e05-p2',
          prompt: `재고 테이블 **inventory**(product_id PK, stock)에 오늘의 피드 **stock_feed**를 **MERGE** 한 문장으로 반영하세요.

- 피드에 있고 재고에도 있는 상품: stock을 피드 값으로 갱신
- 단, 피드의 stock이 **0**이면 그 상품은 재고 테이블에서 **삭제**
- 피드에만 있는 상품: 새로 추가
- 피드에 없는 상품은 그대로 둡니다`,
          setup: `CREATE TABLE inventory (product_id int PRIMARY KEY, stock int NOT NULL);
INSERT INTO inventory VALUES (1, 10), (2, 0), (3, 25), (4, 7);
CREATE TABLE stock_feed (product_id int PRIMARY KEY, stock int NOT NULL);
INSERT INTO stock_feed VALUES (2, 40), (3, 25), (4, 0), (5, 12), (6, 3);`,
          check: `SELECT product_id, stock FROM inventory ORDER BY product_id;`,
          ordered: true,
          hints: ['MERGE INTO inventory t USING stock_feed s ON t.product_id = s.product_id', 'WHEN 절은 위에서부터 처음 맞는 것 하나만 실행됩니다. 더 구체적인 조건(stock = 0 → DELETE)을 먼저 씁니다.', 'WHEN NOT MATCHED THEN INSERT (product_id, stock) VALUES (s.product_id, s.stock)'],
          solution: `MERGE INTO inventory t
USING stock_feed s ON t.product_id = s.product_id
WHEN MATCHED AND s.stock = 0 THEN DELETE
WHEN MATCHED THEN UPDATE SET stock = s.stock
WHEN NOT MATCHED THEN INSERT (product_id, stock) VALUES (s.product_id, s.stock);`,
          explain: 'MERGE는 "소스의 각 행에 대해 타깃에 짝이 있는가"로 가지를 나눕니다. WHEN 절의 순서가 곧 우선순위입니다. 이 문장도 다시 실행하면 같은 결과가 나오는지 머릿속으로 따라가 보세요.',
          wrong: [`MERGE INTO inventory t USING stock_feed s ON t.product_id = s.product_id WHEN MATCHED THEN UPDATE SET stock = s.stock WHEN NOT MATCHED THEN INSERT (product_id, stock) VALUES (s.product_id, s.stock)`],
        },
        {
          id: 'e05-p3',
          prompt: `**raw_orders_feed**를 타깃 테이블 **orders_clean**(order_ref PK, customer_email, loaded_at)에 upsert 하세요.

- order_ref는 trim + 대문자, customer_email은 trim + 소문자로 정제
- order_ref가 NULL인 행은 제외
- 피드에는 같은 주문이 여러 번 들어 있습니다. **loaded_at이 가장 늦은 행**이 이깁니다(같으면 raw_id가 큰 행)`,
          setup: `CREATE TABLE orders_clean (
  order_ref text PRIMARY KEY,
  customer_email text,
  loaded_at timestamp NOT NULL
);`,
          check: `SELECT order_ref, customer_email, loaded_at FROM orders_clean ORDER BY order_ref;`,
          ordered: true,
          hints: ['한 배치 안에 같은 키가 두 번 있으면 ON CONFLICT DO UPDATE가 실패합니다. 먼저 키별로 한 행만 남기세요.', 'SELECT DISTINCT ON (upper(trim(order_ref))) … ORDER BY upper(trim(order_ref)), loaded_at DESC, raw_id DESC — 키별로 정렬상 첫 행만 남깁니다.', '그 SELECT를 INSERT … ON CONFLICT (order_ref) DO UPDATE SET … 의 입력으로 씁니다.'],
          solution: `INSERT INTO orders_clean (order_ref, customer_email, loaded_at)
SELECT DISTINCT ON (upper(trim(order_ref)))
       upper(trim(order_ref)), lower(trim(customer_email)), loaded_at
FROM raw_orders_feed
WHERE order_ref IS NOT NULL
ORDER BY upper(trim(order_ref)), loaded_at DESC, raw_id DESC
ON CONFLICT (order_ref) DO UPDATE
SET customer_email = EXCLUDED.customer_email,
    loaded_at = EXCLUDED.loaded_at;`,
          explain: '실무 적재의 기본형입니다: 정제 → 배치 안 중복 제거(최신 우선) → upsert. DISTINCT ON 대신 row_number() OVER (PARTITION BY 키 ORDER BY loaded_at DESC) = 1 로도 같은 일을 할 수 있습니다.',
          wrong: [`INSERT INTO orders_clean (order_ref, customer_email, loaded_at) SELECT upper(trim(order_ref)), lower(trim(customer_email)), loaded_at FROM raw_orders_feed WHERE order_ref IS NOT NULL ORDER BY raw_id ON CONFLICT (order_ref) DO NOTHING`],
        },
      ],
      paper: {
        task: `타깃 T와 소스 S가 아래와 같습니다. 키는 id입니다.

| T.id | T.val |
|---|---|
| 1 | a |
| 2 | b |

| S.id | S.val |
|---|---|
| 2 | B |
| 3 | c |

1. 다음 각 문장을 실행한 뒤의 T를 적으세요.
   - (가) INSERT … SELECT * FROM S ON CONFLICT (id) DO NOTHING
   - (나) INSERT … SELECT * FROM S ON CONFLICT (id) DO UPDATE SET val = EXCLUDED.val
   - (다) (나)를 한 번 더 실행
2. val이 숫자이고 SET val = T.val + EXCLUDED.val 이었다면 (다)에서 무슨 일이 생기나요? 이것이 멱등이 아닌 이유를 한 문장으로.
3. 종이를 덮고 upsert 문장의 뼈대를 외워서 쓰세요: INSERT INTO … SELECT … ON CONFLICT (…) DO UPDATE SET … = EXCLUDED.…`,
      },
      speak: {
        q: 'What does "idempotent" mean for a data pipeline, and how do you make a load idempotent in SQL?',
        vocab: [['idempotent', '멱등의 (여러 번 실행해도 결과가 같은)'], ['retry', '재시도'], ['backfill', '과거 구간 재적재'], ['upsert', '있으면 갱신, 없으면 삽입'], ['overwrite', '덮어쓰다'], ['unique key', '유일 키']],
        frames: ['Idempotent means that …', 'This matters because pipelines …', 'In SQL, I use … so that …'],
        model: 'Idempotent means that running the same job twice gives the same result as running it once. This matters because pipelines fail and get retried, and sometimes we backfill old data. If the load is not idempotent, a retry creates duplicate rows or double counts. In SQL, I use an upsert, which is INSERT with ON CONFLICT, or a MERGE statement. Both need a unique key on the target table. I always overwrite with the final value instead of adding to the old value, and I remove duplicate keys from the batch before loading.',
        ko: '멱등이란 같은 작업을 두 번 실행해도 한 번 실행한 것과 결과가 같다는 뜻입니다. 이것이 중요한 이유는 파이프라인이 실패해서 재시도되고, 때로는 과거 데이터를 다시 채우기 때문입니다. 적재가 멱등이 아니면 재시도가 중복 행이나 이중 집계를 만듭니다. SQL에서는 ON CONFLICT를 붙인 INSERT, 즉 upsert나 MERGE 문을 씁니다. 둘 다 타깃 테이블에 유일 키가 필요합니다. 저는 항상 이전 값에 더하지 않고 최종 값으로 덮어쓰며, 적재 전에 배치에서 중복 키를 제거합니다.',
      },
    },

    {
      id: 'e06-incremental-load',
      title: '증분 적재 — 워터마크와 늦게 도착하는 데이터',
      en: 'Incremental loads, watermarks and late-arriving data',
      minutes: 40,
      read: `
### 전체 새로 고침 vs 증분
| | 전체 새로 고침 (full refresh) | 증분 (incremental) |
|---|---|---|
| 방법 | 매번 전부 다시 만든다 | 지난번 이후 바뀐 것만 가져온다 |
| 장점 | 단순하고 항상 옳다 | 빠르고 싸다 |
| 단점 | 데이터가 커지면 감당이 안 된다 | **놓치는 행**이 생길 수 있다 |

작은 테이블은 전체 새로 고침이 정답입니다. 증분은 꼭 필요할 때만 씁니다.

### 워터마크(high-water mark)
"어디까지 가져왔는가"를 **제어 테이블**에 기록해 둡니다.

~~~sql
-- ① 지난 워터마크 초과 ~ 이번 실행의 상한 이하
INSERT INTO target
SELECT … FROM source s, etl_watermark w
WHERE w.pipeline = 'orders_dw'
  AND s.ts >  w.last_ts
  AND s.ts <= :upper_bound
ON CONFLICT (id) DO UPDATE SET …;

-- ② 워터마크 전진
UPDATE etl_watermark SET last_ts = :upper_bound WHERE pipeline = 'orders_dw';
~~~

세 가지 규칙:
1. ①과 ②는 **한 트랜잭션**으로 묶는다. 적재는 됐는데 워터마크가 안 움직이거나 그 반대가 되면 안 된다.
2. 경계는 **한쪽만 포함**한다([[>]] 와 [[<=]]). 양쪽 다 포함하면 중복, 양쪽 다 제외하면 누락.
3. 상한은 "지금"이 아니라 **고정된 값**으로 정한다. 실행 중에 들어오는 행 때문에 경계가 흔들리지 않게.

### 늦게 도착하는 데이터 (late-arriving data)
6월 15일에 일어난 주문이 시스템 장애로 8월에야 원천에 들어왔다면? 워터마크는 이미 7월 말을 지났으므로 **영원히 누락**됩니다.

대응 두 가지:
- **Lookback 창** — 매번 워터마크보다 N일 앞에서부터 다시 읽고 upsert 한다. 단순하지만 N일보다 더 늦은 것은 놓친다.
- **적재 시각 기준** — 사건 시각(event time)이 아니라 원천에 기록된 시각(ingestion time, updated_at)을 워터마크 기준으로 삼는다.

> 증분 적재는 **삭제를 보지 못합니다.** 원천에서 지워진 행은 새로 "바뀐 행"으로 나타나지 않습니다. soft delete 컬럼이나 CDC가 필요한 이유입니다.

> 그래서 증분 파이프라인에도 주기적인 전체 새로 고침(또는 대사 검증)을 함께 둡니다.
`,
      follow: {
        steps: [
          { say: '웨어하우스 테이블과 워터마크 제어 테이블을 만들고, 6월 말까지 1차 적재를 합니다.', sql: `CREATE TABLE orders_dw (
  order_id int PRIMARY KEY, customer_id int NOT NULL,
  order_ts timestamp NOT NULL, status text NOT NULL
);
CREATE TABLE etl_watermark (pipeline text PRIMARY KEY, last_ts timestamp NOT NULL);

INSERT INTO orders_dw
SELECT order_id, customer_id, order_ts, status
FROM orders WHERE order_ts <= '2025-06-30 23:59:59';

INSERT INTO etl_watermark VALUES ('orders_dw', '2025-06-30 23:59:59');

SELECT count(*) AS loaded, max(order_ts) AS max_ts FROM orders_dw;` },
          { say: '7월분 증분 실행. 적재와 워터마크 전진을 한 트랜잭션으로 묶습니다. 경계가 > 와 <= 인 것을 확인하세요.', sql: `BEGIN;

INSERT INTO orders_dw
SELECT o.order_id, o.customer_id, o.order_ts, o.status
FROM orders o
JOIN etl_watermark w ON w.pipeline = 'orders_dw'
WHERE o.order_ts > w.last_ts
  AND o.order_ts <= '2025-07-31 23:59:59'
ON CONFLICT (order_id) DO UPDATE SET status = EXCLUDED.status;

UPDATE etl_watermark SET last_ts = '2025-07-31 23:59:59' WHERE pipeline = 'orders_dw';

COMMIT;

SELECT count(*) AS loaded, max(order_ts) AS max_ts FROM orders_dw;` },
          { say: '늦게 도착한 데이터를 흉내 냅니다. 6월 15일 주문이 이제야 원천에 들어왔습니다. 그리고 8월분 증분을 실행합니다. 실행 전에 예측: 이 주문은 웨어하우스에 들어갈까요?', sql: `INSERT INTO orders (order_id, customer_id, order_ts, status, channel)
VALUES (900001, 1, '2025-06-15 12:00:00', 'completed', 'store');

INSERT INTO orders_dw
SELECT o.order_id, o.customer_id, o.order_ts, o.status
FROM orders o
JOIN etl_watermark w ON w.pipeline = 'orders_dw'
WHERE o.order_ts > w.last_ts
  AND o.order_ts <= '2025-08-31 23:59:59'
ON CONFLICT (order_id) DO UPDATE SET status = EXCLUDED.status;

SELECT count(*) AS late_order_in_dw FROM orders_dw WHERE order_id = 900001;`, note: '0입니다. 사건 시각이 워터마크보다 과거라서 조건에 걸리지 않습니다. 오류도 경고도 없이 조용히 누락됩니다 — 증분 적재에서 가장 위험한 종류의 버그입니다.' },
          { say: 'Lookback 창으로 보완합니다: 워터마크보다 60일 앞에서부터 다시 읽되, upsert라서 이미 있는 행은 덮어쓸 뿐 중복되지 않습니다.', sql: `INSERT INTO orders_dw
SELECT o.order_id, o.customer_id, o.order_ts, o.status
FROM orders o
JOIN etl_watermark w ON w.pipeline = 'orders_dw'
WHERE o.order_ts > w.last_ts - interval '60 days'
  AND o.order_ts <= '2025-08-31 23:59:59'
ON CONFLICT (order_id) DO UPDATE SET status = EXCLUDED.status;

SELECT count(*) AS late_order_in_dw FROM orders_dw WHERE order_id = 900001;`, note: 'Lookback은 멱등한 upsert가 있어야만 가능합니다. 앞 레슨이 이 레슨의 전제 조건인 이유입니다.' },
        ],
      },
      problems: [
        {
          id: 'e06-p1',
          prompt: `**orders_dw**에는 워터마크(**etl_watermark**의 'orders_dw' 행)까지의 주문이 적재되어 있습니다. 증분 실행을 한 번 작성하세요.

1. 워터마크 **초과**, '2025-09-30 23:59:59' **이하**의 주문을 orders_dw에 적재
2. 워터마크를 '2025-09-30 23:59:59'로 전진

(채점 환경이 두 문장을 한 트랜잭션으로 실행합니다.)`,
          setup: DW_DDL + `
INSERT INTO orders_dw SELECT order_id, customer_id, order_ts, status FROM orders WHERE order_ts <= '2025-06-30 23:59:59';
INSERT INTO etl_watermark VALUES ('orders_dw', '2025-06-30 23:59:59');`,
          check: `SELECT (SELECT count(*) FROM orders_dw) AS dw_rows,
       (SELECT max(order_ts) FROM orders_dw) AS max_order_ts,
       (SELECT last_ts FROM etl_watermark WHERE pipeline = 'orders_dw') AS watermark;`,
          hints: ["orders를 etl_watermark와 조인해 하한을 읽습니다: JOIN etl_watermark w ON w.pipeline = 'orders_dw'", "WHERE o.order_ts > w.last_ts AND o.order_ts <= '2025-09-30 23:59:59'", '두 번째 문장: UPDATE etl_watermark SET last_ts = … WHERE pipeline = …'],
          solution: `INSERT INTO orders_dw
SELECT o.order_id, o.customer_id, o.order_ts, o.status
FROM orders o
JOIN etl_watermark w ON w.pipeline = 'orders_dw'
WHERE o.order_ts > w.last_ts
  AND o.order_ts <= '2025-09-30 23:59:59';

UPDATE etl_watermark
SET last_ts = '2025-09-30 23:59:59'
WHERE pipeline = 'orders_dw';`,
          explain: '하한을 코드에 박지 않고 제어 테이블에서 읽기 때문에, 같은 코드를 다음 달에도 상한만 바꿔 그대로 실행할 수 있습니다. 워터마크 전진을 빼먹으면 다음 실행이 같은 구간을 다시 읽습니다.',
          wrong: [`INSERT INTO orders_dw SELECT o.order_id, o.customer_id, o.order_ts, o.status FROM orders o JOIN etl_watermark w ON w.pipeline = 'orders_dw' WHERE o.order_ts > w.last_ts AND o.order_ts <= '2025-09-30 23:59:59'`],
        },
        {
          id: 'e06-p2',
          prompt: `**orders_dw**는 8월 말까지 적재되어 있지만 두 가지 문제가 있습니다.

- 8월 하순의 일부 주문은 적재 당시 'pending'이었고, 원천에서는 그 뒤 상태가 바뀌었습니다.
- 8월 초의 일부 주문은 원천에 **늦게 도착**해서 웨어하우스에 없습니다.

9월분 증분 실행을 작성하되 **45일 lookback**을 적용해 위 문제까지 바로잡으세요. 상한은 '2025-09-30 23:59:59', 실행 후 워터마크도 그 값으로 전진합니다.`,
          setup: DW_DDL + `
INSERT INTO orders_dw SELECT order_id, customer_id, order_ts, status FROM orders WHERE order_ts <= '2025-08-31 23:59:59';
INSERT INTO etl_watermark VALUES ('orders_dw', '2025-08-31 23:59:59');
UPDATE orders_dw SET status = 'pending' WHERE order_ts >= '2025-08-20' AND order_id % 5 = 0;
DELETE FROM orders_dw WHERE order_ts >= '2025-08-01' AND order_ts < '2025-08-10' AND order_id % 7 = 0;`,
          check: `SELECT (SELECT count(*) FROM orders_dw) AS dw_rows,
       (SELECT count(*) FROM orders_dw d JOIN orders o ON o.order_id = d.order_id
         WHERE d.status <> o.status) AS stale_rows,
       (SELECT count(*) FROM orders o
         WHERE o.order_ts <= '2025-09-30 23:59:59'
           AND NOT EXISTS (SELECT 1 FROM orders_dw d WHERE d.order_id = o.order_id)) AS missing_rows,
       (SELECT last_ts FROM etl_watermark WHERE pipeline = 'orders_dw') AS watermark;`,
          hints: ["하한을 뒤로 당깁니다: o.order_ts > w.last_ts - interval '45 days'", '다시 읽는 구간의 행은 이미 타깃에 있습니다. ON CONFLICT (order_id) DO UPDATE SET status = EXCLUDED.status 가 필요합니다.', '워터마크 UPDATE를 잊지 마세요.'],
          solution: `INSERT INTO orders_dw
SELECT o.order_id, o.customer_id, o.order_ts, o.status
FROM orders o
JOIN etl_watermark w ON w.pipeline = 'orders_dw'
WHERE o.order_ts > w.last_ts - interval '45 days'
  AND o.order_ts <= '2025-09-30 23:59:59'
ON CONFLICT (order_id) DO UPDATE
SET customer_id = EXCLUDED.customer_id,
    order_ts = EXCLUDED.order_ts,
    status = EXCLUDED.status;

UPDATE etl_watermark
SET last_ts = '2025-09-30 23:59:59'
WHERE pipeline = 'orders_dw';`,
          explain: 'Lookback + upsert는 "최근 N일은 아직 확정되지 않았다"고 보고 매번 다시 덮어쓰는 전략입니다. 확인 쿼리의 stale_rows와 missing_rows는 그대로 운영 모니터링 지표로 쓸 수 있습니다.',
          wrong: [`INSERT INTO orders_dw SELECT o.order_id, o.customer_id, o.order_ts, o.status FROM orders o JOIN etl_watermark w ON w.pipeline = 'orders_dw' WHERE o.order_ts > w.last_ts AND o.order_ts <= '2025-09-30 23:59:59';
UPDATE etl_watermark SET last_ts = '2025-09-30 23:59:59' WHERE pipeline = 'orders_dw'`],
        },
      ],
      paper: {
        task: `1. 가로로 시간축을 그리고 다음을 표시하세요: 지난 워터마크 W, 이번 실행의 상한 U, 그 사이의 적재 구간.
2. 사건 시각이 W보다 앞인데 지금 막 도착한 행을 점으로 찍고, 왜 누락되는지 화살표로 설명하세요.
3. Lookback 30일 창을 같은 그림에 덧그리세요. 이 창이 구해 주는 행과 구해 주지 못하는 행을 하나씩 표시합니다.
4. 경계 조건 네 가지 조합에서 일어나는 일을 적으세요.

| 하한 | 상한 | 연속 실행 시 결과 |
|---|---|---|
| > W | <= U | |
| >= W | <= U | |
| > W | < U | |
| >= W | < U | |

5. 종이를 덮고 "적재 + 워터마크 전진" 두 문장을 BEGIN … COMMIT 안에 외워서 쓰세요. 두 문장이 다른 트랜잭션이면 어떤 사고가 나는지 한 줄씩 적습니다.`,
      },
      speak: {
        q: 'Explain incremental loading. How do you know where to continue, and how do you handle late-arriving data?',
        vocab: [['incremental load', '증분 적재'], ['full refresh', '전체 새로 고침'], ['high-water mark', '워터마크 (어디까지 처리했는지 표시)'], ['late-arriving data', '늦게 도착하는 데이터'], ['lookback window', '되돌아보는 구간'], ['silently', '조용히, 아무 경고 없이']],
        frames: ['Instead of … , an incremental load only …', 'To know where to continue, I store …', 'The risk is … To handle that, I …'],
        model: 'A full refresh rebuilds the whole table every time. Instead, an incremental load only processes rows that are new or changed since the last run. To know where to continue, I store a high-water mark in a control table, and I update it in the same transaction as the load. The risk is late-arriving data. If an old event arrives after the watermark has passed, it is silently skipped. To handle that, I reload a lookback window, for example the last few days, and I use an upsert so the reload does not create duplicates.',
        ko: '전체 새로 고침은 매번 테이블 전체를 다시 만듭니다. 그 대신 증분 적재는 지난 실행 이후 새로 생겼거나 바뀐 행만 처리합니다. 어디서부터 이어갈지 알기 위해 제어 테이블에 워터마크를 저장하고, 적재와 같은 트랜잭션에서 갱신합니다. 위험은 늦게 도착하는 데이터입니다. 워터마크가 지나간 뒤에 과거 사건이 도착하면 조용히 누락됩니다. 이를 처리하기 위해 lookback 구간, 예를 들어 최근 며칠을 다시 적재하고, 그 재적재가 중복을 만들지 않도록 upsert를 씁니다.',
      },
    },

    {
      id: 'e07-scd2',
      title: 'SCD Type 2 — 차원의 이력 보존',
      en: 'Slowly changing dimensions (Type 2)',
      minutes: 45,
      read: `
### 문제: 차원은 천천히 변한다
고객이 서울에서 부산으로 이사했습니다. 고객 차원의 city를 그냥 덮어쓰면, **작년 서울에서 한 주문까지 부산 매출로** 집계됩니다. 과거 보고서의 숫자가 바뀌는 것입니다.

| 유형 | 방법 | 이력 |
|---|---|---|
| Type 1 | 덮어쓴다 | 없음 (오타 수정처럼 이력이 필요 없을 때) |
| **Type 2** | **새 행을 추가하고 옛 행을 닫는다** | 전부 보존 |
| Type 3 | "이전 값" 컬럼을 하나 둔다 | 직전 한 번만 |

### Type 2 테이블의 모양
~~~
customer_sk | customer_id | city  | valid_from | valid_to   | is_current
1           | 101         | Seoul | 2024-01-10 | 2025-03-01 | false
2           | 101         | Busan | 2025-03-01 | 9999-12-31 | true
~~~
- **customer_sk** — 대리 키. 한 고객이 여러 버전(행)을 가지므로 원천 키(customer_id)는 더 이상 유일하지 않습니다.
- **valid_from / valid_to** — 이 버전이 유효한 **반열림 구간** [from, to). 현재 버전의 valid_to는 먼 미래.
- **is_current** — 현재 버전 표시(편의용).

### 적용 알고리즘 (두 문장, 순서가 중요)
1. **닫기** — 값이 바뀐 고객의 현재 행을 [[valid_to = 변경일, is_current = false]]로 UPDATE.
2. **넣기** — "현재 행이 없는" 고객(방금 닫힌 고객 + 완전히 새 고객)의 새 버전을 INSERT.

값이 **바뀌지 않은** 고객은 아무 일도 없어야 합니다. 그래야 같은 변경분을 두 번 적용해도 버전이 늘지 않습니다(멱등).

값 비교는 [[IS DISTINCT FROM]]으로 합니다. [[<>]]는 한쪽이 NULL이면 변화를 놓칩니다.

### 시점 조회 (point-in-time join)
~~~sql
JOIN dim_customer d
  ON d.customer_id = f.customer_id
 AND f.event_date >= d.valid_from
 AND f.event_date <  d.valid_to
~~~
"그 일이 일어났을 때 유효했던 버전"에 조인합니다. is_current에 조인하면 Type 1과 같은 결과가 됩니다.
`,
      follow: {
        steps: [
          { say: '차원 테이블과 들어온 변경분을 봅니다. 실행 전에 예측: 변경분 4행 중 진짜 "변경"은 몇 건, 신규는 몇 건, 변화 없음은 몇 건일까요?', sql: `SELECT * FROM dim_customer ORDER BY customer_id, valid_from;

SELECT * FROM stg_customer_changes ORDER BY customer_id;` },
          { say: '변경 감지: 변경분을 현재 버전과 비교해 분류합니다. 행 전체를 IS DISTINCT FROM으로 한 번에 비교합니다.', sql: `SELECT s.customer_id,
       d.city AS old_city, s.city AS new_city,
       d.segment AS old_segment, s.segment AS new_segment,
       CASE WHEN d.customer_id IS NULL THEN 'new'
            WHEN (d.city, d.segment) IS DISTINCT FROM (s.city, s.segment) THEN 'changed'
            ELSE 'unchanged' END AS change_type
FROM stg_customer_changes s
LEFT JOIN dim_customer d
  ON d.customer_id = s.customer_id AND d.is_current
ORDER BY s.customer_id;` },
          { say: '적용: ① 바뀐 고객의 현재 행을 닫고 ② 현재 행이 없는 고객의 새 버전을 넣습니다. 한 트랜잭션으로 묶습니다.', sql: `BEGIN;

UPDATE dim_customer d
SET valid_to = s.changed_on, is_current = false
FROM stg_customer_changes s
WHERE d.customer_id = s.customer_id
  AND d.is_current
  AND (d.city, d.segment) IS DISTINCT FROM (s.city, s.segment);

INSERT INTO dim_customer (customer_id, city, segment, valid_from)
SELECT s.customer_id, s.city, s.segment, s.changed_on
FROM stg_customer_changes s
WHERE NOT EXISTS (
  SELECT 1 FROM dim_customer d
  WHERE d.customer_id = s.customer_id AND d.is_current
);

COMMIT;

SELECT * FROM dim_customer ORDER BY customer_id, valid_from;`, note: '②의 NOT EXISTS가 핵심입니다. ①이 먼저 실행되었기 때문에 "바뀐 고객"도 이 시점에는 현재 행이 없습니다. 변화 없는 104번은 현재 행이 남아 있어 건너뜁니다.' },
          { say: '멱등성 확인: 같은 두 문장을 한 번 더 실행합니다. 실행 전에 예측: 행이 늘어날까요?', sql: `UPDATE dim_customer d
SET valid_to = s.changed_on, is_current = false
FROM stg_customer_changes s
WHERE d.customer_id = s.customer_id
  AND d.is_current
  AND (d.city, d.segment) IS DISTINCT FROM (s.city, s.segment);

INSERT INTO dim_customer (customer_id, city, segment, valid_from)
SELECT s.customer_id, s.city, s.segment, s.changed_on
FROM stg_customer_changes s
WHERE NOT EXISTS (
  SELECT 1 FROM dim_customer d
  WHERE d.customer_id = s.customer_id AND d.is_current
);

SELECT count(*) AS dim_rows, count(*) FILTER (WHERE is_current) AS current_rows
FROM dim_customer;` },
          { say: '시점 조회: 고객 102번은 2025년 6월 1일에 어디에 살았고, 12월 1일에는 어디에 사나요?', sql: `SELECT 'as of 2025-06-01' AS at, city, segment
FROM dim_customer
WHERE customer_id = 102
  AND date '2025-06-01' >= valid_from AND date '2025-06-01' < valid_to
UNION ALL
SELECT 'as of 2025-12-01', city, segment
FROM dim_customer
WHERE customer_id = 102
  AND date '2025-12-01' >= valid_from AND date '2025-12-01' < valid_to;` },
        ],
      },
      problems: [
        {
          id: 'e07-p1',
          prompt: `새 변경분이 **stg_customer_changes**에 들어왔습니다(따라하기와는 다른 내용입니다). 이것을 **dim_customer**에 SCD Type 2로 적용하세요.

- 값이 바뀐 고객: 현재 행을 닫고(valid_to = changed_on, is_current = false) 새 버전 추가
- 새 고객: 새 버전 추가 (valid_from = changed_on)
- 값이 그대로인 고객: 아무 변화 없음

먼저 두 테이블을 조회해 상황을 파악한 뒤 작성하세요.`,
          setup: `DELETE FROM stg_customer_changes;
INSERT INTO stg_customer_changes VALUES
  (101, 'Busan',   'business', '2025-12-01'),
  (102, 'Toronto', 'business', '2025-12-01'),
  (104, 'Munich',  'consumer', '2025-12-01'),
  (106, 'Osaka',   'consumer', '2025-12-01'),
  (107, 'Austin',  'business', '2025-12-01');`,
          check: `SELECT customer_id, city, segment, valid_from, valid_to, is_current
FROM dim_customer
ORDER BY customer_id, valid_from;`,
          ordered: true,
          hints: ['두 문장입니다: UPDATE(닫기) 다음에 INSERT(넣기).', 'UPDATE … FROM stg_customer_changes s WHERE d.customer_id = s.customer_id AND d.is_current AND (d.city, d.segment) IS DISTINCT FROM (s.city, s.segment)', 'INSERT는 "현재 행이 없는 고객"만: WHERE NOT EXISTS (SELECT 1 FROM dim_customer d WHERE d.customer_id = s.customer_id AND d.is_current)'],
          solution: `UPDATE dim_customer d
SET valid_to = s.changed_on, is_current = false
FROM stg_customer_changes s
WHERE d.customer_id = s.customer_id
  AND d.is_current
  AND (d.city, d.segment) IS DISTINCT FROM (s.city, s.segment);

INSERT INTO dim_customer (customer_id, city, segment, valid_from)
SELECT s.customer_id, s.city, s.segment, s.changed_on
FROM stg_customer_changes s
WHERE NOT EXISTS (
  SELECT 1 FROM dim_customer d
  WHERE d.customer_id = s.customer_id AND d.is_current
);`,
          explain: '101번은 세 번째 버전이 생기고, 102번은 값이 같아 그대로이며, 104번은 닫히고 새 버전이, 106·107번은 첫 버전이 생깁니다. 닫기 → 넣기 순서 덕분에 INSERT 조건 하나로 "변경"과 "신규"를 함께 처리합니다.',
          wrong: [
            `UPDATE dim_customer d SET city = s.city, segment = s.segment FROM stg_customer_changes s WHERE d.customer_id = s.customer_id AND d.is_current;
INSERT INTO dim_customer (customer_id, city, segment, valid_from) SELECT s.customer_id, s.city, s.segment, s.changed_on FROM stg_customer_changes s WHERE NOT EXISTS (SELECT 1 FROM dim_customer d WHERE d.customer_id = s.customer_id)`,
            `UPDATE dim_customer d SET valid_to = s.changed_on, is_current = false FROM stg_customer_changes s WHERE d.customer_id = s.customer_id AND d.is_current;
INSERT INTO dim_customer (customer_id, city, segment, valid_from) SELECT s.customer_id, s.city, s.segment, s.changed_on FROM stg_customer_changes s`,
          ],
        },
        {
          id: 'e07-p2',
          prompt: `고객 지원 티켓 테이블 **support_tickets**(ticket_id, customer_id, opened_on)가 준비되어 있습니다. 각 티켓이 **열린 날짜에 유효했던** 고객의 city와 segment를 붙이세요. ticket_id순.`,
          columns: 'ticket_id, customer_id, city, segment',
          ordered: true,
          setup: `UPDATE dim_customer SET valid_to = '2025-11-15', is_current = false
WHERE customer_id IN (102, 103) AND is_current;
INSERT INTO dim_customer (customer_id, city, segment, valid_from) VALUES
  (102, 'Vancouver', 'business', '2025-11-15'),
  (103, 'Tokyo',     'business', '2025-11-15');
CREATE TABLE support_tickets (ticket_id int PRIMARY KEY, customer_id int NOT NULL, opened_on date NOT NULL);
INSERT INTO support_tickets VALUES
  (1, 101, '2024-05-01'), (2, 101, '2025-06-10'),
  (3, 102, '2025-01-20'), (4, 102, '2025-11-20'),
  (5, 103, '2025-11-01'), (6, 103, '2025-12-05'),
  (7, 104, '2024-12-25');`,
          hints: ['customer_id만으로 조인하면 버전 수만큼 행이 불어납니다.', '조인 조건에 구간을 추가합니다: t.opened_on >= d.valid_from AND t.opened_on < d.valid_to', 'is_current에 조인하면 "지금의" 값이 붙습니다. 그것은 Type 1과 같습니다.'],
          solution: `SELECT t.ticket_id, t.customer_id, d.city, d.segment
FROM support_tickets t
JOIN dim_customer d
  ON d.customer_id = t.customer_id
 AND t.opened_on >= d.valid_from
 AND t.opened_on <  d.valid_to
ORDER BY t.ticket_id;`,
          explain: '반열림 구간 덕분에 어떤 날짜든 정확히 한 버전에만 걸립니다. 실무에서는 팩트를 적재할 때 이 조인으로 대리 키(customer_sk)를 찾아 팩트에 저장해 두므로, 분석 쿼리는 단순한 동등 조인만 하면 됩니다.',
          wrong: [`SELECT t.ticket_id, t.customer_id, d.city, d.segment FROM support_tickets t JOIN dim_customer d ON d.customer_id = t.customer_id AND d.is_current ORDER BY t.ticket_id`],
        },
        {
          id: 'e07-p3',
          prompt: `SCD2 테이블의 규칙: **고객마다 현재 행(is_current = true)은 정확히 하나**여야 합니다. 누군가의 잘못된 작업으로 **dim_customer**가 깨졌습니다. 규칙을 위반한 customer_id와 현재 행의 수(current_rows)를 찾으세요. customer_id순.`,
          columns: 'customer_id, current_rows',
          ordered: true,
          setup: `INSERT INTO dim_customer (customer_id, city, segment, valid_from) VALUES (103, 'Osaka', 'consumer', '2025-10-01');
UPDATE dim_customer SET is_current = false, valid_to = '2025-10-01' WHERE customer_id = 104;`,
          hints: ['"정확히 하나"의 위반은 두 종류입니다: 둘 이상, 그리고 하나도 없음.', 'WHERE is_current로 먼저 거르면 현재 행이 0개인 고객은 결과에서 사라집니다.', 'count(*) FILTER (WHERE is_current) 를 고객별로 구하고 HAVING … <> 1'],
          solution: `SELECT customer_id,
       count(*) FILTER (WHERE is_current) AS current_rows
FROM dim_customer
GROUP BY customer_id
HAVING count(*) FILTER (WHERE is_current) <> 1
ORDER BY customer_id;`,
          explain: '"없는 것"을 찾는 테스트는 WHERE로 먼저 거르면 실패합니다. 전체 고객을 그룹으로 만든 뒤 조건부로 세어야 0개인 경우가 보입니다. 이 쿼리는 그대로 데이터 테스트가 됩니다(0행이면 통과).',
          wrong: [`SELECT customer_id, count(*) AS current_rows FROM dim_customer WHERE is_current GROUP BY customer_id HAVING count(*) > 1 ORDER BY customer_id`],
        },
      ],
      paper: {
        task: `1. 고객 101번의 이력을 가로 시간축 위의 막대(버전)로 그리세요. 각 막대에 city와 [valid_from, valid_to)를 적습니다. 막대 사이에 틈이나 겹침이 있으면 안 됩니다.

2. 아래 현재 상태와 변경분으로 SCD2를 손으로 적용해 최종 테이블을 적으세요.

| customer_id | city | valid_from | valid_to | is_current |
|---|---|---|---|---|
| 7 | Seoul | 2024-01-01 | 9999-12-31 | true |
| 8 | Tokyo | 2024-03-01 | 9999-12-31 | true |

변경분 (changed_on = 2025-06-01): 7 → Busan, 8 → Tokyo, 9 → Berlin

3. 종이를 덮고 두 문장(닫기 UPDATE, 넣기 INSERT)을 외워서 쓰세요.
4. 두 문장의 순서를 바꾸면(INSERT 먼저) 왜 틀리는지 두 문장으로 설명하세요.`,
      },
      speak: {
        q: 'What is a slowly changing dimension Type 2, and how do you implement it?',
        vocab: [['slowly changing dimension', '천천히 변하는 차원 (SCD)'], ['history', '이력'], ['version', '버전 (한 시점의 행)'], ['surrogate key', '대리 키'], ['close a row', '행을 닫다 (유효 기간을 끝내다)'], ['point in time', '특정 시점']],
        frames: ['A Type 2 dimension keeps … by …', 'Each row has … so that …', 'To apply changes, I first … and then …'],
        model: 'A Type 2 slowly changing dimension keeps the full history of changes. When an attribute changes, for example a customer moves to another city, we do not overwrite the old row. We close the old row and insert a new version. Each row has a valid-from date, a valid-to date and a current flag, and a surrogate key identifies each version. To apply changes, I first close the current rows that changed, and then I insert new rows for customers without a current row. This way, old orders still join to the old city, so historical reports do not change.',
        ko: 'Type 2 SCD는 변경의 전체 이력을 보존합니다. 속성이 바뀌면, 예를 들어 고객이 다른 도시로 이사하면, 옛 행을 덮어쓰지 않습니다. 옛 행을 닫고 새 버전을 삽입합니다. 각 행에는 유효 시작일, 유효 종료일, 현재 여부 표시가 있고, 대리 키가 각 버전을 식별합니다. 변경을 적용할 때는 먼저 값이 바뀐 현재 행을 닫고, 그 다음 현재 행이 없는 고객의 새 행을 삽입합니다. 이렇게 하면 예전 주문은 여전히 예전 도시에 조인되므로 과거 보고서가 바뀌지 않습니다.',
      },
    },

    {
      id: 'e08-recursive-cte',
      title: '재귀 CTE — 계층과 그래프 따라가기',
      en: 'Recursive CTEs for hierarchies and graphs',
      minutes: 40,
      cmu: 'L02 Modern SQL',
      read: `
### 조인 횟수를 미리 알 수 없을 때
조직도에서 "CEO 아래 전체"를 구하려면 self join을 몇 번 해야 할까요? 깊이를 모르면 쓸 수 없습니다. **재귀 CTE**는 "더 이상 새 행이 없을 때까지 반복"합니다.

~~~sql
WITH RECURSIVE org AS (
  -- ① 앵커(anchor): 출발점. 한 번만 실행
  SELECT emp_id, name, 1 AS depth
  FROM employees WHERE manager_id IS NULL

  UNION ALL

  -- ② 재귀 항: 직전 단계의 결과(org)에 한 단계를 더한다
  SELECT e.emp_id, e.name, o.depth + 1
  FROM employees e
  JOIN org o ON e.manager_id = o.emp_id
)
SELECT * FROM org;
~~~

### 실행 방식
1. 앵커를 실행해 결과와 **작업 테이블(working table)** 에 넣는다.
2. 재귀 항을 실행한다. 이때 [[org]]는 **직전 단계에서 새로 나온 행만** 가리킨다.
3. 새 행이 나오면 결과에 더하고 작업 테이블을 교체한 뒤 2로. **새 행이 0개면 끝.**

### 자주 쓰는 장치
- **depth** — 단계마다 +1. 들여쓰기와 깊이 제한에 쓴다.
- **path** — 지나온 경로를 문자열이나 배열로 누적한다. 정렬과 순환 감지에 쓴다.
- 방향 — 위에서 아래로(부하 찾기)와 아래에서 위로(상사 찾기)는 조인 조건의 좌우만 다르다.

### 무한 루프
데이터에 **순환(cycle)** 이 있으면(A → B → A) 재귀가 끝나지 않습니다. 방어법:
- 경로 배열에 이미 있는 노드는 가지 않는다: [[WHERE NOT next_id = ANY(path)]]
- 깊이 상한: [[WHERE depth < 20]]
- [[UNION]] (ALL 없이) — 완전히 같은 행은 다시 나오지 않으므로 멈춘다. 단 depth나 path 컬럼이 있으면 행이 매번 달라져 소용없다.

> 개발 중에는 항상 깊이 상한을 먼저 넣으세요. 끝나지 않는 재귀는 실습 DB를 멈추게 합니다.

> 면접 단골: "매니저 아래의 모든 부하(직속·간접)를 구하라." 재귀 CTE의 대표 문제입니다.
`,
      follow: {
        steps: [
          { say: '가장 작은 재귀: 1부터 5까지. 앵커, UNION ALL, 재귀 항, 종료 조건(WHERE)을 눈으로 구분하세요. 생각해 보기: WHERE를 지우면 어떻게 될까요? (끝나지 않으니 실제로 지워서 실행하지는 마세요.)', sql: `WITH RECURSIVE n(i) AS (
  SELECT 1
  UNION ALL
  SELECT i + 1 FROM n WHERE i < 5
)
SELECT i FROM n;` },
          { say: '조직도를 위에서 아래로. depth로 들여쓰고 path로 정렬합니다.', sql: `WITH RECURSIVE org AS (
  SELECT emp_id, name, title, 1 AS depth, name AS path
  FROM employees
  WHERE manager_id IS NULL
  UNION ALL
  SELECT e.emp_id, e.name, e.title, o.depth + 1, o.path || ' > ' || e.name
  FROM employees e
  JOIN org o ON e.manager_id = o.emp_id
)
SELECT depth, repeat('    ', depth - 1) || name AS employee, title
FROM org
ORDER BY path;` },
          { say: '방향을 뒤집어 아래에서 위로: 한 직원(14번)의 보고 라인. 조인 조건의 좌우가 바뀐 것을 확인하세요.', sql: `WITH RECURSIVE chain AS (
  SELECT emp_id, name, title, manager_id, 0 AS level
  FROM employees
  WHERE emp_id = 14
  UNION ALL
  SELECT m.emp_id, m.name, m.title, m.manager_id, c.level + 1
  FROM employees m
  JOIN chain c ON m.emp_id = c.manager_id
)
SELECT level, name, title FROM chain ORDER BY level;` },
          { say: '순환이 있는 그래프(1 → 2 → 3 → 1). 경로 배열에 이미 있는 노드로는 가지 않게 막습니다. NOT … = ANY(path) 줄이 없으면 끝나지 않습니다.', sql: `WITH RECURSIVE edges(src, dst) AS (
  VALUES (1, 2), (2, 3), (3, 1), (3, 4)
),
walk AS (
  SELECT 1 AS node, ARRAY[1] AS path
  UNION ALL
  SELECT e.dst, w.path || e.dst
  FROM walk w
  JOIN edges e ON e.src = w.node
  WHERE NOT e.dst = ANY(w.path)
)
SELECT node, path FROM walk ORDER BY array_length(path, 1), node;` },
        ],
      },
      problems: [
        {
          id: 'e08-p1',
          prompt: '조직도의 **깊이별 인원 수**를 구하세요. CEO가 depth 1입니다. depth순.',
          columns: 'depth, headcount',
          ordered: true,
          hints: ['앵커: manager_id IS NULL 인 직원, depth = 1', '재귀 항: employees e JOIN org o ON e.manager_id = o.emp_id, depth + 1', '재귀 CTE 바깥에서 GROUP BY depth'],
          solution: `WITH RECURSIVE org AS (
  SELECT emp_id, 1 AS depth
  FROM employees
  WHERE manager_id IS NULL
  UNION ALL
  SELECT e.emp_id, o.depth + 1
  FROM employees e
  JOIN org o ON e.manager_id = o.emp_id
)
SELECT depth, count(*) AS headcount
FROM org
GROUP BY depth
ORDER BY depth;`,
          explain: '재귀 CTE는 "계층을 평평한 테이블로 펴는" 단계입니다. 일단 펴고 나면 나머지는 평범한 집계입니다.',
        },
        {
          id: 'e08-p2',
          prompt: '매니저별 **전체 부하 수**(직속 + 간접 모두)를 구하세요. 부하가 한 명 이상인 사람만. 부하가 많은 순, 같으면 이름순.',
          columns: 'manager, total_reports',
          ordered: true,
          hints: ['(상사, 부하) 쌍을 모두 만드는 것이 목표입니다. 앵커: 직속 관계 (manager_id, emp_id)', '재귀 항: 쌍의 상사를 "그 상사의 상사"로 한 단계 올립니다. 부하는 그대로 둡니다.', '끝나면 상사 기준으로 GROUP BY 하고 이름을 붙입니다.'],
          solution: `WITH RECURSIVE rel AS (
  SELECT manager_id AS boss_id, emp_id
  FROM employees
  WHERE manager_id IS NOT NULL
  UNION ALL
  SELECT b.manager_id, r.emp_id
  FROM rel r
  JOIN employees b ON b.emp_id = r.boss_id
  WHERE b.manager_id IS NOT NULL
)
SELECT m.name AS manager, count(*) AS total_reports
FROM rel r
JOIN employees m ON m.emp_id = r.boss_id
GROUP BY m.emp_id, m.name
ORDER BY total_reports DESC, m.name;`,
          explain: '"조상-자손 쌍 전체"(transitive closure)를 만드는 패턴입니다. 한 번 만들어 두면 "X 아래 전체 인원", "X 조직의 인건비 합계" 같은 질문이 모두 단순 집계가 됩니다. 이 결과를 테이블로 저장한 것을 closure table이라고 합니다.',
          wrong: [`SELECT m.name AS manager, count(*) AS total_reports FROM employees e JOIN employees m ON m.emp_id = e.manager_id GROUP BY m.emp_id, m.name ORDER BY total_reports DESC, m.name`],
        },
        {
          id: 'e08-p3',
          prompt: '카테고리는 최대 3단계 계층입니다(예: Electronics > Audio > Headphones). 각 상품을 **최상위 카테고리(root)** 까지 올려서, 최상위 카테고리별 상품 수를 구하세요. 상품이 많은 순, 같으면 이름순.',
          columns: 'root, products',
          ordered: true,
          hints: ['앵커: parent_id IS NULL 인 카테고리. 자기 자신이 root입니다: SELECT category_id, name AS root', '재귀 항: 자식 카테고리로 내려가면서 root 값은 그대로 물려줍니다.', '펴진 (category_id, root) 표를 products와 조인해 집계합니다.'],
          solution: `WITH RECURSIVE tree AS (
  SELECT category_id, name AS root
  FROM categories
  WHERE parent_id IS NULL
  UNION ALL
  SELECT c.category_id, t.root
  FROM categories c
  JOIN tree t ON c.parent_id = t.category_id
)
SELECT t.root, count(*) AS products
FROM products p
JOIN tree t ON t.category_id = p.category_id
GROUP BY t.root
ORDER BY products DESC, t.root;`,
          explain: 'e03에서는 LEFT JOIN 두 번으로 3단계를 폈습니다. 재귀 CTE는 깊이가 몇이든 같은 쿼리로 동작합니다. 차원 테이블을 만들 때 계층을 이렇게 한 번 펴서 컬럼으로 저장해 둡니다.',
        },
      ],
      paper: {
        task: `아래 트리에 대해 재귀 CTE의 실행을 **단계별로** 손으로 추적하세요.

~~~
A
├── B
│   ├── D
│   └── E
│       └── F
└── C
~~~

1. 표를 만들어 각 반복(iteration)에서 **새로 추가되는 행**을 적으세요. 앵커가 1번입니다.

| iteration | 새로 추가된 노드 | depth |
|---|---|---|
| 1 | | |
| 2 | | |
| … | | |

2. 몇 번째 반복에서 멈추나요? 멈추는 조건을 한 문장으로.
3. F → A 간선이 추가되면 무슨 일이 생기나요? 막는 방법 두 가지를 적으세요.
4. 종이를 덮고 조직도 재귀 CTE(앵커 + UNION ALL + 재귀 항)를 외워서 쓰세요.`,
        verify: `WITH RECURSIVE edges(parent, child) AS (
  VALUES ('A','B'), ('A','C'), ('B','D'), ('B','E'), ('E','F')
),
walk AS (
  SELECT 'A' AS node, 1 AS depth
  UNION ALL
  SELECT e.child, w.depth + 1
  FROM walk w JOIN edges e ON e.parent = w.node
)
SELECT depth AS iteration, string_agg(node, ', ' ORDER BY node) AS nodes_added
FROM walk
GROUP BY depth
ORDER BY depth;`,
      },
      speak: {
        q: 'What is a recursive CTE, how does it work, and when would you use one?',
        vocab: [['hierarchy', '계층'], ['anchor', '앵커 (출발점)'], ['recursive step', '재귀 단계'], ['repeat until', '~할 때까지 반복하다'], ['cycle', '순환'], ['infinite loop', '무한 루프']],
        frames: ['A recursive CTE has two parts: …', 'It repeats until …', 'I use it for … , for example …'],
        model: 'A recursive CTE is a query that refers to itself. It has two parts joined by UNION ALL. The anchor part runs once and gives the starting rows. The recursive part joins the previous result to the table again and adds the next level. It repeats until no new rows are produced. I use it for hierarchies when I do not know the depth, for example to find everyone under a manager in an org chart. I have to be careful with cycles in the data, so I track the path or set a depth limit to avoid an infinite loop.',
        ko: '재귀 CTE는 자기 자신을 참조하는 쿼리입니다. UNION ALL로 이어진 두 부분으로 되어 있습니다. 앵커 부분은 한 번 실행되어 출발 행을 줍니다. 재귀 부분은 직전 결과를 테이블과 다시 조인해 다음 단계를 추가합니다. 새 행이 더 이상 나오지 않을 때까지 반복합니다. 깊이를 모르는 계층에 씁니다. 예를 들어 조직도에서 한 매니저 아래의 모든 사람을 찾을 때입니다. 데이터에 순환이 있을 수 있으므로 조심해야 하며, 무한 루프를 피하기 위해 경로를 추적하거나 깊이 제한을 둡니다.',
      },
    },

    {
      id: 'e09-jsonb',
      title: 'JSONB — 반정형 데이터 다루기',
      en: 'Working with JSONB',
      minutes: 40,
      read: `
### 언제 JSONB인가
API 응답, 이벤트 payload처럼 **모양이 자주 바뀌거나 행마다 다른** 데이터를 일단 통째로 받을 때 씁니다. PostgreSQL의 [[jsonb]]는 JSON을 분해해 이진 형태로 저장하므로 조회가 빠르고 인덱스를 걸 수 있습니다([[json]] 타입은 원문 텍스트 그대로 저장).

### 꺼내기 — 화살표 하나와 둘의 차이
| 연산자 | 돌려주는 것 | 예 |
|---|---|---|
| [[->]] | **jsonb** (계속 파고들 때) | [[payload -> 'device']] |
| [[->>]] | **text** (값을 꺼낼 때) | [[payload ->> 'action']] |
| [[#>>]] | 경로로 한 번에 text | [[payload #>> '{device,os}']] |

규칙: **중간은 [[->]], 마지막은 [[->>]].** 꺼낸 값은 text이므로 숫자로 쓰려면 변환합니다: [[(payload ->> 'user_id')::int]].

없는 키를 꺼내면 오류가 아니라 **NULL**입니다. 오타를 내도 조용히 NULL이 나오니 주의하세요.

### 조건 — 포함과 존재
| 연산자 | 뜻 | 예 |
|---|---|---|
| [[@>]] | 왼쪽이 오른쪽을 포함 | [[payload @> '{"action": "purchase"}']] |
| [[?]] | 최상위에 그 키가 있는가 | [[payload ? 'utm']] |

이 두 연산자는 **GIN 인덱스**를 탈 수 있습니다: [[CREATE INDEX … USING gin (payload)]]. 반면 [[payload ->> 'action' = 'purchase']]는 그 식에 대한 표현식 인덱스가 따로 있어야 빠릅니다.

### 배열 펼치기
[[jsonb_array_elements(배열)]]은 배열의 원소 하나를 **행 하나**로 만듭니다. 원본 행과 함께 쓰려면 LATERAL 조인입니다.

~~~sql
FROM api_logs l
CROSS JOIN LATERAL jsonb_array_elements(l.payload -> 'items') AS item
~~~
한 로그에 item이 3개면 3행이 됩니다. **행 수가 늘어난다(grain이 바뀐다)** 는 것을 잊지 마세요.

### 반대 방향: 행을 JSON으로
[[jsonb_build_object('k', v, …)]]로 객체를, [[jsonb_agg(x)]]로 여러 행을 배열 하나로 만듭니다.

> 자주 조회하고 조인하는 키는 **정식 컬럼으로 승격**하세요. JSONB 안의 값은 타입도, NOT NULL도, FK도 보장되지 않습니다.
`,
      follow: {
        steps: [
          { say: '로그 한 건의 payload를 보기 좋게 펼쳐 봅니다. 어떤 키가 있고 무엇이 중첩 객체이며 무엇이 배열인지 확인하세요.', sql: `SELECT log_id, jsonb_pretty(payload) AS payload
FROM api_logs
ORDER BY log_id
LIMIT 2;` },
          { say: '-> 와 ->> 의 차이를 타입으로 확인합니다. 따옴표가 붙은 쪽이 jsonb입니다.', sql: `SELECT payload -> 'action'  AS with_arrow,
       payload ->> 'action' AS with_double_arrow,
       pg_typeof(payload -> 'action')  AS type_1,
       pg_typeof(payload ->> 'action') AS type_2,
       payload -> 'device' ->> 'os'    AS os,
       payload #>> '{device,app_version}' AS app_version
FROM api_logs
ORDER BY log_id
LIMIT 3;` },
          { say: '흔한 실수: -> 로 꺼낸 jsonb를 문자열과 비교합니다. 실행 전에 예측하세요.', sql: `SELECT count(*) FROM api_logs WHERE payload -> 'action' = 'purchase';`, expectError: true, note: "오른쪽의 'purchase'를 JSON으로 해석하려다 실패합니다(JSON 문자열은 큰따옴표가 필요). 값을 비교할 때는 ->> 로 text를 꺼내세요." },
          { say: '포함(@>)과 키 존재(?) 조건. 중첩 객체도 포함 관계로 물을 수 있습니다.', sql: `SELECT count(*) FILTER (WHERE payload ->> 'action' = 'purchase')       AS purchases,
       count(*) FILTER (WHERE payload @> '{"action": "purchase"}')      AS purchases_contains,
       count(*) FILTER (WHERE payload ? 'utm')                           AS with_utm,
       count(*) FILTER (WHERE payload @> '{"device": {"os": "ios"}}')   AS ios_logs
FROM api_logs;` },
          { say: '배열 펼치기: items 배열의 원소 하나가 한 행이 됩니다. 로그 3,000건이 몇 행으로 늘어나는지 보세요.', sql: `SELECT l.log_id,
       item ->> 'sku' AS sku,
       (item ->> 'qty')::int AS qty
FROM api_logs l
CROSS JOIN LATERAL jsonb_array_elements(l.payload -> 'items') AS item
ORDER BY l.log_id
LIMIT 8;

SELECT count(*) AS item_rows
FROM api_logs l
CROSS JOIN LATERAL jsonb_array_elements(l.payload -> 'items') AS item;` },
        ],
      },
      problems: [
        {
          id: 'e09-p1',
          prompt: "**api_logs**에서 action이 'purchase'인 로그를 기기 OS별로 세세요(payload의 device.os). 많은 순, 같으면 os순.",
          columns: 'os, purchases',
          ordered: true,
          hints: ["OS: payload -> 'device' ->> 'os'  (중간은 ->, 마지막은 ->>)", "조건: payload ->> 'action' = 'purchase'"],
          solution: `SELECT payload -> 'device' ->> 'os' AS os, count(*) AS purchases
FROM api_logs
WHERE payload ->> 'action' = 'purchase'
GROUP BY 1
ORDER BY purchases DESC, os;`,
          explain: '중첩 객체는 -> 로 한 단계씩 내려가고, 마지막에 ->> 로 text를 꺼냅니다. #>> 경로 문법으로 써도 같습니다.',
        },
        {
          id: 'e09-p2',
          prompt: "action이 'purchase'인 로그의 **items 배열을 펼쳐** SKU별 총 수량(units)을 구하고 상위 5개를 보여주세요. 수량이 많은 순, 같으면 sku순.",
          columns: 'sku, units',
          ordered: true,
          hints: ["CROSS JOIN LATERAL jsonb_array_elements(l.payload -> 'items') AS item", "item ->> 'sku', (item ->> 'qty')::int", 'qty는 text로 나오므로 sum 하기 전에 int로 바꿔야 합니다.'],
          solution: `SELECT item ->> 'sku' AS sku,
       sum((item ->> 'qty')::int) AS units
FROM api_logs l
CROSS JOIN LATERAL jsonb_array_elements(l.payload -> 'items') AS item
WHERE l.payload ->> 'action' = 'purchase'
GROUP BY 1
ORDER BY units DESC, sku
LIMIT 5;`,
          explain: '배열을 펼치면 grain이 "로그 1건"에서 "아이템 1개"로 바뀝니다. 이 뒤에 count(*)를 하면 로그 수가 아니라 아이템 수입니다.',
        },
        {
          id: 'e09-p3',
          prompt: "유입 경로(payload의 utm.source)별 로그 수를 구하세요. **utm이 없는 로그는 '(none)'** 으로 묶습니다. 많은 순, 같으면 source순.",
          columns: 'source, logs',
          ordered: true,
          hints: ["없는 키를 꺼내면 NULL입니다: payload #>> '{utm,source}'", "COALESCE(…, '(none)')"],
          solution: `SELECT COALESCE(payload #>> '{utm,source}', '(none)') AS source,
       count(*) AS logs
FROM api_logs
GROUP BY 1
ORDER BY logs DESC, source;`,
          explain: '반정형 데이터에서는 "키가 없음"이 흔합니다. 꺼낸 결과가 NULL이 되는 성질을 이용해 COALESCE로 기본값을 줍니다. 키가 없는 것과 값이 null인 것을 구분해야 할 때는 ? 연산자를 씁니다.',
          wrong: [`SELECT payload #>> '{utm,source}' AS source, count(*) AS logs FROM api_logs WHERE payload ? 'utm' GROUP BY 1 ORDER BY logs DESC, source`],
        },
      ],
      paper: {
        task: `아래 문서가 doc 컬럼(jsonb)에 들어 있습니다.

~~~
{
  "user_id": 42,
  "device": {"os": "ios"},
  "items": [{"sku": "P-1", "qty": 2}, {"sku": "P-9", "qty": 1}]
}
~~~

각 식의 **결과 값**과 **결과 타입**(jsonb / text / integer)을 손으로 적으세요.

| 식 | 값 | 타입 |
|---|---|---|
| doc -> 'user_id' | | |
| doc ->> 'user_id' | | |
| doc -> 'device' ->> 'os' | | |
| doc #>> '{items,1,sku}' | | |
| doc ->> 'missing' | | |
| jsonb_array_length(doc -> 'items') | | |

그리고 "이 문서에서 두 번째 아이템의 qty를 정수로 꺼내는 식"을 두 가지 방법으로 쓰세요.`,
        verify: `WITH j(doc) AS (
  VALUES ('{"user_id": 42, "device": {"os": "ios"}, "items": [{"sku": "P-1", "qty": 2}, {"sku": "P-9", "qty": 1}]}'::jsonb)
)
SELECT doc -> 'user_id'  AS v1, pg_typeof(doc -> 'user_id')  AS t1,
       doc ->> 'user_id' AS v2, pg_typeof(doc ->> 'user_id') AS t2,
       doc -> 'device' ->> 'os' AS v3,
       doc #>> '{items,1,sku}'  AS v4,
       doc ->> 'missing'        AS v5,
       jsonb_array_length(doc -> 'items') AS v6,
       (doc #>> '{items,1,qty}')::int AS second_qty
FROM j;`,
      },
      speak: {
        q: 'When would you store data as JSONB in PostgreSQL, and how do you query it?',
        vocab: [['semi-structured', '반정형의'], ['nested', '중첩된'], ['extract', '꺼내다, 추출하다'], ['containment', '포함 관계'], ['unnest / expand', '펼치다'], ['promote to a column', '정식 컬럼으로 승격하다']],
        frames: ['I use JSONB when …', 'To get a value, I use … , which returns …', 'If a key is used often, I …'],
        model: 'I use JSONB when the structure of the data changes often or is different for each row, for example API payloads or event properties. To get a value, I use the arrow operators. A single arrow returns JSONB, so I use it to go deeper, and a double arrow returns text, so I use it for the final value. For filtering, the containment operator can use a GIN index. To work with an array inside the document, I expand it into rows with jsonb_array_elements. If a key is used often in filters or joins, I promote it to a real column, because JSONB values have no types or constraints.',
        ko: '데이터의 구조가 자주 바뀌거나 행마다 다를 때 JSONB를 씁니다. 예를 들어 API payload나 이벤트 속성입니다. 값을 꺼낼 때는 화살표 연산자를 씁니다. 화살표 하나는 JSONB를 돌려주므로 더 깊이 들어갈 때 쓰고, 화살표 둘은 text를 돌려주므로 마지막 값에 씁니다. 필터링에서는 포함 연산자가 GIN 인덱스를 쓸 수 있습니다. 문서 안의 배열을 다루려면 jsonb_array_elements로 행으로 펼칩니다. 어떤 키가 필터나 조인에 자주 쓰이면 정식 컬럼으로 승격합니다. JSONB 값에는 타입도 제약도 없기 때문입니다.',
      },
    },

    {
      id: 'e10-data-quality',
      title: '데이터 품질 테스트 — 0행이면 통과',
      en: 'Data quality tests in SQL',
      minutes: 40,
      read: `
### 테스트는 "위반한 행을 돌려주는 쿼리"다
데이터 테스트의 관례는 단순합니다: **쿼리가 0행을 돌려주면 통과, 한 행이라도 나오면 실패.** 나온 행이 곧 고쳐야 할 목록입니다. dbt 같은 도구가 이 방식을 씁니다.

### 제약과 테스트는 역할이 다르다
- **제약**(e01) — 나쁜 데이터가 **들어오는 것을 막는다.** 쓰는 순간에 검사.
- **테스트** — 이미 들어온 데이터에서 **문제를 찾는다.** 제약을 걸 수 없는 곳(전부 text인 원천, 시스템 사이의 정합성, PK/FK를 강제하지 않는 웨어하우스)에서 필요.

### 기본 다섯 가지
| 테스트 | 질문 | 뼈대 |
|---|---|---|
| unique | 키가 중복되는가 | [[GROUP BY key HAVING count(*) > 1]] |
| not null | 필수 값이 비었는가 | [[WHERE col IS NULL]] |
| accepted values | 허용 목록 밖의 값이 있는가 | [[WHERE col NOT IN (…)]] |
| relationships | 부모 없는 자식(고아)이 있는가 | [[WHERE NOT EXISTS (부모)]] |
| reconciliation | 두 곳의 합계가 맞는가 | 양쪽을 같은 grain으로 집계 후 비교 |

### 대사(reconciliation)
"주문 금액 합계 = 결제 금액 합계"처럼 **서로 다른 테이블이 같은 사실을 말하는지** 확인합니다. 방법이 중요합니다.
1. 양쪽을 **각각** 비교할 단위(주문)로 집계한다.
2. 그 다음에 조인한다. 먼저 조인하면 fan-out으로 금액이 부풀어 가짜 불일치가 나온다.
3. 한쪽에만 있는 것도 잡아야 하므로 LEFT/FULL JOIN과 [[IS DISTINCT FROM]]을 쓴다.

### 조용히 통과하는 테스트를 조심하라
- [[col NOT IN (…)]]은 col이 NULL이면 UNKNOWN → 위반으로 잡히지 않는다. NULL은 not null 테스트로 따로 잡는다.
- [[a <> b]]는 한쪽이 NULL이면 걸러지지 않는다 → [[IS DISTINCT FROM]].
- INNER JOIN 뒤에 검사하면, 조인에서 떨어진 행은 검사 대상에서 사라진다.
- 건수만 비교하면 금액이 틀려도 통과한다. **건수와 합계를 둘 다** 본다.

> 면접 단골: "파이프라인의 데이터 품질을 어떻게 보장합니까?" — 제약 + 위 다섯 가지 테스트 + 실패 시 배포 중단, 이 순서로 답합니다.
`,
      follow: {
        steps: [
          { say: 'unique 테스트: 원천 피드에서 order_ref가 중복되는가. 결과가 0행이 아니므로 이 테스트는 "실패"입니다.', sql: `SELECT order_ref, count(*) AS copies
FROM raw_orders_feed
WHERE order_ref IS NOT NULL
GROUP BY order_ref
HAVING count(*) > 1
ORDER BY order_ref;` },
          { say: 'not null + accepted values 테스트를 한 쿼리로. 어떤 행이 왜 걸렸는지 reason 컬럼으로 표시합니다.', sql: `SELECT raw_id, order_ref, country_text,
       CASE WHEN order_ref IS NULL THEN 'order_ref is null'
            ELSE 'country not accepted' END AS reason
FROM raw_orders_feed
WHERE order_ref IS NULL
   OR upper(trim(country_text)) NOT IN ('KR', 'US', 'CA', 'JP', 'DE')
ORDER BY raw_id;` },
          { say: 'relationships 테스트: 피드의 이메일이 우리 customers 테이블에 있는가. 실행 전에 예측: 몇 건이나 걸릴까요?', sql: `SELECT f.raw_id, f.customer_email
FROM raw_orders_feed f
WHERE f.customer_email IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM customers c
    WHERE c.email = lower(trim(f.customer_email))
  )
ORDER BY f.raw_id;`, note: '전부 걸립니다. 이 외부 피드의 이메일 체계는 우리 고객 테이블과 맞지 않습니다. 이메일로 조인하는 파이프라인을 만들기 전에 이것을 알게 해 주는 것이 테스트의 가치입니다.' },
          { say: '대사: 완료·환불 주문의 기대 금액(라인 합계 + 배송비)과 결제 합계가 일치하는가. 양쪽을 주문 단위로 먼저 집계한 뒤 조인합니다.', sql: `WITH order_side AS (
  SELECT o.order_id,
         round(sum(i.quantity * i.unit_price * (1 - i.discount_pct)), 2) + o.shipping_fee AS expected
  FROM orders o
  JOIN order_items i ON i.order_id = o.order_id
  WHERE o.status IN ('completed', 'refunded')
  GROUP BY o.order_id, o.shipping_fee
),
pay_side AS (
  SELECT order_id, sum(amount) AS paid
  FROM payments
  GROUP BY order_id
)
SELECT count(*) AS orders_checked,
       count(*) FILTER (WHERE p.order_id IS NULL) AS missing_payment,
       count(*) FILTER (WHERE p.paid <> o.expected) AS amount_mismatch
FROM order_side o
LEFT JOIN pay_side p ON p.order_id = o.order_id;` },
          { say: '일부러 데이터를 망가뜨린 뒤 같은 대사를 "위반 행 목록" 형태로 다시 돌립니다. 테스트가 정말 잡아내는지 확인하는 것도 테스트 작성의 일부입니다.', sql: `UPDATE payments SET amount = amount - 1 WHERE payment_id IN (10, 20, 30);

WITH order_side AS (
  SELECT o.order_id,
         round(sum(i.quantity * i.unit_price * (1 - i.discount_pct)), 2) + o.shipping_fee AS expected
  FROM orders o
  JOIN order_items i ON i.order_id = o.order_id
  WHERE o.status IN ('completed', 'refunded')
  GROUP BY o.order_id, o.shipping_fee
),
pay_side AS (
  SELECT order_id, sum(amount) AS paid FROM payments GROUP BY order_id
)
SELECT o.order_id, o.expected, p.paid, p.paid - o.expected AS diff
FROM order_side o
LEFT JOIN pay_side p ON p.order_id = o.order_id
WHERE p.paid IS DISTINCT FROM o.expected
ORDER BY o.order_id;` },
        ],
      },
      problems: [
        {
          id: 'e10-p1',
          prompt: '**unique 테스트.** raw_orders_feed의 order_ref를 trim + 대문자로 표준화한 뒤에도 **중복인** order_ref와 건수(copies)를 구하세요. NULL은 제외, order_ref순.',
          columns: 'order_ref, copies',
          ordered: true,
          hints: ['표준화한 식으로 GROUP BY 합니다: upper(trim(order_ref))', 'HAVING count(*) > 1'],
          solution: `SELECT upper(trim(order_ref)) AS order_ref, count(*) AS copies
FROM raw_orders_feed
WHERE order_ref IS NOT NULL
GROUP BY upper(trim(order_ref))
HAVING count(*) > 1
ORDER BY order_ref;`,
          explain: '유일성은 표준화한 키로 검사해야 합니다. 원문 그대로 검사하면 대소문자나 공백만 다른 중복을 놓칩니다.',
        },
        {
          id: 'e10-p2',
          prompt: '**relationships 테스트.** 스테이징 테이블 **stg_order_items**에는 FK가 없습니다. **products에 없는 product_id**를 가진 행(고아)을 찾으세요. order_id, line_no순.',
          columns: 'order_id, line_no, product_id',
          ordered: true,
          setup: `CREATE TABLE stg_order_items AS SELECT * FROM order_items WHERE order_id <= 300;
UPDATE stg_order_items SET product_id = product_id + 100 WHERE order_id IN (50, 120, 121);`,
          hints: ['자식 행 기준으로 "부모가 없는 것"을 찾습니다 — anti-join.', 'WHERE NOT EXISTS (SELECT 1 FROM products p WHERE p.product_id = s.product_id)'],
          solution: `SELECT s.order_id, s.line_no, s.product_id
FROM stg_order_items s
WHERE NOT EXISTS (
  SELECT 1 FROM products p WHERE p.product_id = s.product_id
)
ORDER BY s.order_id, s.line_no;`,
          explain: 'FK가 하는 일을 쿼리로 대신한 것입니다. 이 고아 행들을 INNER JOIN으로 products에 붙이면 조용히 사라져 매출이 줄어듭니다 — 테스트가 없으면 아무도 모릅니다.',
          wrong: [`SELECT s.order_id, s.line_no, s.product_id FROM stg_order_items s JOIN products p ON p.product_id = s.product_id ORDER BY s.order_id, s.line_no`],
        },
        {
          id: 'e10-p3',
          prompt: `**대사 테스트.** 완료·환불 주문(status IN ('completed', 'refunded'))에 대해, 기대 금액(expected = 라인 매출 합계 + shipping_fee)과 결제 합계(paid)가 **다르거나 결제가 아예 없는** 주문을 찾으세요. 결제가 없으면 paid는 NULL입니다. order_id순.`,
          columns: 'order_id, expected, paid',
          ordered: true,
          setup: `UPDATE payments SET amount = amount - 10 WHERE payment_id IN (100, 2000, 5000);
DELETE FROM payments WHERE order_id = (SELECT order_id FROM payments WHERE payment_id = 3000);`,
          hints: ['order_items와 payments를 직접 조인하면 안 됩니다(둘 다 주문당 여러 행). 각각 order_id로 먼저 집계하세요.', '주문 쪽을 왼쪽에 두고 LEFT JOIN 해야 결제가 없는 주문이 남습니다.', 'WHERE p.paid IS DISTINCT FROM o.expected — <> 는 paid가 NULL인 행을 놓칩니다.'],
          solution: `WITH order_side AS (
  SELECT o.order_id,
         round(sum(i.quantity * i.unit_price * (1 - i.discount_pct)), 2) + o.shipping_fee AS expected
  FROM orders o
  JOIN order_items i ON i.order_id = o.order_id
  WHERE o.status IN ('completed', 'refunded')
  GROUP BY o.order_id, o.shipping_fee
),
pay_side AS (
  SELECT order_id, sum(amount) AS paid
  FROM payments
  GROUP BY order_id
)
SELECT o.order_id, o.expected, p.paid
FROM order_side o
LEFT JOIN pay_side p ON p.order_id = o.order_id
WHERE p.paid IS DISTINCT FROM o.expected
ORDER BY o.order_id;`,
          explain: '대사의 세 원칙이 모두 들어 있습니다: 양쪽을 같은 grain으로 먼저 집계, LEFT JOIN으로 한쪽에만 있는 것 유지, IS DISTINCT FROM으로 NULL까지 비교.',
          wrong: [`WITH order_side AS (
  SELECT o.order_id, round(sum(i.quantity * i.unit_price * (1 - i.discount_pct)), 2) + o.shipping_fee AS expected
  FROM orders o JOIN order_items i ON i.order_id = o.order_id
  WHERE o.status IN ('completed', 'refunded') GROUP BY o.order_id, o.shipping_fee
), pay_side AS (SELECT order_id, sum(amount) AS paid FROM payments GROUP BY order_id)
SELECT o.order_id, o.expected, p.paid FROM order_side o LEFT JOIN pay_side p ON p.order_id = o.order_id WHERE p.paid <> o.expected ORDER BY o.order_id`],
        },
      ],
      paper: {
        task: `1. 종이를 덮고 다섯 가지 테스트의 SQL 뼈대를 한두 줄씩 외워서 쓰세요: unique, not null, accepted values, relationships, reconciliation.

2. 각 테스트 옆에 "0행이 나오면 무엇이 보장되는가"를 한 문장으로 적으세요.

3. 아래 상황은 **제약**으로 막을 일인지, **테스트**로 찾을 일인지 고르고 이유를 적으세요.
   - 주문의 status가 정해진 네 값 중 하나여야 한다
   - 원천 CSV의 금액 컬럼에 'N/A'가 섞여 들어온다
   - 웨어하우스의 일별 매출 합계가 운영 DB의 합계와 같아야 한다
   - 어제 적재된 행 수가 평소의 절반 이하다

4. "조용히 통과하는 테스트"의 예를 두 가지 적으세요 (NULL과 관련된 것 하나, 조인과 관련된 것 하나).`,
        verify: `SELECT 'unique: order_id' AS test,
       (SELECT count(*) FROM (SELECT order_id FROM orders GROUP BY order_id HAVING count(*) > 1) s) AS failing_rows
UNION ALL
SELECT 'not null: customers.email',
       (SELECT count(*) FROM customers WHERE email IS NULL)
UNION ALL
SELECT 'accepted values: orders.status',
       (SELECT count(*) FROM orders WHERE status NOT IN ('completed', 'cancelled', 'refunded', 'pending'))
UNION ALL
SELECT 'relationships: order_items -> orders',
       (SELECT count(*) FROM order_items i WHERE NOT EXISTS (SELECT 1 FROM orders o WHERE o.order_id = i.order_id));`,
      },
      speak: {
        q: 'How do you test data quality in a pipeline using SQL?',
        vocab: [['data test', '데이터 테스트'], ['violation', '위반'], ['orphan row', '고아 행 (부모 없는 자식)'], ['reconcile / reconciliation', '대사하다 / 대사 (양쪽 합계 맞추기)'], ['pass / fail', '통과 / 실패'], ['catch', '잡아내다']],
        frames: ['I write each test as a query that returns …', 'The basic tests are …', 'If a test fails, …'],
        model: 'I write each test as a query that returns the rows that break a rule. If the query returns zero rows, the test passes. The basic tests are uniqueness of the key, not-null checks, accepted values, and referential integrity, which means there are no orphan rows. I also reconcile totals between tables, for example order amounts against payment amounts. For that, I aggregate both sides to the same level first, and then I join them. If a test fails, the pipeline stops before bad data reaches the reports.',
        ko: '각 테스트를 규칙을 어긴 행을 돌려주는 쿼리로 작성합니다. 쿼리가 0행을 돌려주면 테스트는 통과입니다. 기본 테스트는 키의 유일성, NOT NULL 검사, 허용 값, 그리고 참조 무결성, 즉 고아 행이 없는지입니다. 또한 테이블 사이의 합계를 대사합니다. 예를 들어 주문 금액과 결제 금액입니다. 이를 위해 양쪽을 먼저 같은 수준으로 집계한 다음 조인합니다. 테스트가 실패하면 나쁜 데이터가 보고서에 도달하기 전에 파이프라인이 멈춥니다.',
      },
    },

    {
      id: 'e11-partition-matview',
      title: '파티셔닝, 머티리얼라이즈드 뷰, 안전한 교체',
      en: 'Partitioning, materialized views and transactional swaps',
      minutes: 45,
      cmu: 'L23 Distributed Database Systems I',
      read: `
### 파티셔닝: 큰 테이블을 키로 쪼갠다
논리적으로는 테이블 하나, 물리적으로는 여러 조각(파티션)입니다. 가장 흔한 것은 **날짜 범위(RANGE)** 파티션입니다.

~~~sql
CREATE TABLE events_p (…) PARTITION BY RANGE (event_time);
CREATE TABLE events_p_2025_q1 PARTITION OF events_p
  FOR VALUES FROM ('2025-01-01') TO ('2025-04-01');   -- 반열림 구간 [from, to)
~~~

얻는 것:
- **Partition pruning** — WHERE에 파티션 키 조건이 있으면 플래너가 해당 없는 파티션을 아예 읽지 않는다.
- **싼 삭제** — 오래된 데이터를 DELETE(행마다 작업) 대신 [[DROP TABLE 파티션]] / [[DETACH PARTITION]]으로 즉시 제거.
- 파티션별로 작은 인덱스, 파티션 단위 적재·교체.

치르는 것:
- PK와 UNIQUE에는 **파티션 키가 포함**되어야 한다.
- 맞는 파티션이 없는 행은 INSERT가 실패한다(미리 만들어 두거나 DEFAULT 파티션).
- 파티션 키 조건이 없는 쿼리는 **모든 파티션**을 읽는다 — 오히려 느려질 수 있다.

### Pruning을 죽이는 실수
파티션 키를 **함수로 감싸면** 플래너가 범위를 알 수 없습니다.

~~~sql
WHERE date_trunc('month', event_time) = '2025-08-01'      -- 전 파티션 스캔
WHERE event_time >= '2025-08-01' AND event_time < '2025-09-01'   -- 한 파티션만
~~~
인덱스에서도 똑같이 적용되는 원칙입니다: **컬럼은 그대로 두고 상수 쪽을 바꿔라.**

### 뷰와 머티리얼라이즈드 뷰
| | VIEW | MATERIALIZED VIEW |
|---|---|---|
| 저장하는 것 | 쿼리 정의 | 쿼리 **결과** |
| 조회 시 | 매번 다시 계산 | 저장된 결과를 읽음 (빠름) |
| 신선도 | 항상 최신 | [[REFRESH]] 전까지 **과거 상태** |

[[REFRESH MATERIALIZED VIEW CONCURRENTLY]]는 조회를 막지 않고 갱신하지만 유일 인덱스가 필요합니다.

### 트랜잭션 DDL로 안전하게 교체하기
PostgreSQL은 CREATE / ALTER / DROP도 트랜잭션 안에서 실행됩니다. 그래서 "새 테이블을 옆에 만들고 → 이름을 맞바꾸는" 작업을 **한 트랜잭션**으로 묶을 수 있습니다. 조회하는 쪽은 옛 테이블 아니면 새 테이블만 보고, 비어 있거나 반쯤 찬 테이블은 절대 보지 못합니다. 중간에 실패하면 전부 롤백됩니다.

> 면접 단골: "파티셔닝하면 항상 빨라지나요?" — 아니오. 쿼리가 파티션 키로 걸러질 때만입니다. 그리고 수명 관리(오래된 데이터 삭제)가 더 큰 이유인 경우가 많습니다.
`,
      follow: {
        steps: [
          { say: '분기별 RANGE 파티션 테이블을 만들고 events를 적재합니다. 행은 자동으로 맞는 파티션에 들어갑니다(tableoid로 확인).', sql: `CREATE TABLE events_p (
  event_id bigint NOT NULL, user_id int NOT NULL,
  event_time timestamp NOT NULL, event_type text NOT NULL
) PARTITION BY RANGE (event_time);

CREATE TABLE events_p_2025_q1 PARTITION OF events_p FOR VALUES FROM ('2025-01-01') TO ('2025-04-01');
CREATE TABLE events_p_2025_q2 PARTITION OF events_p FOR VALUES FROM ('2025-04-01') TO ('2025-07-01');
CREATE TABLE events_p_2025_q3 PARTITION OF events_p FOR VALUES FROM ('2025-07-01') TO ('2025-10-01');
CREATE TABLE events_p_2025_q4 PARTITION OF events_p FOR VALUES FROM ('2025-10-01') TO ('2026-01-01');

INSERT INTO events_p SELECT event_id, user_id, event_time, event_type FROM events;

SELECT tableoid::regclass AS partition, count(*) AS row_count
FROM events_p GROUP BY 1 ORDER BY 1;` },
          { say: 'Pruning 확인. 실행 전에 예측: 8월 한 달을 조회하면 실행 계획에 파티션이 몇 개 나올까요?', sql: `EXPLAIN (COSTS OFF)
SELECT count(*) FROM events_p
WHERE event_time >= '2025-08-01' AND event_time < '2025-09-01';` },
          { say: '같은 질문을 파티션 키를 함수로 감싸서 물어봅니다. 계획이 어떻게 달라지나요?', sql: `EXPLAIN (COSTS OFF)
SELECT count(*) FROM events_p
WHERE date_trunc('month', event_time) = '2025-08-01';`, note: '네 파티션이 모두 나옵니다. 결과는 같지만 읽는 양이 네 배입니다. 실제 운영에서는 파티션이 수백 개이므로 차이가 훨씬 큽니다.' },
          { say: '맞는 파티션이 없는 행을 넣으면?', sql: `INSERT INTO events_p VALUES (999999999, 1, '2026-03-01 00:00', 'view');`, expectError: true, note: '"no partition of relation found for row". 다음 기간의 파티션을 미리 만들어 두는 것이 운영 작업의 일부인 이유입니다.' },
          { say: '머티리얼라이즈드 뷰는 결과를 저장합니다. 원본에서 12월을 지운 뒤 조회하면 무엇이 보일까요? 그리고 REFRESH 후에는?', sql: `CREATE MATERIALIZED VIEW mv_daily_events AS
SELECT event_time::date AS day, count(*) AS events
FROM events_p
GROUP BY 1;

DELETE FROM events_p WHERE event_time >= '2025-12-01';

SELECT max(day) AS last_day_before_refresh FROM mv_daily_events;

REFRESH MATERIALIZED VIEW mv_daily_events;

SELECT max(day) AS last_day_after_refresh FROM mv_daily_events;`, note: 'REFRESH 전에는 지워진 12월이 그대로 보입니다. 머티리얼라이즈드 뷰를 쓸 때는 "이 숫자는 언제 기준인가"를 항상 함께 관리해야 합니다.' },
        ],
      },
      problems: [
        {
          id: 'e11-p1',
          prompt: `연도별 RANGE 파티션 테이블 **orders_p**를 만들고 orders의 데이터를 적재하세요.

- 컬럼: order_id, customer_id, order_ts, status (orders와 같은 타입)
- 파티션 키: order_ts
- 파티션 이름: **orders_p_2023**, **orders_p_2024**, **orders_p_2025**`,
          check: `SELECT tableoid::regclass::text AS partition,
       count(*) AS row_count,
       min(order_ts)::date AS first_day,
       max(order_ts)::date AS last_day
FROM orders_p
GROUP BY 1
ORDER BY 1;`,
          ordered: true,
          hints: ['CREATE TABLE orders_p (…) PARTITION BY RANGE (order_ts);', "CREATE TABLE orders_p_2023 PARTITION OF orders_p FOR VALUES FROM ('2023-01-01') TO ('2024-01-01');", '상한(TO)은 포함되지 않습니다. 12월 31일이 아니라 다음 해 1월 1일을 씁니다.'],
          solution: `CREATE TABLE orders_p (
  order_id int NOT NULL, customer_id int NOT NULL,
  order_ts timestamp NOT NULL, status text NOT NULL
) PARTITION BY RANGE (order_ts);

CREATE TABLE orders_p_2023 PARTITION OF orders_p FOR VALUES FROM ('2023-01-01') TO ('2024-01-01');
CREATE TABLE orders_p_2024 PARTITION OF orders_p FOR VALUES FROM ('2024-01-01') TO ('2025-01-01');
CREATE TABLE orders_p_2025 PARTITION OF orders_p FOR VALUES FROM ('2025-01-01') TO ('2026-01-01');

INSERT INTO orders_p
SELECT order_id, customer_id, order_ts, status FROM orders;`,
          explain: '범위가 반열림 [FROM, TO)이므로 이웃한 파티션의 경계 값을 똑같이 쓰면 틈도 겹침도 없습니다. TO를 12월 31일로 쓰면 12월 31일 하루의 주문이 갈 곳이 없어 INSERT가 실패합니다.',
          wrong: [`CREATE TABLE orders_p AS SELECT order_id, customer_id, order_ts, status FROM orders`],
        },
        {
          id: 'e11-p2',
          prompt: `분기별로 파티션된 **events_p**가 준비되어 있습니다. 아래 쿼리는 결과는 맞지만 **네 파티션을 모두 스캔**합니다.

~~~sql
SELECT event_type, count(*) AS events
FROM events_p
WHERE to_char(event_time, 'YYYY-MM') = '2025-08'
GROUP BY event_type;
~~~

같은 결과를 내면서 **한 파티션만 읽도록** 고쳐서 뷰 **v_aug_events**로 만드세요. 확인 쿼리는 뷰의 결과와, 실행 계획에 다른 분기 파티션이 나타나는지(scans_other_partitions)를 함께 봅니다.`,
          setup: EVENTS_P_SETUP + `
CREATE FUNCTION explain_text(q text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  line text;
  plan_text text := '';
BEGIN
  FOR line IN EXECUTE 'EXPLAIN (COSTS OFF) ' || q LOOP
    plan_text := plan_text || line || chr(10);
  END LOOP;
  RETURN plan_text;
END $$;`,
          check: `SELECT (SELECT string_agg(event_type || '=' || events, ', ' ORDER BY event_type) FROM v_aug_events) AS result,
       explain_text('SELECT * FROM v_aug_events') ~ 'events_p_2025_q[124]' AS scans_other_partitions;`,
          hints: ['CREATE VIEW v_aug_events AS SELECT event_type, count(*) AS events FROM events_p WHERE … GROUP BY event_type;', '파티션 키(event_time)를 함수로 감싸지 말고, 컬럼은 그대로 둔 채 범위 조건으로 씁니다.', "event_time >= '2025-08-01' AND event_time < '2025-09-01'"],
          solution: `CREATE VIEW v_aug_events AS
SELECT event_type, count(*) AS events
FROM events_p
WHERE event_time >= '2025-08-01' AND event_time < '2025-09-01'
GROUP BY event_type;`,
          explain: '플래너는 "event_time이 이 범위 안"이라는 조건만 파티션 경계와 비교할 수 있습니다. to_char(event_time)의 결과가 어느 파티션에 해당하는지는 알 방법이 없습니다. 인덱스가 안 타는 이유와 정확히 같은 원리입니다.',
          wrong: [`CREATE VIEW v_aug_events AS SELECT event_type, count(*) AS events FROM events_p WHERE to_char(event_time, 'YYYY-MM') = '2025-08' GROUP BY event_type`],
        },
        {
          id: 'e11-p3',
          prompt: `요약 테이블 **daily_orders**(day, orders)는 2025년 6월까지만 반영된 낡은 상태입니다. 서비스가 조회 중이라 테이블을 비울 수 없습니다. **옆에 새로 만들어 이름을 맞바꾸는** 방식으로 교체하세요.

1. **daily_orders_new**를 완료 주문 전체 기간으로 새로 만든다 (day = 주문 날짜, orders = 완료 주문 수)
2. 기존 daily_orders의 이름을 **daily_orders_old**로 바꾼다
3. daily_orders_new의 이름을 **daily_orders**로 바꾼다

(채점 환경이 세 문장을 한 트랜잭션으로 실행합니다.)`,
          setup: `CREATE TABLE daily_orders AS
SELECT order_ts::date AS day, count(*) AS orders
FROM orders
WHERE status = 'completed' AND order_ts < '2025-07-01'
GROUP BY 1;`,
          check: `SELECT (SELECT count(*) FROM daily_orders) AS days,
       (SELECT sum(orders) FROM daily_orders) AS total_orders,
       (SELECT max(day) FROM daily_orders) AS last_day,
       (SELECT max(day) FROM daily_orders_old) AS old_last_day,
       to_regclass('daily_orders_new') IS NULL AS temp_name_gone;`,
          hints: ["CREATE TABLE daily_orders_new AS SELECT order_ts::date AS day, count(*) AS orders FROM orders WHERE status = 'completed' GROUP BY 1;", 'ALTER TABLE daily_orders RENAME TO daily_orders_old;', 'ALTER TABLE daily_orders_new RENAME TO daily_orders;'],
          solution: `CREATE TABLE daily_orders_new AS
SELECT order_ts::date AS day, count(*) AS orders
FROM orders
WHERE status = 'completed'
GROUP BY 1;

ALTER TABLE daily_orders RENAME TO daily_orders_old;
ALTER TABLE daily_orders_new RENAME TO daily_orders;`,
          explain: '오래 걸리는 작업(새 테이블 만들기)은 아무도 보지 않는 이름으로 하고, 순간적인 작업(이름 바꾸기)만 실제 이름에 합니다. 한 트랜잭션이므로 다른 세션은 교체 전 아니면 교체 후만 봅니다. 문제가 생기면 _old를 되돌려 즉시 복구할 수 있습니다.',
          wrong: [`DELETE FROM daily_orders;
INSERT INTO daily_orders SELECT order_ts::date, count(*) FROM orders WHERE status = 'completed' GROUP BY 1`],
        },
      ],
      paper: {
        task: `1. 분기별 파티션 네 개(q1~q4)를 상자로 그리고, 아래 각 조건이 **읽는 파티션**에 색칠하세요.

| WHERE 조건 | 읽는 파티션 |
|---|---|
| event_time >= '2025-05-10' AND event_time < '2025-05-11' | |
| event_time >= '2025-06-15' AND event_time < '2025-07-15' | |
| extract(month FROM event_time) = 5 | |
| user_id = 42 | |
| event_time < '2025-04-01' | |

2. VIEW와 MATERIALIZED VIEW를 세 기준(저장하는 것 / 조회 속도 / 신선도)으로 비교하는 표를 외워서 그리세요.

3. "새로 만들고 이름 바꾸기" 세 문장을 BEGIN … COMMIT 안에 쓰고, DELETE 후 INSERT 방식보다 나은 점 두 가지를 적으세요.`,
      },
      speak: {
        q: 'What is table partitioning, and does it always make queries faster?',
        vocab: [['partition', '파티션 / 분할하다'], ['partition key', '파티션 키'], ['partition pruning', '파티션 가지치기 (불필요한 파티션 건너뛰기)'], ['skip', '건너뛰다'], ['retention', '보존 기간 관리'], ['wrap in a function', '함수로 감싸다']],
        frames: ['Partitioning splits … into … based on …', 'It helps when … , but not when …', 'Another benefit is …'],
        model: 'Partitioning splits one large table into smaller physical pieces based on a key, usually a date. It does not always make queries faster. It helps when the query filters on the partition key, because the planner can skip the other partitions. This is called partition pruning. If the query has no filter on the key, or if I wrap the key in a function, the database has to scan every partition. Another benefit is retention. I can drop an old partition instantly instead of deleting millions of rows.',
        ko: '파티셔닝은 큰 테이블 하나를 키, 보통은 날짜를 기준으로 더 작은 물리적 조각으로 나누는 것입니다. 항상 쿼리를 빠르게 하지는 않습니다. 쿼리가 파티션 키로 필터링할 때 도움이 됩니다. 플래너가 나머지 파티션을 건너뛸 수 있기 때문입니다. 이것을 partition pruning이라고 합니다. 쿼리에 키에 대한 필터가 없거나 키를 함수로 감싸면 데이터베이스는 모든 파티션을 스캔해야 합니다. 또 다른 장점은 보존 기간 관리입니다. 수백만 행을 삭제하는 대신 오래된 파티션을 즉시 drop 할 수 있습니다.',
      },
    },
  ],
};
