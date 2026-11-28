// 트랙 목록 + 학습법 안내 + 영어 문장 틀. 트랙 파일이 아직 없으면 건너뜁니다.

const FILES = ['t0-foundations', 't1-analyst', 't2-engineer', 't3-performance', 't4-dba', 't5-internals'];

export const TRACKS = [];
for (const f of FILES) {
  try {
    const track = (await import(`./${f}.js`)).default;
    if (track.lessons.length) TRACKS.push(track); // 아직 레슨이 없는 트랙은 보여 주지 않습니다
  } catch {
    // 연결이 잠깐 끊겼을 수 있으니 한 번 더 받아 봅니다.
    try {
      await new Promise((r) => setTimeout(r, 400));
      const track = (await import(`./${f}.js?retry=1`)).default;
      if (track.lessons.length) TRACKS.push(track);
    } catch (e) {
      console.warn('트랙을 불러오지 못했습니다:', f, e);
    }
  }
}

export const GUIDE = `
### 한 줄 요약
개념 하나를 **다섯 가지 방법**으로 통과시킵니다: 읽기 → 따라 치기 → 혼자 풀기 → 종이에 쓰기 → 영어로 설명하기. 그리고 잊을 만할 때 다시 꺼냅니다.

### 어디서부터 시작하나
| 지금 내 상태 | 시작할 곳 |
|---|---|
| SQL이 처음이거나, 레슨의 문제가 어렵게 느껴진다 | [쉬운 문제](#/easy) — 5~8행짜리 표를 눈으로 보고 푸는 36문제 |
| 테이블이 어떻게 이어져 있는지 머리에 안 들어온다 | [스키마 지도](#/schema) — 테이블 · 키 · 관계를 그림과 실제 행으로 |
| SELECT와 JOIN은 문서 없이 쓸 수 있다 | 홈의 트랙 0 — 아는 레슨은 바로 "풀기"로 |
| 오늘 무엇을 할지 매번 고민된다 | [플랜](#/plan) — 목표와 하루 시간을 고르면 날짜별 계획이 생깁니다 |

쉬운 문제는 레슨과 **같은 패턴**을 작은 표로 미리 겪어 보는 곳입니다. 거기서 이해한 것을 레슨에서 진짜 크기의 데이터(주문 9,000건)로 다시 풉니다.

### 왜 이 순서인가
| 원리 | 뜻 | 이 도구에서 |
|---|---|---|
| 인출 연습 (retrieval practice) | 다시 읽는 것보다 **꺼내 보는 것**이 기억을 만든다 | 풀기 · 종이 · 복습 |
| 간격 효과 (spacing) | 하루 5시간보다 5일 동안 1시간씩 | 복습 간격 1 → 3 → 7 → 16 → 35일. 문제, 영어 설명, 개념 카드가 모두 들어갑니다 |
| 생성 효과 (generation) | 답을 보기 전에 먼저 예측하면 더 오래 남는다 | "실행 전에 예측", 힌트 전에 시도 |
| 교차 연습 (interleaving) | 한 유형만 몰아서 풀지 않는다 | 복습 큐가 주제를 섞어서 낸다 |
| 손으로 쓰기 | 자동완성과 실행 버튼이 없어야 구문이 내 것이 된다 | 종이 단계 = 화이트보드 면접 조건 |
| 설명하기 (Feynman) | 남에게 설명할 수 있어야 아는 것이다 | 영어로 60초 설명 |

> 가장 흔한 실패: 읽기와 따라하기만 하고 "알았다"고 느끼는 것. 그 느낌은 익숙함이지 실력이 아닙니다. 실력은 **빈 편집기와 빈 종이** 앞에서만 확인됩니다.

### 하루 루틴 (90분 기준)
| 시간 | 할 일 |
|---|---|
| 10분 | **복습** 큐 비우기. 어제 틀린 것이 가장 먼저 나옵니다 |
| 55분 | **새 레슨 1개**: 읽기 10분 → 따라하기 15분 → 풀기 30분 |
| 10분 | **종이**: 노트북을 덮고 손으로 |
| 10분 | **영어**: 60초 설명 → 모범 답 듣기 → 문장 단위로 3번 따라 말하기 |
| 5분 | 오늘 배운 것을 한 줄로 적기 |

시간이 30분뿐인 날에는 복습과 영어 드릴만 하세요. **끊기지 않는 것**이 하루 분량보다 중요합니다.

### 플랜은 이렇게 씁니다
[플랜](#/plan)에서 목표(분석가 · 엔지니어 · DBA · 전부)와 하루 시간을 고르면 레슨을 날짜에 배치합니다. 원리 레슨은 대응하는 실습 바로 옆에 놓입니다. 예를 들어 "B-tree 인덱스" 실습 다음에 "B+Tree" 원리가 옵니다.

- 홈의 "오늘의 플랜"이 오늘 할 것을 알려 줍니다. 복습이 항상 먼저입니다.
- 밀리면 죄책감 대신 **"오늘부터 다시 짜기"** 를 누르세요. 남은 분량을 오늘부터 다시 배치합니다.
- 계획보다 빨리 가는 것은 얼마든지 좋습니다. 다만 복습 큐를 비우지 않고 진도만 나가면 2주 뒤에 무너집니다.

### "초고속"의 정직한 의미
속도는 레슨을 건너뛰어서가 아니라 두 가지에서 나옵니다.
1. **이미 아는 것을 빨리 통과한다.** 아는 주제는 바로 "풀기"로 가세요. 힌트 없이 통과하면 읽기와 따라하기는 훑어보기만 해도 됩니다.
2. **모르는 것에 시간을 몰아 쓴다.** 틀린 문제와 막힌 영어 설명은 복습 큐가 자동으로 다시 가져옵니다.

### 10주 로드맵
| 주 | SQL Dojo | 함께 볼 CMU 15-445 |
|---|---|---|
| 준비 (2~4일) | 쉬운 문제 36개 + 스키마 지도 | L01 관계형 모델 |
| 1 | 기초 체력 | L01 관계형 모델 · L02 Modern SQL |
| 2–3 | 데이터 분석가 | L11 정렬과 집계 |
| 4–5 | 데이터 엔지니어 | L03–L06 저장 구조 |
| 6–7 | 성능과 인덱스 | L07–L09 해시·인덱스 · L12–L16 조인·실행·최적화 |
| 8–9 | DBA — 트랜잭션과 운영 | L04 버퍼 풀 · L17–L22 동시성·로깅·복구 |
| 10 | 전체 복습 + 영어 모의 면접 | L23–L24 분산 데이터베이스 |

### 원리 트랙 — 이론을 이 안에서
트랙 5 "원리"는 CMU 15-445의 핵심을 간추린 14개 레슨입니다: 관계 대수, 페이지와 슬롯, 행 저장과 열 저장, 버퍼 풀, 해시 테이블, B+Tree, 외부 정렬, 조인 비용, 실행 모델, 옵티마이저, 직렬 가능성, 2PL과 OCC, WAL과 ARIES, 분산 데이터베이스.

다른 트랙과 달리 SQL을 쓰는 문제보다 **손으로 푸는 문제**가 중심입니다. B+Tree에 키를 넣어 보고, 조인의 I/O 횟수를 계산하고, 스케줄의 선행 그래프를 그립니다. 그런 다음 PostgreSQL에서 같은 것을 관찰합니다. 레슨마다 **개념 카드** 5장이 복습 큐에 들어갑니다.

강의 전체(증명, 구현 과제)를 대신하지는 않습니다. 이 트랙으로 뼈대를 잡고, 더 깊이 가고 싶은 주제는 Study Lab과 강의 영상으로 가세요.

### 실험실 — 알고리즘을 한 단계씩
[실험실](#/lab)에는 원리 레슨의 알고리즘을 직접 돌려 보는 시뮬레이터 7개가 있습니다: B+Tree 삽입과 분할, 버퍼 풀 교체, 외부 정렬, 해싱, 스케줄의 직렬 가능성, ARIES 복구, 조인 비용. 단계마다 그림이 바뀌고, 의사코드의 어느 줄이 실행 중인지 표시됩니다. 증명 대신 **구현이 어떻게 움직이는지**를 눈으로 따라가는 곳입니다.

1. "다음 단계를 먼저 예측하기"를 켜고, 다음에 무슨 일이 일어날지 말한 뒤에 넘깁니다.
2. 값을 바꿔 다시 돌립니다. 언제 노드가 쪼개지는지, 버퍼를 늘리면 패스가 몇 번 줄어드는지 직접 찾습니다.
3. 화면을 가리고 같은 입력을 종이에 따라간 다음, 영어로 설명합니다.

브라우저 안의 PostgreSQL은 접속이 하나뿐이라 락 대기와 데드락을 보여 줄 수 없습니다. Mac 앱의 [두 세션 콘솔](#/twin)은 Docker에서 진짜 PostgreSQL을 띄우고 세션 A와 B를 나란히 붙입니다. 한쪽이 락을 기다리며 멈추는 것, 데드락으로 한쪽이 취소되는 것을 앱 안에서 봅니다. Docker Desktop이 필요합니다.

### 한국어와 영어를 오가며
오른쪽 위의 **한/EN** 버튼(또는 ⌥L)을 누르면 레슨 본문, 문제, 힌트, 해설, 개념 카드와 화면 글자가 영어로 바뀝니다. SQL과 정답, 진도는 그대로입니다. 한국어로 이해한 뒤 같은 화면을 영어로 다시 읽으면, 설명할 때 쓸 표현을 그대로 가져갈 수 있습니다.

### 이론과 실습을 엮는 법
CMU 15-445는 "데이터베이스가 **안에서 어떻게** 동작하는가"를 가르치고, SQL Dojo는 "그 동작을 **PostgreSQL에서 직접 본다**"를 맡습니다. 강의 하나를 들으면 같은 주에 대응하는 레슨에서 실험하세요. 레슨 제목 아래의 "이론: CMU 15-445 L08" 표시가 짝입니다.

| CMU 강의에서 배운 것 | Dojo에서 눈으로 확인 |
|---|---|
| 페이지와 튜플 (L03–L06) | DBA 트랙: pageinspect로 페이지 속 튜플 버전 보기 |
| B+Tree (L08–L09) | 성능 트랙: 인덱스를 만들고 실행 계획이 바뀌는 것 보기 |
| 조인 알고리즘 (L12) | 성능 트랙: 설정을 바꿔 Nested Loop / Hash / Merge 비교 |
| 옵티마이저와 통계 (L15–L16) | 성능 트랙: 추정 행 수와 실제 행 수 비교 |
| MVCC (L20) | DBA 트랙: xmin / xmax와 VACUUM |
| WAL과 복구 (L21–L22) | DBA 트랙: LSN이 움직이는 것 보기 |

### 영어로 설명하는 힘 기르기
목표는 유창한 회화가 아니라 **이 주제를 정확하게 설명하는 것**입니다. 필요한 것은 용어 약 300개와 문장 틀 20개 정도이고, 범위가 좁아서 훈련으로 충분히 도달할 수 있습니다.

1. 한국어로 30초 동안 요점을 정리한다.
2. 문장 틀에 끼워 영어로 60초 말한다. **틀려도 끝까지 말한다.**
3. 모범 답을 듣는다.
4. 문장 하나씩 듣고 바로 따라 말한다(shadowing). 3번.
5. 다음 날 아무것도 보지 않고 다시 말한다(복습 큐에 자동으로 나옵니다).

- **짧은 문장.** 한 문장에 생각 하나. because / so / but / for example 만으로 충분합니다.
- **녹음해서 들어 보세요.** 말이 막힌 곳이 곧 개념이 흐릿한 곳입니다.
- **오류 메시지를 소리 내어 읽으세요.** PostgreSQL의 오류 메시지는 공짜 영어 교재입니다.

### 전부 마스터하면 어느 수준인가
"마스터"의 기준: 모든 문제를 **힌트 없이** 풀고, 복습 간격이 35일을 넘기고, 모든 레슨의 주제를 영어로 60초씩 막힘 없이 설명한다.

| 영역 | 도달하는 수준 | 그래도 남는 것 |
|---|---|---|
| SQL 작성 | 분석가 · 엔지니어 채용의 SQL 면접에서 쉬움~중간 난도를 안정적으로 통과. 윈도우 함수, 코호트, 퍼널, 중복 제거를 문서 없이 쓴다 | 처음 보는 스키마에서의 속도. 문제를 더 많이 풀어야 붙는다 |
| 데이터 분석가 | SQL만 보면 주니어를 넘어 2~3년 차가 쓰는 패턴까지 | 통계, 시각화, 비즈니스 질문을 정의하는 힘 |
| 데이터 엔지니어 | 모델링(정규화 · 스타 스키마 · SCD2), 멱등 적재, 데이터 품질 테스트를 SQL로 설계 | Python, 오케스트레이션, 클라우드 웨어하우스 실무 |
| DBA | 주니어 PostgreSQL DBA 면접의 개념 질문(MVCC · 락 · WAL · 인덱스 · 실행 계획)에 답하고, 느린 쿼리를 진단 | 실제 운영 경험. 장애를 겪어 본 시간은 도구로 대신할 수 없다 |
| 데이터베이스 원리 | 학부 데이터베이스 과목의 핵심 개념을 그림과 숫자로 설명 (B+Tree 분할, 조인 비용, 직렬 가능성, ARIES) | 직접 구현해 본 경험, 논문 수준의 깊이 |
| 영어 | 이 범위의 주제를 정확한 용어로 설명 | 즉석 질의응답. 사람과 말해 봐야 는다 |

한 줄로: **SQL과 데이터베이스 개념만큼은 실무자와 같은 말로 대화할 수 있는 수준**입니다. "시니어"는 아닙니다. 시니어는 여기에 몇 년의 실제 사고와 의사결정이 더해진 것입니다.

### 이 도구가 다루지 않는 것
SQL과 데이터베이스 개념은 세 직무 모두의 **기반**이지만 전부는 아닙니다.

| 목표 | 추가로 필요한 것 |
|---|---|
| 데이터 분석가 | 통계 기초, 시각화·BI 도구, Python(pandas), 그리고 실제 비즈니스 질문을 다뤄 본 경험 |
| 데이터 엔지니어 | Python, dbt, 워크플로 도구(Airflow 등), 클라우드 웨어하우스(Snowflake · BigQuery — 문법과 비용 구조가 다릅니다), 스트리밍 |
| DBA | **실제 서버 운영**: 백업 복원 리허설, 복제 구성, 버전 업그레이드, 장애 대응. 이 도구의 터미널 실습은 첫걸음입니다 |

### 다음에 볼 자료
- [PostgreSQL 공식 문서](https://www.postgresql.org/docs/current/) — 가장 정확한 1차 자료. Tutorial, "Performance Tips", "Concurrency Control" 장부터.
- [Use The Index, Luke](https://use-the-index-luke.com/) — 인덱스와 성능을 개발자 눈높이로 설명합니다.
- [PostgreSQL Internals (Egor Rogov)](https://postgrespro.com/community/books/internals) — MVCC · 버퍼 · WAL · 락 · 인덱스의 내부. 무료 PDF.
- [pgexercises.com](https://pgexercises.com/) — 추가 SQL 연습 문제.
- [explain.dalibo.com](https://explain.dalibo.com/) — 실행 계획을 그림으로 보여 줍니다.
- 책: "Designing Data-Intensive Applications" (Kleppmann) — 데이터 시스템의 큰 그림. "The Data Warehouse Toolkit" (Kimball) — 차원 모델링의 원전.
`;

