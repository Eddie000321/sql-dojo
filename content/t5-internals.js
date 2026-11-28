// 트랙 5 — 원리: 데이터베이스는 안에서 어떻게 동작하나 (CMU 15-445의 흐름을 따릅니다).
// 레슨은 세 조각 파일에 나뉘어 있습니다: internals-1.js(저장·접근) · internals-2.js(인덱스·질의 처리) · internals-3.js(트랜잭션·분산)
//
// 원리 레슨 = 다른 트랙과 같은 형식 + 아래 네 가지
//   problems 안의 개념 문제
//     { id, kind: 'choice', prompt, choices: ['…', '…', '…', '…'], answer: 1 /* 정답 보기의 위치, 0부터 */, explain, hints? }
//     { id, kind: 'number', prompt, answer: 12, unit: '페이지' /* 선택 */, tolerance: 0 /* 선택: 허용 오차 */, explain, hints? }
//     (kind가 없으면 기존과 같은 SQL 문제 — PostgreSQL에서 직접 관찰하는 문제에 씁니다)
//   paper.answer   종이 과제의 정답과 풀이 (다 쓴 뒤에 펼쳐 봅니다)
//   cards          [{ q: '질문', a: '답' }, …]  4~6장. 읽기 단계를 마치면 복습 큐에 들어갑니다
//   그림           본문 · 종이 · 해설 어디서나  ~~~fig  {JSON}  ~~~   (명세는 app/figures.js 맨 위)
import part1 from './internals-1.js';
import part2 from './internals-2.js';
import part3 from './internals-3.js';


export default {
  id: 't5',
  theory: true,
  title: '원리 — 데이터베이스 내부',
  en: 'Database internals',
  blurb: '페이지, 버퍼 풀, B+Tree, 조인과 정렬의 비용, 옵티마이저, 동시성 제어, 로그와 복구, 분산. SQL 한 줄이 안에서 어떻게 실행되는지 손으로 따라가 봅니다.',
  goal: '졸업 기준: B+Tree에 키를 넣는 과정을 종이에 그리고, 조인 알고리즘의 I/O 비용을 계산하고, 스케줄의 직렬 가능성을 판정하고, 장애 뒤 ARIES가 하는 일을 영어로 설명할 수 있다.',
  lessons: [...part1, ...part2, ...part3],
};
