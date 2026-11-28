// 원리 트랙 조각 1 — 저장과 접근: 관계 대수 · 페이지 · 저장 모델 · 버퍼 풀 · 해시 테이블
// 레슨 배열을 default export 합니다. 형식은 content/t5-internals.js 맨 위의 설명을 보세요.
export default [
  // ─────────────────────────────────────────────────────────────
  {
    id: 'r01-relational-algebra',
    title: '관계 모델과 관계 대수',
    en: 'The relational model and relational algebra',
    minutes: 40,
    cmu: 'L01 Relational Model',
    read: `
### 관계 모델: 데이터를 "표"로만 생각한다
관계 모델(relational model)의 약속은 단순합니다. 데이터는 **관계(relation)** 에 담고, 관계는 **튜플(tuple)** 의 모음이며, 튜플은 **속성(attribute)** 값들의 묶음입니다. SQL의 말로 바꾸면 테이블, 행, 열입니다.

| 관계 모델의 말 | SQL의 말 | 예 |
|---|---|---|
| relation | table | customers |
| tuple | row | 고객 한 명 |
| attribute | column | city |
| key | primary key | customer_id |

중요한 것은 "어떻게 저장되는가"를 말하지 않는다는 점입니다. 디스크에 어떤 순서로 놓이든, 인덱스가 있든 없든 관계의 뜻은 같습니다. 이것을 **데이터 독립성(data independence)** 이라고 합니다. 저장 방식을 바꿔도 쿼리를 고칠 필요가 없는 이유입니다.

### 관계 대수: 관계를 받아 관계를 돌려주는 연산
**관계 대수(relational algebra)** 는 관계에 적용하는 연산의 모음입니다. 모든 연산은 관계를 입력받아 관계를 돌려줍니다. 그래서 연산을 블록처럼 이어 붙일 수 있습니다.

| 기호 | 이름 | 하는 일 | SQL에서 |
|---|---|---|---|
| σ (시그마) | 선택 selection | 조건에 맞는 **행**만 남긴다 | WHERE |
| π (파이) | 추출 projection | 필요한 **열**만 남긴다 | SELECT 목록 |
| ⋈ | 조인 join | 두 관계에서 조건이 맞는 행끼리 붙인다 | JOIN … ON |
| × | 곱 cross product | 모든 조합을 만든다 | CROSS JOIN |
| ∪ | 합집합 union | 두 관계의 행을 합친다 | UNION |
| − | 차집합 difference | 첫 관계에만 있는 행을 남긴다 | EXCEPT |
| ρ (로) | 이름 바꾸기 rename | 관계나 속성에 새 이름을 붙인다 | AS |

이름이 헷갈리기 쉽습니다. 대수의 **selection(σ)은 SQL의 WHERE**이고, SQL의 SELECT 목록은 대수의 projection(π)입니다.

### SQL 한 줄을 대수 트리로
~~~sql
SELECT c.name, o.order_id
FROM customers c JOIN orders o ON o.customer_id = c.customer_id
WHERE c.country = 'KR';
~~~
이 쿼리를 대수로 쓰면 π name, order_id ( σ country = 'KR' ( customers ⋈ orders ) ) 입니다. 안쪽부터 읽습니다: 조인하고, 거르고, 열을 고릅니다. 트리로 그리면 데이터가 아래에서 위로 흐릅니다.

~~~fig
{"type":"tree","caption":"쓴 그대로의 트리: 조인한 뒤에 거른다","root":{"t":"π name, order_id","c":[{"t":"σ country = 'KR'","c":[{"t":"⋈","sub":"o.customer_id = c.customer_id","c":[{"t":"customers"},{"t":"orders"}]}]}]}}
~~~

### 같은 결과, 다른 트리 — 옵티마이저가 하는 일
σ를 조인 **아래로** 내려도 결과는 같습니다. country는 customers에만 있는 열이기 때문입니다.

~~~fig
{"type":"tree","caption":"동치인 트리: 먼저 거르고 조인한다 (predicate pushdown)","root":{"t":"π name, order_id","c":[{"t":"⋈","sub":"o.customer_id = c.customer_id","c":[{"t":"σ country = 'KR'","hl":true,"c":[{"t":"customers"}]},{"t":"orders"}]}]}}
~~~

결과는 같지만 일의 양이 다릅니다. 이 실습 데이터에서 customers는 600명이고 그중 KR은 240명입니다. 첫 트리는 600명을 주문 9,000건과 조인한 뒤에 거르고, 둘째 트리는 240명만 조인에 넣습니다. 이 변형을 **조건절 내리기(predicate pushdown)** 라고 합니다.

옵티마이저(optimizer)는 SQL을 대수 트리로 바꾼 뒤, 결과가 같은 트리들 가운데 가장 싼 것을 고릅니다. SQL이 "무엇을"만 말하는 선언형 언어일 수 있는 것은 이 동치 규칙 덕분입니다.

### 집합인가, 가방인가
수학의 관계는 **집합(set)** 이라 중복이 없습니다. SQL의 테이블은 **가방(bag, multiset)** 이라 중복을 허용합니다. 그래서 SQL의 π는 중복을 지우지 않습니다. 지우려면 [[DISTINCT]]를 써야 합니다. [[UNION]]은 집합처럼 중복을 지우고, [[UNION ALL]]은 가방처럼 그대로 둡니다. 중복 제거는 정렬이나 해시가 필요한 비싼 일이라서 SQL은 기본을 가방으로 정했습니다.

> 면접에서: "SQL은 선언형이고, 데이터베이스는 그것을 관계 대수 트리로 바꾼 뒤 동치 규칙으로 더 싼 트리를 찾는다. 대표적인 규칙이 selection을 조인 아래로 내리는 것이다." 이 두 문장을 말할 수 있으면 됩니다.
`,
    follow: {
      steps: [
        { say: 'σ(선택)는 행을 거릅니다. 대수로는 σ price > 800 (products) 입니다. 열은 건드리지 않으므로 모든 열이 그대로 나옵니다.', sql: `SELECT * FROM products WHERE price > 800;` },
        { say: 'π(추출)는 열을 고릅니다. SQL의 π는 중복을 지우지 않습니다. 실행 전에 예상해 보세요: 몇 행이 나올까요?', sql: `SELECT country FROM customers;`, note: '고객 수와 같은 600행입니다. 같은 나라가 여러 번 나옵니다. SQL의 테이블은 집합이 아니라 가방(bag)이기 때문입니다.' },
        { say: '집합 의미의 π를 원하면 DISTINCT를 붙입니다. 수학의 관계 대수에서 π country (customers) 의 결과가 이것입니다.', sql: `SELECT DISTINCT country FROM customers;` },
        { say: '×(곱)는 모든 조합을 만듭니다. customers 600행과 categories 12행의 곱은 몇 행일까요? 조인 조건을 빠뜨리면 생기는 일이 이것입니다.', sql: `SELECT count(*) FROM customers CROSS JOIN categories;`, note: '600 × 12 = 7,200행입니다. 조인(⋈)은 곱(×)을 한 뒤 조건(σ)으로 거른 것과 뜻이 같습니다.' },
        { say: '옵티마이저가 σ를 조인 아래로 내리는 것을 실행 계획에서 확인합니다. Filter 줄이 어느 노드에 붙어 있는지 보세요.', sql: `EXPLAIN (COSTS OFF)
SELECT c.name, o.order_id
FROM customers c JOIN orders o ON o.customer_id = c.customer_id
WHERE c.country = 'KR';`, note: 'Filter: (country = …) 가 조인 노드가 아니라 customers를 읽는 노드에 붙어 있습니다. 쿼리에는 WHERE를 조인 뒤에 썼지만, 데이터베이스는 먼저 거른 뒤 조인합니다. 조인 방식이 무엇으로 나오든 이 점은 같습니다.' },
        { say: '−(차집합)는 EXCEPT입니다. "고객 전체"에서 "주문한 적 있는 고객"을 빼면 주문한 적 없는 고객이 남습니다.', sql: `SELECT customer_id FROM customers
EXCEPT
SELECT customer_id FROM orders;`, note: '75행입니다. EXCEPT와 UNION은 집합 의미라서 결과에서 중복이 지워집니다.' },
      ],
    },
    problems: [
      {
        id: 'r01-p1',
        kind: 'choice',
        prompt: '관계 대수의 **selection(σ)** 에 해당하는 SQL 절은 어느 것일까요?',
        choices: ['SELECT 목록', 'WHERE', 'GROUP BY', 'ORDER BY'],
        answer: 1,
        explain: 'σ는 조건에 맞는 행만 남기는 연산이므로 WHERE입니다. 가장 헷갈리는 보기는 SELECT 목록인데, 그것은 열을 고르는 연산이라 대수의 projection(π)에 해당합니다. 이름만 같고 뜻은 다릅니다.',
        hints: ['σ는 행을 거르고, π는 열을 고릅니다.'],
      },
      {
        id: 'r01-p2',
        kind: 'choice',
        prompt: 'σ(선택)를 조인 아래의 한쪽 테이블로 내려도 결과가 **항상** 같은 경우는 어느 것일까요?',
        choices: [
          '내부 조인이고, σ의 조건이 그 한쪽 테이블의 열만 사용한다',
          '내부 조인이고, σ의 조건이 두 테이블의 열을 서로 비교한다',
          'LEFT JOIN이고, σ의 조건이 오른쪽 테이블의 열이 NULL인지 검사한다 (짝이 없는 행 찾기)',
          '조인의 종류와 조건에 상관없이 언제나 내릴 수 있다',
        ],
        answer: 0,
        explain: '조건이 한쪽 테이블의 열만 쓰면 조인 전에 그 테이블에서 먼저 걸러도 같은 행이 남습니다. 두 테이블의 열을 비교하는 조건은 두 행이 만난 뒤에야 계산할 수 있으므로 한쪽으로 내릴 수 없습니다. LEFT JOIN 뒤의 IS NULL은 "조인이 만들어 낸 NULL"을 찾는 조건이라, 조인 전에 적용하면 전혀 다른 결과가 됩니다. 그래서 "언제나"는 틀렸습니다.',
        hints: ['조건을 계산하는 데 필요한 열이 어디에 있는지 보세요.', '외부 조인은 짝이 없는 행에 NULL을 채웁니다. 그 NULL은 조인 전에는 없습니다.'],
      },
      {
        id: 'r01-p3',
        kind: 'number',
        prompt: `customers는 600행이고 그중 country = 'KR' 인 행은 240행입니다. orders는 9,000행입니다. 단순화하면, 조인을 "두 테이블의 모든 행 쌍을 한 번씩 비교"하는 방법으로 한다고 합시다.

σ country = 'KR' 을 조인 **뒤**에 적용할 때와 조인 **전**에 적용할 때, 비교하는 행 쌍의 수는 몇 쌍 **줄어들까요**?`,
        answer: 3240000,
        unit: '쌍',
        explain: '조인 뒤에 거르면 600 × 9,000 = 5,400,000쌍을 비교합니다. 먼저 거르면 240 × 9,000 = 2,160,000쌍입니다. 차이는 5,400,000 − 2,160,000 = 3,240,000쌍입니다. (600 − 240) × 9,000 = 360 × 9,000 으로 계산해도 같습니다. 결과는 똑같은데 일이 60% 줄어듭니다.',
        hints: ['조인 뒤에 거를 때: 600 × 9,000', '먼저 거를 때: 240 × 9,000'],
      },
      {
        id: 'r01-p4',
        kind: 'choice',
        prompt: 'customers는 600행이고 country 값은 5가지입니다. SQL에서 [[SELECT country FROM customers]] 의 결과 행 수와, 수학의 관계 대수(집합 의미)에서 π country (customers) 의 튜플 수는 각각 얼마일까요?',
        choices: ['SQL 600행 · 대수 5개', 'SQL 5행 · 대수 5개', 'SQL 600행 · 대수 600개', 'SQL 5행 · 대수 600개'],
        answer: 0,
        explain: 'SQL은 가방(bag) 의미라서 중복을 지우지 않고 600행을 돌려줍니다. 수학의 관계는 집합이라 같은 튜플이 두 번 있을 수 없으므로 5개입니다. "SQL도 5행"이라고 생각하기 쉬운데, SQL에서 5행을 얻으려면 DISTINCT를 써야 합니다.',
      },
      {
        id: 'r01-p5',
        prompt: `대수식 π city ( σ country = 'KR' ( customers ) ) 를 **집합 의미**(중복 없음)로 SQL로 쓰세요.`,
        columns: 'city',
        hints: ["σ는 WHERE: WHERE country = 'KR'", 'π는 SELECT 목록: SELECT city', '집합 의미이므로 중복을 지워야 합니다: DISTINCT'],
        solution: `SELECT DISTINCT city
FROM customers
WHERE country = 'KR';`,
        explain: 'σ → WHERE, π → SELECT 목록, 집합 의미 → DISTINCT 입니다. DISTINCT를 빼면 KR 고객 수만큼 240행이 나옵니다. 대수식을 SQL로, SQL을 대수식으로 옮길 수 있으면 실행 계획을 읽는 눈이 생깁니다.',
        wrong: [`SELECT city FROM customers WHERE country = 'KR'`],
      },
    ],
    paper: {
      task: `아래 쿼리를 관계 대수 트리로 그리세요.

~~~sql
SELECT p.name, i.quantity
FROM order_items i JOIN products p ON p.product_id = i.product_id
WHERE p.price > 800 AND i.quantity >= 3;
~~~

1. 쓴 순서 그대로의 트리를 그립니다: 맨 아래에 두 테이블, 그 위에 ⋈, σ, π.
2. σ를 내릴 수 있는 만큼 아래로 내린 트리를 그립니다. 두 조건이 각각 어느 테이블로 내려가나요?
3. products는 36행이고 그중 price > 800 인 것은 7행입니다. 조인에 들어가는 products의 행 수가 어떻게 달라지는지 적으세요.

다 그린 뒤 아래 확인 쿼리의 실행 계획에서 Filter가 어디에 붙었는지 비교하세요.`,
      answer: `**1. 쓴 그대로**: π name, quantity ( σ price > 800 AND quantity >= 3 ( order_items ⋈ products ) )

**2. 내린 뒤**: AND로 묶인 조건은 둘로 쪼갤 수 있습니다. [[price > 800]]은 products의 열만 쓰므로 products 쪽으로, [[quantity >= 3]]은 order_items의 열만 쓰므로 order_items 쪽으로 내려갑니다.

~~~fig
{"type":"tree","caption":"σ를 양쪽으로 내린 트리","root":{"t":"π name, quantity","c":[{"t":"⋈","sub":"p.product_id = i.product_id","c":[{"t":"σ quantity >= 3","hl":true,"c":[{"t":"order_items"}]},{"t":"σ price > 800","hl":true,"c":[{"t":"products"}]}]}]}}
~~~

**3.** 조인에 들어가는 products가 36행에서 7행으로 줄어듭니다. order_items도 quantity가 3 이상인 행만 들어갑니다. 결과는 같고 조인이 다루는 행만 줄었습니다.

실행 계획에서도 두 Filter가 조인 노드가 아니라 각 테이블을 읽는 노드에 붙어 있습니다.`,
      verify: `EXPLAIN (COSTS OFF)
SELECT p.name, i.quantity
FROM order_items i JOIN products p ON p.product_id = i.product_id
WHERE p.price > 800 AND i.quantity >= 3;`,
    },
    speak: {
      q: 'What is relational algebra, and why does a database need it?',
      vocab: [['relation', '관계 (테이블)'], ['tuple', '튜플 (행)'], ['attribute', '속성 (열)'], ['selection', '선택 — 행을 거르는 연산 σ'], ['projection', '추출 — 열을 고르는 연산 π'], ['equivalent', '동치인, 결과가 같은'], ['predicate pushdown', '조건절 내리기'], ['bag', '가방 — 중복을 허용하는 모음']],
      frames: ['… takes … as input and returns …', 'These two expressions are equivalent because …', 'The optimizer rewrites … into …', 'That is why …'],
      model: 'Relational algebra is a small set of operators on relations. Each operator takes relations as input and returns a relation. Selection filters rows, projection chooses columns, and join combines two relations. A database translates a SQL query into a tree of these operators. Many different trees give the same result. The optimizer uses equivalence rules to find a cheaper tree. For example, it pushes a selection below a join, so the join gets fewer rows. That is why SQL can be declarative: we say what we want, and the database decides how.',
      ko: '관계 대수는 관계에 적용하는 작은 연산자 모음입니다. 각 연산자는 관계를 입력받아 관계를 돌려줍니다. 선택은 행을 거르고, 추출은 열을 고르고, 조인은 두 관계를 합칩니다. 데이터베이스는 SQL 쿼리를 이 연산자들의 트리로 옮깁니다. 서로 다른 여러 트리가 같은 결과를 냅니다. 옵티마이저는 동치 규칙을 써서 더 싼 트리를 찾습니다. 예를 들어 선택을 조인 아래로 내려서 조인이 더 적은 행을 받게 합니다. 그래서 SQL은 선언형일 수 있습니다. 우리는 무엇을 원하는지 말하고, 어떻게 할지는 데이터베이스가 정합니다.',
    },
    cards: [
      { q: 'selection(σ)과 projection(π)의 차이는? 각각 SQL의 어느 부분인가?', a: 'σ는 조건에 맞는 행을 거르고(WHERE), π는 필요한 열만 남깁니다(SELECT 목록). SQL의 SELECT라는 단어는 대수의 selection이 아니라 projection에 해당합니다.' },
      { q: '조건절 내리기(predicate pushdown)란 무엇이고 왜 하는가?', a: 'σ를 조인보다 먼저 적용하도록 대수 트리를 바꾸는 것입니다. 결과는 같지만 조인에 들어가는 행이 줄어 일이 적어집니다.' },
      { q: '집합(set) 의미와 가방(bag) 의미의 차이는?', a: '집합은 중복을 허용하지 않고, 가방(bag, multiset)은 허용합니다. SQL은 기본이 가방이라 중복을 지우려면 DISTINCT가 필요합니다.' },
      { q: '데이터 독립성(data independence)이란?', a: '관계 모델은 데이터가 어떻게 저장되는지를 말하지 않습니다. 그래서 저장 구조나 인덱스를 바꿔도 쿼리는 그대로 동작합니다.' },
      { q: 'SQL이 선언형(declarative)일 수 있는 이유는?', a: '쿼리를 관계 대수 트리로 바꾸면 결과가 같은 트리가 여러 개 있고, 옵티마이저(optimizer)가 그중 싼 것을 고르기 때문입니다. 사용자는 "무엇을"만 말하면 됩니다.' },
    ],
  },

  // ─────────────────────────────────────────────────────────────
  {
    id: 'r02-pages-slotted',
    title: '디스크 위의 테이블 — 페이지와 슬롯',
    en: 'Tables on disk: pages and slotted pages',
    minutes: 45,
    cmu: 'L03 Database Storage',
    read: `
### 테이블은 파일이고, 파일은 페이지의 줄이다
데이터베이스는 테이블을 디스크의 **파일**에 저장하고, 파일을 같은 크기의 **페이지(page)** 로 나눕니다. PostgreSQL의 페이지는 8 kB(8,192바이트)입니다.

디스크에서 읽고 쓰는 단위는 행이 아니라 **페이지**입니다. 행 하나만 필요해도 그 행이 든 페이지 8 kB를 통째로 읽습니다. 그래서 데이터베이스의 비용은 흔히 "페이지를 몇 장 읽었나"로 셉니다.

PostgreSQL의 테이블은 **힙 파일(heap file)** 입니다. 힙은 "정렬되지 않은 더미"라는 뜻이고, 새 행은 빈자리가 있는 아무 페이지에나 들어갑니다. [[ORDER BY]] 없이는 결과 순서를 믿으면 안 되는 물리적인 이유입니다.

### 슬롯 페이지: 양쪽 끝에서 자라는 구조
행의 길이는 제각각입니다. 길이가 다른 행을 한 페이지에 넣는 표준 방법이 **슬롯 페이지(slotted page)** 입니다.

~~~fig
{"type":"boxes","caption":"8 kB 슬롯 페이지: 슬롯 배열은 앞에서, 튜플은 뒤에서 자란다","rows":[{"cells":[{"t":"헤더","sub":"24 B","c":"muted","w":1.1},{"t":"슬롯 1","sub":"→ 튜플 1","c":"accent"},{"t":"슬롯 2","sub":"→ 튜플 2","c":"accent"},{"t":"슬롯 3","sub":"→ 튜플 3","c":"accent"},{"t":"빈 공간","sub":"슬롯이 자람 →   ← 튜플이 자람","c":"empty","w":3.4},{"t":"튜플 3","c":"ok","w":1.3},{"t":"튜플 2","c":"ok","w":1.6},{"t":"튜플 1","c":"ok","w":1.4}]}]}
~~~

- **헤더(header)**: 페이지의 상태. 빈 공간이 어디서 시작하고 끝나는지 적혀 있습니다.
- **슬롯 배열(slot array)**: 헤더 바로 뒤에서 **앞에서 뒤로** 자랍니다. 슬롯 하나는 "튜플이 페이지의 몇 번째 바이트에서 시작하고 길이가 얼마인지"를 적은 작은 포인터입니다. PostgreSQL에서는 4바이트입니다.
- **튜플(tuple)**: 페이지의 **끝에서 앞으로** 자랍니다.
- **빈 공간(free space)**: 둘 사이입니다. 슬롯 배열과 튜플이 만나면 페이지가 꽉 찬 것입니다.

### 행의 주소: (페이지 번호, 슬롯 번호)
행 하나의 물리적 주소는 **(페이지 번호, 슬롯 번호)** 입니다. 교과서는 record id라고 부르고, PostgreSQL은 [[ctid]]라고 부릅니다. [[(0,3)]]은 0번 페이지의 3번 슬롯입니다. 인덱스가 가리키는 것이 바로 이 주소입니다.

주소가 바이트 위치가 아니라 **슬롯 번호**인 것이 핵심입니다. 페이지 안에서 튜플을 옮겨 빈틈을 정리해도 슬롯의 포인터만 고치면 되고, 바깥(인덱스)에서 보는 주소는 그대로입니다. 한 단계의 간접 참조(indirection)가 주는 자유입니다.

### 작은 계산: 한 페이지에 몇 행이 들어가나
PostgreSQL에서 페이지 헤더는 24바이트, 슬롯은 4바이트입니다. 튜플 하나가 튜플 헤더를 포함해 96바이트라면 행 하나가 쓰는 공간은 96 + 4 = 100바이트입니다. (8,192 − 24) ÷ 100 = 81.68이므로 한 페이지에 **81행**이 들어갑니다. 100만 행이면 약 12,346페이지, 약 96 MB입니다.

튜플에도 헤더가 있습니다. PostgreSQL은 행마다 23바이트(정렬 여백을 넣어 보통 24바이트)의 헤더를 붙여 "어느 트랜잭션이 만들었고 어느 트랜잭션이 지웠는지"를 적습니다. 정수 컬럼 두 개뿐인 테이블도 행당 30바이트가 넘는 이유입니다.

### 지우고 고치면 생기는 일
[[DELETE]]는 튜플을 바로 지우지 않고 "지워졌다"는 표시만 합니다. 공간은 **구멍**으로 남습니다. PostgreSQL의 [[UPDATE]]는 제자리에서 고치지 않고, **새 버전의 튜플을 새 슬롯에 쓰고** 옛 버전에 만료 표시를 합니다. 그래서 UPDATE 하면 그 행의 ctid가 바뀝니다. 구멍과 옛 버전은 나중에 VACUUM이 정리합니다. 이 이야기의 뒷부분은 [DBA 트랙 · MVCC 내부와 VACUUM](#/l/d03-mvcc-vacuum)에 있습니다.

> 면접에서: "행은 8 kB 페이지 안의 슬롯 페이지 구조에 들어 있고, 주소는 (페이지, 슬롯)이다. 슬롯 배열과 튜플이 양 끝에서 자라므로 길이가 다른 행을 담을 수 있고, 슬롯이라는 간접 참조 덕분에 페이지 안에서 튜플을 옮겨도 주소가 변하지 않는다."
`,
    follow: {
      steps: [
        { say: '페이지 크기와 customers 테이블 파일의 크기를 봅니다. 600행이 몇 페이지에 들어 있나요? 한 페이지에 평균 몇 행인지 암산해 보세요.', sql: `SELECT current_setting('block_size') AS page_bytes,
       pg_relation_size('customers') AS file_bytes,
       pg_relation_size('customers') / 8192 AS pages;`, note: '8페이지입니다. 600 ÷ 8 = 한 페이지에 평균 75행입니다.' },
        { say: '행의 물리적 주소 ctid를 봅니다. (페이지 번호, 슬롯 번호)입니다.', sql: `SELECT ctid, customer_id, name
FROM customers
ORDER BY customer_id
LIMIT 5;` },
        { say: 'pageinspect 확장으로 0번 페이지의 헤더를 엽니다. lower는 슬롯 배열이 끝나는 위치, upper는 튜플이 시작하는 위치입니다. 둘 사이가 빈 공간입니다.', sql: `CREATE EXTENSION IF NOT EXISTS pageinspect;

SELECT lower, upper, upper - lower AS free_bytes, pagesize
FROM page_header(get_raw_page('customers', 0));`, note: 'lower = 24(헤더) + 4 × 슬롯 수 입니다. lower가 360이면 (360 − 24) ÷ 4 = 슬롯 84개라는 뜻입니다. 빈 공간이 수십 바이트뿐이라 다음 행은 이 페이지에 들어가지 못하고 1번 페이지로 갔습니다.' },
        { say: '슬롯 배열을 봅니다. lp는 슬롯 번호, lp_off는 튜플이 시작하는 바이트 위치, lp_len은 길이입니다. 슬롯 번호가 커질수록 lp_off가 어떻게 변하나요?', sql: `SELECT lp, lp_off, lp_len
FROM heap_page_items(get_raw_page('customers', 0))
ORDER BY lp
LIMIT 5;`, note: '1번 슬롯의 튜플이 페이지 맨 끝 근처에 있고, 뒤의 슬롯일수록 lp_off가 작아집니다. 튜플이 끝에서 앞으로 자란다는 뜻입니다. 길이(lp_len)가 행마다 다른 것도 보입니다.' },
        { say: 'UPDATE가 제자리에서 고치지 않는다는 것을 봅니다. accounts의 1번 계좌를 고치고 ctid가 어떻게 되는지 보세요.', sql: `UPDATE accounts SET balance = balance + 1 WHERE account_id = 1;

SELECT ctid, account_id, balance
FROM accounts
ORDER BY account_id;`, note: '1번 계좌의 ctid만 다른 계좌보다 큰 슬롯 번호로 바뀌었습니다(처음 실행했다면 (0,1) → (0,5)). 새 버전이 새 슬롯에 쓰였기 때문입니다.' },
        { say: '페이지 안을 열어 옛 버전이 아직 남아 있는지 봅니다. t_xmax가 0이 아니면 만료된 버전이고, t_ctid는 새 버전의 주소를 가리킵니다.', sql: `SELECT lp, lp_len, t_xmax, t_ctid
FROM heap_page_items(get_raw_page('accounts', 0))
ORDER BY lp;`, note: '1번 슬롯에 옛 버전이 그대로 있습니다. SELECT에는 보이지 않지만 공간은 차지합니다. VACUUM이 지나가야 이 자리를 다시 쓸 수 있습니다.' },
      ],
    },
    problems: [
      {
        id: 'r02-p1',
        kind: 'number',
        prompt: 'PostgreSQL 기준입니다: 페이지 8,192바이트, 페이지 헤더 24바이트, 슬롯 하나 4바이트. 튜플 하나가 튜플 헤더를 포함해 **196바이트**일 때, 한 페이지에 최대 몇 **행**이 들어갈까요?',
        answer: 40,
        unit: '행',
        explain: '행 하나가 쓰는 공간은 튜플 196 + 슬롯 4 = 200바이트입니다. 쓸 수 있는 공간은 8,192 − 24 = 8,168바이트입니다. 8,168 ÷ 200 = 40.84이므로 40행입니다. 검산: 40 × 200 = 8,000은 들어가고, 41 × 200 = 8,200은 8,168을 넘습니다.',
        hints: ['행 하나 = 튜플 + 슬롯 4바이트', '쓸 수 있는 공간 = 8,192 − 24'],
      },
      {
        id: 'r02-p2',
        kind: 'number',
        prompt: '어떤 페이지의 헤더가 [[lower = 224]], [[upper = 6192]] 를 보여 줍니다. 페이지 헤더는 24바이트, 슬롯은 4바이트입니다. 이 페이지에는 **슬롯이 몇 개** 있을까요?',
        answer: 50,
        unit: '개',
        explain: 'lower는 슬롯 배열이 끝나는 위치입니다. 슬롯 배열의 크기는 224 − 24 = 200바이트이고, 200 ÷ 4 = 50개입니다. 참고로 빈 공간은 upper − lower = 6,192 − 224 = 5,968바이트입니다.',
        hints: ['lower = 헤더 + 슬롯 배열의 크기'],
      },
      {
        id: 'r02-p3',
        kind: 'choice',
        prompt: '행의 주소(record id, PostgreSQL의 ctid)가 페이지 안의 바이트 위치가 아니라 **슬롯 번호**인 이유는 무엇일까요?',
        choices: [
          '페이지 안에서 튜플을 옮겨 빈틈을 정리해도 슬롯의 포인터만 고치면 되고, 바깥에서 보는 주소는 변하지 않기 때문',
          '슬롯 번호가 바이트 위치보다 숫자가 작아서 디스크 공간을 크게 아끼기 때문',
          '슬롯 번호 순서대로 읽으면 행이 기본 키 순서로 정렬되어 나오기 때문',
          '슬롯이 있어야 한 행을 여러 페이지에 나눠 저장할 수 있기 때문',
        ],
        answer: 0,
        explain: '슬롯은 간접 참조입니다. 인덱스는 (페이지, 슬롯)만 기억하고, 튜플의 실제 위치는 슬롯이 알려 줍니다. 그래서 페이지 안의 정리가 인덱스에 영향을 주지 않습니다. "기본 키 순서로 정렬된다"는 틀렸습니다. 힙 파일은 순서가 없고, 슬롯 번호는 그 페이지에 들어온 순서일 뿐입니다.',
      },
      {
        id: 'r02-p4',
        kind: 'choice',
        prompt: 'PostgreSQL에서 행 하나를 UPDATE 하면 페이지에서 무슨 일이 일어날까요?',
        choices: [
          '같은 슬롯의 튜플을 제자리에서 덮어쓴다. ctid는 변하지 않는다',
          '새 버전의 튜플을 새 슬롯에 쓰고, 옛 버전에는 만료 표시를 한다. 그 행의 ctid가 바뀐다',
          '옛 튜플을 즉시 지우고, 뒤에 있던 튜플들을 당겨서 빈자리를 채운다',
          '테이블 전체를 새 파일에 다시 쓴다',
        ],
        answer: 1,
        explain: 'PostgreSQL은 옛 버전을 남겨 두고 새 버전을 따로 씁니다. 다른 트랜잭션이 아직 옛 버전을 읽고 있을 수 있기 때문입니다(MVCC). 제자리에서 덮어쓰는 방식은 MySQL InnoDB나 Oracle이 쓰는 방법으로, 그쪽은 옛 값을 undo 영역에 따로 보관합니다. PostgreSQL에는 해당하지 않습니다.',
      },
      {
        id: 'r02-p5',
        prompt: 'pageinspect로 **customers 테이블 0번 페이지**를 열어, 슬롯 수(slots)와 빈 공간의 바이트 수(free_bytes = upper − lower)를 **한 행**으로 구하세요.',
        columns: 'slots, free_bytes',
        setup: `CREATE EXTENSION IF NOT EXISTS pageinspect;`,
        hints: ["헤더: page_header(get_raw_page('customers', 0)) 에 lower와 upper가 있습니다.", "슬롯: heap_page_items(get_raw_page('customers', 0)) 는 슬롯마다 한 행을 돌려줍니다. count(*)로 세거나, (lower - 24) / 4 로 계산할 수 있습니다."],
        solution: `SELECT (lower - 24) / 4 AS slots,
       upper - lower AS free_bytes
FROM page_header(get_raw_page('customers', 0));`,
        explain: '슬롯 배열은 헤더(24바이트) 뒤에서 lower까지이므로 (lower − 24) ÷ 4가 슬롯 수입니다. heap_page_items의 행 수를 세어도 같은 값이 나옵니다. 빈 공간이 행 하나보다 작으면 그 페이지는 꽉 찬 것입니다.',
      },
    ],
    paper: {
      task: `8 kB 페이지 하나를 큰 직사각형으로 그리세요. 페이지의 끝은 8,192번째 바이트입니다. 헤더는 24바이트, 슬롯은 4바이트이고, 단순화하면 정렬 여백은 없다고 합니다.

1. 헤더, 슬롯 배열, 빈 공간, 튜플 영역을 표시하고, 슬롯 배열과 튜플이 자라는 방향을 화살표로 그리세요.
2. 튜플 A(120바이트), B(80바이트), C(200바이트)를 순서대로 넣었습니다. 각 튜플이 시작하는 바이트 위치, lower, upper, 빈 공간의 크기를 계산해 적으세요.
3. B를 DELETE 한 뒤의 그림을 그리세요. C의 주소(슬롯 번호)는 왜 변하지 않나요? 한 문장으로 적으세요.`,
      answer: `**2. 계산**: 튜플은 끝에서부터 채웁니다.
- A: 8,192 − 120 = **8,072**에서 시작
- B: 8,072 − 80 = **7,992**에서 시작
- C: 7,992 − 200 = **7,792**에서 시작
- lower = 24 + 3 × 4 = **36** (슬롯 3개)
- upper = **7,792** (가장 앞에 있는 튜플의 시작)
- 빈 공간 = 7,792 − 36 = **7,756바이트**

~~~fig
{"type":"boxes","caption":"A, B, C를 넣은 뒤 (위)와 B를 지운 뒤 (아래)","rows":[{"label":"넣은 뒤","cells":[{"t":"헤더","sub":"0–23","c":"muted","w":1.1},{"t":"슬롯 1","sub":"→ 8072","c":"accent"},{"t":"슬롯 2","sub":"→ 7992","c":"accent"},{"t":"슬롯 3","sub":"→ 7792","c":"accent"},{"t":"빈 공간","sub":"7,756 B","c":"empty","w":2.6},{"t":"C","sub":"200 B","c":"ok","w":1.6},{"t":"B","sub":"80 B","c":"ok"},{"t":"A","sub":"120 B","c":"ok","w":1.2}]},{"label":"B 삭제 뒤","cells":[{"t":"헤더","sub":"0–23","c":"muted","w":1.1},{"t":"슬롯 1","sub":"→ 8072","c":"accent"},{"t":"슬롯 2","sub":"죽은 슬롯","c":"bad"},{"t":"슬롯 3","sub":"→ 7792","c":"accent"},{"t":"빈 공간","sub":"7,756 B","c":"empty","w":2.6},{"t":"C","sub":"200 B","c":"ok","w":1.6},{"t":"구멍","sub":"80 B","c":"bad"},{"t":"A","sub":"120 B","c":"ok","w":1.2}]}]}
~~~

**3.** B의 자리는 80바이트짜리 구멍으로 남고, 2번 슬롯은 죽은 슬롯이 됩니다. C의 주소는 여전히 (이 페이지, 슬롯 3)입니다. 나중에 페이지를 정리해 C를 뒤로 당겨도 **3번 슬롯이 가리키는 위치만 바뀔 뿐 슬롯 번호는 그대로**이기 때문입니다.`,
    },
    speak: {
      q: 'How does a database store rows of different lengths inside a page?',
      vocab: [['page', '페이지 — 디스크 입출력의 단위'], ['heap file', '힙 파일 — 순서 없는 행의 더미'], ['slotted page', '슬롯 페이지'], ['slot array', '슬롯 배열'], ['offset', '오프셋 — 시작 위치'], ['free space', '빈 공간'], ['record id', '레코드 id — 행의 물리적 주소'], ['indirection', '간접 참조']],
      frames: ['A … is divided into …', '… grows from the front, and … grows from the back.', 'The address of a row is …', 'Because of this, …'],
      model: 'A table is stored in a file, and the file is divided into fixed-size pages. In PostgreSQL, a page is eight kilobytes. Rows have different lengths, so the database uses a slotted page. The page has a header, and then a slot array that grows from the front. The rows are stored at the end of the page and grow toward the front. Each slot stores the position and the length of one row. The address of a row is the page number and the slot number. Because of this, the database can move a row inside the page without changing its address.',
      ko: '테이블은 파일에 저장되고, 파일은 고정 크기의 페이지로 나뉩니다. PostgreSQL에서 페이지는 8킬로바이트입니다. 행은 길이가 서로 달라서 데이터베이스는 슬롯 페이지를 씁니다. 페이지에는 헤더가 있고, 그 뒤에 앞에서부터 자라는 슬롯 배열이 있습니다. 행은 페이지의 끝에 저장되고 앞쪽을 향해 자랍니다. 각 슬롯은 행 하나의 위치와 길이를 저장합니다. 행의 주소는 페이지 번호와 슬롯 번호입니다. 이 덕분에 데이터베이스는 주소를 바꾸지 않고 페이지 안에서 행을 옮길 수 있습니다.',
    },
    cards: [
      { q: '데이터베이스가 디스크에서 읽고 쓰는 단위는 무엇이고, PostgreSQL에서 크기는?', a: '페이지(page)입니다. PostgreSQL의 기본 크기는 8 kB(8,192바이트)입니다. 행 하나만 필요해도 그 행이 든 페이지 전체를 읽습니다.' },
      { q: '슬롯 페이지(slotted page)의 구조를 설명하면?', a: '헤더 뒤에 슬롯 배열(slot array)이 앞에서 뒤로 자라고, 튜플은 페이지 끝에서 앞으로 자랍니다. 슬롯 하나는 튜플의 시작 위치와 길이를 담습니다. 둘이 만나면 페이지가 꽉 찬 것입니다.' },
      { q: 'ctid(record id)는 무엇으로 이루어져 있나?', a: '(페이지 번호, 슬롯 번호)입니다. 행의 물리적 주소이고, 인덱스가 이 주소를 가리킵니다.' },
      { q: '행의 주소에 바이트 위치 대신 슬롯 번호를 쓰는 이유는?', a: '간접 참조(indirection) 때문입니다. 페이지 안에서 튜플을 옮겨 빈틈을 정리해도 슬롯의 포인터만 고치면 되고, 바깥의 주소는 그대로입니다.' },
      { q: 'PostgreSQL에서 UPDATE 하면 왜 ctid가 바뀌는가?', a: '제자리에서 고치지 않고 새 버전의 튜플을 새 슬롯에 쓰기 때문입니다. 옛 버전은 만료 표시만 된 채 남고, 나중에 VACUUM이 정리합니다.' },
    ],
  },

  // ─────────────────────────────────────────────────────────────
  {
    id: 'r03-row-vs-column',
    title: '행 저장과 열 저장',
    en: 'Row stores and column stores',
    minutes: 40,
    cmu: 'L06 Storage Models & Compression',
    read: `
### 같은 표를 눕히는 두 가지 방법
표를 디스크에 쓰는 방법은 크게 두 가지입니다.

- **행 저장(row store, NSM: N-ary Storage Model)**: 한 행의 모든 컬럼을 붙여서 저장합니다. 행 1 전체, 행 2 전체 … 순서입니다.
- **열 저장(column store, DSM: Decomposition Storage Model)**: 한 컬럼의 모든 값을 붙여서 저장합니다. id 전부, status 전부, amount 전부 … 순서입니다.

~~~fig
{"type":"boxes","caption":"같은 3행짜리 표가 디스크에 놓이는 순서","rows":[{"label":"행 저장","cells":[{"t":"1, completed, 30.00","sub":"행 1","c":"accent"},{"t":"2, cancelled, 12.50","sub":"행 2","c":"accent"},{"t":"3, completed, 8.00","sub":"행 3","c":"accent"}]},{"label":"열 저장","cells":[{"t":"1, 2, 3","sub":"id 컬럼","c":"ok"},{"t":"completed, cancelled, completed","sub":"status 컬럼","c":"ok","w":2.2},{"t":"30.00, 12.50, 8.00","sub":"amount 컬럼","c":"ok","w":1.4}]}]}
~~~

### 어떤 일에 어느 쪽이 유리한가
| | OLTP (거래 처리) | OLAP (분석) |
|---|---|---|
| 전형적인 쿼리 | 주문 1건 조회, 1건 수정 | 1년 치 매출 합계 |
| 건드리는 행 | 몇 개 | 수백만 개 |
| 건드리는 컬럼 | 거의 전부 | 몇 개 |
| 유리한 저장 방식 | 행 저장 | 열 저장 |

행 저장은 **행 하나를 통째로** 다루기 좋습니다. 주문 1건을 읽거나 넣을 때 페이지 한 장이면 됩니다. 열 저장에서는 같은 일을 하려면 컬럼 수만큼 여러 곳을 건드려야 합니다.

열 저장은 **컬럼 몇 개를 끝까지** 읽기 좋습니다. 분석 쿼리는 보통 컬럼 두세 개만 쓰는데, 행 저장은 필요 없는 컬럼까지 함께 읽게 됩니다.

### 작은 계산
주문 테이블이 100만 행이고 행 하나가 100바이트, 그중 amount 컬럼이 8바이트라고 합시다. [[SELECT sum(amount)]]를 실행하면,
- 행 저장: 100만 × 100바이트 = **100 MB**를 읽습니다.
- 열 저장: 100만 × 8바이트 = **8 MB**만 읽습니다.

읽는 양이 12.5배 차이 납니다. 압축까지 하면 차이는 더 벌어집니다.

### 열 저장이 압축에 강한 이유
같은 컬럼의 값은 타입이 같고 비슷한 값이 반복됩니다. 그래서 잘 줄어듭니다.

| 기법 | 방법 | 잘 맞는 컬럼 |
|---|---|---|
| 사전 인코딩 dictionary encoding | 값을 작은 번호로 바꾸고 사전을 따로 둔다 | 종류가 적은 문자열 (status, country) |
| 연속 길이 인코딩 run-length encoding | 같은 값이 이어지면 (값, 횟수)로 적는다 | 정렬되어 있거나 반복이 긴 컬럼 |
| 비트 패킹 bit-packing | 값의 범위에 필요한 비트만 쓴다 | 범위가 좁은 정수 |

예를 들어 status가 4종류뿐이라면 값 하나에 2비트면 충분합니다. 9바이트짜리 글자 completed를 2비트 번호로 바꾸는 것입니다. 그리고 status로 정렬해 두면 "completed가 7,625번"이라는 쌍 하나로 줄어듭니다.

### 중간 형태와 PostgreSQL
둘을 섞은 **PAX**라는 방식도 있습니다. 행들을 큰 묶음(row group)으로 나누고, 묶음 안에서는 컬럼별로 모아 저장합니다. Parquet와 ORC 파일이 이 방식입니다.

PostgreSQL은 **행 저장**입니다. 힙 테이블의 튜플 하나에 그 행의 모든 컬럼이 들어 있습니다. 압축은 행이 약 2 kB를 넘을 때 큰 값에만 **TOAST**라는 장치로 적용됩니다. 그래서 대규모 분석은 열 저장 엔진(ClickHouse, DuckDB, Snowflake, BigQuery 등)이 훨씬 빠릅니다. 반대로 그런 엔진은 행 하나를 자주 고치는 일에 약합니다.

> 면접에서: "행 저장은 행 단위 읽기와 쓰기가 많은 OLTP에, 열 저장은 일부 컬럼을 대량으로 훑는 OLAP에 맞다. 열 저장은 필요한 컬럼만 읽고, 같은 타입의 값이 모여 있어 압축이 잘 되기 때문이다."
`,
    follow: {
      steps: [
        { say: 'PostgreSQL은 행 저장입니다. orders의 행 하나가 평균 몇 바이트이고, 그중 shipping_fee 컬럼은 몇 바이트인지 봅니다.', sql: `SELECT count(*) AS row_count,
       round(avg(pg_column_size(o.*))) AS avg_row_bytes,
       round(avg(pg_column_size(o.shipping_fee))) AS fee_bytes
FROM orders o;`, note: '행 하나가 약 60바이트인데 shipping_fee는 4바이트 정도입니다. 이 컬럼의 합계만 구하고 싶어도 행 저장은 나머지 바이트까지 함께 읽어야 합니다.' },
        { say: '실제로 그렇게 읽는지 확인합니다. Buffers 줄의 숫자가 읽은 페이지 수입니다. 아래 두 번째 결과의 테이블 전체 페이지 수와 비교해 보세요.', sql: `EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, TIMING OFF, SUMMARY OFF)
SELECT sum(shipping_fee) FROM orders;

SELECT pg_relation_size('orders') / 8192 AS table_pages;`, note: '컬럼 하나의 합계인데도 Seq Scan이 테이블의 페이지를 전부(78장) 읽었습니다. 열 저장이었다면 shipping_fee 값만 모여 있는 페이지 몇 장으로 끝났을 것입니다.' },
        { say: 'status 컬럼에는 값이 몇 종류나 있을까요? 종류가 적은 컬럼은 사전 인코딩(dictionary encoding)에 잘 맞습니다.', sql: `SELECT status, count(*) AS n
FROM orders
GROUP BY status
ORDER BY n DESC;`, note: '4종류뿐입니다. 열 저장이라면 값 하나를 2비트짜리 번호로 바꿔 저장할 수 있습니다.' },
        { say: '연속 길이 인코딩(run-length encoding)은 같은 값이 이어지는 구간(run)을 (값, 횟수) 한 쌍으로 줄입니다. 주문 번호 순서로 놓았을 때 status의 run이 몇 개인지 세어 봅니다. 앞 행과 값이 달라지는 곳마다 새 run이 시작됩니다.', sql: `SELECT count(*) FILTER (WHERE status IS DISTINCT FROM prev) AS runs
FROM (
  SELECT status, lag(status) OVER (ORDER BY order_id) AS prev
  FROM orders
) s;`, note: '9,000개의 값이 2천 개가 넘는 run이 됩니다. 만약 status로 정렬해서 저장한다면 run은 단 4개입니다. 열 저장 엔진이 데이터를 정렬해서 저장하려는 이유입니다.' },
        { say: 'PostgreSQL이 하는 압축도 봅니다. 큰 값은 TOAST가 자동으로 압축합니다. 18,000바이트짜리 반복 문자열을 저장하고, 원래 크기와 실제로 차지하는 크기를 비교합니다.', sql: `DROP TABLE IF EXISTS toast_demo;
CREATE TEMP TABLE toast_demo AS SELECT repeat('database ', 2000) AS t;

SELECT octet_length(t) AS raw_bytes, pg_column_size(t) AS stored_bytes
FROM toast_demo;`, note: '반복이 많은 값이라 아주 작게 줄었습니다. 다만 이것은 큰 값 하나를 따로 줄이는 것입니다. 열 저장처럼 컬럼 전체의 값들을 묶어서 줄이는 것과는 다릅니다.' },
      ],
    },
    problems: [
      {
        id: 'r03-p1',
        kind: 'number',
        prompt: '테이블이 2,000만 행이고 행 하나가 평균 120바이트입니다. 분석 쿼리가 4바이트짜리 컬럼 하나와 8바이트짜리 컬럼 하나만 읽습니다. 압축이 없다고 할 때, 열 저장이 읽는 바이트는 행 저장의 **몇 분의 1**일까요? (예: 5분의 1이면 5)',
        answer: 10,
        unit: '분의 1',
        explain: '행 저장은 행마다 120바이트를 전부 읽습니다. 열 저장은 필요한 두 컬럼만, 행마다 4 + 8 = 12바이트를 읽습니다. 120 ÷ 12 = 10이므로 10분의 1입니다. 행 수(2,000만)는 양쪽에 똑같이 곱해지므로 비율에는 영향이 없습니다. 2.4 GB 대 240 MB입니다.',
        hints: ['행 저장: 행마다 120바이트', '열 저장: 행마다 4 + 8바이트'],
      },
      {
        id: 'r03-p2',
        kind: 'number',
        prompt: '컬럼의 값이 저장된 순서대로 A A A A B B A A A C C C C C 입니다(14개). 연속 길이 인코딩(run-length encoding)을 하면 (값, 횟수) **쌍이 몇 개** 나올까요?',
        answer: 4,
        unit: '쌍',
        explain: '값이 바뀌는 곳에서 끊으면 (A,4) (B,2) (A,3) (C,5) 네 쌍입니다. 4 + 2 + 3 + 5 = 14로 개수가 맞습니다. A가 두 번 나뉘어 나온 것에 주의하세요. 값으로 정렬해 두었다면 (A,7) (B,2) (C,5) 세 쌍으로 더 줄어듭니다.',
        hints: ['같은 값이 "이어지는" 구간을 셉니다. 떨어져 있는 A는 따로 셉니다.'],
      },
      {
        id: 'r03-p3',
        kind: 'choice',
        prompt: '다음 중 열 저장(column store)이 행 저장보다 **불리한** 작업은 어느 것일까요?',
        choices: [
          '1억 행 테이블에서 컬럼 2개의 합계와 평균 구하기',
          '주문 1건을 주문 번호로 찾아 모든 컬럼을 보여 주고, 그 주문의 상태를 수정하기',
          '값이 5가지뿐인 문자열 컬럼을 압축해 저장하기',
          '특정 기간의 매출을 월별로 집계하기',
        ],
        answer: 1,
        explain: '행 하나의 모든 컬럼을 읽고 고치는 일은 행 저장에서는 페이지 한 장이면 되지만, 열 저장에서는 컬럼마다 흩어진 곳을 건드려야 합니다. 나머지 셋은 소수의 컬럼을 대량으로 훑거나 압축하는 일이라 열 저장이 유리합니다.',
      },
      {
        id: 'r03-p4',
        kind: 'choice',
        prompt: '사전 인코딩(dictionary encoding)의 효과가 가장 큰 컬럼은 어느 것일까요?',
        choices: [
          '행마다 값이 전부 다른 주문 번호 (order_id)',
          '값이 5가지뿐인 국가 코드 (country)',
          '행마다 내용이 다른 긴 메모 (memo)',
          '소수점 아래가 제각각인 센서 측정값',
        ],
        answer: 1,
        explain: '사전 인코딩은 값을 작은 번호로 바꾸고 "번호 → 원래 값" 사전을 한 벌만 둡니다. 종류가 5가지면 사전은 5줄이고 값 하나는 3비트면 됩니다. 값이 전부 다른 컬럼은 사전이 원본만큼 커져서 얻는 것이 없습니다. 주문 번호가 정수라 잘 줄어들 것 같지만, 그것은 사전이 아니라 비트 패킹이나 차이값 저장이 맡는 일입니다.',
      },
      {
        id: 'r03-p5',
        prompt: 'orders를 **order_id 순서**로 놓았을 때 **channel** 컬럼에서 같은 값이 이어지는 구간(run)이 몇 개인지(runs) 구하세요. 앞 행과 값이 달라지는 곳마다 새 run이 시작됩니다. 첫 행도 run 하나의 시작입니다.',
        columns: 'runs',
        hints: ['앞 행의 값은 lag(channel) OVER (ORDER BY order_id) 로 가져옵니다.', '첫 행은 앞 행이 없어 NULL입니다. NULL과도 "다르다"고 세려면 IS DISTINCT FROM 을 씁니다.', '서브쿼리로 감싼 뒤 count(*) FILTER (WHERE channel IS DISTINCT FROM prev)'],
        solution: `SELECT count(*) FILTER (WHERE channel IS DISTINCT FROM prev) AS runs
FROM (
  SELECT channel, lag(channel) OVER (ORDER BY order_id) AS prev
  FROM orders
) s;`,
        explain: 'run의 수가 곧 연속 길이 인코딩 뒤에 남는 쌍의 수입니다. channel은 3종류뿐이지만 주문 순서로는 값이 자주 바뀌어 run이 수천 개입니다. 같은 컬럼을 channel로 정렬해 저장하면 run은 3개가 됩니다. 정렬 순서가 압축률을 결정합니다.',
        wrong: [`SELECT count(DISTINCT channel) AS runs FROM orders`],
      },
    ],
    paper: {
      task: `아래 표를 가지고 종이에 적으세요.

| id | status | amount |
|---|---|---|
| 1 | paid | 30 |
| 2 | paid | 12 |
| 3 | refunded | 8 |
| 4 | paid | 45 |
| 5 | paid | 20 |
| 6 | cancelled | 15 |

1. 행 저장 방식으로 값이 디스크에 놓이는 순서를 한 줄로 적으세요.
2. 열 저장 방식으로 다시 적으세요.
3. status 컬럼을 사전 인코딩 하세요: 사전(값 → 번호)을 만들고, 번호로 바꾼 열을 적습니다. 값 하나에 몇 비트가 필요한가요?
4. 그 번호 열을 연속 길이 인코딩 하세요. 쌍이 몇 개인가요?
5. status로 정렬한 뒤 다시 연속 길이 인코딩 하면 쌍이 몇 개가 되나요?`,
      answer: `1. **행 저장**: 1 paid 30 · 2 paid 12 · 3 refunded 8 · 4 paid 45 · 5 paid 20 · 6 cancelled 15
2. **열 저장**: 1 2 3 4 5 6 · paid paid refunded paid paid cancelled · 30 12 8 45 20 15
3. **사전**: paid → 0, refunded → 1, cancelled → 2. 번호 열은 0 0 1 0 0 2 입니다. 3가지를 구분하려면 값 하나에 **2비트**가 필요합니다(1비트는 2가지까지만).
4. **연속 길이 인코딩**: (0,2) (1,1) (0,2) (2,1) → **4쌍**
5. 정렬하면 0 0 0 0 1 2 이고 (0,4) (1,1) (2,1) → **3쌍**입니다.

행이 600만 개로 늘어도 status가 3종류이고 정렬되어 있다면 쌍은 여전히 3개입니다. 열 저장이 "정렬 + 사전 + 연속 길이"를 함께 쓰는 이유입니다.`,
    },
    speak: {
      q: 'What is the difference between a row store and a column store, and when would you use each?',
      vocab: [['row store', '행 저장'], ['column store', '열 저장'], ['workload', '워크로드 — 일의 성격'], ['OLTP', '거래 처리 — 짧은 읽기와 쓰기가 많은 일'], ['OLAP', '분석 처리 — 많은 행을 훑는 일'], ['compression', '압축'], ['dictionary encoding', '사전 인코딩'], ['run-length encoding', '연속 길이 인코딩']],
      frames: ['A row store keeps … together, while a column store keeps … together.', '… is a good fit for … because …', 'For example, if a query only needs …, …', 'The trade-off is that …'],
      model: 'A row store keeps all the columns of one row together. A column store keeps all the values of one column together. A row store is a good fit for OLTP, because reading or writing one whole row touches only one page. A column store is a good fit for analytics. Analytical queries usually read a few columns from millions of rows. A column store reads only those columns, so it does much less I/O. It also compresses well, because the values in one column are similar. The trade-off is that updating a single row is slower in a column store. PostgreSQL is a row store.',
      ko: '행 저장은 한 행의 모든 컬럼을 함께 둡니다. 열 저장은 한 컬럼의 모든 값을 함께 둡니다. 행 저장은 OLTP에 잘 맞습니다. 행 하나를 통째로 읽거나 쓸 때 페이지 한 장만 건드리기 때문입니다. 열 저장은 분석에 잘 맞습니다. 분석 쿼리는 보통 수백만 행에서 컬럼 몇 개만 읽습니다. 열 저장은 그 컬럼들만 읽으므로 입출력이 훨씬 적습니다. 한 컬럼의 값들은 서로 비슷해서 압축도 잘 됩니다. 대가는 열 저장에서 행 하나를 수정하는 일이 더 느리다는 것입니다. PostgreSQL은 행 저장입니다.',
    },
    cards: [
      { q: '행 저장(NSM)과 열 저장(DSM)의 차이는?', a: '행 저장(row store)은 한 행의 모든 컬럼을 붙여 저장하고, 열 저장(column store)은 한 컬럼의 모든 값을 붙여 저장합니다.' },
      { q: 'OLAP 쿼리에 열 저장이 유리한 이유 두 가지는?', a: '필요한 컬럼만 읽어 입출력이 줄고, 같은 타입의 비슷한 값이 모여 있어 압축(compression)이 잘 되기 때문입니다.' },
      { q: '사전 인코딩과 연속 길이 인코딩은 각각 어떤 컬럼에 잘 맞나?', a: '사전 인코딩(dictionary encoding)은 값의 종류가 적은 컬럼에, 연속 길이 인코딩(run-length encoding)은 같은 값이 길게 이어지는(정렬된) 컬럼에 잘 맞습니다.' },
      { q: 'PostgreSQL은 행 저장인가 열 저장인가? 압축은 어떻게 하나?', a: '행 저장입니다. 튜플 하나에 그 행의 모든 컬럼이 들어 있고, 큰 값만 TOAST가 압축하거나 따로 떼어 저장합니다.' },
      { q: 'PAX 방식이란? 대표적인 파일 형식은?', a: '행들을 큰 묶음(row group)으로 나누고 묶음 안에서는 컬럼별로 모아 저장하는 혼합 방식입니다. Parquet와 ORC가 이 방식입니다.' },
    ],
  },

  // ─────────────────────────────────────────────────────────────
  {
    id: 'r04-buffer-pool',
    title: '버퍼 풀 — 메모리와 디스크 사이',
    en: 'The buffer pool',
    minutes: 45,
    cmu: 'L04 Buffer Pool',
    read: `
### 디스크는 느리고 메모리는 작다
페이지는 디스크에 있지만 디스크는 메모리보다 훨씬 느립니다. 그래서 데이터베이스는 자주 쓰는 페이지를 메모리에 올려 두고 거기서 읽고 씁니다. 이 메모리 영역이 **버퍼 풀(buffer pool)** 입니다. PostgreSQL에서는 [[shared_buffers]] 설정이 그 크기입니다.

### 구성 요소
버퍼 풀은 페이지 한 장이 들어가는 칸인 **프레임(frame)** 의 배열입니다. 여기에 세 가지 정보가 붙습니다.

- **페이지 테이블(page table)**: "몇 번 페이지가 어느 프레임에 있는가"를 찾는 해시 테이블.
- **핀 카운트(pin count)**: 지금 이 페이지를 쓰고 있는 작업의 수. 0이 아니면 내쫓을 수 없습니다.
- **더티 플래그(dirty flag)**: 메모리에서 고쳤지만 아직 디스크에 쓰지 않았다는 표시. 내쫓기 전에 디스크에 써야 합니다.

~~~fig
{"type":"boxes","caption":"프레임 4개짜리 버퍼 풀. P7은 사용 중(pin 1)이라 내쫓을 수 없고, P2는 dirty라 내쫓기 전에 디스크에 써야 한다","rows":[{"label":"페이지 테이블","cells":[{"t":"P7 → 프레임 0"},{"t":"P2 → 프레임 1"},{"t":"P9 → 프레임 2"},{"t":"—","c":"empty"}]},{"label":"프레임","cells":[{"t":"P7","sub":"pin 1 · clean","c":"accent"},{"t":"P2","sub":"pin 0 · dirty","c":"warn"},{"t":"P9","sub":"pin 0 · clean","c":"ok"},{"t":"빈 프레임","c":"empty"}]}]}
~~~

쿼리가 페이지를 요청하면 이렇게 진행됩니다.
1. 페이지 테이블을 찾아본다. 있으면 **hit**: 핀을 올리고 바로 쓴다.
2. 없으면 **miss**: 빈 프레임을 찾는다. 없으면 **희생자(victim)** 를 골라 내쫓는다(evict).
3. 희생자가 dirty면 먼저 디스크에 쓴다.
4. 디스크에서 원하는 페이지를 그 프레임으로 읽고 페이지 테이블을 고친다.

### 누구를 내쫓을까: 교체 정책
- **LRU (Least Recently Used)**: 가장 오래 쓰이지 않은 페이지를 내쫓습니다. 페이지를 쓸 때마다 순서를 고쳐야 해서 비용이 듭니다.
- **Clock**: LRU를 싸게 흉내 냅니다. 프레임을 원형으로 놓고 프레임마다 **참조 비트(reference bit)** 를 둡니다. 페이지를 쓰면 비트를 1로 만듭니다. 시곗바늘이 돌면서 비트가 1이면 0으로 내리고 지나가고(한 번 더 기회), 0이면 그 페이지를 내쫓습니다.

작은 예: 프레임 3개에 A, B, C가 있고 참조 비트가 A=1, B=0, C=1, 바늘은 A를 가리킵니다. 새 페이지 D가 필요합니다. 바늘은 A의 비트를 1에서 0으로 내리고 지나간 뒤, B의 비트가 0이므로 **B를 내쫓고** 그 자리에 D를 넣습니다.

PostgreSQL은 Clock의 변형인 **clock-sweep**을 씁니다. 비트 하나 대신 0~5의 **사용 횟수(usage count)** 를 두고, 쓸 때마다 올리고 바늘이 지날 때마다 1씩 내립니다. 0이 된 페이지가 희생자입니다. 자주 쓰인 페이지일수록 오래 살아남습니다.

### 순차 범람 (sequential flooding)
큰 테이블을 처음부터 끝까지 읽는 쿼리는 버퍼 풀을 "방금 읽었지만 다시는 안 쓸" 페이지로 채워 버립니다. 단순한 LRU는 이런 페이지를 가장 최근에 쓴 것으로 보고, 정작 자주 쓰이던 페이지를 내쫓습니다. 이것이 순차 범람입니다. 마지막 K번의 사용 시각을 보는 **LRU-K**, 사용 횟수를 세는 방식, 큰 순차 읽기 전용의 작은 버퍼가 대책입니다. PostgreSQL도 큰 테이블을 순차로 읽을 때는 작은 고리 모양 버퍼만 돌려 씁니다.

### 왜 OS에 맡기지 않나
운영체제에도 파일 캐시가 있습니다. 그런데 데이터베이스는 OS가 모르는 것을 압니다. 어떤 페이지가 곧 다시 필요한지, 그리고 **dirty 페이지를 언제 디스크에 써도 안전한지**입니다(로그보다 먼저 쓰면 안 됩니다. [DBA 트랙 · WAL과 장애 복구](#/l/d05-wal-recovery)에서 다룹니다). 그래서 데이터베이스는 자기 버퍼 풀을 직접 관리합니다. 참고로 PostgreSQL은 자기 버퍼 풀을 쓰면서도 파일을 읽고 쓸 때는 OS 캐시를 함께 거칩니다. 운영 지표로 버퍼 풀을 읽는 법은 [DBA 트랙 · 모니터링과 장애 진단](#/l/d08-monitoring)에 있습니다.

> 면접에서: "버퍼 풀은 디스크 페이지를 메모리 프레임에 캐시한다. 페이지 테이블로 찾고, 핀 카운트가 0인 페이지 중에서 교체 정책(LRU, Clock)으로 희생자를 고르고, dirty면 디스크에 쓴 뒤 내쫓는다."
`,
    follow: {
      steps: [
        { say: '버퍼 풀의 크기를 봅니다. pg_buffercache는 프레임마다 한 행을 보여 주는 뷰입니다. shared_buffers를 8 kB로 나눈 값이 프레임 수와 같은지 확인하세요.', sql: `CREATE EXTENSION IF NOT EXISTS pg_buffercache;

SHOW shared_buffers;

SELECT count(*) AS frames,
       count(relfilenode) AS used,
       count(*) - count(relfilenode) AS empty
FROM pg_buffercache;`, note: '128 MB ÷ 8 kB = 16,384 프레임입니다. 이 실습 DB는 작아서 대부분의 프레임이 비어 있습니다.' },
        { say: '어느 테이블의 페이지가 버퍼 풀에 몇 장 올라와 있는지 봅니다. 페이지 테이블이 답하는 질문("이 페이지는 어느 프레임에 있나")을 거꾸로 물어본 것입니다.', sql: `SELECT c.relname, count(*) AS buffers
FROM pg_buffercache b
JOIN pg_class c ON b.relfilenode = pg_relation_filenode(c.oid)
WHERE c.relname IN ('customers', 'orders', 'order_items', 'events')
GROUP BY c.relname
ORDER BY buffers DESC;` },
        { say: 'clock-sweep이 쓰는 사용 횟수(usage count)의 분포를 봅니다. 0~5 사이의 값이고, 자주 쓰인 페이지일수록 큽니다. NULL은 빈 프레임입니다.', sql: `SELECT usagecount, count(*) AS buffers
FROM pg_buffercache
GROUP BY usagecount
ORDER BY usagecount;`, note: '바늘이 한 바퀴 돌 때마다 값이 1씩 내려가고, 0이 된 페이지가 내쫓길 후보가 됩니다. 5인 페이지는 다섯 바퀴를 버팁니다.' },
        { say: 'hit와 miss를 봅니다. Buffers 줄의 shared hit은 버퍼 풀에서 바로 찾은 페이지 수이고, read가 있다면 디스크에서 읽어 온 페이지 수입니다.', sql: `EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, TIMING OFF, SUMMARY OFF)
SELECT count(*) FROM orders;`, note: '이 실습 DB는 전체가 버퍼 풀보다 작아서 페이지가 이미 메모리에 있습니다. 그래서 read 없이 hit만 나옵니다. 실제 서버에서 read가 크게 나오면 그 쿼리가 디스크를 읽고 있다는 뜻입니다.' },
        { say: 'dirty 플래그를 봅니다. accounts의 행 하나를 고치면 그 페이지는 메모리에서만 바뀐 상태가 됩니다.', sql: `UPDATE accounts SET balance = balance + 1 WHERE account_id = 1;

SELECT c.relname, count(*) AS buffers, count(*) FILTER (WHERE b.isdirty) AS dirty
FROM pg_buffercache b
JOIN pg_class c ON b.relfilenode = pg_relation_filenode(c.oid)
WHERE c.relname = 'accounts'
GROUP BY c.relname;`, note: 'accounts의 페이지가 dirty입니다. 커밋은 끝났지만 데이터 파일에는 아직 옛 내용이 있습니다. 그래도 안전한 이유는 변경이 로그(WAL)에 먼저 기록되었기 때문입니다.' },
        { say: 'CHECKPOINT는 dirty 페이지를 전부 디스크에 쓰라는 명령입니다. 실행한 뒤 dirty 수가 어떻게 되는지 봅니다.', sql: `CHECKPOINT;

SELECT count(*) AS buffers, count(*) FILTER (WHERE b.isdirty) AS dirty
FROM pg_buffercache b
JOIN pg_class c ON b.relfilenode = pg_relation_filenode(c.oid)
WHERE c.relname = 'accounts';`, note: 'dirty가 0이 되었습니다. 페이지는 여전히 버퍼 풀에 있지만 이제 디스크와 내용이 같습니다(clean). 내쫓을 때 다시 쓸 필요가 없습니다.' },
      ],
    },
    problems: [
      {
        id: 'r04-p1',
        kind: 'number',
        prompt: '프레임 4개가 원형으로 놓여 있고, 시곗바늘이 도는 순서대로 페이지 A, B, C, D가 들어 있습니다. 참조 비트는 A=1, B=1, C=0, D=1이고 바늘은 A를 가리킵니다. 핀 카운트는 모두 0입니다. 새 페이지가 필요할 때 Clock 알고리즘이 희생자를 정할 때까지 바늘이 살펴보는 **프레임은 몇 개**일까요? (희생자가 되는 프레임도 셉니다)',
        answer: 3,
        unit: '개',
        explain: 'A: 비트가 1이므로 0으로 내리고 지나갑니다(1개째). B: 비트가 1이므로 0으로 내리고 지나갑니다(2개째). C: 비트가 0이므로 희생자입니다(3개째). 그래서 3개를 살펴보고 C를 내쫓습니다. D는 보지 않습니다. 끝난 뒤의 비트는 A=0, B=0, D=1입니다.',
        hints: ['비트가 1이면 0으로 내리고 다음 프레임으로 갑니다.', '비트가 0인 프레임을 처음 만나면 거기서 멈춥니다.'],
      },
      {
        id: 'r04-p2',
        kind: 'number',
        prompt: '프레임 3개짜리 버퍼 풀이 비어 있습니다. 페이지를 1, 2, 3, 1, 4, 2 순서로 요청합니다. **LRU** 정책일 때 miss(디스크에서 읽어 와야 하는 경우)는 모두 **몇 번**일까요?',
        answer: 5,
        unit: '번',
        explain: '1, 2, 3은 처음이라 miss 3번이고 버퍼 풀이 찹니다. 1은 이미 있으므로 hit이며, 이제 가장 오래 쓰이지 않은 순서는 2, 3, 1입니다. 4는 miss이고 가장 오래된 2를 내쫓습니다(순서 3, 1, 4). 2는 방금 내쫓겼으므로 miss이고 3을 내쫓습니다. 합계는 3 + 1 + 1 = 5번, hit은 1번입니다.',
        hints: ['요청마다 "가장 오래 쓰이지 않은 순서"를 적어 가며 따라가세요.', 'hit이 나면 그 페이지가 가장 최근 것이 됩니다.'],
      },
      {
        id: 'r04-p3',
        kind: 'choice',
        prompt: '버퍼 풀이 꽉 찼고 새 페이지를 읽어 와야 합니다. 다음 중 **내쫓을 수 없는** 페이지는 어느 것일까요?',
        choices: [
          '핀 카운트가 0이고 dirty인 페이지',
          '핀 카운트가 2인 페이지',
          '핀 카운트가 0이고 clean인 페이지',
          '방금 순차 스캔이 읽고 지나간, 핀 카운트가 0인 페이지',
        ],
        answer: 1,
        explain: '핀 카운트가 0이 아니라는 것은 누군가 지금 그 페이지를 쓰고 있다는 뜻이므로 내쫓으면 안 됩니다. dirty 페이지는 "내쫓을 수 없는" 것이 아니라 "디스크에 먼저 쓴 뒤에 내쫓는" 페이지입니다. 시간이 더 걸릴 뿐입니다.',
      },
      {
        id: 'r04-p4',
        kind: 'choice',
        prompt: '단순한 LRU 버퍼 풀에서 순차 범람(sequential flooding)이 문제가 되는 이유는 무엇일까요?',
        choices: [
          '큰 테이블의 순차 스캔이 다시 쓰지 않을 페이지로 버퍼 풀을 채우고, 자주 쓰이던 페이지를 밀어내기 때문',
          '순차 스캔이 페이지에 핀을 꽂은 채로 끝나서 버퍼 풀이 영영 꽉 차기 때문',
          '순차 스캔이 읽은 페이지를 모두 dirty로 만들어 디스크 쓰기가 폭증하기 때문',
          '순차 스캔은 버퍼 풀을 거치지 않아 캐시의 혜택을 전혀 받지 못하기 때문',
        ],
        answer: 0,
        explain: 'LRU는 "최근에 쓴 것이 곧 다시 쓰일 것"이라고 가정합니다. 순차 스캔이 읽은 페이지는 최근에 쓰였지만 다시 쓰이지 않으므로 이 가정이 깨집니다. 읽기만 하는 스캔은 페이지를 dirty로 만들지 않고, 핀도 읽는 동안에만 꽂았다가 뺍니다.',
      },
      {
        id: 'r04-p5',
        kind: 'choice',
        prompt: 'PostgreSQL의 버퍼 교체 방식에 대한 설명으로 옳은 것은 어느 것일까요?',
        choices: [
          '정확한 LRU. 페이지마다 마지막 사용 시각을 기록해 가장 오래된 것을 내쫓는다',
          'clock-sweep. 프레임마다 0~5의 사용 횟수를 두고, 바늘이 지날 때 1씩 줄이다가 0인 페이지를 내쫓는다',
          'FIFO. 가장 먼저 읽어 온 페이지부터 내쫓는다',
          '무작위. 핀 카운트가 0인 페이지 중 아무것이나 내쫓는다',
        ],
        answer: 1,
        explain: 'PostgreSQL은 Clock의 변형인 clock-sweep을 씁니다. 참조 비트 하나 대신 최대 5까지 올라가는 사용 횟수를 써서, 자주 쓰인 페이지가 더 오래 남습니다. 정확한 LRU는 페이지를 쓸 때마다 공유 목록을 고쳐야 해서 동시 접속이 많을 때 병목이 되므로 쓰지 않습니다.',
      },
    ],
    paper: {
      task: `프레임 3개짜리 버퍼 풀이 비어 있습니다. 페이지 요청 순서는 **A, B, C, A, D, B, E, A** 입니다.

1. **LRU**로 따라가세요. 요청마다 hit / miss, 내쫓긴 페이지, 버퍼 풀의 내용(오래된 것 → 최근 것)을 표로 적습니다. miss는 모두 몇 번인가요?
2. 같은 순서를 **Clock**으로 다시 따라가세요. 규칙은 다음과 같습니다.
  - 빈 프레임이 있으면 앞의 빈 프레임부터 채웁니다(바늘은 움직이지 않습니다).
  - 새로 들어온 페이지와 hit 된 페이지의 참조 비트는 1입니다.
  - 바늘은 프레임 0에서 시작합니다. 희생자를 고른 뒤에는 그다음 프레임을 가리킵니다.
3. 두 정책의 miss 수를 비교하고, Clock이 LRU와 다른 선택을 한 요청이 어디인지 찾으세요.`,
      answer: `**1. LRU** — miss 7번, hit 1번

| 요청 | 결과 | 내쫓김 | 버퍼 풀 (오래된 것 → 최근 것) |
|---|---|---|---|
| A | miss | | A |
| B | miss | | A B |
| C | miss | | A B C |
| A | hit | | B C A |
| D | miss | B | C A D |
| B | miss | C | A D B |
| E | miss | A | D B E |
| A | miss | D | B E A |

**2. Clock** — miss 6번, hit 2번. 괄호 안은 참조 비트입니다.

| 요청 | 결과 | 바늘이 한 일 | 프레임 0 · 1 · 2 | 다음 바늘 |
|---|---|---|---|---|
| A | miss | 빈 프레임 0에 넣음 | A(1) · 빈 · 빈 | 0 |
| B | miss | 빈 프레임 1에 넣음 | A(1) · B(1) · 빈 | 0 |
| C | miss | 빈 프레임 2에 넣음 | A(1) · B(1) · C(1) | 0 |
| A | hit | 비트는 이미 1 | A(1) · B(1) · C(1) | 0 |
| D | miss | A, B, C를 차례로 1 → 0. 다시 A: 0이므로 내쫓음 | D(1) · B(0) · C(0) | 1 |
| B | hit | B의 비트를 1로 | D(1) · B(1) · C(0) | 1 |
| E | miss | B를 1 → 0. C: 0이므로 내쫓음 | D(1) · B(0) · E(1) | 0 |
| A | miss | D를 1 → 0. B: 0이므로 내쫓음 | D(0) · A(1) · E(1) | 2 |

**3.** 다섯 번째 요청(D)에서 갈립니다. LRU는 가장 오래 쓰이지 않은 B를 내쫓았지만, Clock은 세 비트가 모두 1이라 한 바퀴를 돌고 **방금 쓴 A**를 내쫓았습니다. Clock은 "최근에 쓰였는가"를 비트 하나로만 기억하므로 누가 더 최근인지는 구분하지 못합니다. 이번에는 우연히 그 덕분에 B가 남아 hit이 하나 늘었습니다. 요청 순서가 다르면 결과는 반대가 될 수도 있습니다. Clock은 LRU의 **근사**이지 같은 것이 아닙니다.`,
    },
    speak: {
      q: 'What is a buffer pool, and how does it decide which page to evict?',
      vocab: [['buffer pool', '버퍼 풀'], ['frame', '프레임 — 페이지 한 장이 들어가는 메모리 칸'], ['page table', '페이지 테이블'], ['pin', '핀을 꽂다 — 사용 중이라고 표시하다'], ['dirty page', '더티 페이지 — 메모리에서만 바뀐 페이지'], ['evict', '내쫓다'], ['replacement policy', '교체 정책'], ['least recently used', '가장 오래 쓰이지 않은']],
      frames: ['The buffer pool keeps … in memory.', 'When … is full, it must …', 'A page cannot be evicted while …', 'If the page is dirty, … first.'],
      model: 'Disk is slow, so the database keeps copies of pages in a memory area called the buffer pool. It is an array of frames, and a page table maps page numbers to frames. When a query needs a page, the database first looks in the page table. If the page is not there, it reads the page from disk into a free frame. When the buffer pool is full, it must evict a page. A page cannot be evicted while it is pinned. If the page is dirty, the database writes it to disk first. LRU evicts the least recently used page. Clock is a cheaper approximation of LRU.',
      ko: '디스크는 느리기 때문에 데이터베이스는 페이지의 복사본을 버퍼 풀이라는 메모리 영역에 둡니다. 버퍼 풀은 프레임의 배열이고, 페이지 테이블이 페이지 번호를 프레임에 연결합니다. 쿼리가 페이지를 필요로 하면 데이터베이스는 먼저 페이지 테이블을 봅니다. 페이지가 없으면 디스크에서 빈 프레임으로 읽어 옵니다. 버퍼 풀이 꽉 차면 페이지 하나를 내쫓아야 합니다. 핀이 꽂혀 있는 동안에는 페이지를 내쫓을 수 없습니다. 페이지가 dirty면 데이터베이스는 먼저 디스크에 씁니다. LRU는 가장 오래 쓰이지 않은 페이지를 내쫓습니다. Clock은 LRU를 더 싸게 흉내 낸 것입니다.',
    },
    cards: [
      { q: '버퍼 풀(buffer pool)이란?', a: '디스크의 페이지를 메모리에 캐시해 두는 영역입니다. 페이지 한 장이 들어가는 프레임(frame)의 배열이고, 페이지 테이블(page table)로 어느 페이지가 어느 프레임에 있는지 찾습니다.' },
      { q: '핀 카운트(pin count)와 더티 플래그(dirty flag)는 각각 무엇을 뜻하나?', a: '핀 카운트는 그 페이지를 지금 쓰고 있는 작업의 수로, 0이 아니면 내쫓을 수 없습니다. 더티 플래그는 메모리에서 고쳤지만 아직 디스크에 쓰지 않았다는 표시로, 내쫓기 전에 써야 합니다.' },
      { q: 'Clock 교체 정책은 어떻게 동작하나?', a: '프레임을 원형으로 놓고 참조 비트(reference bit)를 둡니다. 바늘이 돌면서 비트가 1이면 0으로 내리고 지나가고, 0이면 그 페이지를 내쫓습니다. LRU를 싸게 흉내 낸 것입니다.' },
      { q: '순차 범람(sequential flooding)이란?', a: '큰 순차 스캔이 다시 쓰지 않을 페이지로 버퍼 풀을 채워, 자주 쓰이던 페이지가 밀려나는 현상입니다. LRU-K, 사용 횟수 기반 정책, 순차 읽기 전용 버퍼로 막습니다.' },
      { q: 'PostgreSQL의 버퍼 교체 정책은?', a: 'clock-sweep입니다. 프레임마다 0~5의 사용 횟수(usage count)를 두고, 바늘이 지날 때마다 1씩 줄여 0이 된 페이지를 내쫓습니다.' },
    ],
  },

  // ─────────────────────────────────────────────────────────────
  {
    id: 'r05-hash-tables',
    title: '해시 테이블',
    en: 'Hash tables',
    minutes: 45,
    cmu: 'L07 Hash Tables',
    read: `
### 키로 한 번에 찾아가기
해시 테이블(hash table)은 키를 주면 값이 있는 자리를 **평균적으로 한 번에** 찾는 자료 구조입니다. 재료는 두 가지입니다.

- **해시 함수(hash function)**: 키를 큰 정수로 바꿉니다. 같은 키는 항상 같은 수가 되고, 다른 키는 골고루 흩어져야 합니다.
- **충돌 처리(collision handling)**: 서로 다른 키가 같은 자리로 갈 때의 규칙입니다.

자리는 보통 "해시값을 버킷 수로 나눈 나머지"로 정합니다. 버킷이 8개라면 해시값의 아래 3비트가 자리 번호입니다.

### 정적 해싱: 크기가 정해진 테이블
**체이닝(chaining)**: 버킷마다 목록을 달아 같은 자리에 온 키를 모두 겁니다.

**선형 탐사(linear probing)**: 자리가 차 있으면 바로 **다음 칸**을 봅니다. 빈칸이 나올 때까지 갑니다. 찾을 때도 같은 길을 따라가다가 빈칸을 만나면 "없다"고 답합니다.

작은 예: 칸이 8개(0~7)이고 자리는 키를 8로 나눈 나머지입니다. 키 10, 18, 3, 26을 차례로 넣습니다.
- 10 → 2번 칸 (비어 있음)
- 18 → 2번 칸이 찼으므로 3번 칸
- 3 → 3번 칸이 찼으므로 4번 칸
- 26 → 2번, 3번, 4번이 모두 찼으므로 5번 칸

~~~fig
{"type":"boxes","caption":"선형 탐사: 10, 18, 3, 26을 넣은 뒤. 18, 3, 26은 원래 자리에서 밀려났다","rows":[{"label":"칸 번호","cells":[{"t":"0","c":"muted"},{"t":"1","c":"muted"},{"t":"2","c":"muted"},{"t":"3","c":"muted"},{"t":"4","c":"muted"},{"t":"5","c":"muted"},{"t":"6","c":"muted"},{"t":"7","c":"muted"}]},{"label":"들어 있는 키","cells":[{"t":"","c":"empty"},{"t":"","c":"empty"},{"t":"10","sub":"제자리","c":"ok"},{"t":"18","sub":"원래 2","c":"warn"},{"t":"3","sub":"원래 3","c":"warn"},{"t":"26","sub":"원래 2","c":"warn"},{"t":"","c":"empty"},{"t":"","c":"empty"}]}]}
~~~

키 3은 원래 자리가 3번인데 4번에 가 있습니다. 한번 뭉치기 시작하면 덩어리가 점점 커지는 것이 선형 탐사의 약점입니다(clustering). 그래도 메모리에서 이어진 칸을 차례로 읽으므로 실제로는 매우 빠릅니다. 이 밖에 해시 함수 두 개로 자리 두 곳을 번갈아 쓰는 **쿠쿠 해싱(cuckoo hashing)** 도 있습니다.

정적 해싱의 문제는 테이블이 차면 더 큰 테이블을 만들고 **전부 다시 넣어야** 한다는 점입니다(rehash).

### 동적 해싱: 조금씩 자라는 테이블
**확장 가능 해싱(extendible hashing)** 은 넘친 버킷 **하나만** 쪼갭니다.
- **디렉터리(directory)** 가 해시값의 아래쪽 비트 몇 개를 보고 버킷을 가리킵니다. 보는 비트 수가 **전역 깊이(global depth)** 입니다.
- 버킷마다 **지역 깊이(local depth)** 가 있습니다. 그 버킷의 키들이 공통으로 가진 비트 수입니다.

~~~fig
{"type":"boxes","caption":"확장 가능 해싱: 전역 깊이 2. 버킷 A는 지역 깊이가 1이라 디렉터리 두 칸이 함께 가리킨다","rows":[{"label":"디렉터리","cells":[{"t":"00","sub":"→ 버킷 A"},{"t":"01","sub":"→ 버킷 B"},{"t":"10","sub":"→ 버킷 A"},{"t":"11","sub":"→ 버킷 C"}]},{"label":"버킷","cells":[{"t":"A: 4, 12, 6","sub":"지역 깊이 1 (끝 비트 0)","c":"accent","w":2},{"t":"B: 5, 9","sub":"지역 깊이 2 (01)","c":"ok"},{"t":"C: 3, 7","sub":"지역 깊이 2 (11)","c":"ok"}]}]}
~~~

버킷 A가 넘치면 A만 둘로 쪼개고 지역 깊이를 2로 올립니다. 디렉터리는 그대로이고, 00 칸과 10 칸이 이제 서로 다른 버킷을 가리킬 뿐입니다. 반대로 지역 깊이가 이미 전역 깊이와 같은 버킷 B가 넘치면, 구분할 비트가 하나 더 필요하므로 **디렉터리를 두 배**(8칸)로 늘립니다. 어느 경우든 다른 버킷의 키는 건드리지 않습니다.

**선형 해싱(linear hashing)** 은 디렉터리 없이, 정해진 순서대로 버킷을 하나씩 쪼개 나갑니다. PostgreSQL의 해시 인덱스가 이 계열입니다.

### 데이터베이스는 해시 테이블을 어디에 쓰나
- **해시 조인(hash join)**: 작은 쪽 테이블로 해시 테이블을 만들고, 큰 쪽의 각 행으로 찾아봅니다.
- **해시 집계(hash aggregate)**: GROUP BY의 그룹마다 자리를 만들어 합계를 쌓습니다.
- **해시 인덱스(hash index)**, 그리고 버퍼 풀의 페이지 테이블.

### 해시와 B+Tree
해시는 [[=]] 검색이 평균 O(1)이지만, 해시 함수가 키의 순서를 흩어 버리므로 **범위 검색과 정렬에 쓸 수 없습니다**. B+Tree는 O(log n)이지만 [[=]], [[<]], [[BETWEEN]], [[ORDER BY]]를 모두 돕습니다. 그래서 인덱스의 기본은 B+Tree이고, 해시는 주로 쿼리를 실행하는 동안 잠깐 만드는 구조로 쓰입니다. B+Tree 인덱스는 [성능 트랙 · B-tree 인덱스](#/l/p02-btree-index)에서 직접 만들어 봅니다.

> 면접에서: "해시 테이블은 등호 검색이 평균 O(1)이다. 충돌은 체이닝이나 선형 탐사로 처리하고, 크기가 변할 때는 확장 가능 해싱처럼 버킷 하나씩 쪼개는 동적 방식을 쓴다. 순서가 없어서 범위 검색은 못 한다."
`,
    follow: {
      steps: [
        { say: '해시 함수를 직접 불러 봅니다. PostgreSQL이 정수에 쓰는 해시 함수입니다. 1, 2, 3처럼 붙어 있는 키가 어떻게 흩어지는지 보세요.', sql: `SELECT hashint4(1) AS h1, hashint4(2) AS h2, hashint4(3) AS h3;`, note: '이웃한 키가 전혀 다른 수가 됩니다. 이렇게 순서를 흩어 버리기 때문에 해시로는 범위 검색을 할 수 없습니다.' },
        { say: '버킷이 8개라면 해시값의 아래 3비트가 버킷 번호입니다. 고객 8명이 어느 버킷으로 가는지 봅니다. 같은 버킷에 온 키들이 충돌입니다.', sql: `SELECT customer_id, hashint4(customer_id) & 7 AS bucket
FROM customers
WHERE customer_id <= 8
ORDER BY customer_id;`, note: '1번과 2번이 같은 버킷으로 갔습니다. 키가 8개, 버킷이 8개여도 충돌은 흔합니다. 그래서 충돌 처리 규칙이 꼭 필요합니다.' },
        { say: '600명 전체를 8개 버킷에 넣으면 고르게 퍼질까요? 좋은 해시 함수라면 버킷마다 600 ÷ 8 = 75명 근처여야 합니다.', sql: `SELECT hashint4(customer_id) & 7 AS bucket, count(*) AS n
FROM customers
GROUP BY 1
ORDER BY 1;` },
        { say: '해시 인덱스를 만들고, 등호 검색과 범위 검색에서 어떻게 쓰이는지 봅니다. 차이가 잘 보이도록 순차 스캔을 잠시 꺼 둡니다.', sql: `CREATE INDEX IF NOT EXISTS idx_customers_city_hash ON customers USING hash (city);

SET enable_seqscan = off;
EXPLAIN (COSTS OFF) SELECT * FROM customers WHERE city = 'Seoul';
EXPLAIN (COSTS OFF) SELECT * FROM customers WHERE city > 'S';
RESET enable_seqscan;`, note: '등호 검색의 계획에는 idx_customers_city_hash가 나옵니다. 범위 검색은 순차 스캔을 꺼 두었는데도 Seq Scan입니다. 해시 인덱스는 순서가 없어서 범위 조건에는 아예 쓸 수 없기 때문입니다.' },
        { say: '해시 조인을 봅니다. 다른 조인 방식을 잠시 꺼서 플래너가 해시 조인을 고르게 합니다. Hash 노드 아래에 있는 테이블로 해시 테이블을 만들고, 다른 쪽 테이블의 행으로 찾아봅니다.', sql: `SET enable_mergejoin = off;
SET enable_nestloop = off;
EXPLAIN (COSTS OFF)
SELECT c.name, o.order_id
FROM customers c JOIN orders o ON o.customer_id = c.customer_id;
RESET enable_mergejoin;
RESET enable_nestloop;`, note: 'Hash 노드 아래에 작은 테이블(customers, 600행)이 있습니다. 작은 쪽으로 해시 테이블을 만들어야 메모리를 덜 쓰기 때문입니다. 조인 방식의 비교는 [성능 트랙 · 조인 알고리즘](#/l/p05-join-algorithms)에서 이어집니다.' },
      ],
    },
    problems: [
      {
        id: 'r05-p1',
        kind: 'number',
        prompt: '칸이 10개(0~9)인 해시 테이블에 선형 탐사(linear probing)를 씁니다. 자리는 키를 10으로 나눈 나머지입니다. 키 23, 33, 14, 43을 이 순서대로 넣으면 **43은 몇 번 칸**에 들어갈까요?',
        answer: 6,
        unit: '번 칸',
        explain: '23 → 나머지 3, 3번 칸. 33 → 나머지 3인데 찼으므로 4번 칸. 14 → 나머지 4인데 33이 차지했으므로 5번 칸. 43 → 나머지 3이고 3번(23), 4번(33), 5번(14)이 모두 찼으므로 6번 칸입니다. 14는 충돌한 적 없는 자리(4)를 남에게 빼앗겨 밀려났습니다. 선형 탐사에서 덩어리가 커지는 모습입니다.',
        hints: ['키마다 원래 자리(나머지)를 먼저 적으세요.', '자리가 차 있으면 다음 칸, 또 차 있으면 그다음 칸입니다.'],
      },
      {
        id: 'r05-p2',
        kind: 'number',
        prompt: '확장 가능 해싱(extendible hashing)에서 전역 깊이(global depth)가 3이고, 어떤 버킷의 지역 깊이(local depth)가 1입니다. 디렉터리에서 이 버킷을 가리키는 **칸은 몇 개**일까요?',
        answer: 4,
        unit: '칸',
        explain: '전역 깊이가 3이면 디렉터리는 2 × 2 × 2 = 8칸입니다. 지역 깊이가 1인 버킷은 비트 1개만으로 정해지므로, 나머지 3 − 1 = 2비트가 무엇이든 같은 버킷을 가리킵니다. 2비트의 경우의 수는 2 × 2 = 4이므로 4칸입니다. 일반식은 2의 (전역 깊이 − 지역 깊이) 제곱입니다.',
        hints: ['디렉터리는 2의 (전역 깊이) 제곱 칸입니다.', '지역 깊이가 전역 깊이보다 작을수록 여러 칸이 같은 버킷을 가리킵니다.'],
      },
      {
        id: 'r05-p3',
        kind: 'choice',
        prompt: '다음 조건 중 해시 인덱스를 **쓸 수 없는** 것은 어느 것일까요?',
        choices: [
          "WHERE email = 'a@example.com'",
          'WHERE price BETWEEN 100 AND 200',
          'WHERE customer_id = 42',
          "WHERE name = 'Kayak'",
        ],
        answer: 1,
        explain: 'BETWEEN은 범위 검색입니다. 해시 함수는 100과 101을 전혀 다른 버킷으로 보내므로, "100부터 200까지"가 어디에 모여 있는지 알 방법이 없습니다. 나머지 셋은 모두 등호 검색이라 키를 해시해서 버킷 하나만 보면 됩니다. 컬럼의 타입(글자인지 숫자인지)은 상관없습니다.',
      },
      {
        id: 'r05-p4',
        kind: 'choice',
        prompt: '정적 해시 테이블과 비교할 때, 확장 가능 해싱(extendible hashing)의 장점은 무엇일까요?',
        choices: [
          '테이블이 찼을 때 넘친 버킷 하나만 쪼개면 되고, 나머지 키는 다시 넣지 않아도 된다',
          '충돌이 절대 일어나지 않는다',
          '키가 정렬된 순서로 저장되어 범위 검색을 할 수 있다',
          '해시 함수를 계산하지 않아도 된다',
        ],
        answer: 0,
        explain: '정적 해싱은 테이블이 차면 더 큰 테이블을 만들어 모든 키를 다시 넣어야 합니다. 확장 가능 해싱은 넘친 버킷만 쪼개고, 필요할 때만 디렉터리(포인터 배열)를 두 배로 늘립니다. 충돌은 여전히 일어나며 버킷 안에서 처리합니다. 해시라는 점은 그대로이므로 순서도 여전히 없습니다.',
      },
      {
        id: 'r05-p5',
        prompt: 'customers 600명을 customer_id의 해시값으로 버킷 4개에 나눕니다. 버킷 번호는 [[hashint4(customer_id) & 3]] (해시값의 아래 2비트)입니다. 버킷 번호(bucket)와 버킷별 고객 수(n)를 버킷 번호 순으로 구하세요.',
        columns: 'bucket, n',
        ordered: true,
        hints: ['SELECT hashint4(customer_id) & 3 AS bucket, count(*) AS n', 'GROUP BY 1 ORDER BY 1'],
        solution: `SELECT hashint4(customer_id) & 3 AS bucket, count(*) AS n
FROM customers
GROUP BY 1
ORDER BY 1;`,
        explain: '버킷마다 600 ÷ 4 = 150명 근처로 고르게 나뉩니다. 해시 조인과 해시 집계가 큰 입력을 여러 조각으로 나눌 때 하는 일이 정확히 이것입니다. 해시 함수가 고르지 않으면 한 버킷에 행이 몰려 성능이 무너집니다.',
      },
    ],
    paper: {
      task: `칸이 8개(0~7)인 해시 테이블이 있습니다. 자리는 키를 8로 나눈 나머지입니다.

1. **선형 탐사**로 키 5, 13, 21, 6, 14를 이 순서대로 넣으세요. 키마다 살펴본 칸을 적고, 마지막 테이블을 그리세요. 7번 칸 다음은 0번 칸입니다.
2. 키 29를 찾으려면 어느 칸들을 살펴보고 어디서 멈추나요?
3. 같은 키들을 **체이닝**으로 넣으면 각 버킷의 목록은 어떻게 되나요?
4. 한 문장으로: 이 테이블에서 "10 이상 20 이하인 키"를 찾으려면 왜 모든 칸을 봐야 하나요?`,
      answer: `**1. 선형 탐사**
- 5 → 나머지 5. 5번 칸에 넣음
- 13 → 나머지 5. 5번이 찼으므로 6번 칸
- 21 → 나머지 5. 5번, 6번이 찼으므로 7번 칸
- 6 → 나머지 6. 6번, 7번이 찼으므로 처음으로 돌아가 0번 칸
- 14 → 나머지 6. 6번, 7번, 0번이 찼으므로 1번 칸

~~~fig
{"type":"boxes","caption":"마지막 상태. 6과 14는 끝을 지나 처음으로 돌아왔다","rows":[{"label":"칸 번호","cells":[{"t":"0","c":"muted"},{"t":"1","c":"muted"},{"t":"2","c":"muted"},{"t":"3","c":"muted"},{"t":"4","c":"muted"},{"t":"5","c":"muted"},{"t":"6","c":"muted"},{"t":"7","c":"muted"}]},{"label":"들어 있는 키","cells":[{"t":"6","sub":"원래 6","c":"warn"},{"t":"14","sub":"원래 6","c":"warn"},{"t":"","c":"empty"},{"t":"","c":"empty"},{"t":"","c":"empty"},{"t":"5","sub":"제자리","c":"ok"},{"t":"13","sub":"원래 5","c":"warn"},{"t":"21","sub":"원래 5","c":"warn"}]}]}
~~~

**2.** 29의 나머지는 5입니다. 5번(5), 6번(13), 7번(21), 0번(6), 1번(14)을 차례로 보고, **2번 칸이 비어 있으므로** 거기서 멈추고 "없다"고 답합니다. 없는 키 하나를 확인하는 데 여섯 칸을 봤습니다. 덩어리가 길어지면 검색도 길어집니다.

**3. 체이닝**: 5번 버킷에 5 → 13 → 21, 6번 버킷에 6 → 14. 나머지 버킷은 비어 있습니다.

**4.** 해시 함수가 키의 순서를 흩어 놓아서, 10과 20 사이의 키가 어느 칸에 있는지 미리 알 수 없기 때문입니다.`,
    },
    speak: {
      q: 'How does a hash table work, and when would a database use a hash instead of a B+Tree?',
      vocab: [['hash function', '해시 함수'], ['bucket', '버킷 — 키가 들어가는 자리'], ['collision', '충돌'], ['chaining', '체이닝 — 버킷에 목록을 다는 방식'], ['linear probing', '선형 탐사 — 다음 칸을 차례로 보는 방식'], ['equality lookup', '등호 검색'], ['range scan', '범위 검색'], ['on average', '평균적으로']],
      frames: ['A hash function maps … to …', 'When two keys …, we call it a collision.', '… is good for …, but it cannot …', 'That is why … uses …'],
      model: 'A hash table uses a hash function to map a key to a bucket. A lookup takes constant time on average. Sometimes two different keys go to the same bucket. We call this a collision. With chaining, each bucket keeps a list of keys. With linear probing, we simply try the next slot. A hash table is good for equality lookups, but it cannot do range scans, because hashing destroys the order of the keys. That is why databases use B+Trees for most indexes, and use hash tables inside hash joins and hash aggregation.',
      ko: '해시 테이블은 해시 함수를 써서 키를 버킷에 대응시킵니다. 검색은 평균적으로 상수 시간이 걸립니다. 가끔 서로 다른 두 키가 같은 버킷으로 갑니다. 이것을 충돌이라고 부릅니다. 체이닝에서는 버킷마다 키의 목록을 둡니다. 선형 탐사에서는 그냥 다음 칸을 시도합니다. 해시 테이블은 등호 검색에 좋지만 범위 검색은 할 수 없습니다. 해싱이 키의 순서를 없애 버리기 때문입니다. 그래서 데이터베이스는 대부분의 인덱스에 B+Tree를 쓰고, 해시 테이블은 해시 조인과 해시 집계 안에서 씁니다.',
    },
    cards: [
      { q: '해시 테이블에서 충돌(collision)이란 무엇이고, 대표적인 처리 방법 두 가지는?', a: '서로 다른 키가 같은 버킷으로 가는 것입니다. 버킷마다 목록을 다는 체이닝(chaining)과, 다음 빈칸을 찾아가는 선형 탐사(linear probing)가 대표적입니다.' },
      { q: '정적 해싱의 약점과, 확장 가능 해싱(extendible hashing)이 그것을 푸는 방법은?', a: '정적 해싱은 테이블이 차면 전체를 더 큰 테이블에 다시 넣어야 합니다(rehash). 확장 가능 해싱은 넘친 버킷 하나만 쪼개고, 필요할 때만 디렉터리를 두 배로 늘립니다.' },
      { q: '확장 가능 해싱의 전역 깊이(global depth)와 지역 깊이(local depth)는?', a: '전역 깊이는 디렉터리가 보는 해시 비트 수이고, 지역 깊이는 한 버킷의 키들이 공통으로 가진 비트 수입니다. 지역 깊이가 전역 깊이와 같은 버킷이 넘치면 디렉터리가 두 배가 됩니다.' },
      { q: '데이터베이스 안에서 해시 테이블이 쓰이는 곳은?', a: '해시 조인(hash join), 해시 집계(hash aggregate), 해시 인덱스(hash index)입니다. 버퍼 풀의 페이지 테이블도 해시 테이블입니다.' },
      { q: '해시 인덱스가 B+Tree보다 못하는 것은? 이유는?', a: '범위 검색(range scan)과 정렬입니다. 해시 함수가 키의 순서를 흩어 버려서, 가까운 키가 전혀 다른 버킷에 들어가기 때문입니다.' },
    ],
  },
];
