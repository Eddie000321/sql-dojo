// 영어 모드에서 SQL 안의 한국어 조각(주석, 답 확인 표의 글자)을 바꿔 끼우는 표.
// 따라하기 단계의 SQL과 종이 과제의 확인 쿼리(paper.verify)에만 적용합니다. 긴 조각부터 바꿉니다.
// 실행 결과가 달라지면 안 됩니다: 단계 SQL은 주석만, 확인 쿼리는 보여 주는 글자만 바꿉니다.
//   node tools/verify-en.mjs   단계 SQL이 주석 말고는 그대로인지 검사
//   node tools/verify.mjs      영어로 바꾼 확인 쿼리가 실제로 실행되는지 검사
export default {
  sqlText: {
    // 따라하기 단계의 주석
    '한 행 = 완료 주문 1건': 'one row = one completed order',
    '여전히 100': 'still 100',
    '둘 다 false': 'both false',
    '한 명은 여전히 당직': 'one doctor is still on call',
    '자동 커밋됨': 'auto-committed',
    '커밋하지 않는다': 'not committed',
    '이 세션에는 1, 2가 보인다': 'this session sees both 1 and 2',
    '-- 사고': '-- the accident',
    '-- 검증': '-- verify',

    // 답 확인 표의 컬럼 이름
    '"문항"': '"item"',
    '"답"': '"answer"',
    '"이유"': '"reason"',

    // p01-explain
    'Seq Scan on orders: 통과 500 + 버림 8500 = 9000행을 읽었다': 'Seq Scan on orders: 500 passed + 8500 removed = 9000 rows read',
    '정렬은 입력을 전부 받아야 첫 행을 내놓을 수 있다 (blocking 연산자)': 'a sort must receive all of its input before it can output the first row (a blocking operator)',
    'Seq Scan on orders — 읽은 행의 대부분을 버린다. status 조건에 맞는 인덱스 후보': 'Seq Scan on orders — it throws away most of the rows it reads. A candidate for an index that matches the status condition',

    // p02-btree-index
    '루트 [25 | 45 | 65] · 리프 [5,15] → [25,35] → [45,55] → [65,75,85] · 높이 2': 'root [25 | 45 | 65] · leaves [5,15] → [25,35] → [45,55] → [65,75,85] · height 2',
    '루트 → 리프 [25,35]에서 시작 → 옆 리프 [45,55]까지 읽고 → [65,…]의 첫 키 65에서 멈춤': 'root → start at leaf [25,35] → read on through the next leaf [45,55] → stop at 65, the first key of [65,…]',
    '리프가 [65,75] / [85,95]로 갈라지고 85가 루트로 복사 → 루트가 4개로 넘쳐 분할 → 새 루트 [65], 그 아래 [25 | 45] 와 [85] · 높이 3': 'the leaf splits into [65,75] / [85,95] and 85 is copied up to the root → the root overflows with 4 keys and splits → new root [65], with [25 | 45] and [85] below it · height 3',

    // p03-composite-covering
    '선두 컬럼 a의 조건이 없다 (값 종류가 아주 적을 때의 skip scan은 예외)': 'no condition on the leading column a (skip scan with very few distinct values is the exception)',
    '선두 컬럼': 'leading column',
    '접두사 (a, b)': 'prefix (a, b)',
    'a로만 좁히고 c는 걸러내기만 한다 (b를 건너뜀)': 'narrows by a only; c is only filtered (b is skipped)',
    'a 범위로만 좁힌다. 범위 뒤의 b는 걸러내기만': 'narrows by the range on a only; b after a range is only filtered',
    'a와 b까지 좁힌다. 범위(b) 뒤의 c는 걸러내기만': 'narrows by a and b; c after the range on b is only filtered',
    'a = 1 덩어리 안이 b 순서라 Sort가 필요 없다': 'inside the a = 1 block the entries are in b order, so no Sort is needed',
    'a로 좁히지만 c 순서는 보장되지 않아 Sort가 필요하다': 'narrows by a, but c order is not guaranteed, so a Sort is needed',
    '등호 컬럼 먼저, 범위·정렬 컬럼 나중': 'equality columns first, range and sort columns after',

    // p04-partial-expression
    '(= 2025-12-01 이상)': '(= on or after 2025-12-01)',
    '조건식을 못 바꾼다 → 표현식 인덱스 (lower(email)) 을 만든다': 'the condition cannot be rewritten → create an expression index on (lower(email))',
    '(가)만. (나)와 (다)는 인덱스에 없는 행도 필요하다': 'only (a). (b) and (c) also need rows that are not in the index',

    // p05-join-algorithms · p06-statistics · p07-tuning-rewrites
    'S (더 작은 쪽)으로 build, R로 probe': 'build on S (the smaller side), probe with R',
    '상관된 컬럼 (독립 가정이 깨짐) → 2배 과소 추정': 'correlated columns (the independence assumption breaks) → underestimated by 2×',
    '측정 → 병목 찾기 → 가설 하나 → 하나만 바꾸기 → 다시 측정': 'measure → find the bottleneck → one hypothesis → change one thing → measure again',
    'customers LEFT JOIN orders 후 GROUP BY 고객 — 한 번의 왕복으로 끝낸다': 'customers LEFT JOIN orders, then GROUP BY customer — done in a single round trip',

    // d02-isolation-levels
    '없음 (PostgreSQL에서는)': 'not possible (in PostgreSQL)',
    "'없음'": "'not possible'",
    "'가능'": "'possible'",
  },
};
