// 영어 말하기 훈련 도구: 브라우저 내장 음성 합성(듣기·섀도잉)과 마이크 녹음(내 발음 다시 듣기).
// 녹음은 이 기기의 메모리에만 잠깐 있다가 페이지를 떠나면 사라집니다. 어디에도 전송하지 않습니다.

const PREFERRED = ['Samantha', 'Ava', 'Allison', 'Evan', 'Nathan', 'Google US English', 'Microsoft Aria', 'Microsoft Jenny', 'Alex'];

export const speech = {
  supported: typeof window !== 'undefined' && 'speechSynthesis' in window,
  voice: null,

  pickVoice() {
    if (!this.supported) return null;
    const voices = speechSynthesis.getVoices().filter((v) => /^en[-_]/i.test(v.lang));
    if (!voices.length) return null;
    const us = voices.filter((v) => /en[-_]US/i.test(v.lang));
    const pool = us.length ? us : voices;
    for (const name of PREFERRED) {
      const hit = pool.find((v) => v.name.includes(name));
      if (hit) return (this.voice = hit);
    }
    return (this.voice = pool[0]);
  },

  speak(text, rate = 0.9) {
    if (!this.supported) return Promise.resolve(false);
    speechSynthesis.cancel();
    return new Promise((resolve) => {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'en-US';
      u.voice = this.voice || this.pickVoice();
      u.rate = rate;
      u.onend = () => resolve(true);
      u.onerror = () => resolve(false);
      speechSynthesis.speak(u);
    });
  },

  stop() {
    if (this.supported) speechSynthesis.cancel();
  },
};

if (speech.supported) {
  speech.pickVoice();
  speechSynthesis.addEventListener?.('voiceschanged', () => speech.pickVoice());
}

export const canRecord = () => typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined';

export class Recorder {
  constructor() {
    this.rec = null;
    this.stream = null;
    this.chunks = [];
  }

  async start() {
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    this.chunks = [];
    this.rec = new MediaRecorder(this.stream);
    this.rec.ondataavailable = (e) => e.data.size && this.chunks.push(e.data);
    this.rec.start();
  }

  stop() {
    return new Promise((resolve) => {
      if (!this.rec || this.rec.state === 'inactive') return resolve(null);
      this.rec.onstop = () => {
        this.stream.getTracks().forEach((t) => t.stop());
        resolve(URL.createObjectURL(new Blob(this.chunks, { type: this.rec.mimeType || 'audio/webm' })));
      };
      this.rec.stop();
    });
  }

  get active() {
    return !!this.rec && this.rec.state === 'recording';
  }
}

/** 문단을 문장 단위로 나눕니다(섀도잉용). */
export const sentences = (text) => String(text).split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
