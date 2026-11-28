// 트랙 0 — 기초 체력. 본문 표기: **굵게**, [[인라인 코드]], ~~~sql 코드 블록 ~~~, | 표 |, > 주의
// 제약조건을 시험하는 문제에서 쓰는 도우미: 문장을 실행해 보고 성공이면 'ok', 실패면 오류의 종류를 돌려줍니다.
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

export default {
  id: 't0',
  title: '기초 체력',
  en: 'Foundations',
  blurb: '테이블과 키, SELECT의 실행 순서, NULL, 집계, 조인. 이후 모든 트랙이 이 위에 올라갑니다.',
  goal: '졸업 기준: 조인 2개 + GROUP BY + HAVING이 들어간 쿼리를 문서 없이 5분 안에 쓰고, WHERE와 HAVING·INNER와 LEFT의 차이를 영어로 30초씩 설명할 수 있다.',
  lessons: [
    {
      id: 'f00-tables-keys',
      title: '테이블 · 키 · 관계 — 스키마 읽는 법',
      en: 'Tables, keys and relationships: how to read a schema',
      minutes: 30,
      cmu: 'L01 Relational Model',
      read: `
### 테이블은 "한 종류의 것"을 모아 둔 표다
테이블 하나는 한 종류의 것(고객, 주문, 상품)을 담습니다. **행(row)** 하나가 그것 하나이고, **열(column)** 은 그것의 속성 하나입니다.

새 테이블을 만나면 가장 먼저 이것을 묻습니다: **"한 행이 무엇인가?"** 이 질문의 답을 grain이라고 부릅니다.

| 테이블 | 한 행의 뜻 |
|---|---|
| customers | 고객 한 명 |
| orders | 주문 한 건 |
| order_items | 주문 안의 상품 한 줄 |
| products | 상품 하나 |

### 기본 키(PK) — 행의 주민등록번호
**기본 키(primary key)** 는 행 하나를 정확히 집어내는 컬럼입니다. 두 가지 규칙이 있습니다: **중복될 수 없고, NULL일 수 없다.**

- [[customers.customer_id]], [[orders.order_id]] 가 PK입니다.
- [[order_items]]는 [[(order_id, line_no)]] 두 컬럼을 합쳐야 행 하나가 정해집니다. 이런 것을 복합 키(composite key)라고 합니다.

### 외래 키(FK) — 다른 테이블을 가리키는 화살표
**외래 키(foreign key)** 는 다른 테이블의 PK 값을 담고 있는 컬럼입니다. [[orders.customer_id]]의 값 42는 "이 주문은 customers의 42번 고객 것"이라는 뜻입니다.

FK는 **실제로 있는 행만** 가리킬 수 있습니다. 없는 고객의 주문은 데이터베이스가 거절합니다. 이것을 참조 무결성(referential integrity)이라고 합니다.

### 관계의 세 가지 모양
| 관계 | 예 | 스키마에서 보이는 모습 |
|---|---|---|
| 1:N (일대다) | 고객 1명 — 주문 여러 건 | "N" 쪽 테이블(orders)에 FK가 있다 |
| N:M (다대다) | 주문 — 상품 | 가운데에 연결 테이블(order_items)이 있고 FK가 두 개다 |
| 자기 참조 | 직원 — 매니저 | FK가 같은 테이블의 PK를 가리킨다 |

> 기억할 것: **FK는 항상 "N" 쪽에 있다.** 그리고 "1" 쪽을 "N" 쪽과 조인하면 행이 늘어난다. 조인 실수의 대부분이 여기서 나옵니다.

### 스키마를 읽는 4단계
1. 테이블마다 "한 행이 무엇인가"를 말한다.
2. PK를 찾는다.
3. FK 화살표를 따라 그린다.
4. 화살표마다 1과 N을 적는다.

이 실습 데이터베이스(Hanbit Mart) 전체 그림은 [스키마 지도](#/schema)에 있습니다. 문제를 풀다가 길을 잃으면 언제든 거기로 돌아가세요.
`,
      follow: {
        steps: [
          { say: '먼저 재료를 봅니다. customers의 한 행은 고객 한 명이고, customer_id가 이 테이블의 PK입니다.', sql: `SELECT * FROM customers LIMIT 3;` },
          { say: 'orders의 한 행은 주문 한 건입니다. customer_id 컬럼을 보세요. 이 숫자가 customers의 어느 행을 가리키는 FK입니다.', sql: `SELECT * FROM orders LIMIT 3;` },
          { say: '스키마 자체도 SQL로 읽을 수 있습니다. information_schema는 "테이블에 대한 테이블"입니다.', sql: `SELECT column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_name = 'orders'
ORDER BY ordinal_position;` },
          { say: 'FK 화살표를 따라가 봅니다. 주문 3번이 누구의 주문인지, 두 테이블에서 customer_id가 같은 행을 찾아 붙입니다. JOIN은 뒤의 레슨에서 자세히 배우니, 지금은 "화살표를 따라간다"는 느낌만 잡으세요.', sql: `SELECT o.order_id, o.customer_id, c.name
FROM orders o
JOIN customers c ON c.customer_id = o.customer_id
WHERE o.order_id = 3;` },
          { say: '주문 3번에는 상품이 몇 줄 들어 있을까요? 실행 전에 예상해 보세요. 주문 1건에 여러 줄이 매달려 있는 것, 이것이 1:N 입니다.', sql: `SELECT * FROM order_items WHERE order_id = 3 ORDER BY line_no;` },
          { say: '이제 직접 만듭니다. 작은 도서관입니다. 먼저 회원 테이블: member_id가 PK이고, 이름은 비워 둘 수 없습니다.', sql: `CREATE TABLE members (
  member_id int PRIMARY KEY,
  name text NOT NULL
);` },
          { say: '책 테이블도 같은 모양입니다.', sql: `CREATE TABLE books (
  book_id int PRIMARY KEY,
  title text NOT NULL
);` },
          { say: '대출 기록입니다. 한 행은 "회원 한 명이 책 한 권을 빌린 일"입니다. FK가 두 개 있습니다. 회원과 책은 다대다(N:M) 관계이고, loans가 그 사이의 연결 테이블입니다.', sql: `CREATE TABLE loans (
  loan_id int PRIMARY KEY,
  member_id int NOT NULL REFERENCES members(member_id),
  book_id int NOT NULL REFERENCES books(book_id),
  loaned_on date NOT NULL
);` },
          { say: '부모 쪽 행을 먼저 넣습니다. 가리킬 대상이 있어야 FK를 넣을 수 있기 때문입니다.', sql: `INSERT INTO members VALUES (1, '하늘'), (2, '도윤');
INSERT INTO books VALUES (10, 'SQL 첫걸음'), (20, '데이터 모델링');` },
          { say: '대출 세 건을 넣습니다. 하늘은 두 권을, 도윤은 한 권을 빌렸습니다.', sql: `INSERT INTO loans VALUES
  (100, 1, 10, '2025-03-02'),
  (101, 1, 20, '2025-03-05'),
  (102, 2, 10, '2025-03-07');` },
          { say: '일부러 틀려 봅니다. 이미 있는 member_id 1을 한 번 더 넣으면 어떻게 될까요?', sql: `INSERT INTO members VALUES (1, '중복');`, expectError: true, note: 'duplicate key value violates unique constraint — PK가 같은 행은 둘이 될 수 없습니다. 오류 메시지를 영어 그대로 소리 내어 읽어 보세요.' },
          { say: '이번에는 없는 회원 99번이 책을 빌렸다고 적어 봅니다.', sql: `INSERT INTO loans VALUES (103, 99, 10, '2025-03-09');`, expectError: true, note: 'violates foreign key constraint — FK는 실제로 있는 부모만 가리킬 수 있습니다. 잘못된 데이터를 데이터베이스가 대신 막아 준 것입니다.' },
          { say: '연결 테이블에서 출발해 양쪽 화살표를 따라가면 "누가 무엇을 빌렸나"가 됩니다.', sql: `SELECT m.name, b.title, l.loaned_on
FROM loans l
JOIN members m ON m.member_id = l.member_id
JOIN books b ON b.book_id = l.book_id
ORDER BY l.loaned_on;`, note: '여기서 만든 세 테이블은 다음 단계에서 문제를 채점할 때 자동으로 지워집니다.' },
        ],
      },
      problems: [
        {
          id: 'f00-p1',
          prompt: '스키마를 SQL로 읽습니다. **products** 테이블의 컬럼 이름, 타입, NULL 허용 여부를 **정의된 순서대로** 구하세요.',
          columns: 'column_name, data_type, is_nullable',
          ordered: true,
          hints: ['information_schema.columns 에는 모든 테이블의 컬럼이 한 행씩 들어 있습니다.', "WHERE table_name = 'products'", 'ORDER BY ordinal_position — 컬럼이 정의된 순서입니다.'],
          solution: `SELECT column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_name = 'products'
ORDER BY ordinal_position;`,
          explain: '처음 보는 데이터베이스에서 가장 먼저 하는 일입니다. 화면의 "스키마" 버튼이 보여 주는 것도 결국 이 쿼리의 결과입니다.',
        },
        {
          id: 'f00-p2',
          prompt: 'PK는 중복이 없어야 합니다. **customers**에서 전체 행 수(total_rows)와 서로 다른 customer_id의 수(distinct_ids)를 **한 행**으로 구해, 두 숫자가 같은지 확인하세요.',
          columns: 'total_rows, distinct_ids',
          hints: ['count(*) 는 행 수를 셉니다.', 'count(DISTINCT customer_id) 는 서로 다른 값의 수를 셉니다.'],
          solution: `SELECT count(*) AS total_rows,
       count(DISTINCT customer_id) AS distinct_ids
FROM customers;`,
          explain: '두 숫자가 같다는 것은 customer_id가 행마다 다르다는 뜻입니다. PK가 선언되지 않은 테이블을 받았을 때 "이 컬럼이 정말 키인가"를 검사하는 쿼리이기도 합니다.',
        },
        {
          id: 'f00-p3',
          prompt: '1:N 관계를 눈으로 확인합니다. **주문 3번**(order_id = 3)에 들어 있는 상품 줄의 line_no, product_id, quantity 를 line_no 오름차순으로 구하세요.',
          columns: 'line_no, product_id, quantity',
          ordered: true,
          hints: ['주문의 상품 줄은 order_items 테이블에 있습니다.', 'WHERE order_id = 3'],
          solution: `SELECT line_no, product_id, quantity
FROM order_items
WHERE order_id = 3
ORDER BY line_no;`,
          explain: '주문 1건(orders의 한 행)에 order_items 행이 여러 개 매달려 있습니다. order_items의 PK가 (order_id, line_no) 두 컬럼인 이유입니다: order_id만으로는 행 하나를 집어낼 수 없습니다.',
        },
        {
          id: 'f00-p4',
          prompt: `상품 후기 테이블 **reviews**를 만드세요.

| 컬럼 | 타입 | 규칙 |
|---|---|---|
| review_id | int | 기본 키 |
| product_id | int | 비워 둘 수 없고, products의 product_id를 가리킨다 |
| rating | int | 1부터 5까지만 허용 |
| body | text | 규칙 없음 |`,
          setup: TRY_SQL,
          check: `SELECT label, try_sql(stmt) AS result
FROM (VALUES
  (1, 'valid review',         'INSERT INTO reviews VALUES (1, 1, 5, ''good'')'),
  (2, 'same review_id again', 'INSERT INTO reviews VALUES (1, 2, 4, ''again'')'),
  (3, 'product 9999',         'INSERT INTO reviews VALUES (2, 9999, 3, ''ghost'')'),
  (4, 'rating 6',             'INSERT INTO reviews VALUES (3, 1, 6, ''too high'')'),
  (5, 'product_id is NULL',   'INSERT INTO reviews VALUES (4, NULL, 3, ''nothing'')')
) AS t(n, label, stmt)
ORDER BY n;`,
          ordered: true,
          hints: ['컬럼 정의 뒤에 규칙을 붙입니다: PRIMARY KEY, NOT NULL, REFERENCES 부모(컬럼), CHECK (조건)', 'product_id int NOT NULL REFERENCES products(product_id)', 'rating int CHECK (rating BETWEEN 1 AND 5)'],
          solution: `CREATE TABLE reviews (
  review_id int PRIMARY KEY,
  product_id int NOT NULL REFERENCES products(product_id),
  rating int CHECK (rating BETWEEN 1 AND 5),
  body text
);`,
          explain: 'PK · FK · NOT NULL · CHECK 는 "이 테이블에 들어올 수 있는 데이터"를 스키마에 적어 두는 방법입니다. 애플리케이션이 실수해도 데이터베이스가 막아 줍니다. 채점은 올바른 행 하나와 규칙을 어기는 행 네 개를 넣어 보는 방식으로 합니다.',
          wrong: [`CREATE TABLE reviews (review_id int PRIMARY KEY, product_id int, rating int, body text)`],
        },
      ],
      paper: {
        task: `1. 종이에 상자 네 개를 그리세요: customers, orders, order_items, products.
2. 상자마다 PK 컬럼을 적고 밑줄을 긋습니다.
3. FK 화살표를 그립니다. FK가 있는 쪽에서 가리키는 쪽으로 향합니다.
4. 화살표마다 양 끝에 1과 N을 적습니다.
5. 각 상자 아래에 "한 행 = ○○ 하나"를 한국어와 영어로 적습니다. 예: One row is one order.

다 그린 뒤 아래 확인 쿼리의 결과, 그리고 스키마 지도와 비교하세요.`,
        verify: `SELECT tc.table_name AS child_table,
       kcu.column_name AS fk_column,
       ccu.table_name AS parent_table
FROM information_schema.table_constraints tc
JOIN information_schema.key_column_usage kcu USING (constraint_name, table_schema)
JOIN information_schema.constraint_column_usage ccu USING (constraint_name, table_schema)
WHERE tc.constraint_type = 'FOREIGN KEY'
  AND tc.table_name IN ('orders', 'order_items')
ORDER BY 1, 2;`,
      },
      speak: {
        q: 'What are primary keys and foreign keys, and how do they connect tables?',
        vocab: [['primary key', '기본 키'], ['foreign key', '외래 키'], ['refer to', '가리키다, 참조하다'], ['uniquely identify', '유일하게 식별하다'], ['one-to-many', '일대다'], ['many-to-many', '다대다'], ['junction table', '연결 테이블'], ['referential integrity', '참조 무결성']],
        frames: ['A … is a column that …', 'Each … belongs to one …', 'One … can have many …', 'This is called …'],
        model: 'A primary key is a column that uniquely identifies each row in a table. It cannot be NULL, and it cannot repeat. A foreign key is a column that refers to the primary key of another table. For example, each order has a customer id, and it points to one row in the customers table. So one customer can have many orders. This is a one-to-many relationship. For a many-to-many relationship, we add a junction table with two foreign keys. The database rejects a foreign key that points to a missing row. This is called referential integrity.',
        ko: '기본 키는 테이블의 각 행을 유일하게 식별하는 컬럼입니다. NULL일 수 없고 중복될 수 없습니다. 외래 키는 다른 테이블의 기본 키를 가리키는 컬럼입니다. 예를 들어 각 주문에는 고객 id가 있고, 그것은 customers 테이블의 한 행을 가리킵니다. 그래서 고객 한 명은 주문을 여러 건 가질 수 있습니다. 이것이 일대다 관계입니다. 다대다 관계에는 외래 키 두 개를 가진 연결 테이블을 추가합니다. 데이터베이스는 없는 행을 가리키는 외래 키를 거절합니다. 이것을 참조 무결성이라고 합니다.',
      },
    },

    {
      id: 'f01-select-order',
      title: 'SELECT 해부 — 논리적 실행 순서',
      en: 'Anatomy of SELECT: logical processing order',
      minutes: 25,
      cmu: 'L01 Relational Model · L02 Modern SQL',
      read: `
### 테이블은 "행들의 집합"이다
관계형 모델(relational model)에서 테이블(relation)은 **순서가 없는 행(tuple)의 집합**입니다. 그래서 [[ORDER BY]]를 쓰지 않으면 결과 순서는 보장되지 않습니다. 오늘 우연히 정렬되어 보여도 내일은 다를 수 있습니다.

SQL은 **선언형(declarative)** 언어입니다. "어떻게"가 아니라 "무엇을" 원하는지 쓰면, 실행 방법은 옵티마이저가 정합니다.

### 쓰는 순서 ≠ 실행되는 순서
우리는 [[SELECT]]부터 쓰지만, 데이터베이스는 논리적으로 이렇게 처리합니다.

| 순서 | 절 | 하는 일 |
|---|---|---|
| 1 | FROM / JOIN | 재료가 되는 행을 만든다 |
| 2 | WHERE | 행을 걸러낸다 |
| 3 | GROUP BY | 행을 그룹으로 묶는다 |
| 4 | HAVING | 그룹을 걸러낸다 |
| 5 | SELECT | 표현식을 계산하고 별칭을 붙인다 |
| 6 | ORDER BY | 정렬한다 |
| 7 | LIMIT | 앞에서 몇 개만 자른다 |

이 순서 하나로 많은 오류가 설명됩니다.
- [[WHERE]]는 [[SELECT]]보다 먼저 실행되므로 **SELECT에서 만든 별칭을 WHERE에서 쓸 수 없습니다.**
- [[ORDER BY]]는 SELECT 뒤라서 별칭을 쓸 수 있습니다.
- [[WHERE]]에는 집계 함수를 쓸 수 없습니다(아직 그룹이 없으니까). 그건 [[HAVING]]의 일입니다.

> 면접 단골: "SQL 쿼리의 실행 순서를 설명해 보세요." 위 표를 그대로 말할 수 있으면 됩니다.
`,
      follow: {
        steps: [
          { say: '먼저 재료를 눈으로 봅니다. 새 테이블을 만나면 항상 몇 행만 먼저 확인하는 습관을 들이세요.', sql: `SELECT * FROM customers LIMIT 5;` },
          { say: '필요한 컬럼만 고르고, 조건으로 거르고, 정렬합니다. 실행 전에 예측: 어떤 순서로 처리될까요? (FROM → WHERE → SELECT → ORDER BY → LIMIT)', sql: `SELECT name, city, signup_date
FROM customers
WHERE country = 'KR'
ORDER BY signup_date DESC
LIMIT 10;` },
          { say: '일부러 틀려 봅니다. 실행 전에 예측하세요: 이 쿼리는 왜 실패할까요?', sql: `SELECT name, price - cost AS margin
FROM products
WHERE margin > 500;`, expectError: true, note: 'WHERE가 실행되는 시점에는 margin이라는 별칭이 아직 없습니다. 오류 메시지를 영어 그대로 소리 내어 읽어 보세요.' },
          { say: '고칩니다. WHERE에는 원래 식을 쓰고, ORDER BY에서는 별칭을 씁니다.', sql: `SELECT name, price - cost AS margin
FROM products
WHERE price - cost > 500
ORDER BY margin DESC;` },
        ],
      },
      problems: [
        {
          id: 'f01-p1',
          prompt: '가격이 100 이상 300 이하인 **활성 상품**(is_active)의 이름과 가격을 구하세요. 가격 내림차순, 가격이 같으면 이름 오름차순.',
          columns: 'name, price',
          ordered: true,
          hints: ['범위 조건은 BETWEEN a AND b (양 끝 포함).', 'boolean 컬럼은 WHERE is_active 처럼 그대로 조건으로 쓸 수 있습니다.', 'ORDER BY price DESC, name'],
          solution: `SELECT name, price
FROM products
WHERE is_active AND price BETWEEN 100 AND 300
ORDER BY price DESC, name;`,
          explain: 'BETWEEN은 양 끝을 포함합니다. 정렬 기준이 둘이면 쉼표로 나열하고, 방향(DESC)은 컬럼마다 따로 붙습니다.',
        },
        {
          id: 'f01-p2',
          prompt: '마진율이 가장 높은 상품 5개를 구하세요. 마진율 margin_pct = (price − cost) ÷ price × 100, 소수 첫째 자리까지 반올림. 마진율 내림차순, 같으면 이름 오름차순.',
          columns: 'name, margin_pct',
          ordered: true,
          hints: ['ROUND(값, 1)', 'SELECT에서 만든 별칭 margin_pct는 ORDER BY에서 쓸 수 있습니다.', 'LIMIT 5는 정렬이 끝난 뒤에 적용됩니다.'],
          solution: `SELECT name, ROUND((price - cost) / price * 100, 1) AS margin_pct
FROM products
ORDER BY margin_pct DESC, name
LIMIT 5;`,
          explain: 'ORDER BY와 LIMIT은 SELECT 뒤에 실행되므로 별칭을 쓸 수 있고, "상위 N개"는 항상 ORDER BY + LIMIT 조합입니다.',
        },
      ],
      paper: {
        task: `1. 종이를 덮고 논리적 실행 순서 7단계를 외워서 적으세요 (FROM부터 LIMIT까지).
2. 각 단계 옆에 "SELECT 별칭을 여기서 쓸 수 있나?"를 O / X로 표시하세요.
3. 아래 쿼리의 각 줄 앞에 실행 순서 번호를 적으세요.

~~~sql
SELECT city, count(*) AS n
FROM customers
WHERE country = 'KR'
GROUP BY city
HAVING count(*) > 10
ORDER BY n DESC
LIMIT 3;
~~~`,
      },
      speak: {
        q: 'In what order does a database logically process a SELECT statement, and why does it matter?',
        vocab: [['clause', '절 (WHERE 절, FROM 절)'], ['declarative', '선언형의'], ['logical order', '논리적 순서'], ['alias', '별칭'], ['evaluate', '계산하다, 평가하다'], ['filter', '걸러내다']],
        frames: ['First, … Then, … Finally, …', 'That is why you cannot …', 'The key point is that …'],
        model: 'SQL is declarative, so we describe the result, not the steps. Logically, the database starts with FROM, then filters rows with WHERE. Next it groups rows with GROUP BY and filters groups with HAVING. Only then does it evaluate SELECT. Finally it applies ORDER BY and LIMIT. That is why you cannot use a SELECT alias in WHERE, but you can use it in ORDER BY.',
        ko: 'SQL은 선언형이라서 단계가 아니라 결과를 기술합니다. 논리적으로 데이터베이스는 FROM에서 시작해 WHERE로 행을 거릅니다. 다음으로 GROUP BY로 행을 묶고 HAVING으로 그룹을 거릅니다. 그 다음에야 SELECT를 계산합니다. 마지막으로 ORDER BY와 LIMIT을 적용합니다. 그래서 SELECT 별칭을 WHERE에서는 쓸 수 없지만 ORDER BY에서는 쓸 수 있습니다.',
      },
    },

    {
      id: 'f02-null',
      title: 'NULL과 3값 논리',
      en: 'NULL and three-valued logic',
      minutes: 25,
      cmu: 'L01 Relational Model · L02 Modern SQL',
      read: `
### NULL은 값이 아니라 "모름"이다
[[NULL]]은 0도 아니고 빈 문자열도 아닙니다. **알 수 없음(unknown)** 입니다. 그래서 NULL과의 비교는 TRUE도 FALSE도 아닌 **NULL(unknown)** 이 됩니다. SQL의 논리는 TRUE / FALSE / UNKNOWN 세 가지 값을 가집니다(three-valued logic).

[[WHERE]]는 조건이 **TRUE인 행만** 통과시킵니다. UNKNOWN은 탈락합니다.

~~~sql
WHERE email = NULL      -- 항상 UNKNOWN → 0행
WHERE email IS NULL     -- 올바른 방법
~~~

### 꼭 알아야 할 도구
- [[IS NULL]] / [[IS NOT NULL]] — NULL 검사
- [[COALESCE(a, b)]] — a가 NULL이면 b
- [[NULLIF(a, b)]] — a = b이면 NULL (0으로 나누기 방지: [[x / NULLIF(y, 0)]])
- [[IS DISTINCT FROM]] — NULL을 보통 값처럼 비교
- [[count(*)]]는 행 수, [[count(col)]]은 **NULL이 아닌** 값의 수. 집계 함수는 NULL을 건너뜁니다.

### NOT IN 함정
[[x NOT IN (1, 2, NULL)]]은 [[x <> 1 AND x <> 2 AND x <> NULL]]과 같습니다. 마지막 항이 항상 UNKNOWN이므로 전체가 절대 TRUE가 될 수 없습니다. 서브쿼리가 NULL을 **하나라도** 돌려주면 결과는 0행입니다.

> 실무 규칙: "없는 것"을 찾을 때는 NOT IN 대신 **NOT EXISTS**를 쓴다.
`,
      follow: {
        steps: [
          { say: 'count(*)와 count(컬럼)의 차이를 확인합니다. 두 숫자의 차이가 곧 NULL의 개수입니다.', sql: `SELECT count(*) AS all_rows, count(email) AS with_email
FROM customers;` },
          { say: '실행 전에 예측: 이메일이 NULL인 고객이 분명히 있는데, 이 쿼리는 몇 명을 셀까요?', sql: `SELECT count(*) FROM customers WHERE email = NULL;`, note: '0입니다. email = NULL은 TRUE가 아니라 UNKNOWN이기 때문입니다.' },
          { say: '올바른 검사.', sql: `SELECT count(*) FROM customers WHERE email IS NULL;` },
          { say: 'NOT IN 함정. "누구도 추천하지 않은 고객"을 세려는 쿼리입니다. referred_by에는 NULL이 많습니다. 결과를 예측하세요.', sql: `SELECT count(*)
FROM customers
WHERE customer_id NOT IN (SELECT referred_by FROM customers);`, note: '0행. 서브쿼리에 NULL이 하나라도 있으면 NOT IN은 아무것도 통과시키지 못합니다.' },
          { say: 'NOT EXISTS로 고치면 정상 동작합니다.', sql: `SELECT count(*)
FROM customers c
WHERE NOT EXISTS (
  SELECT 1 FROM customers r WHERE r.referred_by = c.customer_id
);` },
        ],
      },
      problems: [
        {
          id: 'f02-p1',
          prompt: '한 행으로 구하세요: 이메일이 **없는** 고객 수(no_email)와 추천인이 **있는** 고객 수(referred).',
          columns: 'no_email, referred',
          hints: ['count(*)는 전체, count(email)은 NULL이 아닌 것만 셉니다.', '둘의 차이가 NULL의 개수입니다.', 'count(referred_by)는 추천인이 있는 행만 셉니다.'],
          solution: `SELECT count(*) - count(email) AS no_email,
       count(referred_by) AS referred
FROM customers;`,
          explain: 'WHERE로 두 번 쿼리할 필요 없이 count(col)이 NULL을 건너뛴다는 성질을 이용합니다.',
        },
        {
          id: 'f02-p2',
          prompt: '다른 고객을 **한 번도 추천한 적 없는** 고객의 수(cnt)를 구하세요. (referred_by는 "나를 추천한 고객"의 id입니다.)',
          columns: 'cnt',
          hints: ['NOT IN + NULL 함정을 조심하세요.', 'NOT EXISTS (SELECT 1 FROM customers r WHERE r.referred_by = c.customer_id)', '또는 서브쿼리에서 WHERE referred_by IS NOT NULL로 NULL을 미리 제거할 수도 있습니다.'],
          solution: `SELECT count(*) AS cnt
FROM customers c
WHERE NOT EXISTS (
  SELECT 1 FROM customers r WHERE r.referred_by = c.customer_id
);`,
          explain: 'NOT EXISTS는 행의 존재 여부만 보므로 NULL에 안전합니다. NOT IN을 쓰려면 서브쿼리에서 NULL을 반드시 제거해야 합니다.',
          wrong: [`SELECT count(*) AS cnt FROM customers WHERE customer_id NOT IN (SELECT referred_by FROM customers)`],
        },
      ],
      paper: {
        task: `각 식의 결과를 TRUE / FALSE / NULL 중 하나로 적으세요. 다 적은 뒤에 "손으로 푼 답 확인"을 실행해 비교합니다.

| 식 | 내 답 |
|---|---|
| NULL = NULL | |
| NULL <> 1 | |
| NULL AND FALSE | |
| NULL OR TRUE | |
| 1 IN (1, NULL) | |
| 2 IN (1, NULL) | |
| 2 NOT IN (1, NULL) | |
| COALESCE(NULL, 0) = 0 | |

마지막으로 한 문장으로 적으세요: "NOT IN 서브쿼리에 NULL이 있으면 왜 0행이 되는가?"`,
        verify: `SELECT (NULL = NULL)            AS "NULL = NULL",
       (NULL <> 1)              AS "NULL <> 1",
       (NULL AND FALSE)         AS "NULL AND FALSE",
       (NULL OR TRUE)           AS "NULL OR TRUE",
       (1 IN (1, NULL))         AS "1 IN (1,NULL)",
       (2 IN (1, NULL))         AS "2 IN (1,NULL)",
       (2 NOT IN (1, NULL))     AS "2 NOT IN (1,NULL)",
       (COALESCE(NULL, 0) = 0)  AS "COALESCE(NULL,0)=0";`,
      },
      speak: {
        q: 'What is NULL in SQL, and what problems can it cause?',
        vocab: [['unknown', '알 수 없음'], ['missing value', '빠진 값'], ['comparison', '비교'], ['three-valued logic', '3값 논리'], ['trap / pitfall', '함정'], ['to be safe', '안전하게 하려면']],
        frames: ['NULL means … It is not … and it is not …', 'A classic trap is …', 'To be safe, I use … instead of …'],
        model: 'NULL means the value is unknown or missing. It is not zero, and it is not an empty string. Any comparison with NULL returns unknown, so we must use IS NULL instead of the equals sign. A classic trap is NOT IN with a subquery. If the subquery returns even one NULL, the condition is never true and the query returns no rows. To be safe, I use NOT EXISTS instead.',
        ko: 'NULL은 값이 알 수 없거나 빠져 있다는 뜻입니다. 0도 아니고 빈 문자열도 아닙니다. NULL과의 비교는 모두 unknown을 돌려주므로 등호 대신 IS NULL을 써야 합니다. 대표적인 함정은 서브쿼리와 함께 쓰는 NOT IN입니다. 서브쿼리가 NULL을 하나라도 돌려주면 조건이 절대 참이 되지 않아 쿼리는 0행을 반환합니다. 안전하게 하려면 NOT EXISTS를 씁니다.',
      },
    },

    {
      id: 'f03-group-having',
      title: 'GROUP BY와 HAVING',
      en: 'Aggregation: GROUP BY and HAVING',
      minutes: 30,
      cmu: 'L02 Modern SQL',
      read: `
### 집계는 "여러 행을 한 행으로 접는다"
[[GROUP BY]]는 같은 키를 가진 행을 한 그룹으로 묶고, 집계 함수([[count]], [[sum]], [[avg]], [[min]], [[max]])가 그룹마다 값 하나를 계산합니다. 결과는 **그룹당 정확히 한 행**입니다.

### 황금 규칙
SELECT에 나오는 컬럼은 **GROUP BY에 있거나, 집계 함수 안에 있어야** 합니다. 한 그룹에 여러 값이 있는 컬럼을 그냥 쓰면 "어느 행의 값?"을 정할 수 없기 때문입니다.

### WHERE vs HAVING
| | WHERE | HAVING |
|---|---|---|
| 언제 | 그룹핑 **전** | 그룹핑 **후** |
| 무엇을 거르나 | 개별 행 | 그룹 |
| 집계 함수 | 쓸 수 없음 | 쓸 수 있음 |

행 조건은 WHERE에 두는 것이 원칙입니다. 일찍 거를수록 집계할 행이 줄어 빠릅니다.

### 실무 패턴 두 가지
- [[count(DISTINCT customer_id)]] — 주문 "건수"가 아니라 주문한 "사람 수".
- 날짜 범위는 **반열림 구간**으로: [[order_ts >= '2025-01-01' AND order_ts < '2026-01-01']]. BETWEEN은 끝 시각(23:59:59.999…)을 놓치기 쉽습니다.
`,
      follow: {
        steps: [
          { say: '상태별 주문 수. 그룹당 한 행이 나옵니다.', sql: `SELECT status, count(*) AS orders
FROM orders
GROUP BY status
ORDER BY orders DESC;` },
          { say: '황금 규칙을 어겨 봅니다. channel은 GROUP BY에도 없고 집계 함수 안에도 없습니다.', sql: `SELECT status, channel, count(*)
FROM orders
GROUP BY status;`, expectError: true, note: '오류 메시지의 핵심 문구 "must appear in the GROUP BY clause or be used in an aggregate function"는 통째로 외워 둘 가치가 있습니다.' },
          { say: 'WHERE(행 필터) → GROUP BY → HAVING(그룹 필터) 순서를 한 쿼리에서 확인합니다.', sql: `SELECT customer_id, count(*) AS orders
FROM orders
WHERE status = 'completed'
GROUP BY customer_id
HAVING count(*) >= 50
ORDER BY orders DESC;` },
        ],
      },
      problems: [
        {
          id: 'f03-p1',
          prompt: '국가별 고객 수(customers)와 이메일이 있는 고객 수(with_email)를 구하세요. 고객 수가 많은 순.',
          columns: 'country, customers, with_email',
          ordered: true,
          hints: ['GROUP BY country', 'count(email)은 NULL을 세지 않습니다.'],
          solution: `SELECT country, count(*) AS customers, count(email) AS with_email
FROM customers
GROUP BY country
ORDER BY customers DESC;`,
          explain: '한 번의 GROUP BY 안에서 집계 함수를 여러 개 쓸 수 있습니다.',
        },
        {
          id: 'f03-p2',
          prompt: '**2025년**에 **완료(completed)** 된 주문만 대상으로, 채널별 주문 수(orders)와 주문한 고객 수(buyers, 중복 제거)를 구하세요. 주문 수가 1000건 이상인 채널만 남깁니다.',
          columns: 'channel, orders, buyers',
          hints: ['행 조건(상태, 날짜)은 WHERE에, 그룹 조건(1000건 이상)은 HAVING에.', "날짜는 반열림 구간: order_ts >= '2025-01-01' AND order_ts < '2026-01-01'", 'count(DISTINCT customer_id)'],
          solution: `SELECT channel,
       count(*) AS orders,
       count(DISTINCT customer_id) AS buyers
FROM orders
WHERE status = 'completed'
  AND order_ts >= '2025-01-01' AND order_ts < '2026-01-01'
GROUP BY channel
HAVING count(*) >= 1000;`,
          explain: 'WHERE는 그룹핑 전에 행을 줄이고, HAVING은 집계 결과로 그룹을 거릅니다. 둘의 위치를 바꾸면 오류가 나거나 느려집니다.',
        },
      ],
      paper: {
        task: `아래 6행을 손으로 집계하세요.

| dept | salary |
|---|---|
| Data | 100 |
| Data | 140 |
| Sales | 90 |
| Eng | 120 |
| Eng | 160 |
| Eng | 110 |

1. GROUP BY dept 로 count(*), sum(salary), avg(salary)를 표로 적으세요.
2. 거기에 HAVING count(*) >= 2 를 적용하면 어떤 행이 남나요?
3. 대신 WHERE salary >= 110 을 먼저 적용하면 결과가 어떻게 달라지나요? (HAVING과 WHERE의 차이를 직접 확인)`,
        verify: `WITH t(dept, salary) AS (VALUES ('Data',100),('Data',140),('Sales',90),('Eng',120),('Eng',160),('Eng',110))
SELECT dept, count(*), sum(salary), round(avg(salary), 1) AS avg FROM t GROUP BY dept ORDER BY dept;
WITH t(dept, salary) AS (VALUES ('Data',100),('Data',140),('Sales',90),('Eng',120),('Eng',160),('Eng',110))
SELECT dept, count(*), sum(salary) FROM t WHERE salary >= 110 GROUP BY dept HAVING count(*) >= 2 ORDER BY dept;`,
      },
      speak: {
        q: 'What is the difference between WHERE and HAVING?',
        vocab: [['aggregate function', '집계 함수'], ['group', '그룹 / 묶다'], ['individual rows', '개별 행'], ['before / after grouping', '그룹핑 전 / 후'], ['for example', '예를 들어']],
        frames: ['Both … , but …', 'WHERE works on … , while HAVING works on …', 'For example, if I want … , I use …'],
        model: 'Both clauses filter data, but at different stages. WHERE filters individual rows before grouping, so it cannot use aggregate functions. HAVING filters groups after GROUP BY, so it can use aggregates like COUNT or SUM. For example, if I want customers with more than ten completed orders, I put the status condition in WHERE and the count condition in HAVING.',
        ko: '두 절 모두 데이터를 거르지만 단계가 다릅니다. WHERE는 그룹핑 전에 개별 행을 거르므로 집계 함수를 쓸 수 없습니다. HAVING은 GROUP BY 뒤에 그룹을 거르므로 COUNT나 SUM 같은 집계를 쓸 수 있습니다. 예를 들어 완료 주문이 10건을 넘는 고객을 원하면, 상태 조건은 WHERE에, 건수 조건은 HAVING에 둡니다.',
      },
    },

    {
      id: 'f04-join-basic',
      title: 'JOIN 1 — INNER와 LEFT',
      en: 'Joins: INNER and LEFT',
      minutes: 35,
      cmu: 'L01 Relational Model · L12 Join Algorithms',
      read: `
### 조인은 "조건이 참인 행 쌍"을 만든다
[[A JOIN B ON 조건]]은 A의 각 행과 B의 각 행을 짝지어 보고 조건이 TRUE인 쌍만 남깁니다.

- **INNER JOIN** — 양쪽 모두 짝이 있는 행만 남는다.
- **LEFT JOIN** — 왼쪽 행은 전부 남는다. 짝이 없으면 오른쪽 컬럼은 NULL로 채운다.

### 행 수가 변한다 (cardinality)
조인하기 전에 항상 물어보세요: **"이 조인은 1:1인가, 1:N인가?"**
- 주문 1건 : 주문 상세 N줄 → 조인하면 주문 정보가 N번 **반복**됩니다(fan-out).
- 반복된 값을 그대로 sum 하면 **중복 집계**가 됩니다. 분석가가 가장 자주 내는 버그입니다.

### LEFT JOIN의 두 가지 함정
1. **count(*)** 는 짝이 없는 행도 1로 셉니다. 짝의 수를 세려면 [[count(오른쪽_컬럼)]].
2. 오른쪽 테이블 조건을 **WHERE**에 쓰면 NULL로 채워진 행이 탈락해서 INNER JOIN이 되어 버립니다. 오른쪽 조건은 **ON**에 둡니다.

~~~sql
-- 주문이 없는 고객도 남는다
FROM customers c LEFT JOIN orders o
  ON o.customer_id = c.customer_id AND o.status = 'refunded'

-- 주문이 없는 고객이 사라진다 (사실상 INNER JOIN)
FROM customers c LEFT JOIN orders o
  ON o.customer_id = c.customer_id
WHERE o.status = 'refunded'
~~~
`,
      follow: {
        steps: [
          { say: 'INNER JOIN: 주문에 고객 이름을 붙입니다. 테이블 별칭(o, c)을 쓰는 습관을 들이세요.', sql: `SELECT o.order_id, c.name, o.order_ts, o.status
FROM orders o
JOIN customers c ON c.customer_id = o.customer_id
ORDER BY o.order_id
LIMIT 5;` },
          { say: 'LEFT JOIN: 주문이 없는 고객도 0으로 남습니다. count(o.order_id)를 쓴 이유를 생각해 보세요.', sql: `SELECT c.customer_id, c.name, count(o.order_id) AS orders
FROM customers c
LEFT JOIN orders o ON o.customer_id = c.customer_id
GROUP BY c.customer_id, c.name
ORDER BY orders, c.customer_id
LIMIT 10;` },
          { say: 'ON과 WHERE의 차이를 행 수로 확인합니다. 두 쿼리의 결과가 왜 다른지 예측한 뒤 실행하세요.', sql: `SELECT count(*) AS on_version
FROM customers c
LEFT JOIN orders o ON o.customer_id = c.customer_id AND o.status = 'refunded';

SELECT count(*) AS where_version
FROM customers c
LEFT JOIN orders o ON o.customer_id = c.customer_id
WHERE o.status = 'refunded';`, note: 'ON 버전은 환불 주문이 없는 고객도 한 행씩 남기므로 더 큽니다. WHERE 버전은 환불 주문 건수와 같습니다.' },
        ],
      },
      problems: [
        {
          id: 'f04-p1',
          prompt: '**완료된 주문**만 대상으로 상품별 판매 수량(units)과 매출(revenue)을 구해 매출 상위 5개를 보여주세요. 매출 = quantity × unit_price × (1 − discount_pct), 소수 둘째 자리 반올림.',
          columns: 'name, units, revenue',
          ordered: true,
          hints: ['order_items → orders(상태 확인) → products(이름) 세 테이블을 조인합니다.', 'GROUP BY p.product_id, p.name', 'ORDER BY revenue DESC LIMIT 5'],
          solution: `SELECT p.name,
       sum(i.quantity) AS units,
       round(sum(i.quantity * i.unit_price * (1 - i.discount_pct)), 2) AS revenue
FROM order_items i
JOIN orders o   ON o.order_id = i.order_id
JOIN products p ON p.product_id = i.product_id
WHERE o.status = 'completed'
GROUP BY p.product_id, p.name
ORDER BY revenue DESC
LIMIT 5;`,
          explain: '집계의 기준(grain)은 order_items 한 줄입니다. orders와 products는 각 줄에 정보를 "붙이는" N:1 조인이라 행 수가 늘지 않습니다.',
        },
        {
          id: 'f04-p2',
          prompt: '카테고리별 상품 수를 구하세요. **상품이 하나도 없는 카테고리도 0으로** 나와야 합니다. 카테고리 이름순.',
          columns: 'category, products',
          ordered: true,
          hints: ['categories를 왼쪽에 두고 LEFT JOIN products.', 'count(*)가 아니라 count(p.product_id).'],
          solution: `SELECT c.name AS category, count(p.product_id) AS products
FROM categories c
LEFT JOIN products p ON p.category_id = c.category_id
GROUP BY c.category_id, c.name
ORDER BY c.name;`,
          explain: 'LEFT JOIN에서 짝이 없는 행은 오른쪽 컬럼이 NULL입니다. count(p.product_id)는 NULL을 세지 않으므로 0이 되고, count(*)는 1이 됩니다.',
          wrong: [`SELECT c.name AS category, count(*) AS products FROM categories c LEFT JOIN products p ON p.category_id = c.category_id GROUP BY c.category_id, c.name ORDER BY c.name`],
        },
      ],
      paper: {
        task: `두 테이블을 손으로 조인하세요.

| A.id |
|---|
| 1 |
| 2 |
| 3 |

| B.a_id | B.v |
|---|---|
| 1 | x |
| 1 | y |
| 4 | z |

1. A INNER JOIN B ON A.id = B.a_id 의 결과 행을 모두 적고 행 수를 쓰세요.
2. A LEFT JOIN B 의 결과와 행 수.
3. A FULL JOIN B 의 결과와 행 수.
4. id = 1 이 결과에 두 번 나오는 이유를 한 문장으로 적으세요 (이것이 fan-out입니다).`,
        verify: `WITH a(id) AS (VALUES (1),(2),(3)), b(a_id, v) AS (VALUES (1,'x'),(1,'y'),(4,'z'))
SELECT 'inner' AS kind, a.id, b.a_id, b.v FROM a JOIN b ON a.id = b.a_id
UNION ALL SELECT 'left', a.id, b.a_id, b.v FROM a LEFT JOIN b ON a.id = b.a_id
UNION ALL SELECT 'full', a.id, b.a_id, b.v FROM a FULL JOIN b ON a.id = b.a_id
ORDER BY 1, 2, 4;`,
      },
      speak: {
        q: 'Explain the difference between an INNER JOIN and a LEFT JOIN.',
        vocab: [['match', '짝, 일치하는 행'], ['keep', '남기다'], ['fill with NULLs', 'NULL로 채우다'], ['duplicate', '중복되다 / 중복'], ['one-to-many', '일대다'], ['row count', '행 수']],
        frames: ['An INNER JOIN returns only … , while a LEFT JOIN returns …', 'If there is no match, …', 'One thing to watch out for is …'],
        model: 'An INNER JOIN returns only the rows that have a match in both tables. A LEFT JOIN keeps every row from the left table. If there is no match on the right side, the right columns are filled with NULLs. One thing to watch out for is a one-to-many join, because it repeats the left row and can inflate sums. Also, a filter on the right table should go in the ON clause, not in WHERE, or the LEFT JOIN behaves like an INNER JOIN.',
        ko: 'INNER JOIN은 양쪽 테이블에 모두 짝이 있는 행만 돌려줍니다. LEFT JOIN은 왼쪽 테이블의 모든 행을 남깁니다. 오른쪽에 짝이 없으면 오른쪽 컬럼은 NULL로 채워집니다. 주의할 점은 일대다 조인인데, 왼쪽 행이 반복되어 합계가 부풀 수 있습니다. 또한 오른쪽 테이블에 대한 필터는 WHERE가 아니라 ON 절에 두어야 합니다. 그렇지 않으면 LEFT JOIN이 INNER JOIN처럼 동작합니다.',
      },
    },

    {
      id: 'f05-anti-semi-self',
      title: 'JOIN 2 — 없는 것 찾기, 있는지만 보기, 자기 자신과 조인',
      en: 'Anti-join, semi-join and self-join',
      minutes: 30,
      cmu: 'L12 Join Algorithms',
      read: `
### Semi-join: "짝이 있는가?"만 본다
"환불한 적 있는 고객"을 찾을 때 JOIN을 쓰면 환불이 3번인 고객이 3번 나옵니다. 그걸 DISTINCT로 지우는 것은 돌아가는 길입니다. **존재 여부**만 필요하면 [[EXISTS]]를 씁니다. 짝을 하나 찾는 순간 멈추므로 행이 늘지 않습니다.

~~~sql
SELECT c.* FROM customers c
WHERE EXISTS (SELECT 1 FROM orders o
              WHERE o.customer_id = c.customer_id AND o.status = 'refunded');
~~~

### Anti-join: "짝이 없는 것"
세 가지 방법이 있습니다.

| 방법 | NULL 안전 | 비고 |
|---|---|---|
| [[NOT EXISTS (...)]] | 안전 | 권장 |
| [[LEFT JOIN ... WHERE b.key IS NULL]] | 안전 | 같은 실행 계획이 나오는 경우가 많음 |
| [[NOT IN (subquery)]] | **위험** | 서브쿼리에 NULL이 있으면 0행 |

### Self-join: 같은 테이블을 두 역할로
[[employees]]의 [[manager_id]]는 같은 테이블의 [[emp_id]]를 가리킵니다. 테이블을 **직원 역할(e)** 과 **매니저 역할(m)** 로 두 번 불러 조인합니다. 별칭이 필수입니다.

> CEO는 manager_id가 NULL입니다. INNER JOIN을 쓰면 CEO가 사라지고, LEFT JOIN을 쓰면 남습니다.
`,
      follow: {
        steps: [
          { say: 'Anti-join ①: LEFT JOIN 후 짝이 없는 행만 남기기. 한 번도 팔리지 않은 상품을 찾습니다.', sql: `SELECT p.product_id, p.name
FROM products p
LEFT JOIN order_items i ON i.product_id = p.product_id
WHERE i.product_id IS NULL;` },
          { say: 'Anti-join ②: 같은 질문을 NOT EXISTS로. 결과가 같은지 확인하세요.', sql: `SELECT p.product_id, p.name
FROM products p
WHERE NOT EXISTS (
  SELECT 1 FROM order_items i WHERE i.product_id = p.product_id
);` },
          { say: 'Self-join: 직원 옆에 매니저 이름을 붙입니다. LEFT JOIN이라 CEO도 남습니다.', sql: `SELECT e.name AS employee, e.title, m.name AS manager
FROM employees e
LEFT JOIN employees m ON m.emp_id = e.manager_id
ORDER BY e.emp_id;` },
        ],
      },
      problems: [
        {
          id: 'f05-p1',
          prompt: '**주문이 한 건도 없는 고객**을 국가별로 세세요. 많은 순, 같으면 국가 코드순.',
          columns: 'country, no_orders',
          ordered: true,
          hints: ['NOT EXISTS (SELECT 1 FROM orders o WHERE o.customer_id = c.customer_id)', '그 결과를 GROUP BY country.'],
          solution: `SELECT c.country, count(*) AS no_orders
FROM customers c
WHERE NOT EXISTS (SELECT 1 FROM orders o WHERE o.customer_id = c.customer_id)
GROUP BY c.country
ORDER BY no_orders DESC, c.country;`,
          explain: 'Anti-join으로 대상을 먼저 좁힌 뒤 집계합니다.',
        },
        {
          id: 'f05-p2',
          prompt: '환불(refunded)된 주문이 **하나라도 있는 고객의 수**(cnt)를 구하세요. 고객 수이지 환불 건수가 아닙니다.',
          columns: 'cnt',
          hints: ['JOIN하면 환불 건수만큼 고객이 반복됩니다.', 'EXISTS를 쓰거나 count(DISTINCT customer_id).'],
          solution: `SELECT count(*) AS cnt
FROM customers c
WHERE EXISTS (
  SELECT 1 FROM orders o
  WHERE o.customer_id = c.customer_id AND o.status = 'refunded'
);`,
          explain: 'Semi-join은 왼쪽 행을 늘리지 않습니다. "~한 적 있는 사람 수" 유형은 EXISTS가 가장 정확하게 의도를 표현합니다.',
          wrong: [`SELECT count(*) AS cnt FROM customers c JOIN orders o ON o.customer_id = c.customer_id WHERE o.status = 'refunded'`],
        },
        {
          id: 'f05-p3',
          prompt: '매니저별 **직속 부하 수**(reports)를 구하세요. 부하가 많은 순, 같으면 매니저 이름순.',
          columns: 'manager, reports',
          ordered: true,
          hints: ['employees e JOIN employees m ON m.emp_id = e.manager_id', 'm 쪽으로 GROUP BY.'],
          solution: `SELECT m.name AS manager, count(*) AS reports
FROM employees e
JOIN employees m ON m.emp_id = e.manager_id
GROUP BY m.emp_id, m.name
ORDER BY reports DESC, m.name;`,
          explain: '같은 테이블이라도 별칭이 다르면 서로 다른 테이블처럼 다룹니다. e는 부하, m은 매니저 역할입니다.',
        },
      ],
      paper: {
        task: `"주문이 없는 고객"을 구하는 쿼리를 **세 가지 방법**으로 종이에 쓰세요.

1. NOT EXISTS
2. LEFT JOIN ... IS NULL
3. NOT IN

그리고 각 방법 옆에 답하세요: orders.customer_id에 NULL이 섞여 있다면 어떤 결과가 나오는가?
마지막으로, EXISTS와 JOIN + DISTINCT의 차이를 그림(왼쪽 행이 몇 번 나오는지)으로 그려 보세요.`,
      },
      speak: {
        q: 'How would you find rows in one table that have no matching rows in another table?',
        vocab: [['anti-join', '안티 조인 (짝이 없는 행 찾기)'], ['matching row', '일치하는 행'], ['exist', '존재하다'], ['prefer', '선호하다'], ['unexpected', '예상치 못한'], ['duplicate rows', '중복 행']],
        frames: ['There are three common ways: …', 'I prefer … because …', 'The problem with … is that …'],
        model: 'This is called an anti-join. There are three common ways to write it: NOT EXISTS, a LEFT JOIN with an IS NULL check, and NOT IN. I prefer NOT EXISTS because it is safe with NULLs and clearly shows my intention. The problem with NOT IN is that if the subquery returns a NULL, the query returns no rows at all. For the opposite case, when I only need to know that a match exists, I use EXISTS instead of a join, so I do not get duplicate rows.',
        ko: '이것을 안티 조인이라고 합니다. 쓰는 방법은 흔히 세 가지입니다: NOT EXISTS, IS NULL 검사를 붙인 LEFT JOIN, 그리고 NOT IN. 저는 NULL에 안전하고 의도가 분명히 드러나는 NOT EXISTS를 선호합니다. NOT IN의 문제는 서브쿼리가 NULL을 돌려주면 쿼리가 아예 0행을 반환한다는 점입니다. 반대로 짝이 존재하는지만 알면 될 때는 조인 대신 EXISTS를 써서 중복 행이 생기지 않게 합니다.',
      },
    },

    {
      id: 'f06-subquery-cte',
      title: '서브쿼리와 CTE',
      en: 'Subqueries and CTEs',
      minutes: 30,
      cmu: 'L02 Modern SQL',
      read: `
### 서브쿼리 세 가지 모양
| 모양 | 위치 | 돌려주는 것 |
|---|---|---|
| 스칼라(scalar) | SELECT, WHERE | 값 하나 |
| 파생 테이블(derived table) | FROM | 테이블 |
| 상관(correlated) | WHERE, SELECT | 바깥 행마다 다른 값 |

**상관 서브쿼리**는 바깥 쿼리의 컬럼을 참조합니다. 논리적으로는 바깥 행 하나마다 한 번씩 실행된다고 생각하면 됩니다(실제로는 옵티마이저가 조인으로 바꾸기도 합니다).

### CTE — 쿼리에 이름 붙이기
[[WITH 이름 AS (쿼리)]]는 중간 결과에 이름을 붙입니다. 복잡한 분석을 **위에서 아래로 읽히는 단계**로 쪼갤 수 있습니다.

~~~sql
WITH order_totals AS (      -- 1단계: 주문별 금액
  SELECT ...
),
customer_totals AS (        -- 2단계: 고객별 합계 (1단계를 재사용)
  SELECT ... FROM order_totals ...
)
SELECT ... FROM customer_totals;   -- 3단계: 최종 결과
~~~

- 같은 CTE를 **여러 번 참조**할 수 있습니다(서브쿼리는 복사해 붙여야 함).
- PostgreSQL 12부터 CTE는 기본적으로 본문에 **인라인**되어 최적화됩니다. 한 번만 계산해 재사용하도록 강제하려면 [[AS MATERIALIZED]]를 씁니다.

> 실무 습관: 조인과 집계가 두 단계 이상이면 CTE로 나누고, 각 CTE의 **한 행이 무엇을 뜻하는지(grain)** 를 주석으로 적는다.
`,
      follow: {
        steps: [
          { say: '스칼라 서브쿼리: 평균보다 비싼 상품. 안쪽 쿼리가 값 하나를 돌려줍니다.', sql: `SELECT name, price
FROM products
WHERE price > (SELECT avg(price) FROM products)
ORDER BY price DESC;` },
          { say: '상관 서브쿼리: 각 카테고리에서 가장 비싼 상품. 안쪽 쿼리가 바깥의 p.category_id를 참조합니다.', sql: `SELECT p.category_id, p.name, p.price
FROM products p
WHERE p.price = (
  SELECT max(p2.price) FROM products p2
  WHERE p2.category_id = p.category_id
)
ORDER BY p.category_id;` },
          { say: 'CTE 파이프라인: 주문별 금액 → 고객별 주문 수와 평균 주문 금액. 각 CTE의 한 행이 무엇인지 말로 설명해 보세요.', sql: `WITH order_totals AS (   -- 한 행 = 완료 주문 1건
  SELECT o.order_id, o.customer_id,
         sum(i.quantity * i.unit_price * (1 - i.discount_pct)) AS total
  FROM orders o
  JOIN order_items i ON i.order_id = o.order_id
  WHERE o.status = 'completed'
  GROUP BY o.order_id, o.customer_id
)
SELECT customer_id, count(*) AS orders, round(avg(total), 2) AS avg_order_value
FROM order_totals
GROUP BY customer_id
ORDER BY orders DESC
LIMIT 5;` },
        ],
      },
      problems: [
        {
          id: 'f06-p1',
          prompt: '완료 주문의 **주문 금액**(라인 매출의 합)을 CTE로 구한 뒤, 평균 주문 금액보다 큰 주문의 수(big_orders)와 전체 완료 주문 수(all_orders)를 한 행으로 구하세요.',
          columns: 'big_orders, all_orders',
          hints: ['따라하기 3단계의 order_totals CTE를 그대로 씁니다.', 'CTE는 여러 번 참조할 수 있습니다: WHERE total > (SELECT avg(total) FROM order_totals)', 'SELECT (SELECT count(*) ... ) AS big_orders, (SELECT count(*) ...) AS all_orders'],
          solution: `WITH order_totals AS (
  SELECT o.order_id,
         sum(i.quantity * i.unit_price * (1 - i.discount_pct)) AS total
  FROM orders o
  JOIN order_items i ON i.order_id = o.order_id
  WHERE o.status = 'completed'
  GROUP BY o.order_id
)
SELECT (SELECT count(*) FROM order_totals
        WHERE total > (SELECT avg(total) FROM order_totals)) AS big_orders,
       (SELECT count(*) FROM order_totals) AS all_orders;`,
          explain: '평균보다 큰 주문은 절반보다 훨씬 적습니다. 금액 분포가 오른쪽으로 긴 꼬리를 가지면 평균이 중앙값보다 커지기 때문입니다 — 분석가가 평균만 보고하면 안 되는 이유입니다.',
        },
        {
          id: 'f06-p2',
          prompt: '고객별 **첫 주문 시각**을 구한 뒤, 첫 주문이 2025년인 고객을 월별로 세세요. month는 YYYY-MM 형식 문자열, month순.',
          columns: 'month, new_buyers',
          ordered: true,
          hints: ['1단계 CTE: SELECT customer_id, min(order_ts) AS first_ts FROM orders GROUP BY customer_id', "to_char(first_ts, 'YYYY-MM')", "WHERE first_ts >= '2025-01-01'"],
          solution: `WITH firsts AS (
  SELECT customer_id, min(order_ts) AS first_ts
  FROM orders
  GROUP BY customer_id
)
SELECT to_char(first_ts, 'YYYY-MM') AS month, count(*) AS new_buyers
FROM firsts
WHERE first_ts >= '2025-01-01'
GROUP BY 1
ORDER BY 1;`,
          explain: '"집계한 것을 다시 집계"하는 2단계 문제는 CTE가 가장 읽기 쉽습니다. GROUP BY 1은 SELECT의 첫 번째 식을 뜻합니다.',
        },
      ],
      paper: {
        task: `1. 아래 중첩 쿼리를 CTE 두 개(per_customer, stats)를 쓰는 형태로 종이에 다시 쓰세요.

~~~sql
SELECT count(*)
FROM (SELECT customer_id, count(*) AS n FROM orders GROUP BY customer_id) t
WHERE n > (SELECT avg(n) FROM (SELECT customer_id, count(*) AS n
                               FROM orders GROUP BY customer_id) t2);
~~~

2. CTE로 바꾸니 무엇이 사라졌나요? (힌트: 같은 서브쿼리를 두 번 썼습니다)
3. 스칼라 / 파생 테이블 / 상관 서브쿼리를 각각 한 줄 예시와 함께 적으세요.`,
        verify: `WITH per_customer AS (SELECT customer_id, count(*) AS n FROM orders GROUP BY customer_id),
     stats AS (SELECT avg(n) AS avg_n FROM per_customer)
SELECT count(*) FROM per_customer, stats WHERE n > avg_n;`,
      },
      speak: {
        q: 'What is a CTE, and when would you use one instead of a subquery?',
        vocab: [['common table expression', 'CTE (공통 테이블 식)'], ['temporary named result', '이름 붙인 임시 결과'], ['readable', '읽기 쉬운'], ['step by step', '단계별로'], ['reference', '참조하다'], ['nested', '중첩된']],
        frames: ['A CTE is … defined with the WITH keyword.', 'I use it when …', 'Another benefit is that …'],
        model: 'A CTE, or common table expression, is a temporary named result defined with the WITH keyword. I use it when a query has several steps, because I can read it from top to bottom instead of from the inside out. Another benefit is that I can reference the same CTE more than once, while a nested subquery must be repeated. In PostgreSQL, a CTE is usually inlined by the optimizer, so there is no performance cost for the better readability.',
        ko: 'CTE, 즉 공통 테이블 식은 WITH 키워드로 정의하는 이름 붙은 임시 결과입니다. 쿼리에 여러 단계가 있을 때 씁니다. 안쪽에서 바깥으로가 아니라 위에서 아래로 읽을 수 있기 때문입니다. 또 다른 장점은 같은 CTE를 여러 번 참조할 수 있다는 것입니다. 중첩 서브쿼리는 반복해서 써야 합니다. PostgreSQL에서 CTE는 보통 옵티마이저가 인라인하므로 가독성이 좋아져도 성능 비용이 없습니다.',
      },
    },

    {
      id: 'f07-case-conditional',
      title: 'CASE와 조건부 집계',
      en: 'CASE expressions and conditional aggregation',
      minutes: 30,
      cmu: 'L02 Modern SQL',
      read: `
### CASE는 SQL의 if
~~~sql
CASE WHEN price < 100 THEN 'low'
     WHEN price < 500 THEN 'mid'
     ELSE 'high' END
~~~
위에서부터 처음으로 참이 되는 가지 하나만 선택됩니다. ELSE가 없고 아무것도 참이 아니면 NULL입니다. CASE는 **값을 돌려주는 식**이므로 SELECT, WHERE, GROUP BY, ORDER BY 어디든 쓸 수 있습니다.

### 조건부 집계 — 한 번의 스캔으로 여러 지표
"완료 건수, 취소 건수, 전체 건수"를 쿼리 세 개로 구하지 않습니다.

~~~sql
-- 표준 SQL (어느 DB에서나 동작)
sum(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END)

-- PostgreSQL의 FILTER (더 읽기 쉽다)
count(*) FILTER (WHERE status = 'cancelled')
~~~

행을 열로 돌리는 **피벗(pivot)** 도 이 기법입니다.

### 비율을 구할 때의 함정: 정수 나눗셈
PostgreSQL에서 [[정수 / 정수]]는 **정수**입니다. [[7 / 2]]는 3입니다. 비율은 반드시 한쪽을 소수로 만듭니다.

~~~sql
round(100.0 * count(*) FILTER (WHERE ...) / count(*), 1)
~~~

> 분모가 0일 수 있으면 [[NULLIF(분모, 0)]]으로 감싸 0으로 나누기 오류를 피합니다.
`,
      follow: {
        steps: [
          { say: 'CASE로 가격대를 나눠 묶습니다. 라벨 앞에 번호를 붙이면 정렬이 쉬워집니다.', sql: `SELECT CASE WHEN price < 100 THEN '1) under 100'
            WHEN price < 500 THEN '2) 100-499'
            ELSE '3) 500+' END AS price_band,
       count(*) AS products
FROM products
GROUP BY 1
ORDER BY 1;` },
          { say: '조건부 집계로 피벗합니다. 채널(행) × 상태(열).', sql: `SELECT channel,
       count(*) FILTER (WHERE status = 'completed') AS completed,
       count(*) FILTER (WHERE status = 'cancelled') AS cancelled,
       count(*) AS total
FROM orders
GROUP BY channel
ORDER BY channel;` },
          { say: '정수 나눗셈 함정. 실행 전에 세 값을 예측하세요.', sql: `SELECT 7 / 2 AS int_div,
       7 / 2.0 AS numeric_div,
       round(100.0 * 7 / 2, 1) AS pct;` },
        ],
      },
      problems: [
        {
          id: 'f07-p1',
          prompt: '채널별 **취소율**(cancel_rate_pct)을 구하세요. 취소 주문 수 ÷ 전체 주문 수 × 100, 소수 첫째 자리 반올림. 채널 이름순.',
          columns: 'channel, cancel_rate_pct',
          ordered: true,
          hints: ["count(*) FILTER (WHERE status = 'cancelled')", '정수 나눗셈을 피하려면 100.0을 곱합니다.', 'round(…, 1)'],
          solution: `SELECT channel,
       round(100.0 * count(*) FILTER (WHERE status = 'cancelled') / count(*), 1) AS cancel_rate_pct
FROM orders
GROUP BY channel
ORDER BY channel;`,
          explain: '100.0(numeric)을 먼저 곱해 전체 식이 소수 연산이 되게 합니다. 100을 곱하면 정수 나눗셈이 되어 소수점 이하가 사라집니다.',
          wrong: [`SELECT channel, 100 * count(*) FILTER (WHERE status = 'cancelled') / count(*) AS cancel_rate_pct FROM orders GROUP BY channel ORDER BY channel`],
        },
        {
          id: 'f07-p2',
          prompt: '2025년 완료 주문을 **분기(행) × 고객 세그먼트(열)** 로 피벗하세요. quarter는 1~4 정수, 분기순.',
          columns: 'quarter, consumer_orders, business_orders',
          ordered: true,
          hints: ['orders와 customers를 조인해 segment를 가져옵니다.', 'extract(quarter FROM o.order_ts)::int', "count(*) FILTER (WHERE c.segment = 'consumer')"],
          solution: `SELECT extract(quarter FROM o.order_ts)::int AS quarter,
       count(*) FILTER (WHERE c.segment = 'consumer') AS consumer_orders,
       count(*) FILTER (WHERE c.segment = 'business') AS business_orders
FROM orders o
JOIN customers c ON c.customer_id = o.customer_id
WHERE o.status = 'completed'
  AND o.order_ts >= '2025-01-01' AND o.order_ts < '2026-01-01'
GROUP BY 1
ORDER BY 1;`,
          explain: '피벗 = GROUP BY(행 기준) + 열마다 조건부 집계. 열의 종류를 미리 알아야 한다는 것이 SQL 피벗의 한계입니다.',
        },
      ],
      paper: {
        task: `1. "status별 건수를 한 행에 가로로" 구하는 식을 두 가지 형태로 종이에 쓰세요: sum(CASE …) 형태와 FILTER 형태.
2. 아래 6행에서 취소율(%)을 손으로 계산하세요. 그리고 100 * 2 / 6 과 100.0 * 2 / 6 의 결과를 각각 적으세요.

| order | status |
|---|---|
| 1 | completed |
| 2 | cancelled |
| 3 | completed |
| 4 | completed |
| 5 | cancelled |
| 6 | pending |`,
        verify: `SELECT 100 * 2 / 6 AS integer_version, round(100.0 * 2 / 6, 1) AS numeric_version;`,
      },
      speak: {
        q: 'How do you calculate several conditional counts, like completed and cancelled orders, in a single query?',
        vocab: [['conditional aggregation', '조건부 집계'], ['single pass / single scan', '한 번의 스캔'], ['pivot', '피벗 (행을 열로)'], ['integer division', '정수 나눗셈'], ['ratio / rate', '비율'], ['decimal', '소수']],
        frames: ['I use … inside an aggregate function.', 'This way, the table is scanned only once.', 'One common mistake is …'],
        model: 'I use conditional aggregation. I put a CASE expression inside SUM, or in PostgreSQL I use COUNT with a FILTER clause. This way, the table is scanned only once, and each condition becomes its own column. This is also how we pivot rows into columns in SQL. One common mistake is integer division when calculating a rate. In PostgreSQL, an integer divided by an integer is an integer, so I multiply by 100.0 to get a decimal result.',
        ko: '조건부 집계를 씁니다. SUM 안에 CASE 식을 넣거나, PostgreSQL에서는 COUNT에 FILTER 절을 씁니다. 이렇게 하면 테이블을 한 번만 스캔하고, 각 조건이 하나의 컬럼이 됩니다. SQL에서 행을 열로 피벗하는 방법도 이것입니다. 흔한 실수는 비율을 계산할 때의 정수 나눗셈입니다. PostgreSQL에서 정수를 정수로 나누면 정수이므로, 소수 결과를 얻으려면 100.0을 곱합니다.',
      },
    },

    {
      id: 'f08-set-ops',
      title: '집합 연산과 DISTINCT',
      en: 'Set operations and DISTINCT',
      minutes: 25,
      cmu: 'L01 Relational Model',
      read: `
### 결과를 위아래로 붙이기
조인이 테이블을 **옆으로** 붙인다면, 집합 연산은 결과를 **위아래로** 붙입니다. 두 쿼리의 컬럼 수와 타입이 맞아야 합니다.

| 연산 | 의미 | 중복 |
|---|---|---|
| [[UNION]] | 합집합 | 제거 |
| [[UNION ALL]] | 그냥 이어 붙이기 | 유지 |
| [[INTERSECT]] | 양쪽 모두에 있는 행 | 제거 |
| [[EXCEPT]] | 위에는 있고 아래에는 없는 행 | 제거 |

### UNION vs UNION ALL
[[UNION]]은 중복을 지우기 위해 **정렬이나 해시 작업**을 추가로 합니다. 중복이 있을 수 없거나 중복을 남겨야 하면 **UNION ALL**이 더 빠르고 의도도 분명합니다. 기본값으로 UNION ALL을 쓰고, 중복 제거가 필요할 때만 UNION을 쓰세요.

### DISTINCT는 "행 전체"에 적용된다
[[SELECT DISTINCT a, b]]는 (a, b) 조합의 중복을 제거합니다. a만 따로 중복 제거하는 것이 아닙니다.

> 경고 신호: 조인 결과가 이상해서 DISTINCT를 붙였더니 "맞는 것처럼" 보인다면, 대부분 **조인이 행을 부풀리고 있는 것**입니다. DISTINCT로 덮지 말고 조인을 고치세요(EXISTS 또는 사전 집계).
`,
      follow: {
        steps: [
          { say: 'UNION은 중복을 제거하고 UNION ALL은 그대로 둡니다. 두 결과의 행 수 차이를 보세요.', sql: `SELECT count(*) AS union_rows FROM (
  SELECT city FROM customers WHERE country = 'CA'
  UNION
  SELECT city FROM customers WHERE country = 'US'
) s;

SELECT count(*) AS union_all_rows FROM (
  SELECT city FROM customers WHERE country = 'CA'
  UNION ALL
  SELECT city FROM customers WHERE country = 'US'
) s;` },
          { say: 'INTERSECT: web으로도 주문하고 store로도 주문한 고객.', sql: `SELECT customer_id FROM orders WHERE channel = 'web'
INTERSECT
SELECT customer_id FROM orders WHERE channel = 'store'
ORDER BY customer_id
LIMIT 10;` },
          { say: 'EXCEPT: 2025년에 사이트를 방문했지만(events) 주문은 한 번도 없는 사용자.', sql: `SELECT user_id FROM events
EXCEPT
SELECT customer_id FROM orders
ORDER BY user_id
LIMIT 10;` },
        ],
      },
      problems: [
        {
          id: 'f08-p1',
          prompt: '**web 채널로는 주문했지만 store 채널로는 한 번도 주문하지 않은** 고객의 수(cnt)를 구하세요.',
          columns: 'cnt',
          hints: ['web 고객 집합 EXCEPT store 고객 집합.', '집합 연산 결과를 FROM (…) s 로 감싸 count(*) 합니다.'],
          solution: `SELECT count(*) AS cnt
FROM (
  SELECT customer_id FROM orders WHERE channel = 'web'
  EXCEPT
  SELECT customer_id FROM orders WHERE channel = 'store'
) s;`,
          explain: 'EXCEPT는 중복을 제거하므로 고객당 한 행만 남습니다. NOT EXISTS로도 같은 답을 낼 수 있습니다.',
        },
        {
          id: 'f08-p2',
          prompt: '고객 1번의 **2025년 11월 1일 이후 활동 타임라인**을 만드세요. 주문(order_ts, kind = \'order\')과 결제(paid_at, kind = \'payment\')를 한 목록으로 합쳐 시각순(같으면 kind순)으로 정렬합니다.',
          columns: 'ts, kind',
          ordered: true,
          hints: ['두 SELECT를 UNION ALL로 잇습니다. 컬럼 수와 타입을 맞추세요.', 'payments에는 customer_id가 없으니 orders와 조인합니다.', 'ORDER BY는 집합 연산 전체의 맨 끝에 한 번만 씁니다.'],
          solution: `SELECT order_ts AS ts, 'order' AS kind
FROM orders
WHERE customer_id = 1 AND order_ts >= '2025-11-01'
UNION ALL
SELECT p.paid_at, 'payment'
FROM payments p
JOIN orders o ON o.order_id = p.order_id
WHERE o.customer_id = 1 AND p.paid_at >= '2025-11-01'
ORDER BY ts, kind;`,
          explain: '서로 다른 테이블의 사건을 하나의 타임라인으로 만드는 것은 UNION ALL의 대표적인 용도입니다. 컬럼 이름은 첫 번째 SELECT를 따릅니다.',
        },
      ],
      paper: {
        task: `A = {1, 2, 2, 3}, B = {2, 3, 4} 일 때 각 결과를 손으로 적으세요.

| 연산 | 내 답 |
|---|---|
| A UNION B | |
| A UNION ALL B | |
| A INTERSECT B | |
| A EXCEPT B | |
| B EXCEPT A | |

그리고 한 문장으로: UNION이 UNION ALL보다 느린 이유는?`,
        verify: `WITH a(x) AS (VALUES (1),(2),(2),(3)), b(x) AS (VALUES (2),(3),(4))
SELECT 'A UNION B' AS op, array_agg(x ORDER BY x) AS result FROM (SELECT x FROM a UNION SELECT x FROM b) s
UNION ALL SELECT 'A UNION ALL B', array_agg(x ORDER BY x) FROM (SELECT x FROM a UNION ALL SELECT x FROM b) s
UNION ALL SELECT 'A INTERSECT B', array_agg(x ORDER BY x) FROM (SELECT x FROM a INTERSECT SELECT x FROM b) s
UNION ALL SELECT 'A EXCEPT B', array_agg(x ORDER BY x) FROM (SELECT x FROM a EXCEPT SELECT x FROM b) s
UNION ALL SELECT 'B EXCEPT A', array_agg(x ORDER BY x) FROM (SELECT x FROM b EXCEPT SELECT x FROM a) s;`,
      },
      speak: {
        q: 'What is the difference between UNION and UNION ALL, and which one do you use by default?',
        vocab: [['combine', '합치다'], ['remove duplicates', '중복을 제거하다'], ['extra work', '추가 작업'], ['by default', '기본으로'], ['on purpose', '의도적으로'], ['hide a bug', '버그를 가리다']],
        frames: ['Both … , but …', 'Because of that, … is faster.', 'By default, I use … unless …'],
        model: 'Both combine the results of two queries vertically. UNION removes duplicate rows, but UNION ALL keeps every row. To remove duplicates, the database has to sort or hash the data, and that is extra work. Because of that, UNION ALL is faster. By default, I use UNION ALL unless I really need to remove duplicates. In the same way, I am careful with DISTINCT, because it can hide a bug in a join.',
        ko: '둘 다 두 쿼리의 결과를 세로로 합칩니다. UNION은 중복 행을 제거하지만 UNION ALL은 모든 행을 유지합니다. 중복을 제거하려면 데이터베이스가 데이터를 정렬하거나 해시해야 하고, 그것은 추가 작업입니다. 그래서 UNION ALL이 더 빠릅니다. 중복 제거가 정말 필요한 경우가 아니면 기본으로 UNION ALL을 씁니다. 같은 이유로 DISTINCT도 조심합니다. 조인의 버그를 가릴 수 있기 때문입니다.',
      },
    },
  ],
};
