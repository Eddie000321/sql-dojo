// 원리 트랙 조각 2 — 인덱스와 질의 처리: B+Tree · 외부 정렬 · 조인 비용 · 실행 모델 · 옵티마이저
// 레슨 배열을 default export 합니다. 형식은 content/t5-internals.js 맨 위의 설명을 보세요.
// 본문 표기: **굵게**, [[인라인 코드]], ~~~sql / ~~~fig 블록, | 표 |, > 주의. 백틱과 달러-중괄호는 쓰지 않습니다.

const PAGEINSPECT = `CREATE EXTENSION IF NOT EXISTS pageinspect;`;

export default [
  // ───────────────────────────────────────────────────────── r06
  {
    id: 'r06-bplus-tree',
    title: 'B+Tree — 넣고, 쪼개고, 찾기',
    en: 'B+Trees: search, insert and split',
    minutes: 45,
    cmu: 'L08–L09 Indexes (B+Tree)',
    read: `
### 왜 이진 트리가 아니라 B+Tree인가
디스크에서 비싼 것은 계산이 아니라 **페이지를 읽는 횟수(I/O)** 입니다. 이진 탐색 트리는 노드 하나에 키가 하나라서, 행이 100만 개면 높이가 약 20입니다. 값 하나를 찾는 데 페이지를 20번 읽습니다.

**B+Tree**는 노드 하나가 **페이지 한 장**이고, 그 안에 키를 수백 개 넣습니다. 한 노드가 가리키는 자식의 수를 **팬아웃(fan-out)** 이라고 합니다. 팬아웃이 100이면 3단계로 100 × 100 × 100 = 100만 개의 항목을 가리킵니다. 그래서 실제 B+Tree의 높이는 대부분 3~4입니다.

### 구조: 길 안내판과 실제 데이터
- **내부 노드(internal node)**: 길 안내만 합니다. 키 k개와 자식 포인터 k+1개를 가집니다. 여기 있는 키를 구분 키(separator key)라고 부릅니다.
- **리프 노드(leaf node)**: 실제 항목이 있습니다. 키와 함께 그 행이 테이블의 어디에 있는지(record id)를 가집니다.
- 모든 리프는 **같은 깊이**에 있고(균형), 옆 리프와 **서로 연결**되어 있습니다.
- 노드 안의 키는 항상 **정렬**되어 있습니다.

이 레슨의 그림은 손으로 따라 하기 쉽도록 **노드 하나에 키를 최대 3개**만 넣습니다. 규칙은 "구분 키보다 작으면 왼쪽, **크거나 같으면 오른쪽**"입니다.

~~~fig
{"type":"btree","caption":"키 31 찾기: 루트에서 31은 20보다 크거나 같으므로 오른쪽 리프로 내려간다","levels":[[{"keys":[20]}],[{"keys":[5,12]},{"keys":[20,31,40]}]],"hl":[31]}
~~~

### 찾기와 범위 검색
- **한 값 찾기(point lookup)**: 루트에서 시작해 구분 키와 비교하며 한 단계씩 내려갑니다. 읽는 페이지 수는 트리의 높이와 같습니다.
- **범위 검색(range scan)**: 시작 값이 있는 리프까지 **한 번만** 내려간 다음, 리프의 연결을 따라 옆으로 읽습니다. [[BETWEEN]], [[<]], [[ORDER BY]] 가 B+Tree로 빨라지는 이유입니다.

### 넣기와 쪼개기 (split)
새 키는 항상 **리프**에 들어갑니다. 자리가 있으면 정렬된 자리에 넣고 끝납니다. 자리가 없으면 쪼갭니다.

1. **리프 쪼개기**: 넘친 리프를 반으로 나누고, 오른쪽 리프의 **첫 키를 부모에 복사**합니다(copy up). 키는 리프에도 그대로 남습니다. 실제 데이터는 리프에만 있기 때문입니다.
2. **내부 노드 쪼개기**: 부모도 넘치면 반으로 나누고, **가운데 키를 위로 옮깁니다**(push up). 이때는 키가 아래에 남지 않습니다. 내부 노드의 키는 안내판일 뿐이기 때문입니다.
3. 루트가 쪼개지면 새 루트가 생기고 **높이가 1 늘어납니다**. B+Tree는 아래가 아니라 위로 자랍니다. 그래서 항상 균형이 맞습니다.

위 그림에 35를 넣으면 오른쪽 리프가 20, 31, 35, 40 네 개로 넘칩니다. 20, 31 과 35, 40 으로 나누고 35를 부모에 복사합니다.

~~~fig
{"type":"btree","caption":"35를 넣은 뒤: 리프가 쪼개지고 35가 부모로 복사되었다 (리프에도 35가 남아 있다)","levels":[[{"keys":[20,35]}],[{"keys":[5,12]},{"keys":[20,31]},{"keys":[35,40]}]],"hl":[35]}
~~~

지우기는 반대입니다. 노드가 절반보다 비면 옆 노드에서 빌려 오거나(redistribute) 합칩니다(merge). 단순화하면 이렇고, 실제 시스템은 합치기를 뒤로 미루는 경우가 많습니다.

### 클러스터드와 논클러스터드
- **클러스터드 인덱스(clustered index)**: 테이블의 행 자체가 인덱스 키 순서로 저장됩니다. MySQL InnoDB의 기본 키가 그렇습니다.
- **논클러스터드 인덱스(non-clustered index)**: 인덱스의 리프는 행의 위치만 가리키고, 행은 힙(heap)에 따로 있습니다. **PostgreSQL의 인덱스는 전부 이쪽**입니다. [[CLUSTER]] 명령은 한 번 정렬해 줄 뿐, 이후에 들어오는 행의 순서는 유지하지 않습니다.

PostgreSQL의 B-tree는 Lehman–Yao 방식(B-link tree)이라 리프가 양방향으로 연결되어 있고, 쪼개는 중에도 다른 세션이 읽을 수 있습니다. 실행 계획에서 인덱스가 쓰이는 모습은 [성능 트랙 · B-tree 인덱스](#/l/p02-btree-index)에서 봅니다.

> 면접에서: "B+Tree는 팬아웃이 커서 높이가 낮고, 그래서 디스크 I/O가 적다. 데이터는 리프에만 있고 리프끼리 연결되어 있어서 범위 검색이 빠르다." 이 두 문장이 핵심입니다.
`,
    follow: {
      steps: [
        { say: 'B-tree의 속을 보려면 pageinspect 확장이 필요합니다. 확장을 켜고 orders의 기본 키 인덱스의 메타 정보를 봅니다. root는 루트 페이지 번호, level은 루트의 높이입니다(리프가 0).', sql: `CREATE EXTENSION IF NOT EXISTS pageinspect;
SELECT root, level FROM bt_metap('orders_pkey');` },
        { say: '방금 본 루트 페이지(3번)를 봅니다. type r은 root, live_items는 이 페이지에 든 항목 수입니다. 주문 9,000건을 안내하는 데 루트 한 장이면 충분합니다.', sql: `SELECT blkno, type, live_items, btpo_level
FROM bt_page_stats('orders_pkey', 3);` },
        { say: '루트 안의 항목입니다. ctid의 앞 숫자가 자식 페이지 번호이고 data가 구분 키입니다. 16진수이고 바이트 순서가 거꾸로라서 6f 01 은 0x016f = 367 입니다. 첫 항목에는 키가 없습니다. "가장 왼쪽 자식"이라는 뜻입니다.', sql: `SELECT itemoffset, ctid, data
FROM bt_page_items('orders_pkey', 3)
LIMIT 5;` },
        { say: '리프 한 장을 봅니다. type l은 leaf입니다. btpo_prev와 btpo_next가 왼쪽·오른쪽 리프의 페이지 번호입니다. 범위 검색은 이 연결을 따라갑니다.', sql: `SELECT blkno, type, live_items, btpo_prev, btpo_next
FROM bt_page_stats('orders_pkey', 2);`, note: '리프 한 장에 약 360개가 들어 있습니다. int 키 하나가 차지하는 자리가 작아서 8kB 페이지에 수백 개가 들어가고, 그것이 곧 큰 팬아웃입니다.' },
        { say: '이제 트리가 자라는 것을 직접 봅니다. 키 300개는 리프 한 장에 다 들어갑니다. 루트가 곧 리프이고 level은 0입니다.', sql: `CREATE TABLE bt_demo (k int PRIMARY KEY);
INSERT INTO bt_demo SELECT generate_series(1, 300);
SELECT root, level FROM bt_metap('bt_demo_pkey');` },
        { say: '700개를 더 넣습니다. 리프가 넘쳐 쪼개지고 새 루트가 생겨 level이 1이 됩니다. 루트 페이지 번호도 바뀝니다. 트리는 위로 자랍니다.', sql: `INSERT INTO bt_demo SELECT generate_series(301, 1000);
SELECT root, level FROM bt_metap('bt_demo_pkey');`, note: '여기서 만든 bt_demo 테이블은 다음 단계에서 문제를 채점할 때 자동으로 지워집니다.' },
      ],
    },
    problems: [
      {
        id: 'r06-p1',
        kind: 'choice',
        prompt: 'B+Tree의 **리프 노드**가 넘쳐서 쪼개질 때, 부모로 올라가는 키에 대한 설명으로 옳은 것은?',
        choices: [
          '가운데 키가 부모로 옮겨 가고, 리프에서는 사라진다',
          '오른쪽 리프의 첫 키가 부모에 복사되고, 리프에도 그대로 남는다',
          '가장 큰 키가 부모로 옮겨 간다',
          '부모에는 아무것도 올라가지 않고 리프끼리만 연결된다',
        ],
        answer: 1,
        explain: '리프 쪼개기는 복사(copy up)입니다. 실제 데이터 항목은 리프에만 있어야 하므로 키가 리프에 남습니다. "가운데 키가 옮겨 가고 아래에서 사라진다"는 것은 내부 노드를 쪼갤 때(push up)의 규칙입니다. 둘을 섞는 것이 가장 흔한 실수입니다.',
      },
      {
        id: 'r06-p2',
        kind: 'number',
        prompt: '팬아웃이 100인 B+Tree가 있습니다. 내부 노드 하나는 자식 100개를 가리키고, 리프 한 장에는 항목이 100개 들어갑니다. **루트 – 내부 노드 – 리프 3단계**가 모두 꽉 찼을 때 이 트리가 담는 항목은 모두 몇 개입니까?',
        answer: 1000000,
        unit: '개',
        hints: ['루트가 가리키는 내부 노드의 수 × 내부 노드 하나가 가리키는 리프의 수 × 리프 한 장의 항목 수'],
        explain: '루트가 내부 노드 100개를, 내부 노드 하나가 리프 100장을, 리프 한 장이 항목 100개를 가집니다. 100 × 100 × 100 = 1,000,000개. 단계를 하나 더 늘리면 1억 개입니다. 팬아웃이 크면 높이가 아주 천천히 늘어납니다.',
      },
      {
        id: 'r06-p3',
        kind: 'number',
        prompt: '위의 3단계 B+Tree가 **논클러스터드 인덱스**입니다. 키 하나로 행 하나를 찾아 읽으려면 페이지를 모두 몇 장 읽어야 합니까? 메모리에 올라와 있는 페이지는 없다고 가정합니다.',
        answer: 4,
        unit: '장',
        hints: ['인덱스를 내려가는 데 단계마다 한 장.', '논클러스터드 인덱스의 리프에는 행이 아니라 행의 위치만 있습니다.'],
        explain: '인덱스에서 루트 1장 + 내부 노드 1장 + 리프 1장 = 3장. 리프에서 얻은 것은 행의 위치뿐이므로 테이블(힙) 페이지 1장을 더 읽습니다. 3 + 1 = 4장. 클러스터드 인덱스였다면 리프에 행이 있으므로 3장입니다.',
      },
      {
        id: 'r06-p4',
        kind: 'choice',
        prompt: '[[WHERE k BETWEEN 100 AND 200]] 같은 범위 검색을 B+Tree는 어떻게 처리합니까?',
        choices: [
          '100부터 200까지 값마다 루트에서 다시 내려간다',
          '모든 리프를 처음부터 끝까지 읽으며 범위에 드는 키를 고른다',
          '내부 노드에 있는 키만 읽으면 되므로 리프는 읽지 않는다',
          '100이 있는 리프까지 한 번 내려간 뒤, 리프의 연결을 따라 200을 넘을 때까지 옆으로 읽는다',
        ],
        answer: 3,
        explain: '리프가 키 순서대로 서로 연결되어 있어서, 시작점까지 한 번만 내려가면 나머지는 옆으로 이어 읽습니다. 값마다 루트에서 다시 내려가는 것은 리프 연결이 없는 트리에서나 필요한 일이고, 내부 노드에는 구분 키만 있을 뿐 실제 항목이 없으므로 리프를 건너뛸 수도 없습니다.',
      },
      {
        id: 'r06-p5',
        prompt: 'pageinspect로 **orders_pkey의 루트 페이지**를 직접 확인합니다. 루트 페이지의 type, live_items, btpo_level 을 구하세요. 루트 페이지 번호는 [[bt_metap]] 으로 찾습니다.',
        columns: 'type, live_items, btpo_level',
        setup: PAGEINSPECT,
        hints: ["SELECT root FROM bt_metap('orders_pkey') 로 루트 페이지 번호를 봅니다.", "bt_page_stats('orders_pkey', 페이지번호) 가 그 페이지의 요약을 돌려줍니다.", '두 번째 인자는 int여야 합니다. 서브쿼리를 넣는다면 끝에 ::int 를 붙입니다.'],
        solution: `SELECT type, live_items, btpo_level
FROM bt_page_stats('orders_pkey', (SELECT root FROM bt_metap('orders_pkey'))::int);`,
        explain: 'live_items가 25라는 것은 루트가 리프 25장을 가리킨다는 뜻입니다. 주문 9,000건을 리프 한 장에 약 366건씩 넣으면 25장이 됩니다. btpo_level 1은 루트 아래에 리프 한 단계만 있다는 뜻이므로, 이 인덱스로 한 행을 찾을 때 인덱스 페이지는 2장만 읽습니다.',
        wrong: [`SELECT type, live_items, btpo_level FROM bt_page_stats('orders_pkey', 1)`],
      },
    ],
    paper: {
      task: `빈 B+Tree에서 시작합니다. 규칙은 본문과 같습니다.

- 노드 하나에 키는 **최대 3개**. 구분 키보다 크거나 같으면 오른쪽으로 갑니다.
- 리프가 넘치면(키 4개) 2개 / 2개로 나누고, 오른쪽 리프의 첫 키를 부모에 **복사**합니다.
- 내부 노드가 넘치면(키 4개) 왼쪽 2개 / 가운데 1개 / 오른쪽 1개로 나누고, 가운데 키를 위로 **옮깁니다**.

1. 다음 키를 순서대로 넣으세요: 8, 3, 15, 22, 10, 30, 1, 18, 25, 27
2. 노드가 쪼개질 때마다 트리 전체를 다시 그리세요. 그림은 모두 네 장이 됩니다.
3. 트리의 높이가 늘어난 것은 어느 키를 넣을 때였습니까?
4. 마지막 트리에서 키 18을 찾을 때 지나가는 노드를 위에서부터 적으세요.
5. 마지막 트리에서 22는 몇 군데에 있습니까? 27은 몇 군데에 있습니까? 이유를 한 문장으로 적으세요.`,
      answer: `**8, 3, 15** 까지는 리프 한 장(3, 8, 15)입니다. **22** 를 넣으면 넘쳐서 처음으로 쪼개집니다. 15를 복사해 올리고 새 루트가 생깁니다.

~~~fig
{"type":"btree","caption":"22를 넣은 뒤 — 높이 2","levels":[[{"keys":[15]}],[{"keys":[3,8]},{"keys":[15,22]}]],"hl":[22]}
~~~

**10** 은 왼쪽 리프(3, 8, 10), **30** 은 오른쪽 리프(15, 22, 30)에 들어갑니다. **1** 을 넣으면 왼쪽 리프가 넘칩니다. 1, 3 과 8, 10 으로 나누고 8을 복사해 올립니다.

~~~fig
{"type":"btree","caption":"1을 넣은 뒤","levels":[[{"keys":[8,15]}],[{"keys":[1,3]},{"keys":[8,10]},{"keys":[15,22,30]}]],"hl":[1]}
~~~

**18** 은 15 이상이므로 세 번째 리프로 가서 넘칩니다. 15, 18 과 22, 30 으로 나누고 22를 복사해 올립니다.

~~~fig
{"type":"btree","caption":"18을 넣은 뒤 — 루트가 꽉 찼다","levels":[[{"keys":[8,15,22]}],[{"keys":[1,3]},{"keys":[8,10]},{"keys":[15,18]},{"keys":[22,30]}]],"hl":[18]}
~~~

**25** 는 마지막 리프(22, 25, 30)에 들어갑니다. **27** 을 넣으면 그 리프가 넘쳐 22, 25 와 27, 30 으로 나뉘고 27이 올라갑니다. 그러면 루트가 8, 15, 22, 27 로 넘칩니다. 내부 노드 쪼개기: 왼쪽 8, 15 / 가운데 22는 위로 / 오른쪽 27.

~~~fig
{"type":"btree","caption":"27을 넣은 뒤 — 높이 3","levels":[[{"keys":[22]}],[{"keys":[8,15]},{"keys":[27]}],[{"keys":[1,3]},{"keys":[8,10]},{"keys":[15,18]},{"keys":[22,25]},{"keys":[27,30]}]],"hl":[27]}
~~~

- **3번**: 22를 넣을 때(높이 1 → 2)와 27을 넣을 때(높이 2 → 3)입니다. 두 번 모두 루트가 쪼개졌습니다.
- **4번**: 루트(22) → 18은 22보다 작으므로 왼쪽 내부 노드(8, 15) → 18은 15보다 크거나 같으므로 세 번째 자식 → 리프(15, 18).
- **5번**: 22는 두 군데(루트와 리프), 27도 두 군데(내부 노드와 리프)입니다. 리프에서 올라간 키는 복사라서 리프에 남습니다. 22는 내부 노드를 쪼갤 때 위로 **옮겨졌기** 때문에 가운데 단계에는 없습니다.`,
    },
    speak: {
      q: 'Why do databases use B+Trees for indexes, and what happens when a leaf node is full?',
      vocab: [['fan-out', '팬아웃 (한 노드가 가리키는 자식 수)'], ['leaf node', '리프 노드'], ['internal node', '내부 노드'], ['separator key', '구분 키'], ['split', '쪼개다, 분할'], ['balanced', '균형 잡힌'], ['range scan', '범위 검색'], ['height', '높이']],
      frames: ['Each node is one …', 'Because of that, the tree is …', 'When a … is full, it …', 'That is why … is fast.'],
      model: 'A B+Tree is a balanced tree where each node is one disk page. Each node holds hundreds of keys, so the fan-out is very large. Because of that, the tree is only three or four levels high, even for millions of rows. A lookup reads one page per level, so it needs very few disk reads. All the data entries are in the leaf nodes, and the leaves are linked together. That is why a range scan is fast: we go down once and then follow the links. When a leaf is full, it splits into two leaves, and the first key of the right leaf is copied up to the parent. If the root splits, the tree grows one level taller.',
      ko: 'B+Tree는 노드 하나가 디스크 페이지 한 장인 균형 트리입니다. 노드 하나에 키가 수백 개 들어가므로 팬아웃이 매우 큽니다. 그래서 행이 수백만 개여도 트리의 높이는 3~4단계뿐입니다. 한 번 찾을 때 단계마다 페이지 한 장을 읽으므로 디스크 읽기가 아주 적습니다. 모든 데이터 항목은 리프 노드에 있고, 리프는 서로 연결되어 있습니다. 그래서 범위 검색이 빠릅니다. 한 번 내려간 다음 연결을 따라가면 됩니다. 리프가 꽉 차면 두 개의 리프로 쪼개지고, 오른쪽 리프의 첫 키가 부모로 복사됩니다. 루트가 쪼개지면 트리가 한 단계 높아집니다.',
    },
    cards: [
      { q: 'B+Tree에서 팬아웃(fan-out)이란 무엇이고 왜 중요한가?', a: '한 노드가 가리키는 자식의 수입니다. 팬아웃이 수백이면 트리의 높이가 3~4에 그쳐서, 한 번 찾을 때 읽는 페이지 수(I/O)가 그만큼 적습니다.' },
      { q: 'B+Tree에서 실제 데이터 항목은 어디에 있는가? 내부 노드에는 무엇이 있는가?', a: '데이터 항목(키와 행의 위치)은 리프 노드(leaf node)에만 있습니다. 내부 노드(internal node)에는 길 안내용 구분 키(separator key)와 자식 포인터만 있습니다.' },
      { q: '리프 쪼개기와 내부 노드 쪼개기에서 부모로 올라가는 키는 어떻게 다른가?', a: '리프가 쪼개지면 오른쪽 리프의 첫 키를 부모에 복사합니다(copy up). 키는 리프에도 남습니다. 내부 노드가 쪼개지면 가운데 키를 위로 옮깁니다(push up). 아래에는 남지 않습니다.' },
      { q: 'B+Tree가 범위 검색(range scan)에 강한 이유는?', a: '리프 노드가 키 순서대로 서로 연결되어 있기 때문입니다. 시작 값까지 한 번만 내려간 뒤 연결을 따라 옆으로 읽으면 됩니다.' },
      { q: '클러스터드 인덱스(clustered index)와 논클러스터드 인덱스의 차이는? PostgreSQL은 어느 쪽인가?', a: '클러스터드는 테이블의 행 자체가 인덱스 키 순서로 저장되고, 논클러스터드는 인덱스가 행의 위치만 가리킵니다. PostgreSQL의 인덱스는 모두 논클러스터드이고, 행은 힙(heap)에 따로 있습니다.' },
    ],
  },

  // ───────────────────────────────────────────────────────── r07
  {
    id: 'r07-external-sort',
    title: '정렬과 집계 — 메모리보다 큰 데이터',
    en: 'External sorting and aggregation',
    minutes: 40,
    cmu: 'L11 Sorting & Aggregation',
    read: `
### 메모리에 다 올릴 수 없다면
정렬은 [[ORDER BY]]뿐 아니라 [[DISTINCT]], [[GROUP BY]], 정렬 병합 조인에도 쓰입니다. 데이터가 메모리(PostgreSQL에서는 [[work_mem]])에 다 들어가면 퀵소트(quicksort)로 끝납니다. 들어가지 않으면 디스크를 써야 합니다. 이것이 **외부 병합 정렬(external merge sort)** 입니다.

### 두 단계: 런을 만들고, 합친다
기호부터 정합니다. **N** 은 정렬할 데이터의 페이지 수, **B** 는 정렬에 쓸 수 있는 메모리의 페이지 수(버퍼)입니다.

1. **패스 0 — 런 만들기**: 데이터를 B페이지씩 읽어 메모리에서 정렬하고 디스크에 씁니다. 정렬이 끝난 한 덩어리를 **런(run)** 이라고 합니다. 런은 ⌈N ÷ B⌉개 생깁니다.
2. **패스 1, 2, … — 병합(merge)**: 런 여러 개를 동시에 앞에서부터 읽으며 하나로 합칩니다. 버퍼 한 페이지는 결과를 모아 쓰는 데 필요하므로 한 번에 **B − 1개**의 런을 합칠 수 있습니다. 런이 하나가 될 때까지 반복합니다.

### 작은 예: N = 8, B = 3
~~~fig
{"type":"boxes","caption":"8페이지를 버퍼 3페이지로 정렬: 런 3개 → 2개 → 1개","rows":[{"label":"입력","cells":[{"t":"8페이지 (정렬 안 됨)","c":"muted"}]},{"label":"패스 0","cells":[{"t":"런 3페이지","c":"accent","w":3},{"t":"런 3페이지","c":"accent","w":3},{"t":"런 2페이지","c":"accent","w":2}]},{"label":"패스 1","cells":[{"t":"런 6페이지","c":"accent","w":6},{"t":"런 2페이지","c":"accent","w":2}]},{"label":"패스 2","cells":[{"t":"런 8페이지 (정렬 끝)","c":"ok"}]}]}
~~~

- 패스 0: ⌈8 ÷ 3⌉ = 3개의 런이 생깁니다.
- 패스 1: 한 번에 B − 1 = 2개씩 합칩니다. 런이 2개로 줄어듭니다.
- 패스 2: 남은 2개를 합칩니다. 런 1개. 끝.

패스는 모두 3번입니다. 패스마다 모든 페이지를 한 번 읽고 한 번 쓰므로 비용은 2 × N × 패스 수 = 2 × 8 × 3 = **48 I/O** 입니다. 마지막 결과를 쓰는 것까지 세는 교과서 관례를 따랐습니다.

### 공식
- 패스 수 = 1 + ⌈log ⌈N ÷ B⌉⌉. 로그의 밑은 B − 1 입니다.
- 총 I/O = 2 × N × 패스 수

로그가 어색하면 이렇게 세면 됩니다. 런의 수를 B − 1로 나누고 올림하는 일을 1이 될 때까지 반복한 횟수에, 패스 0의 1을 더합니다. B가 커지면 런의 수는 줄고 한 번에 합치는 수는 늘어납니다. 그래서 메모리를 조금만 늘려도 패스가 크게 줄어듭니다.

### 정렬을 줄이거나 피하는 방법
- **Top-N**: [[ORDER BY … LIMIT 10]] 은 전체를 정렬할 필요가 없습니다. 가장 좋은 10개만 담는 작은 힙(heap)을 유지하며 한 번 훑습니다.
- **인덱스**: B+Tree의 리프는 이미 정렬되어 있습니다. 정렬 키에 인덱스가 있으면 순서대로 읽기만 하면 됩니다.
- **해시**: 같은 것끼리 묶기만 하면 되고 순서가 필요 없으면 정렬 대신 해시를 씁니다.

### 집계: 정렬이냐 해시냐
| 방법 | 동작 | 유리한 때 |
|---|---|---|
| 정렬 기반 집계 (sort aggregation) | 그룹 키로 정렬한 뒤, 같은 키가 이어지는 동안 누적한다 | 입력이 이미 정렬되어 있거나, 결과를 그 키로 정렬해 돌려줘야 할 때 |
| 해시 기반 집계 (hash aggregation) | 해시 테이블에 그룹마다 누적값 하나를 둔다 | 순서가 필요 없을 때. 보통 더 빠르다 |

PostgreSQL 실행 계획에서는 각각 GroupAggregate와 HashAggregate로 보입니다.

> 면접에서: "메모리보다 큰 데이터는 외부 병합 정렬로 정렬한다. 먼저 메모리 크기만큼씩 정렬해 런을 만들고, 런을 B − 1개씩 합친다. 패스마다 전체를 한 번 읽고 쓰므로 비용은 2N × 패스 수다."
`,
    follow: {
      steps: [
        { say: 'events 9만 5천 행을 정렬합니다. 기본 work_mem(4MB)에는 다 들어가지 않습니다. Sort Method 줄에서 external merge와 Disk 사용량을, Buffers 줄에서 temp read / written(임시 파일을 읽고 쓴 페이지 수)을 찾으세요.', sql: `EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, SUMMARY OFF)
SELECT * FROM events ORDER BY event_time;` },
        { say: '메모리를 넉넉히 줍니다. 같은 정렬이 디스크 없이 quicksort로 끝나고 temp 숫자가 사라집니다.', sql: `SET work_mem = '64MB';
EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, SUMMARY OFF)
SELECT * FROM events ORDER BY event_time;` },
        { say: '반대로 메모리를 아주 작게 줍니다. 런이 많아져 병합을 여러 번 해야 하므로 temp read / written이 처음보다 훨씬 커집니다. PostgreSQL은 패스 수를 직접 보여 주지 않습니다. 이 숫자로 짐작하는 것이 가장 가까운 관찰입니다.', sql: `SET work_mem = '256kB';
EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, SUMMARY OFF)
SELECT * FROM events ORDER BY event_time;`, note: 'PostgreSQL의 구현은 교과서보다 다듬어져 있지만 원리는 같습니다. 메모리만큼씩 정렬해 런을 만들고, 여러 런을 한꺼번에 병합합니다.' },
        { say: 'work_mem을 되돌리고 Top-N을 봅니다. LIMIT 10이 붙으면 전체를 정렬하지 않고 작은 힙만 유지합니다. Sort Method와 Memory가 몇 kB인지 보세요.', sql: `RESET work_mem;
EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, SUMMARY OFF)
SELECT * FROM events ORDER BY event_time DESC LIMIT 10;` },
        { say: '집계의 두 방법입니다. 기본은 해시 기반(HashAggregate)입니다. 해시를 끄면 정렬 기반(Sort 위에 GroupAggregate)으로 바뀝니다. 마지막 줄에서 설정을 되돌립니다.', sql: `EXPLAIN (COSTS OFF) SELECT user_id, count(*) FROM events GROUP BY user_id;
SET enable_hashagg = off;
EXPLAIN (COSTS OFF) SELECT user_id, count(*) FROM events GROUP BY user_id;
RESET enable_hashagg;` },
        { say: '마지막으로 인덱스가 정렬을 없애는 모습입니다. order_id에는 기본 키 인덱스가 있어서 Sort 노드가 없습니다. order_ts에는 인덱스가 없어서 Sort가 생깁니다.', sql: `EXPLAIN (COSTS OFF) SELECT order_id, order_ts FROM orders ORDER BY order_id LIMIT 5;
EXPLAIN (COSTS OFF) SELECT order_id, order_ts FROM orders ORDER BY order_ts LIMIT 5;` },
      ],
    },
    problems: [
      {
        id: 'r07-p1',
        kind: 'number',
        prompt: 'N = 1,000페이지인 테이블을 버퍼 B = 11페이지로 외부 병합 정렬합니다. **패스는 모두 몇 번**입니까? 런을 만드는 패스 0도 셉니다.',
        answer: 3,
        unit: '번',
        hints: ['패스 0에서 생기는 런의 수는 ⌈N ÷ B⌉ 입니다.', '한 번에 B − 1개씩 합칩니다. 런이 1개가 될 때까지 몇 번 합쳐야 합니까?'],
        explain: '패스 0: ⌈1,000 ÷ 11⌉ = 91개의 런. 한 번에 B − 1 = 10개씩 합치므로 91 → ⌈91 ÷ 10⌉ = 10 → ⌈10 ÷ 10⌉ = 1. 병합 2번에 패스 0을 더해 3번입니다. 공식으로는 1 + ⌈log 91⌉(밑 10) = 1 + 2 = 3.',
      },
      {
        id: 'r07-p2',
        kind: 'number',
        prompt: '같은 정렬(N = 1,000페이지, 패스 3번)의 **총 I/O**는 몇 번입니까? 패스마다 모든 페이지를 한 번 읽고 한 번 씁니다.',
        answer: 6000,
        unit: 'I/O',
        hints: ['총 I/O = 2 × N × 패스 수'],
        explain: '2 × 1,000 × 3 = 6,000. 테이블을 그냥 한 번 읽는 비용(1,000)의 6배입니다. 버퍼를 B = 33으로 늘리면 런이 ⌈1,000 ÷ 33⌉ = 31개가 되어 32개까지 한 번에 합칠 수 있으므로 패스가 2번으로 줄고 비용은 4,000이 됩니다.',
      },
      {
        id: 'r07-p3',
        kind: 'choice',
        prompt: '인덱스가 없는 9만 5천 행짜리 테이블에서 [[ORDER BY event_time DESC LIMIT 10]] 을 가장 효율적으로 처리하는 방법은?',
        choices: [
          '전체를 외부 병합 정렬한 뒤 앞의 10개를 돌려준다',
          '처음 읽은 10개 행만 정렬해서 돌려준다',
          '가장 큰 10개만 담는 힙을 유지하면서 전체를 한 번 훑는다',
          '모든 행을 해시 테이블에 넣은 뒤 10개를 꺼낸다',
        ],
        answer: 2,
        explain: '어느 행이 상위 10개인지 모르므로 전체를 한 번은 읽어야 합니다. 하지만 정렬할 필요는 없습니다. 지금까지 본 것 중 가장 큰 10개만 힙에 유지하면 됩니다(top-N heapsort). 메모리는 10행 분량만 쓰고 디스크로 넘치지 않습니다. 처음 10개만 보는 방법은 틀린 결과를 내고, 해시는 순서를 만들어 주지 못합니다.',
      },
      {
        id: 'r07-p4',
        kind: 'choice',
        prompt: '[[GROUP BY]] 를 처리할 때 해시 기반 집계보다 **정렬 기반 집계가 유리한** 경우는?',
        choices: [
          '그룹 수가 적고 결과의 순서가 필요 없을 때',
          '입력이 이미 그룹 키 순서로 정렬되어 있거나, 결과를 그 키로 정렬해 돌려줘야 할 때',
          '집계 함수가 count(*) 하나뿐일 때',
          '테이블에 NULL이 많을 때',
        ],
        answer: 1,
        explain: '정렬 기반 집계의 비용은 대부분 정렬입니다. 입력이 인덱스 등으로 이미 정렬되어 있으면 그 비용이 0이고, 결과에 ORDER BY가 있으면 어차피 해야 할 정렬을 겸합니다. 그룹 수가 적고 순서가 필요 없는 경우는 오히려 해시 기반이 가장 빛나는 상황입니다.',
      },
      {
        id: 'r07-p5',
        prompt: `아래 정렬은 기본 설정에서 디스크를 씁니다(external merge). **설정 하나만 바꿔서** 같은 정렬이 메모리 안에서 끝나게 하세요. 채점은 이 쿼리의 실행 계획에 Sort Method: quicksort 가 보이는지로 합니다.

~~~sql
SELECT * FROM events ORDER BY event_time;
~~~`,
        check: `EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, SUMMARY OFF)
SELECT * FROM events ORDER BY event_time;`,
        expect: {
          match: ['Sort Method: quicksort'],
          notMatch: ['external merge'],
          message: 'work_mem을 이 정렬이 다 들어갈 만큼 키우세요. 확인 쿼리의 Sort Method가 quicksort여야 합니다.',
        },
        hints: ['정렬 하나가 쓸 수 있는 메모리는 work_mem 설정이 정합니다.', '따라하기에서 이 정렬은 메모리를 약 9MB 썼습니다. 그보다 크면 됩니다.', "SET work_mem = '32MB';"],
        solution: `SET work_mem = '32MB';`,
        explain: 'work_mem은 정렬이나 해시 하나가 쓸 수 있는 메모리의 상한입니다. 쿼리 하나에 정렬이 여러 개면 그만큼 곱해지고, 동시에 실행되는 쿼리 수만큼 또 곱해집니다. 그래서 서버 전체 값을 무작정 키우지 않고, 큰 정렬이 필요한 세션에서만 올리는 것이 보통입니다.',
        wrong: [`SET work_mem = '1MB'`],
      },
    ],
    paper: {
      task: `N = 50페이지인 테이블을 버퍼 B = 4페이지로 외부 병합 정렬합니다.

1. 패스 0에서 런이 몇 개 생기고, 각 런은 몇 페이지입니까?
2. 병합할 때 한 번에 몇 개의 런을 합칠 수 있습니까? 왜 B개가 아닙니까?
3. 런이 하나가 될 때까지, 패스마다 런의 개수와 크기를 표로 적으세요.
4. 패스는 모두 몇 번이고, 총 I/O는 얼마입니까?
5. 공식(1 + ⌈log ⌈N ÷ B⌉⌉, 밑은 B − 1)으로 패스 수를 다시 계산해 4번과 맞는지 확인하세요.
6. 버퍼를 B = 8로 늘리면 패스 수와 총 I/O는 어떻게 됩니까?`,
      answer: `1. ⌈50 ÷ 4⌉ = 13개. 4페이지짜리 12개와 2페이지짜리 1개입니다.
2. B − 1 = 3개. 버퍼 한 페이지는 병합 결과를 모아 디스크에 쓰는 데 써야 합니다.
3. 표:

| 패스 | 런의 수 | 런의 크기 |
|---|---|---|
| 0 | 13 | 4페이지 × 12개, 2페이지 × 1개 |
| 1 | 5 | 12페이지 × 4개, 2페이지 × 1개 |
| 2 | 2 | 36페이지, 14페이지 |
| 3 | 1 | 50페이지 |

4. 패스 4번. 총 I/O = 2 × 50 × 4 = 400.
5. ⌈50 ÷ 4⌉ = 13. 밑이 3인 로그: 3 × 3 = 9 는 13보다 작고 3 × 3 × 3 = 27 은 13 이상이므로 ⌈log 13⌉ = 3. 1 + 3 = 4. 맞습니다.
6. 런은 ⌈50 ÷ 8⌉ = 7개. 한 번에 7개까지 합칠 수 있으므로 병합 한 번으로 끝납니다. 패스 2번, 총 I/O = 2 × 50 × 2 = 200. 메모리를 두 배로 늘렸더니 비용이 절반이 되었습니다.`,
    },
    speak: {
      q: 'How does a database sort data that does not fit in memory?',
      vocab: [['external merge sort', '외부 병합 정렬'], ['run', '런 (정렬이 끝난 한 덩어리)'], ['merge', '병합하다'], ['pass', '패스 (전체를 한 번 훑는 것)'], ['buffer page', '버퍼 페이지 (메모리 한 장)'], ['spill to disk', '디스크로 넘치다'], ['hash aggregation', '해시 기반 집계']],
      frames: ['First, it … Then, it …', 'With B buffer pages, it can …', 'Each pass reads and writes …', 'With more memory, …'],
      model: 'When the data does not fit in memory, the database uses external merge sort. First, it reads the data in chunks that fit in memory. It sorts each chunk and writes it to disk as a sorted run. Then, it merges the runs. With B buffer pages, it can merge B minus one runs at a time. It repeats this until only one run is left. Each pass reads and writes every page once, so the cost is two N times the number of passes. With more memory, there are fewer runs and fewer passes, so the sort is much faster.',
      ko: '데이터가 메모리에 들어가지 않으면 데이터베이스는 외부 병합 정렬을 씁니다. 먼저 메모리에 들어가는 크기만큼씩 데이터를 읽습니다. 각 덩어리를 정렬해서 정렬된 런으로 디스크에 씁니다. 그다음 런들을 병합합니다. 버퍼 페이지가 B개이면 한 번에 B − 1개의 런을 병합할 수 있습니다. 런이 하나만 남을 때까지 이것을 반복합니다. 패스마다 모든 페이지를 한 번 읽고 한 번 쓰므로 비용은 2N × 패스 수입니다. 메모리가 많을수록 런의 수와 패스 수가 줄어 정렬이 훨씬 빨라집니다.',
    },
    cards: [
      { q: '외부 병합 정렬(external merge sort)의 두 단계는?', a: '① 메모리 크기만큼씩 읽어 정렬한 런(run)을 만든다. ② 런을 B − 1개씩 병합(merge)해 하나가 될 때까지 반복한다.' },
      { q: '런(run)이란 무엇이고, 패스 0에서 몇 개 생기는가?', a: '정렬이 끝난 데이터 한 덩어리입니다. 데이터가 N페이지, 버퍼가 B페이지이면 패스 0에서 ⌈N ÷ B⌉개가 생깁니다.' },
      { q: '버퍼가 B페이지일 때 한 번에 B개가 아니라 B − 1개의 런만 병합할 수 있는 이유는?', a: '버퍼 한 페이지는 병합 결과를 모아 디스크에 쓰는 출력용으로 써야 하기 때문입니다.' },
      { q: '외부 병합 정렬의 총 I/O 공식은?', a: '2 × N × 패스 수. 패스마다 모든 페이지를 한 번 읽고 한 번 씁니다. 패스 수는 1 + ⌈log ⌈N ÷ B⌉⌉ 이고 로그의 밑은 B − 1 입니다.' },
      { q: 'ORDER BY … LIMIT 10 이 전체 정렬보다 훨씬 싼 이유는?', a: '상위 10개만 담는 작은 힙(heap)을 유지하며 한 번 훑으면 되기 때문입니다(top-N heapsort). 메모리를 거의 쓰지 않고 디스크로 넘치지 않습니다.' },
    ],
  },

  // ───────────────────────────────────────────────────────── r08
  {
    id: 'r08-join-costs',
    title: '조인 알고리즘의 비용 계산',
    en: 'The cost of join algorithms',
    minutes: 45,
    cmu: 'L12 Join Algorithms',
    read: `
### 같은 결과, 전혀 다른 비용
두 테이블을 조인한 결과는 어떤 알고리즘으로 해도 같습니다. 달라지는 것은 **읽는 페이지 수**입니다. 옵티마이저는 아래 공식으로 비용을 어림해서 가장 싼 방법을 고릅니다.

### 기호 약속
| 기호 | 뜻 | 이 레슨의 예 |
|---|---|---|
| R, S | 조인할 두 테이블 | R은 큰 테이블, S는 작은 테이블 |
| M, m | R의 페이지 수, 행 수 | M = 400, m = 20,000 |
| N, n | S의 페이지 수, 행 수 | N = 50, n = 2,000 |
| B | 조인에 쓸 수 있는 버퍼 페이지 수 | B = 12 |

비용은 **페이지 I/O 횟수**로 세고, 결과를 쓰는 비용은 뺍니다(어느 알고리즘이나 같기 때문입니다). 바깥 루프에 놓는 테이블을 outer, 안쪽을 inner라고 부릅니다.

### 1. 중첩 루프 조인 (nested loop join)
- **단순(simple)**: outer의 **행마다** inner 전체를 훑습니다. 비용 = M + m × N.
  R이 outer면 400 + 20,000 × 50 = 1,000,400.
- **블록(block)**: outer를 B − 2페이지씩 메모리에 올리고, 그 덩어리마다 inner를 한 번 훑습니다. 버퍼 한 페이지는 inner를 읽는 데, 한 페이지는 결과를 쓰는 데 씁니다. 비용 = M + ⌈M ÷ (B − 2)⌉ × N.
  R이 outer면 400 + ⌈400 ÷ 10⌉ × 50 = 2,400. S가 outer면 50 + ⌈50 ÷ 10⌉ × 400 = 2,050. **작은 테이블을 outer에 두는 쪽이 쌉니다.**
- **인덱스(index)**: inner의 조인 키에 인덱스가 있으면, outer의 행마다 inner 전체 대신 인덱스를 찾습니다. 한 번 찾는 비용을 C라 하면 비용 = M + m × C.
  C = 3이면 400 + 20,000 × 3 = 60,400. outer의 행이 적을 때 가장 강합니다. outer가 100행뿐이라면 inner 쪽 비용은 100 × 3 = 300입니다.

### 2. 정렬 병합 조인 (sort-merge join)
두 테이블을 조인 키로 정렬한 뒤, 지퍼를 올리듯 양쪽을 한 번씩 훑으며 맞춥니다. 비용 = R 정렬 + S 정렬 + (M + N).
B = 12일 때 R 정렬은 3패스로 2 × 400 × 3 = 2,400, S 정렬은 2패스로 2 × 50 × 2 = 200, 병합이 450. 합계 3,050입니다. 정렬 비용은 [앞 레슨](#/l/r07-external-sort)의 공식입니다. 입력이 이미 정렬되어 있으면(인덱스) 정렬 비용이 사라져 M + N만 남습니다.

### 3. 해시 조인 (hash join)
작은 쪽(build side)으로 해시 테이블을 만들고, 큰 쪽(probe side)의 행마다 그 해시 테이블을 찾습니다. 해시 테이블이 메모리에 들어가면 양쪽을 한 번씩만 읽으므로 비용은 M + N 입니다.

메모리에 들어가지 않으면 **그레이스 해시 조인(Grace hash join)** 을 씁니다. 두 테이블을 같은 해시 함수로 파티션에 나눠 디스크에 쓰고, 같은 번호의 파티션끼리 다시 읽어 조인합니다. 양쪽을 읽고, 쓰고, 다시 읽으므로 비용 = 3 × (M + N) = 3 × 450 = 1,350. 파티션 하나가 메모리에 들어간다고 가정한 값입니다.

~~~fig
{"type":"boxes","caption":"그레이스 해시 조인: 같은 해시 값은 같은 번호의 파티션에 있으므로 짝끼리만 맞추면 된다","rows":[{"label":"R을 해시로 나눔","cells":[{"t":"R0","c":"accent"},{"t":"R1","c":"accent"},{"t":"R2","c":"accent"}]},{"label":"S를 같은 해시로 나눔","cells":[{"t":"S0","c":"ok"},{"t":"S1","c":"ok"},{"t":"S2","c":"ok"}]},{"label":"파티션끼리 조인","cells":[{"t":"R0 ⋈ S0"},{"t":"R1 ⋈ S1"},{"t":"R2 ⋈ S2"}]}]}
~~~

해시 조인은 **등호(=) 조건에만** 쓸 수 있습니다. 부등호나 범위 조건은 해시 값으로 짝을 찾을 수 없습니다.

### 한눈에
| 알고리즘 | 비용 | 예 |
|---|---|---|
| 단순 중첩 루프 (R이 outer) | M + m × N | 1,000,400 |
| 인덱스 중첩 루프 (R이 outer) | M + m × C | 60,400 |
| 정렬 병합 | 정렬 + M + N | 3,050 |
| 블록 중첩 루프 (S가 outer) | N + ⌈N ÷ (B − 2)⌉ × M | 2,050 |
| 그레이스 해시 | 3 × (M + N) | 1,350 |

실제 실행 계획에서 세 알고리즘이 바뀌는 모습은 [성능 트랙 · 조인 알고리즘](#/l/p05-join-algorithms)에서 봅니다.

> 면접에서: "중첩 루프는 outer의 행마다 inner를 다시 읽어서 가장 비싸다. outer가 작고 inner에 인덱스가 있으면 인덱스 중첩 루프가 좋다. 큰 테이블끼리의 등호 조인은 보통 해시 조인이 가장 싸고, 입력이 정렬되어 있으면 정렬 병합이 좋다."
`,
    follow: {
      steps: [
        { say: '공식의 M과 N을 실제 테이블에서 찾아봅니다. relpages가 페이지 수, reltuples가 행 수입니다(ANALYZE가 기록한 통계 값).', sql: `SELECT relname, relpages, reltuples::bigint AS row_count
FROM pg_class
WHERE relname IN ('orders', 'customers')
ORDER BY relname;` },
        { say: '단순 중첩 루프를 강제로 만들어 봅니다. 해시·병합 조인과 인덱스 사용을 모두 끄고, 고객 20명만 outer로 둡니다. 안쪽 Seq Scan on orders의 loops를 보세요. outer의 행 수(20)만큼 inner 전체(9,000행)를 다시 읽습니다. 이것이 m × N 입니다.', sql: `SET enable_hashjoin = off; SET enable_mergejoin = off;
SET enable_indexscan = off; SET enable_indexonlyscan = off; SET enable_bitmapscan = off;
SET enable_material = off; SET enable_memoize = off;
EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, SUMMARY OFF, BUFFERS OFF)
SELECT count(*)
FROM customers c
JOIN orders o ON o.customer_id = c.customer_id
WHERE c.customer_id <= 20;`, note: 'Rows Removed by Join Filter는 20 × 9,000 = 180,000쌍 가운데 버려진 쌍의 수입니다. 대부분의 비교가 헛일이었다는 뜻입니다. PostgreSQL에는 교과서의 블록 중첩 루프가 따로 없어서, 여기서 보는 것은 단순 중첩 루프입니다.' },
        { say: '이번에는 인덱스 중첩 루프입니다. 설정을 되돌린 뒤 해시와 병합만 끕니다. orders의 9,000행마다 customers의 기본 키 인덱스를 한 번씩 찾습니다(loops=9000). 이것이 m × C 입니다.', sql: `RESET ALL;
SET enable_hashjoin = off; SET enable_mergejoin = off; SET enable_memoize = off;
EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, SUMMARY OFF, BUFFERS OFF)
SELECT count(*)
FROM orders o
JOIN customers c ON c.customer_id = o.customer_id;` },
        { say: '설정을 모두 되돌리면 옵티마이저는 해시 조인을 고릅니다. Hash 노드 아래에 작은 테이블(customers, 600행)이 있는 것을 보세요. 작은 쪽이 build side입니다. Batches: 1 은 해시 테이블이 메모리에 다 들어갔다는 뜻입니다.', sql: `RESET ALL;
EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, SUMMARY OFF, BUFFERS OFF)
SELECT count(*)
FROM orders o
JOIN customers c ON c.customer_id = o.customer_id;` },
        { say: '마지막으로 정렬 병합 조인입니다. orders는 customer_id로 정렬해야 해서 Sort가 붙고, customers는 기본 키 인덱스가 이미 정렬되어 있어서 Sort가 없습니다. 끝나면 설정을 되돌립니다.', sql: `SET enable_hashjoin = off; SET enable_nestloop = off;
EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, SUMMARY OFF, BUFFERS OFF)
SELECT count(*)
FROM orders o
JOIN customers c ON c.customer_id = o.customer_id;
RESET ALL;` },
      ],
    },
    problems: [
      {
        id: 'r08-p1',
        kind: 'number',
        prompt: 'R은 600페이지, S는 90페이지이고 버퍼는 B = 32페이지입니다. **S를 outer로 둔 블록 중첩 루프 조인**의 비용은 몇 I/O입니까? 결과를 쓰는 비용은 뺍니다.',
        answer: 1890,
        unit: 'I/O',
        hints: ['비용 = outer 페이지 수 + ⌈outer 페이지 수 ÷ (B − 2)⌉ × inner 페이지 수', 'outer를 한 번에 B − 2 = 30페이지씩 메모리에 올립니다.'],
        explain: 'outer인 S를 30페이지씩 올리면 ⌈90 ÷ 30⌉ = 3덩어리입니다. 덩어리마다 inner인 R 전체(600페이지)를 한 번 읽습니다. 90 + 3 × 600 = 1,890.',
      },
      {
        id: 'r08-p2',
        kind: 'number',
        prompt: '같은 두 테이블(R 600페이지, S 90페이지)을 **그레이스 해시 조인**으로 조인하면 비용은 몇 I/O입니까?',
        answer: 2070,
        unit: 'I/O',
        hints: ['두 테이블을 읽어서 파티션으로 쓰고, 파티션을 다시 읽습니다.', '비용 = 3 × (M + N)'],
        explain: '3 × (600 + 90) = 2,070. 이 예에서는 앞 문제의 블록 중첩 루프(1,890)가 오히려 쌉니다. 작은 테이블이 메모리 덩어리 몇 개에 다 들어가면 블록 중첩 루프도 충분히 좋다는 뜻입니다. 두 테이블이 모두 메모리보다 훨씬 커질수록 해시 조인이 앞섭니다.',
      },
      {
        id: 'r08-p3',
        kind: 'choice',
        prompt: '중첩 루프 조인에서 **작은 테이블을 outer에 두는 것이 유리한** 이유는?',
        choices: [
          'inner를 다시 읽는 횟수가 outer의 행 수(블록 방식이면 덩어리 수)로 정해지기 때문에',
          'outer 테이블은 디스크에서 읽지 않아도 되기 때문에',
          '작은 테이블에는 항상 인덱스가 있기 때문에',
          '조인 결과의 행 수가 줄어들기 때문에',
        ],
        answer: 0,
        explain: '비용 M + m × N 에서 곱해지는 쪽이 outer의 크기입니다. outer가 작을수록 inner를 반복해서 읽는 횟수가 줄어듭니다. 조인 결과는 어느 쪽을 outer로 두어도 똑같으므로 "결과 행 수가 줄어든다"는 틀린 설명입니다.',
      },
      {
        id: 'r08-p4',
        kind: 'choice',
        prompt: '다음 조인 조건 가운데 **해시 조인을 쓸 수 없는** 것은?',
        choices: [
          'o.customer_id = c.customer_id',
          'o.order_ts >= p.valid_from AND o.order_ts < p.valid_to',
          'lower(a.email) = lower(b.email)',
          'a.x = b.x AND a.y = b.y',
        ],
        answer: 1,
        explain: '해시 조인은 "해시 값이 같으면 같은 버킷"이라는 성질로 짝을 찾으므로 등호 조건이 필요합니다. 범위 조건은 해시 값으로 가까운 값을 찾을 수 없습니다. 함수를 씌운 등호나 등호 여러 개의 AND는 그 식 전체를 해시 키로 삼으면 되므로 문제없습니다.',
      },
      {
        id: 'r08-p5',
        prompt: '공식의 M과 N을 실제로 구합니다. **orders와 customers**의 테이블 이름(relname)과 페이지 수(relpages)를 이름 오름차순으로 구하세요.',
        columns: 'relname, relpages',
        ordered: true,
        hints: ['테이블마다의 페이지 수는 시스템 카탈로그 pg_class 에 있습니다.', "WHERE relname IN ('orders', 'customers')"],
        solution: `SELECT relname, relpages
FROM pg_class
WHERE relname IN ('orders', 'customers')
ORDER BY relname;`,
        explain: 'customers는 8페이지, orders는 78페이지입니다. 이렇게 작으면 PostgreSQL은 customers로 해시 테이블을 만들어 메모리에서 조인하고, 비용은 M + N = 86페이지 수준입니다. 테이블이 메모리보다 훨씬 커졌을 때 위의 공식들이 실제 차이를 만듭니다.',
        wrong: [`SELECT relname, reltuples FROM pg_class WHERE relname IN ('orders', 'customers') ORDER BY relname`],
      },
    ],
    paper: {
      task: `두 테이블을 조인합니다. R은 M = 400페이지, m = 20,000행. S는 N = 50페이지, n = 2,000행. 버퍼는 B = 12페이지입니다. 결과를 쓰는 비용은 빼고 아래를 계산하세요.

1. 단순 중첩 루프, R이 outer
2. 단순 중첩 루프, S가 outer
3. 블록 중첩 루프, R이 outer
4. 블록 중첩 루프, S가 outer
5. 인덱스 중첩 루프, R이 outer, inner의 인덱스를 한 번 찾는 비용 C = 3
6. 그레이스 해시 조인
7. 여섯 가지를 싼 순서로 줄 세우세요. 가장 싼 것과 가장 비싼 것은 약 몇 배 차이입니까?
8. 버퍼를 B = 52로 늘리면 4번의 답은 얼마가 됩니까? 6번보다 쌉니까? 이유를 한 문장으로 적으세요.`,
      answer: `1. 400 + 20,000 × 50 = **1,000,400**
2. 50 + 2,000 × 400 = **800,050**
3. 400 + ⌈400 ÷ 10⌉ × 50 = 400 + 40 × 50 = **2,400**
4. 50 + ⌈50 ÷ 10⌉ × 400 = 50 + 5 × 400 = **2,050**
5. 400 + 20,000 × 3 = **60,400**
6. 3 × (400 + 50) = **1,350**
7. 그레이스 해시(1,350) < 블록, S outer(2,050) < 블록, R outer(2,400) < 인덱스(60,400) < 단순, S outer(800,050) < 단순, R outer(1,000,400). 가장 싼 것과 가장 비싼 것은 1,000,400 ÷ 1,350 ≈ 741배 차이입니다.
8. B − 2 = 50이므로 50 + ⌈50 ÷ 50⌉ × 400 = 50 + 400 = **450**. 그레이스 해시(1,350)보다 쌉니다. S 전체가 메모리에 한 번에 올라가면 두 테이블을 각각 한 번씩만 읽으면 되기 때문입니다.`,
    },
    speak: {
      q: 'Compare nested loop join, sort-merge join and hash join. When is each one a good choice?',
      vocab: [['nested loop join', '중첩 루프 조인'], ['outer table / inner table', '바깥 테이블 / 안쪽 테이블'], ['hash join', '해시 조인'], ['build side / probe side', '해시 테이블을 만드는 쪽 / 찾는 쪽'], ['sort-merge join', '정렬 병합 조인'], ['equality condition', '등호 조건'], ['partition', '파티션, 나누다']],
      frames: ['For each row of …, it …', '… is a good choice when …', 'It reads each table only …', 'It only works for …'],
      model: 'A nested loop join scans the inner table once for each row of the outer table. That is very slow for two big tables. But it is a good choice when the outer side is small and the inner table has an index on the join key. A hash join builds a hash table on the smaller table and probes it with each row of the larger table. It reads each table only once when the hash table fits in memory, so it is usually the fastest for large tables. But it only works for equality conditions. A sort-merge join sorts both tables on the join key and then merges them. It is a good choice when the data is already sorted, for example by an index.',
      ko: '중첩 루프 조인은 바깥 테이블의 행마다 안쪽 테이블을 한 번씩 훑습니다. 큰 테이블 두 개에서는 매우 느립니다. 하지만 바깥쪽이 작고 안쪽 테이블의 조인 키에 인덱스가 있으면 좋은 선택입니다. 해시 조인은 작은 테이블로 해시 테이블을 만들고, 큰 테이블의 행마다 그것을 찾습니다. 해시 테이블이 메모리에 들어가면 각 테이블을 한 번씩만 읽으므로 큰 테이블에서는 보통 가장 빠릅니다. 하지만 등호 조건에만 쓸 수 있습니다. 정렬 병합 조인은 두 테이블을 조인 키로 정렬한 다음 병합합니다. 데이터가 이미 정렬되어 있을 때, 예를 들어 인덱스가 있을 때 좋은 선택입니다.',
    },
    cards: [
      { q: '단순 중첩 루프 조인(simple nested loop join)의 비용 공식과 그 뜻은?', a: 'M + m × N. outer를 한 번 읽고(M), outer의 행마다(m) inner 전체(N페이지)를 다시 읽습니다.' },
      { q: '블록 중첩 루프 조인(block nested loop join)이 단순 중첩 루프보다 싼 이유는?', a: 'inner를 다시 읽는 횟수가 outer의 행 수가 아니라 메모리에 올린 덩어리 수로 줄기 때문입니다. 비용은 M + ⌈M ÷ (B − 2)⌉ × N.' },
      { q: '해시 조인에서 build side와 probe side는 각각 무엇이고, 작은 테이블은 어느 쪽에 두는가?', a: 'build side로 해시 테이블을 만들고, probe side의 행마다 그 해시 테이블을 찾습니다. 해시 테이블이 메모리에 들어가도록 작은 테이블을 build side에 둡니다.' },
      { q: '해시 조인(hash join)을 쓸 수 없는 조인 조건은?', a: '등호(=)가 아닌 조건입니다. 범위나 부등호 조건은 해시 값으로 짝을 찾을 수 없어서 중첩 루프나 정렬 병합 조인을 써야 합니다.' },
      { q: '정렬 병합 조인(sort-merge join)이 유리한 경우는?', a: '입력이 조인 키로 이미 정렬되어 있거나(예: 인덱스), 결과를 그 키로 정렬해 돌려줘야 할 때입니다. 정렬 비용을 따로 내지 않아도 되어 M + N만 듭니다.' },
    ],
  },

  // ───────────────────────────────────────────────────────── r09
  {
    id: 'r09-execution-models',
    title: '쿼리 실행 모델',
    en: 'Query execution models',
    minutes: 35,
    cmu: 'L13–L14 Query Execution',
    read: `
### 계획은 연산자의 나무다
SQL은 "무엇을"만 말합니다. 데이터베이스는 그것을 **연산자(operator)의 트리**로 바꿉니다. 이것이 실행 계획(query plan)입니다. 맨 아래의 연산자가 테이블을 읽고, 행이 위로 흘러가며 걸러지고, 조인되고, 정렬됩니다.

~~~fig
{"type":"tree","caption":"행은 아래에서 위로 흐른다. 요청(Next)은 반대로 위에서 아래로 내려간다","root":{"t":"Limit","sub":"5행만","c":[{"t":"Sort","sub":"order_ts DESC","color":"warn","c":[{"t":"Hash Join","sub":"customer_id가 같은 것","c":[{"t":"Seq Scan orders","sub":"status = 'refunded'"},{"t":"Hash","sub":"해시 테이블 만들기","color":"warn","c":[{"t":"Seq Scan customers"}]}]}]}]}}
~~~

### 실행 모델 세 가지
연산자들이 서로 행을 주고받는 방식을 **실행 모델(processing model)** 이라고 합니다.

| 모델 | 한 번 호출에 넘기는 것 | 주로 쓰는 곳 |
|---|---|---|
| 반복자 모델 (iterator model, Volcano) | 행 **하나** | PostgreSQL, MySQL 등 대부분의 범용 데이터베이스 |
| 실체화 모델 (materialization model) | 결과 **전부** | 결과가 작은 쿼리 위주의 인메모리 OLTP |
| 벡터화 모델 (vectorized model) | 행 **한 묶음** (예: 1,000개) | DuckDB, ClickHouse, Snowflake 같은 분석용 |

**반복자 모델**에서는 모든 연산자가 [[Next()]] 함수 하나를 가집니다. 부모가 자식의 Next()를 부르면 자식은 행 하나를 돌려줍니다. 루트가 Next()를 부르는 것으로 실행이 시작됩니다. 요청은 아래로, 행은 위로 움직입니다. 필요한 만큼만 당겨 오므로(pull) [[LIMIT]]이 싸게 구현됩니다. 5행을 받으면 더 부르지 않으면 됩니다.

단점은 행 하나마다 함수 호출이 층층이 일어난다는 것입니다. 1억 행을 집계하는 분석 쿼리에서는 이 비용이 큽니다. **벡터화 모델**은 한 번에 행 묶음을 넘겨 호출 횟수를 줄이고, CPU가 묶음을 한꺼번에 처리하게 합니다. 100만 행을 1,000행씩 넘기면 호출은 1,000번이면 됩니다.

### 파이프라인을 끊는 연산자
어떤 연산자는 자식의 행을 **전부 받기 전에는 한 행도 내보낼 수 없습니다.** 이런 연산자를 파이프라인 브레이커(pipeline breaker)라고 합니다.
- **Sort**: 마지막에 들어온 행이 가장 앞에 와야 할 수도 있으므로 전부 읽어야 합니다.
- **Hash** (해시 조인의 build 쪽): 해시 테이블이 완성되어야 조인 결과가 나오기 시작합니다.
- **HashAggregate**: 마지막 행이 어느 그룹에 속할지 모르므로 전부 읽어야 합니다.

그래서 [[SELECT * FROM events LIMIT 5]] 는 5행만 읽고 멈추지만, [[ORDER BY event_time LIMIT 5]] 가 붙으면 9만 5천 행을 전부 읽습니다. 위 그림에서 색이 다른 두 노드가 파이프라인 브레이커입니다.

### 테이블에 닿는 방법 (access method)
| 방법 | 동작 | 유리한 때 |
|---|---|---|
| Seq Scan | 테이블을 처음부터 끝까지 읽는다 | 많은 행이 필요할 때 |
| Index Scan | 인덱스에서 위치를 찾아 행을 하나씩 가져온다 | 적은 행이 필요할 때 |
| Bitmap Scan | 인덱스로 필요한 페이지의 지도(bitmap)를 먼저 만들고, 페이지 순서대로 읽는다 | 그 중간. 조건 여러 개를 OR · AND로 합칠 때 |

EXPLAIN 출력에서는 들여쓰기가 깊은 줄이 자식입니다. **가장 안쪽 줄부터 위로** 읽으면 행이 흐르는 순서가 됩니다. 읽는 연습은 [성능 트랙 · EXPLAIN 읽는 법](#/l/p01-explain)에서 합니다.

> 면접에서: "PostgreSQL은 반복자 모델을 쓴다. 각 연산자가 Next()로 자식에게서 행을 하나씩 당겨 온다. 분석용 시스템은 함수 호출을 줄이려고 행을 묶음으로 넘기는 벡터화 모델을 쓴다."
`,
    follow: {
      steps: [
        { say: '계획을 트리로 읽습니다. 가장 안쪽 줄(Seq Scan)에서 시작해 위로 올라가며 행의 흐름을 따라가세요. 본문의 그림과 같은 모양입니다.', sql: `EXPLAIN (COSTS OFF)
SELECT c.name, o.order_id, o.order_ts
FROM customers c
JOIN orders o ON o.customer_id = c.customer_id
WHERE o.status = 'refunded'
ORDER BY o.order_ts DESC
LIMIT 5;` },
        { say: '반복자 모델의 증거입니다. Limit은 5행을 받으면 더 이상 자식을 부르지 않습니다. Seq Scan의 actual rows가 95,118이 아니라 5인 것을 확인하세요.', sql: `EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, SUMMARY OFF, BUFFERS OFF)
SELECT * FROM events LIMIT 5;` },
        { say: '사이에 Sort가 끼면 달라집니다. Sort는 파이프라인 브레이커라서 자식의 행을 전부 받아야 합니다. 이번에는 Seq Scan의 actual rows가 95,118입니다.', sql: `EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, SUMMARY OFF, BUFFERS OFF)
SELECT * FROM events ORDER BY event_time LIMIT 5;` },
        { say: '처음 쿼리를 실제로 실행해 연산자마다 올려 보낸 행 수(actual rows)를 봅니다. Hash는 customers 600행을 전부 받아 해시 테이블을 만들고, Sort는 조인 결과 543행을 전부 받은 뒤에야 5행을 내보냅니다.', sql: `EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, SUMMARY OFF, BUFFERS OFF)
SELECT c.name, o.order_id, o.order_ts
FROM customers c
JOIN orders o ON o.customer_id = c.customer_id
WHERE o.status = 'refunded'
ORDER BY o.order_ts DESC
LIMIT 5;` },
        { say: '테이블에 닿는 세 가지 방법을 차례로 봅니다. 조건에 따라 Seq Scan, Index Scan, Bitmap Scan이 골라집니다.', sql: `EXPLAIN (COSTS OFF) SELECT * FROM orders WHERE status = 'refunded';
EXPLAIN (COSTS OFF) SELECT * FROM orders WHERE order_id = 4242;
EXPLAIN (COSTS OFF) SELECT * FROM orders WHERE order_id < 50 OR order_id > 8950;`, note: '세 번째 계획의 BitmapOr는 두 조건의 비트맵을 합친 것입니다. 인덱스를 두 번 찾고, 테이블은 필요한 페이지만 한 번씩 읽습니다. 반복자 모델 자체(Next 호출)는 PostgreSQL 안에서 일어나는 일이라 직접 보이지 않습니다. actual rows가 그 결과입니다.' },
      ],
    },
    problems: [
      {
        id: 'r09-p1',
        kind: 'number',
        prompt: '반복자 모델로 [[SELECT * FROM orders ORDER BY order_ts LIMIT 10]] 을 실행합니다. orders는 9,000행이고 order_ts에는 인덱스가 없습니다. 맨 아래의 Seq Scan은 **몇 행을 위로 올려 보냅니까?**',
        answer: 9000,
        unit: '행',
        hints: ['Limit과 Seq Scan 사이에 어떤 연산자가 있습니까?', 'Sort는 자식의 행을 전부 받아야 첫 행을 내보낼 수 있습니다.'],
        explain: 'Limit 아래에 Sort가 있습니다. Sort는 파이프라인 브레이커라서 가장 이른 10건을 알려면 9,000행을 전부 봐야 합니다. 그래서 10이 아니라 9,000행입니다. order_ts에 인덱스가 있었다면 정렬된 순서로 10행만 읽고 멈출 수 있습니다.',
      },
      {
        id: 'r09-p2',
        kind: 'number',
        prompt: '벡터화 모델이 행을 1,000개씩 묶어 넘깁니다. 한 연산자가 자식에게서 **1,000,000행**을 받으려면 자식의 Next()를 몇 번 불러야 합니까? "더 없음"을 알리는 마지막 호출은 세지 않습니다.',
        answer: 1000,
        unit: '번',
        explain: '1,000,000 ÷ 1,000 = 1,000번. 반복자 모델이었다면 행마다 한 번씩 1,000,000번 불러야 합니다. 연산자가 다섯 단계로 쌓여 있으면 그 차이가 단계마다 반복됩니다. 분석용 시스템이 벡터화 모델을 쓰는 이유입니다.',
      },
      {
        id: 'r09-p3',
        kind: 'choice',
        prompt: '다음 중 **파이프라인 브레이커가 아닌** 연산자는?',
        choices: [
          'Sort',
          '해시 조인의 Hash (build 쪽)',
          'Filter가 붙은 Seq Scan',
          'HashAggregate',
        ],
        answer: 2,
        explain: 'Filter는 행을 하나 받아 조건을 검사하고 통과하면 바로 위로 넘깁니다. 다른 행을 기다릴 이유가 없습니다. Sort, Hash, HashAggregate는 모두 입력을 끝까지 받아야 첫 결과를 낼 수 있습니다.',
      },
      {
        id: 'r09-p4',
        kind: 'choice',
        prompt: '반복자(Volcano) 모델에 대한 설명으로 옳은 것은?',
        choices: [
          '맨 아래 연산자가 실행을 시작해 행을 부모에게 밀어 올린다',
          '루트 연산자가 Next()를 불러 실행이 시작되고, 각 연산자는 자식에게서 행을 하나씩 당겨 온다',
          '각 연산자가 결과 전체를 만든 뒤 한꺼번에 부모에게 넘긴다',
          '연산자마다 별도의 스레드에서 동시에 실행되어야 한다',
        ],
        answer: 1,
        explain: '행은 아래에서 위로 흐르지만, 실행을 이끄는 것은 위쪽입니다. 루트가 Next()를 부르고 그 호출이 아래로 내려갑니다(pull). "아래에서 밀어 올린다"는 설명은 행이 흐르는 방향과 제어가 흐르는 방향을 혼동한 것입니다. 결과 전체를 한꺼번에 넘기는 것은 실체화 모델입니다.',
      },
      {
        id: 'r09-p5',
        kind: 'choice',
        prompt: '테이블의 행 대부분을 읽어야 하는 조건에서, 인덱스가 있는데도 옵티마이저가 Seq Scan을 고르는 이유는?',
        choices: [
          '인덱스는 등호 조건에만 쓸 수 있어서',
          '인덱스를 거치면 행마다 흩어진 페이지를 읽게 되어, 많은 행을 읽을 때는 순서대로 한 번 훑는 것보다 비싸서',
          'Seq Scan은 락을 잡지 않아서',
          '인덱스에는 최신 데이터가 들어 있지 않아서',
        ],
        answer: 1,
        explain: 'Index Scan은 인덱스에서 위치를 찾은 뒤 테이블 페이지를 여기저기 읽습니다(무작위 I/O). 몇 행이면 싸지만, 테이블의 대부분을 읽는다면 같은 페이지를 여러 번 건드리게 되어 순차 읽기 한 번보다 비쌉니다. B-tree 인덱스는 범위 조건에도 쓸 수 있으므로 첫 번째 보기는 틀렸습니다.',
      },
    ],
    paper: {
      task: `아래 쿼리의 실행 계획을 트리로 그립니다. orders는 9,000행, customers는 600행이고, 환불된 주문은 543건입니다. 인덱스는 기본 키에만 있습니다.

~~~sql
SELECT c.name, o.order_id, o.order_ts
FROM customers c
JOIN orders o ON o.customer_id = c.customer_id
WHERE o.status = 'refunded'
ORDER BY o.order_ts DESC
LIMIT 5;
~~~

1. 연산자 여섯 개(Limit, Sort, Hash Join, Hash, Seq Scan 두 개)로 트리를 그리세요. 루트를 맨 위에 둡니다.
2. 연산자마다 "위로 올려 보내는 행 수"를 적으세요.
3. 파이프라인 브레이커에 동그라미를 치세요.
4. 반복자 모델에서 가장 먼저 Next()가 불리는 연산자는 무엇입니까?
5. LIMIT 5가 있는데도 orders를 끝까지 읽는 이유를 한 문장으로 적으세요.`,
      answer: `~~~fig
{"type":"tree","caption":"연산자마다 위로 올려 보내는 행 수","root":{"t":"Limit","sub":"5행","c":[{"t":"Sort","sub":"543행을 받아 5행","color":"warn","c":[{"t":"Hash Join","sub":"543행","c":[{"t":"Seq Scan orders","sub":"9,000행을 읽어 543행"},{"t":"Hash","sub":"600행","color":"warn","c":[{"t":"Seq Scan customers","sub":"600행"}]}]}]}]}}
~~~

- **2번**: Seq Scan customers 600 → Hash 600. Seq Scan orders는 9,000행을 읽지만 조건을 통과한 543행만 올립니다. 환불 주문마다 고객이 정확히 한 명이므로 Hash Join도 543. Sort는 543행을 모두 받지만 Limit이 5행만 당겨 가므로 5. Limit 5.
- **3번**: Sort와 Hash. 둘 다 입력을 끝까지 받아야 첫 행을 낼 수 있습니다.
- **4번**: 루트인 Limit입니다. 그 호출이 Sort → Hash Join → 아래로 차례로 내려갑니다. 교과서 모델에서 가장 먼저 **행을 만들어 내는** 것은 Seq Scan customers입니다. 해시 테이블이 완성되어야 조인이 시작되기 때문입니다.
- **5번**: 가장 최근의 환불 5건이 무엇인지 알려면 환불 주문 543건을 전부 봐야 하고, 그 543건을 찾으려면 orders 9,000행을 전부 걸러야 하기 때문입니다.`,
    },
    speak: {
      q: 'What is the iterator model of query execution, and why do analytical databases use a vectorized model instead?',
      vocab: [['query plan', '실행 계획'], ['operator', '연산자'], ['iterator model', '반복자 모델'], ['pull', '당겨 오다'], ['pipeline breaker', '파이프라인 브레이커 (전부 받아야 내보내는 연산자)'], ['batch', '묶음'], ['vectorized', '벡터화된'], ['overhead', '부가 비용']],
      frames: ['A query plan is a tree of …', 'The parent calls … on its child, and …', 'The problem is that …', 'Instead of one row, it returns …'],
      model: 'A query plan is a tree of operators. In the iterator model, every operator has a Next function. The parent calls Next on its child, and the child returns one row. So rows are pulled from the leaves up to the root, one at a time. This is simple, and LIMIT is cheap because the root just stops calling Next. The problem is that there is a function call for every row in every operator. For analytical queries with millions of rows, that overhead is large. So analytical databases use a vectorized model, where Next returns a batch of rows instead of one row.',
      ko: '실행 계획은 연산자의 트리입니다. 반복자 모델에서는 모든 연산자가 Next 함수를 가집니다. 부모가 자식의 Next를 부르면 자식은 행 하나를 돌려줍니다. 그래서 행은 리프에서 루트까지 한 번에 하나씩 당겨 올려집니다. 이 방식은 단순하고, 루트가 Next를 그만 부르면 되므로 LIMIT이 쌉니다. 문제는 모든 연산자에서 행마다 함수 호출이 일어난다는 것입니다. 수백만 행을 다루는 분석 쿼리에서는 그 부가 비용이 큽니다. 그래서 분석용 데이터베이스는 Next가 행 하나 대신 행 묶음을 돌려주는 벡터화 모델을 씁니다.',
    },
    cards: [
      { q: '반복자 모델(iterator model, Volcano)이란?', a: '모든 연산자가 Next()를 구현하고, 부모가 자식의 Next()를 불러 행을 하나씩 당겨 오는(pull) 실행 방식입니다. PostgreSQL이 이 방식을 씁니다.' },
      { q: '벡터화 모델(vectorized model)은 반복자 모델과 무엇이 다르고, 왜 분석용 시스템에 유리한가?', a: 'Next()가 행 하나가 아니라 행 묶음(batch)을 돌려줍니다. 행마다 일어나던 함수 호출이 줄고 CPU가 묶음을 한꺼번에 처리할 수 있어서, 많은 행을 훑는 분석 쿼리가 빨라집니다.' },
      { q: '파이프라인 브레이커(pipeline breaker)란? 예를 들면?', a: '자식의 행을 전부 받기 전에는 한 행도 내보낼 수 없는 연산자입니다. Sort, 해시 조인의 build 쪽(Hash), HashAggregate가 그렇습니다.' },
      { q: 'LIMIT 5가 있어도 테이블을 끝까지 읽게 되는 경우는?', a: 'LIMIT 아래에 Sort 같은 파이프라인 브레이커가 있을 때입니다. 모든 행을 봐야 상위 5개를 알 수 있습니다. 정렬 키에 인덱스가 있으면 피할 수 있습니다.' },
      { q: 'Seq Scan, Index Scan, Bitmap Scan은 각각 언제 유리한가?', a: 'Seq Scan은 많은 행을 읽을 때, Index Scan은 적은 행을 읽을 때 유리합니다. Bitmap Scan은 그 중간으로, 인덱스로 필요한 페이지를 먼저 모은 뒤 페이지 순서대로 읽습니다.' },
    ],
  },

  // ───────────────────────────────────────────────────────── r10
  {
    id: 'r10-optimizer',
    title: '옵티마이저 — 계획을 고르는 법',
    en: 'How the optimizer chooses a plan',
    minutes: 45,
    cmu: 'L15–L16 Query Optimization',
    read: `
### 같은 SQL, 수많은 계획
테이블 세 개를 조인하는 쿼리 하나에도 계획은 수십 가지입니다. 조인 순서, 조인 알고리즘, 테이블마다의 접근 방법을 곱해야 하기 때문입니다. **옵티마이저(optimizer)** 는 그중에서 가장 쌀 것으로 **추정되는** 계획을 고릅니다. 두 가지 방법을 함께 씁니다.

### 1. 규칙으로 다시 쓰기 (rule-based rewrite)
비용을 계산하지 않아도 거의 언제나 이득인 변환입니다.
- **조건 내리기(predicate pushdown)**: 조인한 뒤에 거르지 말고, 거른 뒤에 조인합니다. 조인에 들어가는 행이 줄어듭니다.
- **컬럼 내리기(projection pushdown)**: 필요한 컬럼만 일찍 골라내 행의 폭을 줄입니다.

~~~fig
{"type":"tree","caption":"다시 쓰기 전: 전부 조인한 뒤에 거른다","root":{"t":"Filter","sub":"status = 'refunded' AND country = 'KR'","c":[{"t":"Join","c":[{"t":"Scan orders","sub":"9,000행"},{"t":"Scan customers","sub":"600행"}]}]}}
~~~

~~~fig
{"type":"tree","caption":"조건을 내린 뒤: 먼저 거르고 조인한다","root":{"t":"Join","c":[{"t":"Scan orders","sub":"status = 'refunded' → 543행","hl":true},{"t":"Scan customers","sub":"country = 'KR' → 240행","hl":true}]}}
~~~

### 2. 비용으로 고르기 (cost-based search)
조인 순서나 알고리즘은 데이터에 따라 답이 달라집니다. 그래서 후보 계획마다 **비용을 추정**해서 비교합니다. 비용의 핵심 재료는 "이 연산자에서 **행이 몇 개 나올까**"이고, 이것을 행 수 추정(cardinality estimation)이라고 합니다.

### 선택도와 두 가지 가정
조건을 통과하는 행의 비율을 **선택도(selectivity)** 라고 합니다. 통계가 단순할 때 옵티마이저는 두 가지를 가정합니다.
- **균등 가정(uniformity)**: 값이 고르게 퍼져 있다. 서로 다른 값이 V개인 컬럼에서 [[col = 값]] 의 선택도는 1 ÷ V.
- **독립 가정(independence)**: 컬럼끼리 관계가 없다. [[A AND B]] 의 선택도는 A의 선택도 × B의 선택도.

예: 10,000행 테이블에서 city는 50가지, grade는 4가지입니다. [[city = '서울' AND grade = 'A']] 의 추정 행 수는 10,000 × (1 ÷ 50) × (1 ÷ 4) = **50행**입니다.

현실은 가정과 다릅니다. 서울 고객이 전체의 40%일 수도 있고(균등하지 않음), 도시와 등급이 함께 움직일 수도 있습니다(독립이 아님). 그래서 PostgreSQL은 [[ANALYZE]]로 자주 나오는 값과 그 비율(most common values), 히스토그램을 모아 균등 가정을 보완합니다. 독립 가정은 기본적으로 그대로 남고, 필요하면 [[CREATE STATISTICS]]로 컬럼 묶음의 통계를 따로 만들어 줍니다.

### 추정 오차는 곱해진다
조인의 결과 행 수는 다음 조인의 입력입니다. 한 단계에서 10배 틀리면 그 위의 단계는 그 오차를 물려받고 또 틀립니다. 조인이 여러 개인 쿼리에서 나쁜 계획이 나오는 가장 흔한 이유입니다. 추정과 실제를 비교하는 연습은 [성능 트랙 · 통계와 행 수 추정](#/l/p06-statistics)에서 합니다.

### 조인 순서 찾기
테이블 n개를 조인하는 순서는 n이 커지면 폭발합니다. 왼쪽으로만 깊어지는 트리(left-deep tree)로 한정해도 n! 가지입니다. 4개면 24가지, 10개면 약 363만 가지입니다. 1970년대 IBM의 System R은 **동적 계획법(dynamic programming)** 으로 이 문제를 풀었습니다. 테이블 2개짜리 조합의 가장 싼 방법을 구해 두고, 그것을 다시 써서 3개짜리, 4개짜리를 차례로 구합니다.

PostgreSQL도 이 방식을 씁니다. 다만 조인할 테이블이 [[geqo_threshold]](기본 12)개 이상이면 전부 따지지 않고 유전 알고리즘(GEQO)으로 적당히 좋은 순서를 찾습니다.

### 비용은 무엇으로 세는가
PostgreSQL의 비용은 I/O와 CPU를 한 숫자로 합친 것입니다. 조건 없는 순차 스캔이라면 이렇습니다.

비용 = 페이지 수 × [[seq_page_cost]] + 행 수 × [[cpu_tuple_cost]]

orders는 78페이지, 9,000행이므로 78 × 1.0 + 9,000 × 0.01 = **168**. EXPLAIN에 나오는 바로 그 숫자입니다. 단위는 초가 아니라 "순차 페이지 읽기 한 번 = 1"인 상대값입니다.

> 면접에서: "옵티마이저는 먼저 규칙으로 쿼리를 다시 쓰고, 그다음 통계로 행 수를 추정해 비용이 가장 낮은 계획을 고른다. 추정이 틀리는 주된 원인은 균등 가정과 독립 가정이고, 오차는 조인을 거치며 커진다."
`,
    follow: {
      steps: [
        { say: '옵티마이저가 가진 재료를 봅니다. n_distinct는 서로 다른 값의 수입니다. status는 4가지, channel은 3가지입니다.', sql: `SELECT attname, n_distinct, null_frac
FROM pg_stats
WHERE tablename = 'orders' AND attname IN ('status', 'channel', 'customer_id')
ORDER BY attname;` },
        { say: '균등 가정대로라면 status = 값 의 선택도는 1 ÷ 4 = 25%입니다. 그런데 실제 분포는 크게 치우쳐 있습니다. PostgreSQL은 자주 나오는 값의 실제 비율을 따로 기억해 둡니다.', sql: `SELECT most_common_vals, most_common_freqs
FROM pg_stats
WHERE tablename = 'orders' AND attname = 'status';` },
        { say: '추정 행 수(rows=)를 봅니다. 균등 가정의 9,000 × 25% = 2,250이 아니라, 기억해 둔 비율(약 6%)을 써서 543 근처로 추정합니다.', sql: `EXPLAIN SELECT * FROM orders WHERE status = 'refunded';` },
        { say: '이번에는 조건이 두 개입니다. 옵티마이저는 독립 가정으로 두 비율을 곱합니다. 9,000 × 6.0% × 14.8% ≈ 81. 실제는 몇 건인지 바로 세어 비교하세요.', sql: `EXPLAIN SELECT * FROM orders WHERE status = 'refunded' AND channel = 'store';
SELECT count(*) FROM orders WHERE status = 'refunded' AND channel = 'store';`, note: '추정 81, 실제 94. 이 정도면 잘 맞은 편입니다. 두 컬럼이 강하게 엮여 있을수록(예: 도시와 우편번호) 이 차이가 벌어집니다.' },
        { say: '조건 내리기를 눈으로 봅니다. WHERE는 조인 뒤에 적었지만, 계획에서는 두 Filter가 조인 아래의 각 스캔에 붙어 있습니다.', sql: `EXPLAIN (COSTS OFF)
SELECT c.name, o.order_id
FROM customers c
JOIN orders o ON o.customer_id = c.customer_id
WHERE c.country = 'KR' AND o.status = 'refunded';` },
        { say: '마지막으로 비용 숫자를 직접 계산해 봅니다. orders는 78페이지, 9,000행입니다. 78 × 1.0 + 9,000 × 0.01 = 168. EXPLAIN의 cost에서 뒤쪽 숫자와 같은지 보세요.', sql: `SHOW seq_page_cost;
SHOW cpu_tuple_cost;
EXPLAIN SELECT * FROM orders;`, note: 'cost=0.00..168.00 에서 앞의 숫자는 첫 행이 나오기까지의 비용, 뒤의 숫자는 마지막 행까지의 총비용입니다. 옵티마이저가 후보 계획들을 어떻게 탐색했는지는 보이지 않습니다. 우리가 보는 것은 그 탐색에서 이긴 계획 하나입니다.' },
      ],
    },
    problems: [
      {
        id: 'r10-p1',
        kind: 'number',
        prompt: `직원 테이블에 10,000행이 있습니다. dept 컬럼은 서로 다른 값이 20가지, level 컬럼은 5가지입니다. 균등 가정과 독립 가정만으로 [[dept = '영업' AND level = 3]] 의 **추정 행 수**를 구하세요.`,
        answer: 100,
        unit: '행',
        hints: ['col = 값 의 선택도는 1 ÷ (서로 다른 값의 수)', 'AND로 묶인 조건의 선택도는 각각의 선택도를 곱합니다.'],
        explain: 'dept 조건의 선택도는 1 ÷ 20, level 조건은 1 ÷ 5. 독립 가정으로 둘을 곱합니다. 10,000 × (1 ÷ 20) × (1 ÷ 5) = 10,000 ÷ 100 = 100행.',
      },
      {
        id: 'r10-p2',
        kind: 'number',
        prompt: '테이블 5개를 조인합니다. 왼쪽으로만 깊어지는 트리(left-deep tree)만 고려할 때, 가능한 조인 순서는 몇 가지입니까?',
        answer: 120,
        unit: '가지',
        hints: ['left-deep 트리는 테이블을 한 줄로 세우는 순서로 정해집니다.', '5개를 한 줄로 세우는 방법의 수는 5!'],
        explain: '5! = 5 × 4 × 3 × 2 × 1 = 120가지. 조인 알고리즘과 접근 방법의 선택까지 곱하면 훨씬 많아집니다. 그래서 전부 따지지 않고, 작은 조합의 가장 싼 답을 재사용하는 동적 계획법을 씁니다.',
      },
      {
        id: 'r10-p3',
        kind: 'choice',
        prompt: '옵티마이저가 [[a = 1 AND b = 2]] 의 행 수를 실제보다 **훨씬 적게** 추정했습니다. a와 b 각각의 통계는 정확합니다. 가장 그럴듯한 원인은?',
        choices: [
          '균등 가정: 값이 고르게 퍼져 있지 않아서',
          '독립 가정: 두 컬럼이 서로 강하게 연관되어 있어서',
          'work_mem이 너무 작아서',
          '두 컬럼에 인덱스가 없어서',
        ],
        answer: 1,
        explain: '컬럼 각각의 통계가 정확하다면 조건 하나씩의 선택도는 맞습니다. 틀리는 곳은 둘을 곱하는 단계입니다. 두 컬럼이 함께 움직이면(예: 도시와 우편번호) 곱한 값은 실제보다 훨씬 작아집니다. work_mem이나 인덱스 유무는 추정 행 수를 바꾸지 않습니다.',
      },
      {
        id: 'r10-p4',
        kind: 'choice',
        prompt: '조건 내리기(predicate pushdown)가 비용을 계산해 보지 않아도 거의 언제나 이득인 이유는?',
        choices: [
          '조인에 들어가는 행 수가 줄어 조인이 할 일이 줄기 때문에',
          '조건이 자동으로 인덱스로 바뀌기 때문에',
          '쿼리 결과의 행 수가 줄어들기 때문에',
          '정렬이 필요 없어지기 때문에',
        ],
        answer: 0,
        explain: '조인 비용은 입력 행 수에 따라 커집니다. 조건을 먼저 적용하면 같은 결과를 더 적은 입력으로 만들 수 있습니다. 쿼리의 결과 자체는 변하지 않으므로 "결과 행 수가 줄어든다"는 틀린 설명입니다. 다시 쓰기는 결과를 바꾸면 안 됩니다.',
      },
      {
        id: 'r10-p5',
        prompt: '옵티마이저가 쓰는 통계를 직접 읽습니다. **orders** 테이블의 channel, status 두 컬럼에 대해 컬럼 이름(attname)과 서로 다른 값의 수(n_distinct)를 컬럼 이름 오름차순으로 구하세요.',
        columns: 'attname, n_distinct',
        ordered: true,
        hints: ['컬럼별 통계는 pg_stats 뷰에 있습니다.', "WHERE tablename = 'orders' AND attname IN ('channel', 'status')"],
        solution: `SELECT attname, n_distinct
FROM pg_stats
WHERE tablename = 'orders' AND attname IN ('channel', 'status')
ORDER BY attname;`,
        explain: '균등 가정만 쓴다면 channel = 값 의 선택도는 1 ÷ 3, status = 값 은 1 ÷ 4 입니다. n_distinct가 음수로 나오는 컬럼도 있는데, 그것은 "행 수에 비례한다"는 뜻입니다. −1이면 모든 값이 서로 다릅니다.',
        wrong: [`SELECT attname, null_frac FROM pg_stats WHERE tablename = 'orders' AND attname IN ('channel', 'status') ORDER BY attname`],
      },
    ],
    paper: {
      task: `주문 테이블에 100,000행이 있고, 통계는 다음과 같다고 합시다.

| 컬럼 | 서로 다른 값의 수 |
|---|---|
| status | 4 |
| channel | 5 |
| customer_id | 2,000 |

1. 균등 가정으로 status = 'refunded' 의 선택도와 추정 행 수를 구하세요.
2. 균등 가정과 독립 가정으로 status = 'refunded' AND channel = 'store' 의 추정 행 수를 구하세요.
3. customer_id = 42 의 추정 행 수를 구하세요.
4. 실제로는 refunded가 전체의 2%뿐이라면, 1번의 추정은 실제의 몇 배입니까? 이 오차가 그 위의 조인에 어떤 영향을 줍니까?
5. 테이블 세 개(A, B, C)를 조인하는 left-deep 순서를 전부 적으세요. 몇 가지입니까?
6. 이 테이블이 1,200페이지라면 조건 없는 순차 스캔의 비용은 얼마입니까? seq_page_cost = 1.0, cpu_tuple_cost = 0.01 입니다.`,
      answer: `1. 선택도 1 ÷ 4 = 0.25. 추정 행 수 100,000 × 0.25 = **25,000행**.
2. 100,000 × (1 ÷ 4) × (1 ÷ 5) = **5,000행**.
3. 100,000 ÷ 2,000 = **50행**.
4. 실제는 100,000 × 2% = 2,000행이므로 추정(25,000)은 실제의 **12.5배**입니다. 옵티마이저는 결과가 크다고 믿고 순차 스캔과 해시 조인 쪽을 고릅니다. 실제로는 2,000행뿐이라 인덱스 중첩 루프가 더 쌌을 수 있습니다. 그리고 이 오차는 위쪽 조인의 추정에도 그대로 곱해져 올라갑니다.
5. ABC, ACB, BAC, BCA, CAB, CBA. 3! = **6가지**. 각각 (A ⋈ B) ⋈ C 처럼 왼쪽에서부터 하나씩 붙여 나가는 순서입니다.
6. 1,200 × 1.0 + 100,000 × 0.01 = 1,200 + 1,000 = **2,200**.`,
    },
    speak: {
      q: 'How does a query optimizer choose an execution plan, and why does it sometimes choose a bad one?',
      vocab: [['optimizer', '옵티마이저'], ['cost-based', '비용 기반'], ['selectivity', '선택도 (조건을 통과하는 비율)'], ['row estimate', '행 수 추정값'], ['statistics', '통계'], ['predicate pushdown', '조건 내리기'], ['join order', '조인 순서'], ['assumption', '가정']],
      frames: ['First, it … Then, it …', 'To estimate the cost, it needs to know …', 'It assumes that …', 'When the estimate is wrong, …'],
      model: 'For one SQL query, there are many possible plans. First, the optimizer rewrites the query with simple rules, such as pushing filters down below the joins. Then, it estimates the cost of different plans and picks the cheapest one. To estimate the cost, it needs to know how many rows each step returns. It uses statistics about the data, such as the number of distinct values in a column. It also assumes that values are evenly distributed and that columns are independent. Real data often breaks these assumptions, so the row estimate can be wrong. When the estimate is wrong, the optimizer may choose a bad join order or a bad join algorithm.',
      ko: 'SQL 쿼리 하나에는 가능한 계획이 많습니다. 먼저 옵티마이저는 필터를 조인 아래로 내리는 것 같은 단순한 규칙으로 쿼리를 다시 씁니다. 그다음 여러 계획의 비용을 추정해서 가장 싼 것을 고릅니다. 비용을 추정하려면 단계마다 행이 몇 개 나오는지 알아야 합니다. 옵티마이저는 컬럼의 서로 다른 값의 수 같은 데이터 통계를 씁니다. 또 값이 고르게 퍼져 있고 컬럼들이 서로 독립이라고 가정합니다. 실제 데이터는 이 가정을 자주 깨기 때문에 행 수 추정이 틀릴 수 있습니다. 추정이 틀리면 옵티마이저는 나쁜 조인 순서나 나쁜 조인 알고리즘을 고를 수 있습니다.',
    },
    cards: [
      { q: '선택도(selectivity)란? 균등 가정에서 col = 값 의 선택도는?', a: '조건을 통과하는 행의 비율입니다. 균등 가정(uniformity)에서는 1 ÷ (서로 다른 값의 수)입니다.' },
      { q: '옵티마이저의 독립 가정(independence assumption)이란? 언제 틀리는가?', a: '조건 A AND B의 선택도를 두 선택도의 곱으로 보는 가정입니다. 두 컬럼이 연관되어 있으면(예: 도시와 우편번호) 실제보다 훨씬 적게 추정합니다.' },
      { q: '조건 내리기(predicate pushdown)란?', a: '필터를 계획 트리의 아래쪽, 가능한 한 테이블에 가까운 곳으로 옮기는 다시 쓰기입니다. 조인에 들어가는 행이 줄어 거의 언제나 이득입니다.' },
      { q: '행 수 추정(cardinality estimation)의 오차가 조인이 많은 쿼리에서 특히 위험한 이유는?', a: '한 조인의 결과 행 수가 다음 조인의 입력이기 때문에 오차가 단계마다 곱해집니다. 그 결과 조인 순서와 알고리즘을 잘못 고르게 됩니다.' },
      { q: 'System R 방식의 조인 순서 탐색은 어떻게 동작하는가? PostgreSQL은?', a: '동적 계획법(dynamic programming)입니다. 작은 테이블 조합의 가장 싼 계획을 구해 두고 그것을 재사용해 더 큰 조합을 구합니다. PostgreSQL도 이렇게 하고, 테이블이 geqo_threshold(기본 12)개 이상이면 유전 알고리즘(GEQO)으로 바꿉니다.' },
    ],
  },
];