// 설명할 때 쓰는 문장 틀: [영어, 한국어]
export const PHRASEBOOK = [
  { title: '정의하기', en: 'Defining', items: [
    ['X is a … that …', 'X는 …하는 …입니다'],
    ['In simple terms, …', '쉽게 말하면 …'],
    ['It means that …', '그것은 …라는 뜻입니다'],
  ] },
  { title: '비교하기', en: 'Comparing', items: [
    ['The main difference between A and B is that …', 'A와 B의 가장 큰 차이는 …'],
    ['A … , while B …', 'A는 …인 반면 B는 …'],
    ['Both … , but …', '둘 다 …이지만 …'],
    ['Compared to A, B is …', 'A에 비해 B는 …'],
  ] },
  { title: '원인과 결과', en: 'Cause and effect', items: [
    ['This happens because …', '이것은 … 때문에 일어납니다'],
    ['As a result, …', '그 결과 …'],
    ['That is why …', '그래서 …인 것입니다'],
    ['If … , then …', '만약 …이면 …'],
  ] },
  { title: '과정 설명하기', en: 'Describing a process', items: [
    ['First, … Then, … After that, … Finally, …', '먼저 … 그다음 … 그 후 … 마지막으로 …'],
    ['Under the hood, …', '내부적으로는 …'],
    ['Step by step, …', '단계별로 보면 …'],
  ] },
  { title: '장단점 말하기', en: 'Trade-offs', items: [
    ['The trade-off is that …', '대가는 …라는 점입니다'],
    ['It makes reads faster but writes slower.', '읽기는 빨라지지만 쓰기는 느려집니다'],
    ['It depends on …', '…에 따라 다릅니다'],
    ['In most cases, I would choose … because …', '대부분의 경우 …를 고르겠습니다. 왜냐하면 …'],
  ] },
  { title: '예시 들기', en: 'Giving examples', items: [
    ['For example, …', '예를 들어 …'],
    ["Let's say we have a table of …", '…테이블이 있다고 해 봅시다'],
    ['A typical case is …', '전형적인 경우는 …'],
  ] },
  { title: '문제 진단하기', en: 'Troubleshooting', items: [
    ['First, I would check …', '먼저 …를 확인하겠습니다'],
    ['The plan shows that …', '실행 계획을 보면 …'],
    ['My first guess is … To confirm, I would …', '첫 추측은 …입니다. 확인하려면 …하겠습니다'],
    ['The root cause was …', '근본 원인은 …였습니다'],
  ] },
  { title: '시간 벌기 · 되묻기', en: 'Buying time and clarifying', items: [
    ['Let me think about that for a second.', '잠깐 생각해 보겠습니다'],
    ['Just to clarify, do you mean …?', '확인차 여쭙는데, …라는 뜻인가요?'],
    ['Could you repeat the question, please?', '질문을 다시 말씀해 주시겠어요?'],
    ['I am not sure, but my understanding is that …', '확실하지는 않지만 제가 이해하기로는 …'],
  ] },
  { title: '마무리하기', en: 'Wrapping up', items: [
    ['So, in short, …', '요컨대 …'],
    ['To sum up, …', '정리하면 …'],
  ] },
];

// 발음이 헷갈리는 용어: 눌러서 들어 보세요
export const PRONOUNCE = [
  'query', 'schema', 'tuple', 'cache', 'null', 'cardinality', 'selectivity', 'idempotent', 'atomicity', 'consistency',
  'isolation', 'durability', 'serializable', 'repeatable read', 'deadlock', 'vacuum', 'write-ahead log', 'checkpoint',
  'replication', 'asynchronous', 'aggregate', 'denormalize', 'materialized view', 'partition', 'predicate', 'heuristic',
  'skew', 'throughput', 'latency', 'PostgreSQL',
];
