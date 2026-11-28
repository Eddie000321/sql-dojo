// 쉬운 문제 — 작은 표를 눈으로 보고 푸는 연습 (코딩 테스트 사이트 형식의 쉬운 판).
// 문제마다 5~8행짜리 표가 화면에 그대로 보이고, 기대 결과도 처음부터 보여 줍니다.
// 채점할 때는 아래 표를 임시 스키마(easy)에 만들어 놓고 내 SQL을 실행한 뒤 전부 되돌립니다.
//
// 표 정의: t(이름, [[컬럼, 타입, 키], ...], [[값, ...], ...])   키: 'pk' | 'fk:부모.컬럼' | 'pk fk:부모.컬럼' | 생략
// 본문 표기는 레슨과 같습니다: **굵게**, [[인라인 코드]]. 백틱과 달러-중괄호는 쓰지 않습니다.

const t = (name, cols, rows) => ({
  name,
  cols: cols.map(([n, type, key = '']) => ({ name: n, type, pk: /\bpk\b/.test(key), fk: (/fk:(\S+)/.exec(key) || [])[1] || null })),
  rows,
});

const lit = (v) => (v === null ? 'NULL' : typeof v === 'number' ? String(v) : typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : "'" + String(v).replace(/'/g, "''") + "'");

/** 화면에 보여 주는 CREATE TABLE / INSERT 문 */
export function easyDdl(tables) {
  const out = [];
  for (const tb of tables) {
    const pks = tb.cols.filter((c) => c.pk);
    const defs = tb.cols.map((c) => {
      let d = c.name + ' ' + c.type;
      if (c.pk && pks.length === 1) d += ' PRIMARY KEY';
      if (c.fk) { const [pt, pc] = c.fk.split('.'); d += ' REFERENCES ' + pt + '(' + pc + ')'; }
      return d;
    });
    if (pks.length > 1) defs.push('PRIMARY KEY (' + pks.map((c) => c.name).join(', ') + ')');
    out.push('CREATE TABLE ' + tb.name + ' (\n  ' + defs.join(',\n  ') + '\n)');
    out.push('INSERT INTO ' + tb.name + ' VALUES\n  ' + tb.rows.map((r) => '(' + r.map(lit).join(', ') + ')').join(',\n  '));
  }
  return out.join(';\n\n') + ';';
}

/** 채점 전에 자동 실행되는 준비 SQL: 작은 표만 보이는 임시 스키마를 만듭니다. */
export const easySetup = (tables) => 'CREATE SCHEMA easy;\nSET LOCAL search_path = easy;\n' + easyDdl(tables);

// ── 표 ──────────────────────────────────────────────────────
const MENU = t('menu', [['id', 'int', 'pk'], ['name', 'text'], ['category', 'text'], ['price', 'int'], ['sold_out', 'boolean']], [
  [1, '아메리카노', 'coffee', 4500, false],
  [2, '카페라떼', 'coffee', 5000, false],
  [3, '바닐라라떼', 'coffee', 5500, true],
  [4, '녹차', 'tea', 4800, false],
  [5, '유자차', 'tea', 5200, false],
  [6, '초코라떼', 'other', 5500, false],
  [7, '레모네이드', 'other', 6000, true],
]);

const MEMBERS = t('members', [['id', 'int', 'pk'], ['name', 'text'], ['phone', 'text'], ['referrer_id', 'int', 'fk:members.id']], [
  [1, '김하늘', '010-1111-2222', null],
  [2, '이도윤', null, 1],
  [3, '박서연', '010-3333-4444', 2],
  [4, '최민준', null, 2],
  [5, '정유나', '010-5555-6666', null],
  [6, '한지호', '010-7777-8888', 1],
]);

const SALES = t('sales', [['id', 'int', 'pk'], ['store', 'text'], ['item', 'text'], ['qty', 'int'], ['amount', 'int']], [
  [1, '강남', '커피', 2, 9000],
  [2, '강남', '케이크', 1, 6500],
  [3, '강남', '커피', 1, 4500],
  [4, '홍대', '커피', 3, 13500],
  [5, '홍대', '쿠키', 2, 5000],
  [6, '판교', '커피', 1, 4500],
  [7, '강남', '쿠키', 4, 10000],
  [8, '홍대', '커피', 1, 4500],
]);

const SCORES = t('scores', [['student', 'text', 'pk'], ['class', 'text'], ['score', 'int']], [
  ['민지', 'A', 92],
  ['준호', 'A', 78],
  ['서윤', 'A', null],
  ['도현', 'B', 85],
  ['하은', 'B', 59],
  ['지우', 'B', null],
  ['태양', 'C', 67],
]);

const DEPARTMENTS = t('departments', [['id', 'int', 'pk'], ['name', 'text']], [
  [1, '개발'],
  [2, '디자인'],
  [3, '영업'],
  [4, '인사'],
]);

const EMPLOYEE_ROWS = [
  [1, '강대표', null, 9000, null],
  [2, '윤서', 1, 7000, 1],
  [3, '민재', 1, 7500, 2],
  [4, '다은', 1, 5200, 2],
  [5, '시우', 2, 6100, 1],
  [6, '예린', 2, 6400, 5],
  [7, '건우', 3, 4800, 1],
  [8, '소율', 3, 4800, 7],
];
const EMPLOYEES = t('employees', [['id', 'int', 'pk'], ['name', 'text'], ['dept_id', 'int', 'fk:departments.id'], ['salary', 'int'], ['manager_id', 'int', 'fk:employees.id']], EMPLOYEE_ROWS);
// 부서 표 없이 급여만 다루는 문제용 (dept_id는 그냥 숫자)
const EMPLOYEES_ONLY = t('employees', [['id', 'int', 'pk'], ['name', 'text'], ['dept_id', 'int'], ['salary', 'int'], ['manager_id', 'int', 'fk:employees.id']], EMPLOYEE_ROWS);

const STUDENTS = t('students', [['id', 'int', 'pk'], ['name', 'text']], [
  [1, '민지'],
  [2, '준호'],
  [3, '서윤'],
  [4, '도현'],
]);

const COURSES = t('courses', [['id', 'int', 'pk'], ['title', 'text']], [
  [10, 'SQL 기초'],
  [20, '통계'],
  [30, '파이썬'],
]);

const ENROLLMENTS = t('enrollments', [['student_id', 'int', 'pk fk:students.id'], ['course_id', 'int', 'pk fk:courses.id']], [
  [1, 10],
  [1, 20],
  [2, 10],
  [3, 20],
]);

const CUSTOMERS = t('customers', [['id', 'int', 'pk'], ['name', 'text'], ['city', 'text']], [
  [1, '가은', '서울'],
  [2, '나래', '부산'],
  [3, '다온', '서울'],
  [4, '라희', '대구'],
  [5, '마루', '부산'],
]);

const ORDER_ROWS = [
  [101, 1, '2025-03-02', 30000],
  [102, 1, '2025-03-15', 12000],
  [103, 2, '2025-03-20', 45000],
  [104, 3, '2025-04-01', 8000],
  [105, 1, '2025-04-10', 22000],
  [106, 3, '2025-04-18', 15000],
  [107, 2, '2025-05-05', 5000],
];
const ORDERS = t('orders', [['id', 'int', 'pk'], ['customer_id', 'int', 'fk:customers.id'], ['order_date', 'date'], ['amount', 'int']], ORDER_ROWS);
const ORDERS_ONLY = t('orders', [['id', 'int', 'pk'], ['customer_id', 'int'], ['order_date', 'date'], ['amount', 'int']], ORDER_ROWS);

const SIGNUPS = t('signups', [['id', 'int', 'pk'], ['email', 'text'], ['source', 'text']], [
  [1, 'a@ex.com', 'web'],
  [2, 'b@ex.com', 'app'],
  [3, 'a@ex.com', 'app'],
  [4, 'c@ex.com', 'web'],
  [5, 'b@ex.com', 'web'],
  [6, 'd@ex.com', 'app'],
  [7, 'a@ex.com', 'web'],
]);

const ONLINE = t('online_customers', [['name', 'text', 'pk']], [['가은'], ['나래'], ['다온'], ['라희']]);
const STORE = t('store_customers', [['name', 'text', 'pk']], [['다온'], ['라희'], ['마루']]);

const EXAM = t('exam', [['student', 'text', 'pk'], ['class', 'text'], ['score', 'int']], [
  ['민지', 'A', 92],
  ['준호', 'A', 78],
  ['서윤', 'A', 85],
  ['도현', 'B', 85],
  ['하은', 'B', 59],
  ['지우', 'B', 85],
  ['태양', 'C', 67],
]);

const DAILY = t('daily', [['day', 'date', 'pk'], ['visitors', 'int']], [
  ['2025-06-01', 120],
  ['2025-06-02', 150],
  ['2025-06-03', 150],
  ['2025-06-04', 90],
  ['2025-06-05', 200],
]);

// ── 문제 ────────────────────────────────────────────────────
export const EASY_GROUPS = [
  {
    id: 'g1',
    title: '고르고 정렬하기',
    en: 'Filtering and sorting',
    tip: '표 하나에서 원하는 행과 열만 꺼냅니다. WHERE로 거르고, ORDER BY로 줄 세우고, LIMIT으로 자릅니다.',
    problems: [
      {
        id: 'z01',
        title: '5천 원 이상 메뉴',
        en: 'Menu items priced 5,000 or more',
        pattern: 'WHERE · ORDER BY',
        tables: [MENU],
        prompt: '가격이 **5000원 이상**인 메뉴의 이름과 가격을 구하세요. 가격이 높은 순, 가격이 같으면 이름 오름차순.',
        columns: 'name, price',
        ordered: true,
        hints: ['조건은 [[WHERE price >= 5000]]', '정렬 기준이 둘이면 쉼표로 잇습니다: [[ORDER BY price DESC, name]]'],
        solution: `SELECT name, price
FROM menu
WHERE price >= 5000
ORDER BY price DESC, name;`,
        explain: 'WHERE가 행을 먼저 거르고, 남은 행을 ORDER BY가 정렬합니다. DESC는 바로 앞 컬럼 하나에만 붙습니다.',
        say: 'I filter the rows with WHERE, and then I sort them by price in descending order.',
        sayKo: 'WHERE로 행을 거른 다음, 가격 내림차순으로 정렬합니다.',
      },
      {
        id: 'z02',
        title: '팔 수 있는 커피와 차',
        en: 'Available coffee and tea',
        pattern: 'IN · AND · boolean',
        tables: [MENU],
        prompt: '카테고리가 **coffee 또는 tea**이고 **품절이 아닌**(sold_out이 false) 메뉴의 이름을 이름 오름차순으로 구하세요.',
        columns: 'name',
        ordered: true,
        hints: ["여러 값 중 하나와 같은지: [[category IN ('coffee', 'tea')]]", 'boolean 컬럼은 [[NOT sold_out]] 처럼 그대로 조건에 씁니다.'],
        solution: `SELECT name
FROM menu
WHERE category IN ('coffee', 'tea')
  AND NOT sold_out
ORDER BY name;`,
        explain: 'IN은 OR 여러 개를 줄여 쓴 것입니다. OR와 AND를 섞으면 AND가 먼저 묶여서 괄호 없이는 엉뚱한 결과가 나옵니다. IN을 쓰면 그 실수를 피할 수 있습니다.',
        say: 'I use IN to match several values, and I add NOT sold_out to keep only the available items.',
        sayKo: 'IN으로 여러 값을 한 번에 비교하고, NOT sold_out을 더해 팔 수 있는 메뉴만 남깁니다.',
        wrong: [`SELECT name FROM menu WHERE category = 'coffee' OR category = 'tea' AND NOT sold_out ORDER BY name`],
      },
      {
        id: 'z03',
        title: '가장 싼 라떼 두 잔',
        en: 'The two cheapest lattes',
        pattern: 'LIKE · LIMIT',
        tables: [MENU],
        prompt: "이름에 **'라떼'**가 들어가는 메뉴 중 가격이 낮은 순으로 **2개**만 구하세요. 가격이 같으면 이름 오름차순.",
        columns: 'name, price',
        ordered: true,
        hints: ["부분 일치는 [[name LIKE '%라떼%']] — %는 아무 글자 0개 이상을 뜻합니다.", '상위 N개는 ORDER BY 뒤에 [[LIMIT N]]'],
        solution: `SELECT name, price
FROM menu
WHERE name LIKE '%라떼%'
ORDER BY price, name
LIMIT 2;`,
        explain: 'LIMIT은 정렬이 끝난 뒤에 적용됩니다. 동점이 있을 때 결과가 매번 같으려면 정렬 기준을 끝까지 적어야 합니다.',
        say: 'I match the name with LIKE, sort by price, and keep the first two rows with LIMIT.',
        sayKo: 'LIKE로 이름을 맞추고, 가격으로 정렬한 뒤 LIMIT으로 앞의 두 행만 남깁니다.',
      },
      {
        id: 'z04',
        title: '10% 할인 가격',
        en: 'Ten percent off',
        pattern: '계산 컬럼 · 별칭',
        tables: [MENU],
        prompt: '품절이 아닌 메뉴의 이름, 원래 가격, **10% 할인한 가격**(sale_price)을 구하세요.',
        columns: 'name, price, sale_price',
        hints: ['SELECT 안에서 계산할 수 있습니다: [[price * 0.9]]', '계산한 컬럼에는 [[AS sale_price]] 로 이름을 붙입니다.'],
        solution: `SELECT name, price, round(price * 0.9) AS sale_price
FROM menu
WHERE NOT sold_out;`,
        explain: 'SELECT는 컬럼을 그대로 꺼낼 뿐 아니라 계산한 값도 만들 수 있고, AS로 이름(별칭)을 붙입니다. 원본 테이블은 바뀌지 않습니다.',
        say: 'I compute a new column in SELECT and give it a name with AS. The table itself does not change.',
        sayKo: 'SELECT에서 새 컬럼을 계산하고 AS로 이름을 붙입니다. 테이블 자체는 바뀌지 않습니다.',
      },
    ],
  },
  {
    id: 'g2',
    title: 'NULL 다루기',
    en: 'Working with NULL',
    tip: 'NULL은 0도 빈 글자도 아닌 "모름"입니다. 비교하면 참도 거짓도 아닌 결과가 나와서 행이 조용히 사라집니다.',
    problems: [
      {
        id: 'z05',
        title: '연락처 없는 회원',
        en: 'Members without a phone number',
        pattern: 'IS NULL',
        tables: [MEMBERS],
        prompt: '전화번호(phone)가 **등록되지 않은** 회원의 id와 이름을 구하세요.',
        columns: 'id, name',
        hints: ['NULL은 = 로 비교할 수 없습니다. [[phone = NULL]] 을 먼저 실행해서 0행이 나오는 것을 확인해 보세요.', '[[WHERE phone IS NULL]]'],
        solution: `SELECT id, name
FROM members
WHERE phone IS NULL;`,
        explain: 'NULL은 "모름"이라서 phone = NULL 은 참도 거짓도 아닌 UNKNOWN이 되고, WHERE는 그런 행을 버립니다. 그래서 IS NULL 이라는 전용 문법이 있습니다.',
        say: 'NULL means unknown, so I cannot compare it with the equals sign. I use IS NULL instead.',
        sayKo: 'NULL은 "모름"이라서 등호로 비교할 수 없습니다. 대신 IS NULL을 씁니다.',
        wrong: [`SELECT id, name FROM members WHERE phone = NULL`],
      },
      {
        id: 'z06',
        title: "빈칸을 '미등록'으로",
        en: 'Replace NULL with a default',
        pattern: 'COALESCE',
        tables: [MEMBERS],
        prompt: "모든 회원의 이름과 전화번호를 구하되, 전화번호가 없으면 **'미등록'**이라고 표시하세요. 결과 컬럼 이름은 name, phone 입니다.",
        columns: 'name, phone',
        hints: ['[[COALESCE(a, b)]] 는 a가 NULL이면 b를 돌려줍니다.', "[[COALESCE(phone, '미등록') AS phone]]"],
        solution: `SELECT name, COALESCE(phone, '미등록') AS phone
FROM members;`,
        explain: 'COALESCE는 괄호 안에서 NULL이 아닌 첫 번째 값을 돌려줍니다. 보고서에서 빈칸을 기본값으로 채울 때 가장 자주 씁니다.',
        say: 'COALESCE returns the first value that is not NULL, so I use it to show a default value.',
        sayKo: 'COALESCE는 NULL이 아닌 첫 번째 값을 돌려주므로, 기본값을 보여 줄 때 씁니다.',
      },
      {
        id: 'z07',
        title: '2번이 추천하지 않은 회원',
        en: 'Not referred by member 2',
        pattern: 'NULL 함정',
        tables: [MEMBERS],
        prompt: '추천인(referrer_id)이 **2번 회원이 아닌** 회원의 이름을 구하세요. **추천인이 없는 회원도 포함**해야 합니다.',
        columns: 'name',
        hints: ['[[WHERE referrer_id <> 2]] 만 쓰면 추천인이 NULL인 회원이 빠집니다. 먼저 실행해서 몇 행이 나오는지 보세요.', '[[OR referrer_id IS NULL]] 을 더하거나, [[referrer_id IS DISTINCT FROM 2]] 를 씁니다.'],
        solution: `SELECT name
FROM members
WHERE referrer_id <> 2
   OR referrer_id IS NULL;`,
        explain: 'NULL <> 2 의 결과는 TRUE가 아니라 UNKNOWN입니다. "같지 않다"를 물을 때 NULL인 행은 조용히 사라지므로 따로 챙겨야 합니다. IS DISTINCT FROM은 NULL을 보통 값처럼 비교합니다.',
        say: 'Comparing NULL with a value gives unknown, so those rows are dropped. I add OR referrer_id IS NULL to keep them.',
        sayKo: 'NULL을 값과 비교하면 "모름"이 되어 그 행이 빠집니다. OR referrer_id IS NULL을 더해 남깁니다.',
        wrong: [`SELECT name FROM members WHERE referrer_id <> 2`],
      },
    ],
  },
  {
    id: 'g3',
    title: '집계와 GROUP BY',
    en: 'Aggregation and GROUP BY',
    tip: '"~별로"라는 말이 나오면 GROUP BY 입니다. 여러 행을 묶어 한 행으로 요약합니다.',
    problems: [
      {
        id: 'z08',
        title: '전체 요약 한 줄',
        en: 'One-row summary',
        pattern: '집계 함수',
        tables: [SALES],
        prompt: '판매 기록 전체를 **한 행**으로 요약하세요: 판매 건수(orders), 금액 합계(total), 평균 금액(avg_amount, 정수로 반올림).',
        columns: 'orders, total, avg_amount',
        hints: ['[[count(*)]], [[sum(amount)]], [[avg(amount)]]', '반올림은 [[round(avg(amount))]]'],
        solution: `SELECT count(*) AS orders,
       sum(amount) AS total,
       round(avg(amount)) AS avg_amount
FROM sales;`,
        explain: 'GROUP BY 없이 집계 함수를 쓰면 테이블 전체가 한 그룹이 되어 결과는 항상 한 행입니다.',
        say: 'Without GROUP BY, aggregate functions treat the whole table as one group and return a single row.',
        sayKo: 'GROUP BY가 없으면 집계 함수는 테이블 전체를 한 그룹으로 보고 한 행을 돌려줍니다.',
      },
      {
        id: 'z09',
        title: '매장별 매출',
        en: 'Revenue per store',
        pattern: 'GROUP BY',
        tables: [SALES],
        prompt: '매장(store)별 금액 합계(total)를 구하세요. 합계가 큰 순.',
        columns: 'store, total',
        ordered: true,
        hints: ['"매장별"이므로 [[GROUP BY store]]', 'SELECT에는 GROUP BY에 쓴 컬럼과 집계 함수만 올 수 있습니다.'],
        solution: `SELECT store, sum(amount) AS total
FROM sales
GROUP BY store
ORDER BY total DESC;`,
        explain: 'GROUP BY store는 같은 매장의 행을 한 묶음으로 만들고, sum은 묶음마다 한 번씩 계산됩니다. 결과 행 수는 그룹 수와 같습니다.',
        say: 'I group the rows by store and sum the amount for each group.',
        sayKo: '행을 매장별로 묶고, 그룹마다 금액을 더합니다.',
      },
      {
        id: 'z10',
        title: '바쁜 매장만',
        en: 'Stores with at least three sales',
        pattern: 'HAVING',
        tables: [SALES],
        prompt: '판매 건수가 **3건 이상**인 매장과 그 건수(orders)를 구하세요. 매장 이름 오름차순.',
        columns: 'store, orders',
        ordered: true,
        hints: ['집계 결과에 대한 조건은 WHERE가 아니라 HAVING에 씁니다.', '[[HAVING count(*) >= 3]]'],
        solution: `SELECT store, count(*) AS orders
FROM sales
GROUP BY store
HAVING count(*) >= 3
ORDER BY store;`,
        explain: 'WHERE는 그룹을 만들기 전에 행을 거르고, HAVING은 그룹을 만든 뒤에 그룹을 거릅니다. count(*) 같은 조건은 그룹이 있어야 계산되므로 HAVING에만 쓸 수 있습니다.',
        say: 'WHERE filters rows before grouping, and HAVING filters groups after grouping.',
        sayKo: 'WHERE는 묶기 전에 행을 거르고, HAVING은 묶은 뒤에 그룹을 거릅니다.',
      },
      {
        id: 'z11',
        title: '학생 수와 제출자 수',
        en: 'Students versus submissions',
        pattern: 'count(*) 와 count(컬럼)',
        tables: [SCORES],
        prompt: '반(class)별로 **학생 수**(students)와 **점수를 제출한 학생 수**(submitted)를 구하세요. 점수가 NULL이면 미제출입니다. 반 이름 오름차순.',
        columns: 'class, students, submitted',
        ordered: true,
        hints: ['[[count(*)]] 는 행 수를 셉니다.', '[[count(score)]] 는 score가 NULL이 아닌 행만 셉니다.'],
        solution: `SELECT class,
       count(*) AS students,
       count(score) AS submitted
FROM scores
GROUP BY class
ORDER BY class;`,
        explain: 'count(*)와 count(컬럼)의 차이는 NULL입니다. 집계 함수는 NULL을 건너뛰므로, 이 차이를 이용하면 "값이 있는 행"을 따로 셀 수 있습니다.',
        say: 'COUNT star counts all rows, but COUNT of a column skips the NULL values.',
        sayKo: 'COUNT(*)는 모든 행을 세지만, COUNT(컬럼)은 NULL 값을 건너뜁니다.',
        wrong: [`SELECT class, count(*) AS students, count(*) AS submitted FROM scores GROUP BY class ORDER BY class`],
      },
      {
        id: 'z12',
        title: '매장이 파는 상품 가짓수',
        en: 'Distinct items per store',
        pattern: 'count(DISTINCT)',
        tables: [SALES],
        prompt: '매장별로 **서로 다른 상품**(item)이 몇 가지 팔렸는지(items) 구하세요.',
        columns: 'store, items',
        hints: ['같은 상품이 여러 번 팔렸어도 한 번만 세야 합니다.', '[[count(DISTINCT item)]]'],
        solution: `SELECT store, count(DISTINCT item) AS items
FROM sales
GROUP BY store;`,
        explain: 'count(item)은 판매 건수를, count(DISTINCT item)은 가짓수를 셉니다. "몇 명", "몇 종류"처럼 고유한 개수를 물으면 DISTINCT가 필요합니다.',
        say: 'COUNT DISTINCT counts each different value only once.',
        sayKo: 'COUNT DISTINCT는 서로 다른 값을 한 번씩만 셉니다.',
        wrong: [`SELECT store, count(item) AS items FROM sales GROUP BY store`],
      },
    ],
  },
  {
    id: 'g4',
    title: 'JOIN — 표 두 개 잇기',
    en: 'Joining tables',
    tip: '표의 FK 화살표를 따라가는 것이 JOIN입니다. 먼저 어느 컬럼이 어느 컬럼을 가리키는지 표에서 찾으세요.',
    problems: [
      {
        id: 'z13',
        title: '직원과 부서 이름',
        en: 'Employees with their department',
        pattern: 'INNER JOIN',
        tables: [DEPARTMENTS, EMPLOYEES],
        prompt: '부서가 있는 직원의 이름(employee)과 부서 이름(department)을 구하세요.',
        columns: 'employee, department',
        hints: ['employees.dept_id 가 departments.id 를 가리킵니다.', '[[FROM employees e JOIN departments d ON d.id = e.dept_id]]', '두 표에 모두 name이 있으니 e.name, d.name 으로 구분하고 AS로 이름을 붙입니다.'],
        solution: `SELECT e.name AS employee, d.name AS department
FROM employees e
JOIN departments d ON d.id = e.dept_id;`,
        explain: 'JOIN은 FK와 PK 값이 같은 행끼리 짝을 지어 줍니다. INNER JOIN은 짝이 있는 행만 남기므로, 부서가 없는 강대표는 결과에 없습니다.',
        say: 'I join employees to departments on the foreign key. An inner join keeps only the rows that have a match.',
        sayKo: '외래 키로 직원과 부서를 조인합니다. 내부 조인은 짝이 있는 행만 남깁니다.',
      },
      {
        id: 'z14',
        title: '부서 없는 직원도 함께',
        en: 'Keep employees without a department',
        pattern: 'LEFT JOIN',
        tables: [DEPARTMENTS, EMPLOYEES],
        prompt: '**모든 직원**의 이름(employee)과 부서 이름(department)을 구하세요. 부서가 없는 직원은 부서 이름이 NULL로 나와야 합니다.',
        columns: 'employee, department',
        hints: ['INNER JOIN은 짝이 없는 직원을 버립니다.', '[[LEFT JOIN]] 은 왼쪽 표(employees)의 행을 전부 남기고, 짝이 없으면 오른쪽을 NULL로 채웁니다.'],
        solution: `SELECT e.name AS employee, d.name AS department
FROM employees e
LEFT JOIN departments d ON d.id = e.dept_id;`,
        explain: 'LEFT JOIN은 "왼쪽은 전부, 오른쪽은 있으면"입니다. 결과가 8행(직원 수)인지 세어 보세요. 조인 뒤 행 수를 확인하는 습관이 실수를 막습니다.',
        say: 'A left join keeps every row from the left table and fills the right side with NULL when there is no match.',
        sayKo: '왼쪽 조인은 왼쪽 표의 모든 행을 남기고, 짝이 없으면 오른쪽을 NULL로 채웁니다.',
        wrong: [`SELECT e.name AS employee, d.name AS department FROM employees e JOIN departments d ON d.id = e.dept_id`],
      },
      {
        id: 'z15',
        title: '부서별 인원 (0명도)',
        en: 'Headcount per department, including zero',
        pattern: 'LEFT JOIN + count',
        tables: [DEPARTMENTS, EMPLOYEES],
        prompt: '**모든 부서**의 이름(department)과 직원 수(headcount)를 구하세요. 직원이 없는 부서는 **0**으로 나와야 합니다. 인원이 많은 순, 같으면 부서 이름 오름차순.',
        columns: 'department, headcount',
        ordered: true,
        hints: ['부서가 기준이므로 departments를 왼쪽에 두고 LEFT JOIN 합니다.', '직원이 없는 부서는 LEFT JOIN 뒤에 직원 쪽 컬럼이 전부 NULL인 행 하나로 남습니다.', '[[count(*)]] 는 그 행도 1로 셉니다. [[count(e.id)]] 로 세어야 0이 됩니다.'],
        solution: `SELECT d.name AS department, count(e.id) AS headcount
FROM departments d
LEFT JOIN employees e ON e.dept_id = d.id
GROUP BY d.name
ORDER BY headcount DESC, department;`,
        explain: '"0건도 보여 달라"는 요구는 항상 LEFT JOIN + count(오른쪽 표의 컬럼) 조합입니다. count(*)를 쓰면 빈 부서가 1명으로 나오는 것이 가장 흔한 실수입니다.',
        say: 'I start from departments and left join employees. Then I count the employee id, so empty departments show zero.',
        sayKo: '부서에서 출발해 직원을 왼쪽 조인합니다. 그리고 직원 id를 세어서 빈 부서가 0으로 나오게 합니다.',
        wrong: [`SELECT d.name AS department, count(*) AS headcount FROM departments d LEFT JOIN employees e ON e.dept_id = d.id GROUP BY d.name ORDER BY headcount DESC, department`],
      },
      {
        id: 'z16',
        title: '누가 무슨 과목을 듣나',
        en: 'Students and their courses',
        pattern: '연결 테이블 · JOIN 두 번',
        tables: [STUDENTS, COURSES, ENROLLMENTS],
        prompt: '수강 신청(enrollments) 기록을 이용해 학생 이름(student)과 과목 이름(course)을 구하세요. 학생 이름, 과목 이름 오름차순.',
        columns: 'student, course',
        ordered: true,
        hints: ['enrollments의 한 행은 "학생 한 명이 과목 하나를 듣는다"는 사실입니다.', 'enrollments에서 출발해 students와 courses를 각각 JOIN 합니다.', '[[JOIN students s ON s.id = e.student_id JOIN courses c ON c.id = e.course_id]]'],
        solution: `SELECT s.name AS student, c.title AS course
FROM enrollments e
JOIN students s ON s.id = e.student_id
JOIN courses c ON c.id = e.course_id
ORDER BY student, course;`,
        explain: '학생과 과목은 다대다(N:M) 관계라서 가운데에 연결 테이블 enrollments가 있습니다. 연결 테이블에서 출발해 양쪽으로 한 번씩 JOIN 하면 됩니다.',
        say: 'Students and courses have a many-to-many relationship, so I go through the enrollments table and join both sides.',
        sayKo: '학생과 과목은 다대다 관계라서, 수강 신청 표를 거쳐 양쪽을 조인합니다.',
      },
    ],
  },
  {
    id: 'g5',
    title: '있는 것 · 없는 것 찾기',
    en: 'Finding what exists and what is missing',
    tip: '"한 번도 ~하지 않은", "한 번이라도 ~한"을 묻는 문제입니다. 면접에서 가장 자주 나오는 유형입니다.',
    problems: [
      {
        id: 'z17',
        title: '주문한 적 없는 고객',
        en: 'Customers who never ordered',
        pattern: 'anti-join',
        tables: [CUSTOMERS, ORDERS],
        prompt: '**한 번도 주문하지 않은** 고객의 이름을 구하세요.',
        columns: 'name',
        hints: ['방법 1: LEFT JOIN 한 뒤 [[WHERE o.id IS NULL]] — 짝이 없는 행만 남깁니다.', '방법 2: [[WHERE NOT EXISTS (SELECT 1 FROM orders o WHERE o.customer_id = c.id)]]'],
        solution: `SELECT c.name
FROM customers c
WHERE NOT EXISTS (
  SELECT 1 FROM orders o WHERE o.customer_id = c.id
);`,
        explain: '"없는 것 찾기"를 anti-join이라고 부릅니다. LEFT JOIN + IS NULL 과 NOT EXISTS 두 가지가 표준 답입니다. NOT IN은 서브쿼리에 NULL이 섞이면 0행이 되는 함정이 있어 피합니다.',
        say: 'This is an anti-join. I keep the customers for whom no matching order exists.',
        sayKo: '이것은 안티 조인입니다. 짝이 되는 주문이 없는 고객만 남깁니다.',
      },
      {
        id: 'z18',
        title: '주문한 적 있는 고객',
        en: 'Customers who ordered at least once',
        pattern: 'semi-join',
        tables: [CUSTOMERS, ORDERS],
        prompt: '**한 번이라도 주문한** 고객의 이름을 **중복 없이** 구하세요.',
        columns: 'name',
        hints: ['그냥 JOIN 하면 주문 건수만큼 이름이 반복됩니다. 먼저 실행해서 확인해 보세요.', 'EXISTS는 짝이 "있는지"만 보므로 행이 늘어나지 않습니다. 또는 [[SELECT DISTINCT]].'],
        solution: `SELECT c.name
FROM customers c
WHERE EXISTS (
  SELECT 1 FROM orders o WHERE o.customer_id = c.id
);`,
        explain: '1:N 관계에서 "1" 쪽을 "N" 쪽과 조인하면 행이 N배로 늘어납니다. 있는지만 알고 싶을 때는 EXISTS(semi-join)가 의도를 가장 정확히 표현합니다.',
        say: 'I use EXISTS because I only need to know whether an order exists, not how many.',
        sayKo: '주문이 몇 건인지가 아니라 있는지만 알면 되므로 EXISTS를 씁니다.',
        wrong: [`SELECT c.name FROM customers c JOIN orders o ON o.customer_id = c.id`],
      },
      {
        id: 'z19',
        title: '고객별 주문 요약 (0건 포함)',
        en: 'Order summary per customer, including zero',
        pattern: 'LEFT JOIN · COALESCE',
        tables: [CUSTOMERS, ORDERS],
        prompt: '**모든 고객**의 이름, 주문 건수(orders), 주문 금액 합계(total)를 구하세요. 주문이 없는 고객은 건수와 합계가 모두 **0**이어야 합니다. 합계가 큰 순, 같으면 이름 오름차순.',
        columns: 'name, orders, total',
        ordered: true,
        hints: ['고객이 기준이므로 customers를 왼쪽에 두고 LEFT JOIN 합니다.', '건수는 [[count(o.id)]] — 주문이 없으면 0.', '합계는 주문이 없으면 NULL이 됩니다: [[COALESCE(sum(o.amount), 0)]]'],
        solution: `SELECT c.name,
       count(o.id) AS orders,
       COALESCE(sum(o.amount), 0) AS total
FROM customers c
LEFT JOIN orders o ON o.customer_id = c.id
GROUP BY c.id, c.name
ORDER BY total DESC, c.name;`,
        explain: 'count는 셀 것이 없으면 0을 주지만, sum은 더할 것이 없으면 NULL을 줍니다. 그래서 "0건 포함" 보고서에서는 sum을 COALESCE로 감쌉니다.',
        say: 'I left join orders to customers, count the order id, and use COALESCE to turn a NULL sum into zero.',
        sayKo: '고객에 주문을 왼쪽 조인하고, 주문 id를 세고, COALESCE로 NULL 합계를 0으로 바꿉니다.',
        wrong: [`SELECT c.name, count(o.id) AS orders, sum(o.amount) AS total FROM customers c LEFT JOIN orders o ON o.customer_id = c.id GROUP BY c.id, c.name ORDER BY total DESC, c.name`],
      },
    ],
  },
  {
    id: 'g6',
    title: '자기 자신과 조인 · 서브쿼리',
    en: 'Self-joins and subqueries',
    tip: '같은 표를 두 번 쓰거나, 쿼리 안에 작은 쿼리를 넣습니다. 안쪽 쿼리를 먼저 따로 실행해 보면 쉬워집니다.',
    problems: [
      {
        id: 'z20',
        title: '매니저보다 많이 버는 직원',
        en: 'Employees who earn more than their manager',
        pattern: 'self-join',
        tables: [EMPLOYEES_ONLY],
        prompt: '자기 **매니저보다 급여가 높은** 직원의 이름(employee)과 매니저 이름(manager)을 구하세요.',
        columns: 'employee, manager',
        hints: ['같은 표를 두 번 씁니다: 한 번은 직원(e), 한 번은 매니저(m).', '[[JOIN employees m ON m.id = e.manager_id]]', '[[WHERE e.salary > m.salary]]'],
        solution: `SELECT e.name AS employee, m.name AS manager
FROM employees e
JOIN employees m ON m.id = e.manager_id
WHERE e.salary > m.salary;`,
        explain: 'manager_id는 같은 표의 id를 가리키는 FK입니다. 표에 별칭을 두 개 붙이면 서로 다른 표처럼 조인할 수 있습니다. 이것이 self-join입니다.',
        say: 'I join the employees table to itself: one copy is the employee and the other copy is the manager.',
        sayKo: '직원 표를 자기 자신과 조인합니다. 한쪽은 직원이고 다른 쪽은 매니저입니다.',
      },
      {
        id: 'z21',
        title: '평균보다 많이 받는 직원',
        en: 'Above-average salaries',
        pattern: '값 하나를 돌려주는 서브쿼리',
        tables: [EMPLOYEES_ONLY],
        prompt: '전체 평균 급여보다 **급여가 높은** 직원의 이름과 급여를 구하세요. 급여가 높은 순.',
        columns: 'name, salary',
        ordered: true,
        hints: ['[[WHERE salary > avg(salary)]] 는 오류입니다. WHERE에는 집계 함수를 쓸 수 없습니다.', '평균을 구하는 쿼리를 괄호 안에 넣습니다: [[(SELECT avg(salary) FROM employees)]]'],
        solution: `SELECT name, salary
FROM employees
WHERE salary > (SELECT avg(salary) FROM employees)
ORDER BY salary DESC;`,
        explain: '괄호 안의 쿼리가 먼저 값 하나(평균 6350)를 만들고, 바깥 쿼리는 그 값을 상수처럼 씁니다. 값 하나를 돌려주는 서브쿼리를 scalar subquery라고 합니다.',
        say: 'The subquery returns one value, the average salary, and the outer query compares each row with it.',
        sayKo: '서브쿼리가 평균 급여라는 값 하나를 돌려주고, 바깥 쿼리가 각 행을 그 값과 비교합니다.',
      },
      {
        id: 'z22',
        title: '부서별 최고 급여자',
        en: 'Top earner in each department',
        pattern: '상관 서브쿼리',
        tables: [DEPARTMENTS, EMPLOYEES],
        prompt: '부서마다 **급여가 가장 높은** 직원의 부서 이름(department), 이름(name), 급여(salary)를 구하세요. 동점이면 모두 포함합니다. 부서가 없는 직원은 제외합니다.',
        columns: 'department, name, salary',
        hints: ['먼저 "내 부서의 최고 급여"를 구하는 서브쿼리를 생각합니다: [[SELECT max(e2.salary) FROM employees e2 WHERE e2.dept_id = e.dept_id]]', '바깥 쿼리에서 [[WHERE e.salary = (그 서브쿼리)]]', 'GROUP BY로 max(name)을 뽑으면 이름과 급여가 서로 다른 사람의 것이 됩니다.'],
        solution: `SELECT d.name AS department, e.name, e.salary
FROM employees e
JOIN departments d ON d.id = e.dept_id
WHERE e.salary = (
  SELECT max(e2.salary)
  FROM employees e2
  WHERE e2.dept_id = e.dept_id
);`,
        explain: '안쪽 쿼리가 바깥 행의 값(e.dept_id)을 참조하므로 행마다 다시 계산됩니다. 이것을 상관 서브쿼리(correlated subquery)라고 합니다. "그룹마다 최댓값을 가진 행" 문제의 기본형입니다.',
        say: 'For each employee, the subquery finds the highest salary in the same department, and I keep the rows that are equal to it.',
        sayKo: '직원마다 서브쿼리가 같은 부서의 최고 급여를 찾고, 그 값과 같은 행만 남깁니다.',
        wrong: [`SELECT d.name AS department, max(e.name) AS name, max(e.salary) AS salary FROM employees e JOIN departments d ON d.id = e.dept_id GROUP BY d.name`],
      },
      {
        id: 'z23',
        title: '두 번째로 높은 급여',
        en: 'Second highest salary',
        pattern: '최댓값 아래의 최댓값',
        tables: [EMPLOYEES_ONLY],
        prompt: '**두 번째로 높은 급여** 값(second_salary)을 한 행으로 구하세요. 같은 급여는 한 번만 셉니다.',
        columns: 'second_salary',
        hints: ['가장 높은 급여는 [[(SELECT max(salary) FROM employees)]] 입니다.', '그보다 작은 급여들 중의 최댓값이 두 번째입니다.', '다른 방법: [[SELECT DISTINCT salary ... ORDER BY salary DESC LIMIT 1 OFFSET 1]]'],
        solution: `SELECT max(salary) AS second_salary
FROM employees
WHERE salary < (SELECT max(salary) FROM employees);`,
        explain: '문제를 두 단계로 나눕니다. ① 가장 큰 값을 구한다 ② 그보다 작은 것 중 가장 큰 값을 구한다. 어려워 보이는 문제도 "먼저 무엇을 구해야 하나"로 쪼개면 서브쿼리가 됩니다.',
        say: 'First I find the highest salary, and then I take the maximum of all salaries below it.',
        sayKo: '먼저 가장 높은 급여를 찾고, 그보다 낮은 급여들 중의 최댓값을 구합니다.',
        wrong: [`SELECT max(salary) AS second_salary FROM employees`],
      },
    ],
  },
  {
    id: 'g7',
    title: 'CASE와 조건부 집계',
    en: 'CASE and conditional aggregation',
    tip: 'CASE는 SQL의 if 입니다. 집계 함수와 합치면 한 번의 GROUP BY로 여러 조건을 나란히 셀 수 있습니다.',
    problems: [
      {
        id: 'z24',
        title: '등급 매기기',
        en: 'Assign a grade',
        pattern: 'CASE',
        tables: [SCORES],
        prompt: '학생마다 등급(grade)을 매기세요: 90점 이상 **A**, 70점 이상 **B**, 그 밖은 **C**, 점수가 없으면 **미제출**.',
        columns: 'student, grade',
        hints: ['[[CASE WHEN 조건 THEN 값 WHEN 조건 THEN 값 ELSE 값 END]]', 'CASE는 위에서부터 차례로 검사하고 처음 맞는 줄에서 멈춥니다.', 'NULL은 어떤 비교에도 참이 되지 않아 ELSE로 떨어집니다. NULL 검사를 맨 위에 두세요.'],
        solution: `SELECT student,
       CASE
         WHEN score IS NULL THEN '미제출'
         WHEN score >= 90 THEN 'A'
         WHEN score >= 70 THEN 'B'
         ELSE 'C'
       END AS grade
FROM scores;`,
        explain: 'CASE는 조건을 순서대로 검사합니다. 그래서 90 이상을 먼저 쓰면 70 이상 줄은 "70~89"만 받게 됩니다. NULL을 먼저 걸러 두지 않으면 미제출이 C가 됩니다.',
        say: 'CASE checks the conditions from top to bottom and returns the first match, so I test for NULL first.',
        sayKo: 'CASE는 조건을 위에서 아래로 검사해 처음 맞는 값을 돌려주므로, NULL부터 검사합니다.',
        wrong: [`SELECT student, CASE WHEN score >= 90 THEN 'A' WHEN score >= 70 THEN 'B' ELSE 'C' END AS grade FROM scores`],
      },
      {
        id: 'z25',
        title: '반별 합격 · 불합격 수',
        en: 'Pass and fail counts per class',
        pattern: '조건부 집계',
        tables: [SCORES],
        prompt: '반별로 **합격**(60점 이상) 인원(passed)과 **불합격**(60점 미만) 인원(failed)을 구하세요. 미제출은 어느 쪽에도 세지 않습니다. 반 이름 오름차순.',
        columns: 'class, passed, failed',
        ordered: true,
        hints: ['한 번의 GROUP BY로 조건이 다른 집계 두 개를 나란히 구합니다.', '[[count(*) FILTER (WHERE score >= 60)]]', '다른 방법: [[sum(CASE WHEN score >= 60 THEN 1 ELSE 0 END)]]'],
        solution: `SELECT class,
       count(*) FILTER (WHERE score >= 60) AS passed,
       count(*) FILTER (WHERE score < 60) AS failed
FROM scores
GROUP BY class
ORDER BY class;`,
        explain: '조건별 개수를 "옆으로" 펼치는 것을 조건부 집계라고 합니다. FILTER는 PostgreSQL의 깔끔한 문법이고, sum(CASE …)는 어느 데이터베이스에서나 됩니다. 둘 다 말할 수 있으면 좋습니다.',
        say: 'I use one GROUP BY and two conditional counts, one for each condition.',
        sayKo: 'GROUP BY 한 번과 조건부 집계 두 개를 써서 조건마다 따로 셉니다.',
      },
      {
        id: 'z26',
        title: '반별 제출률',
        en: 'Submission rate per class',
        pattern: '비율 · 정수 나눗셈',
        tables: [SCORES],
        prompt: '반별 **제출률**(submit_rate)을 퍼센트로 구하세요: 제출자 수 ÷ 학생 수 × 100, 소수 첫째 자리까지. 반 이름 오름차순.',
        columns: 'class, submit_rate',
        ordered: true,
        hints: ['제출자 수는 [[count(score)]], 학생 수는 [[count(*)]]', '정수 ÷ 정수는 소수점이 버려집니다. [[100.0]] 을 곱해 먼저 소수로 만드세요.', '[[round(값, 1)]]'],
        solution: `SELECT class,
       round(100.0 * count(score) / count(*), 1) AS submit_rate
FROM scores
GROUP BY class
ORDER BY class;`,
        explain: 'PostgreSQL에서 2 / 3 은 0 입니다. 비율을 구할 때 가장 흔한 버그이므로, 분자에 100.0 처럼 소수를 먼저 곱하는 습관을 들이세요.',
        say: 'Integer division drops the decimals, so I multiply by 100.0 first and then round the result.',
        sayKo: '정수 나눗셈은 소수점을 버리므로, 먼저 100.0을 곱한 뒤 결과를 반올림합니다.',
        wrong: [`SELECT class, 100 * count(score) / count(*) AS submit_rate FROM scores GROUP BY class ORDER BY class`],
      },
    ],
  },
  {
    id: 'g8',
    title: '중복과 집합',
    en: 'Duplicates and set operations',
    tip: '중복을 찾고, 지우고, 두 결과를 합치거나 뺍니다.',
    problems: [
      {
        id: 'z27',
        title: '중복 가입 이메일',
        en: 'Duplicate emails',
        pattern: 'GROUP BY + HAVING',
        tables: [SIGNUPS],
        prompt: '**두 번 이상** 가입한 이메일과 가입 횟수(times)를 구하세요. 횟수가 많은 순.',
        columns: 'email, times',
        ordered: true,
        hints: ['이메일별로 묶어 개수를 셉니다.', '[[HAVING count(*) > 1]]'],
        solution: `SELECT email, count(*) AS times
FROM signups
GROUP BY email
HAVING count(*) > 1
ORDER BY times DESC;`,
        explain: '"중복 찾기"는 언제나 같은 모양입니다: 중복을 판단할 컬럼으로 GROUP BY 하고 HAVING count(*) > 1. 데이터 품질 점검의 첫 번째 쿼리입니다.',
        say: 'I group by email and keep the groups that have more than one row.',
        sayKo: '이메일로 묶고, 행이 둘 이상인 그룹만 남깁니다.',
      },
      {
        id: 'z28',
        title: '이메일마다 첫 가입만',
        en: 'Keep the first signup per email',
        pattern: '중복 제거',
        tables: [SIGNUPS],
        prompt: '이메일마다 **가장 먼저 가입한 기록**(id가 가장 작은 행)의 id와 이메일을 구하세요. id 오름차순.',
        columns: 'id, email',
        ordered: true,
        hints: ['이메일별로 묶고 그 안에서 가장 작은 id를 고릅니다: [[min(id)]]', 'PostgreSQL에서는 [[SELECT DISTINCT ON (email) ... ORDER BY email, id]] 도 됩니다.'],
        solution: `SELECT min(id) AS id, email
FROM signups
GROUP BY email
ORDER BY id;`,
        explain: '중복을 "지운다"는 것은 그룹마다 대표 한 행을 고르는 일입니다. 어떤 행을 남길지(가장 먼저? 가장 최근?)를 먼저 정해야 쿼리를 쓸 수 있습니다.',
        say: 'I group by email and take the smallest id in each group, which is the first signup.',
        sayKo: '이메일로 묶고 그룹마다 가장 작은 id, 즉 첫 가입을 고릅니다.',
      },
      {
        id: 'z29',
        title: '온라인과 매장 고객 합치기',
        en: 'All customers from both lists',
        pattern: 'UNION',
        tables: [ONLINE, STORE],
        prompt: '온라인 고객과 매장 고객을 합쳐 **전체 고객 이름**을 **중복 없이** 구하세요.',
        columns: 'name',
        hints: ['두 SELECT 결과를 위아래로 붙입니다.', '[[UNION]] 은 중복을 지우고, [[UNION ALL]] 은 그대로 둡니다.'],
        solution: `SELECT name FROM online_customers
UNION
SELECT name FROM store_customers;`,
        explain: 'JOIN이 표를 옆으로 붙인다면 UNION은 위아래로 붙입니다. UNION은 중복 제거를 위해 정렬이나 해시가 필요해 더 느리므로, 중복이 없다는 것을 알 때는 UNION ALL을 씁니다.',
        say: 'UNION combines two results and removes duplicates. UNION ALL keeps every row.',
        sayKo: 'UNION은 두 결과를 합치고 중복을 지웁니다. UNION ALL은 모든 행을 그대로 둡니다.',
        wrong: [`SELECT name FROM online_customers UNION ALL SELECT name FROM store_customers`],
      },
      {
        id: 'z30',
        title: '온라인에서만 산 고객',
        en: 'Online-only customers',
        pattern: 'EXCEPT',
        tables: [ONLINE, STORE],
        prompt: '온라인 고객 중 **매장에서는 산 적 없는** 고객 이름을 구하세요.',
        columns: 'name',
        hints: ['첫 번째 결과에서 두 번째 결과에 있는 행을 뺍니다.', '[[EXCEPT]]'],
        solution: `SELECT name FROM online_customers
EXCEPT
SELECT name FROM store_customers;`,
        explain: 'EXCEPT는 차집합, INTERSECT는 교집합입니다. 두 쿼리의 결과를 비교해 "어디에만 있는 행"을 찾을 때 씁니다. 순서가 중요합니다: A EXCEPT B 와 B EXCEPT A 는 다릅니다.',
        say: 'EXCEPT returns the rows from the first query that do not appear in the second query.',
        sayKo: 'EXCEPT는 첫 번째 쿼리의 행 중 두 번째 쿼리에 없는 행을 돌려줍니다.',
      },
    ],
  },
  {
    id: 'g9',
    title: '날짜',
    en: 'Dates',
    tip: '기간으로 거르고, 월 단위로 묶습니다. 분석 쿼리의 절반은 날짜입니다.',
    problems: [
      {
        id: 'z31',
        title: '4월 주문',
        en: 'Orders in April',
        pattern: '날짜 범위',
        tables: [ORDERS_ONLY],
        prompt: '**2025년 4월**에 들어온 주문의 id, 주문일, 금액을 주문일 오름차순으로 구하세요.',
        columns: 'id, order_date, amount',
        ordered: true,
        hints: ["시작일 이상, 다음 달 1일 미만: [[order_date >= '2025-04-01' AND order_date < '2025-05-01']]", '이 "반열린 구간" 습관은 시각(timestamp) 컬럼에서도 그대로 안전합니다.'],
        solution: `SELECT id, order_date, amount
FROM orders
WHERE order_date >= '2025-04-01'
  AND order_date < '2025-05-01'
ORDER BY order_date;`,
        explain: '기간 조건은 "시작 이상, 끝 미만"으로 씁니다. 월말이 며칠인지 몰라도 되고, 시각이 붙은 컬럼에서 마지막 날의 낮 시간을 놓치는 버그도 생기지 않습니다.',
        say: 'I use a half-open range: greater than or equal to the first day, and less than the first day of the next month.',
        sayKo: '반열린 구간을 씁니다. 첫날 이상이고, 다음 달 첫날 미만입니다.',
      },
      {
        id: 'z32',
        title: '월별 주문 수와 합계',
        en: 'Orders per month',
        pattern: 'to_char · GROUP BY',
        tables: [ORDERS_ONLY],
        prompt: "월별 주문 건수(orders)와 금액 합계(total)를 구하세요. 월(month)은 **'2025-03'** 같은 문자열로, 월 오름차순.",
        columns: 'month, orders, total',
        ordered: true,
        hints: ["[[to_char(order_date, 'YYYY-MM')]] 은 날짜를 '2025-03' 같은 글자로 바꿉니다.", '[[GROUP BY 1]] 은 "SELECT의 첫 번째 컬럼으로 묶어라"는 뜻입니다.'],
        solution: `SELECT to_char(order_date, 'YYYY-MM') AS month,
       count(*) AS orders,
       sum(amount) AS total
FROM orders
GROUP BY 1
ORDER BY 1;`,
        explain: '날짜를 "월"로 뭉개 놓고 그 값으로 GROUP BY 하는 것이 시계열 집계의 기본입니다. 실무에서는 date_trunc(\'month\', …)도 많이 씁니다.',
        say: 'I convert each date to a year-month string and group by it.',
        sayKo: '각 날짜를 연-월 문자열로 바꾸고 그것으로 묶습니다.',
      },
    ],
  },
  {
    id: 'g10',
    title: '윈도우 함수 맛보기',
    en: 'A first taste of window functions',
    tip: 'GROUP BY는 행을 줄이지만, 윈도우 함수는 행을 그대로 둔 채 옆에 계산 결과를 붙입니다. 분석가 트랙의 예고편입니다.',
    problems: [
      {
        id: 'z33',
        title: '시험 순위',
        en: 'Rank the exam scores',
        pattern: 'rank()',
        tables: [EXAM],
        prompt: '점수가 높은 순으로 **순위**(rnk)를 매기세요. 동점은 같은 순위이고 그 다음 순위는 건너뜁니다(1, 2, 2, 2, 5 …). 순위, 학생 이름 오름차순.',
        columns: 'student, score, rnk',
        ordered: true,
        hints: ['[[rank() OVER (ORDER BY score DESC)]]', '윈도우 함수는 GROUP BY와 달리 행을 줄이지 않습니다. 각 행 옆에 계산 결과를 하나 붙일 뿐입니다.'],
        solution: `SELECT student, score,
       rank() OVER (ORDER BY score DESC) AS rnk
FROM exam
ORDER BY rnk, student;`,
        explain: 'OVER 안의 ORDER BY는 "어떤 순서로 순위를 매길지"이고, 맨 아래 ORDER BY는 "결과를 어떤 순서로 보여 줄지"입니다. 서로 다른 것입니다. rank는 동점 뒤를 건너뛰고, dense_rank는 건너뛰지 않고, row_number는 동점도 다른 번호를 줍니다.',
        say: 'A window function adds a value to each row without collapsing the rows. Here RANK gives tied scores the same rank.',
        sayKo: '윈도우 함수는 행을 줄이지 않고 각 행에 값을 덧붙입니다. 여기서 RANK는 동점에 같은 순위를 줍니다.',
        wrong: [`SELECT student, score, row_number() OVER (ORDER BY score DESC) AS rnk FROM exam ORDER BY rnk, student`],
      },
      {
        id: 'z34',
        title: '반별 1등',
        en: 'Top student in each class',
        pattern: 'PARTITION BY',
        tables: [EXAM],
        prompt: '반마다 **점수가 가장 높은** 학생의 반, 이름, 점수를 구하세요. 동점이면 모두 포함합니다. 반, 이름 오름차순.',
        columns: 'class, student, score',
        ordered: true,
        hints: ['[[PARTITION BY class]] 는 반마다 순위를 따로 매깁니다.', '윈도우 함수 결과는 같은 SELECT의 WHERE에서 쓸 수 없습니다.', '서브쿼리로 한 번 감싼 뒤 바깥에서 [[WHERE rnk = 1]]'],
        solution: `SELECT class, student, score
FROM (
  SELECT class, student, score,
         rank() OVER (PARTITION BY class ORDER BY score DESC) AS rnk
  FROM exam
) ranked
WHERE rnk = 1
ORDER BY class, student;`,
        explain: '"그룹별 상위 N개"는 분석 쿼리에서 가장 많이 쓰는 패턴입니다: ① PARTITION BY로 그룹마다 순위를 매기고 ② 바깥 쿼리에서 순위로 거릅니다. 앞의 "부서별 최고 급여자"와 같은 문제를 다른 도구로 푼 것입니다.',
        say: 'I rank the students inside each class with PARTITION BY, and then I filter rank one in an outer query.',
        sayKo: 'PARTITION BY로 반 안에서 순위를 매기고, 바깥 쿼리에서 1등만 거릅니다.',
      },
      {
        id: 'z35',
        title: '전날보다 얼마나 늘었나',
        en: 'Change from the previous day',
        pattern: 'lag()',
        tables: [DAILY],
        prompt: '날짜별 방문자 수와 **전날 대비 증감**(diff = 오늘 − 전날)을 구하세요. 첫날은 전날이 없으므로 NULL입니다. 날짜 오름차순.',
        columns: 'day, visitors, diff',
        ordered: true,
        hints: ['[[lag(visitors) OVER (ORDER BY day)]] 는 바로 앞 행의 visitors 값입니다.', '[[visitors - lag(visitors) OVER (ORDER BY day)]]'],
        solution: `SELECT day, visitors,
       visitors - lag(visitors) OVER (ORDER BY day) AS diff
FROM daily
ORDER BY day;`,
        explain: 'lag는 앞 행, lead는 뒤 행의 값을 가져옵니다. 예전에는 같은 표를 하루 어긋나게 self-join 해야 했던 일을 한 줄로 합니다. "전일 대비", "전월 대비"는 전부 이 모양입니다.',
        say: 'LAG reads the value from the previous row, so I subtract it from the current value.',
        sayKo: 'LAG는 앞 행의 값을 읽어 오므로, 현재 값에서 그 값을 뺍니다.',
      },
      {
        id: 'z36',
        title: '누적 방문자 수',
        en: 'Running total of visitors',
        pattern: '누적 합',
        tables: [DAILY],
        prompt: '날짜별 방문자 수와 첫날부터의 **누적 합계**(running_total)를 구하세요. 날짜 오름차순.',
        columns: 'day, visitors, running_total',
        ordered: true,
        hints: ['[[sum(visitors) OVER (ORDER BY day)]]', 'OVER 안에 ORDER BY가 있으면 "처음부터 현재 행까지"만 더합니다.'],
        solution: `SELECT day, visitors,
       sum(visitors) OVER (ORDER BY day) AS running_total
FROM daily
ORDER BY day;`,
        explain: 'sum에 OVER (ORDER BY …)를 붙이면 전체 합이 아니라 누적 합이 됩니다. 집계 함수가 윈도우 함수로 바뀌는 순간입니다.',
        say: 'SUM with OVER and ORDER BY adds up the rows from the first row to the current row, which gives a running total.',
        sayKo: 'SUM에 OVER와 ORDER BY를 붙이면 첫 행부터 현재 행까지 더해서 누적 합이 됩니다.',
      },
    ],
  },
];

// 채점에 쓰는 준비 SQL을 표 정의에서 자동으로 만듭니다(화면에 보이는 표와 항상 같습니다).
for (const g of EASY_GROUPS) for (const p of g.problems) p.setup = easySetup(p.tables);
