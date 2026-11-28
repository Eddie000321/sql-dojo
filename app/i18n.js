// 화면 글자의 언어. main.js의 applyLang이 바꾸고, 다른 모듈은 T(한국어, 영어)로 골라 씁니다.
// 워커(engine-worker.js)에는 요청마다 언어 코드를 함께 보내 같은 값을 맞춥니다.
export const lang = { code: 'ko' };

export const T = (ko, en) => (lang.code === 'en' ? en : ko);

/** 두 언어의 메시지를 함께 담은 오류 */
export const tErr = (ko, en) => Object.assign(new Error(ko), { en });

/** 오류를 지금 언어로 읽습니다. 영어 문장이 없는 오류는 원래 메시지를 그대로 씁니다. */
export const errText = (e) => (lang.code === 'en' && e?.en) || e?.message || String(e);
