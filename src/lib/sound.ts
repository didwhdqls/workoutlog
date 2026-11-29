// 휴식 종료 알림음.
// - 브라우저 정책상 사용자가 한 번 탭한 뒤에야 소리를 낼 수 있어서, 앱 어디든 탭할 때마다 unlockAudio()로 깨워 둡니다.
// - 휴식을 시작하면 끝나는 시각에 맞춰 소리를 미리 예약합니다(scheduleChime). 다른 앱을 잠깐 보느라
//   화면 코드가 멈춰 있어도 오디오가 살아 있으면 제때 울립니다.
// - 아이폰(사파리 16.4+)은 '짧은 알림음' 오디오 세션을 써서 이어폰으로 듣던 음악 위에 살짝 겹쳐 나오게 합니다.
import { Capacitor } from '@capacitor/core';

let ctx: AudioContext | null = null;

type AudioSessionNav = Navigator & { audioSession?: { type: string } };

function setTransientSession() {
  try {
    const s = (navigator as AudioSessionNav).audioSession;
    if (s && s.type !== 'transient') s.type = 'transient';
  } catch {
    /* 지원 안 함 */
  }
}

export function unlockAudio() {
  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!ctx && AC) {
      setTransientSession();
      ctx = new AC();
      // iOS: 첫 탭에서 아주 짧은 무음을 한 번 재생해야 이후 예약한 소리가 납니다
      const b = ctx.createBuffer(1, 1, 22050);
      const src = ctx.createBufferSource();
      src.buffer = b;
      src.connect(ctx.destination);
      src.start(0);
    }
    if (ctx && ctx.state !== 'running') void ctx.resume();
    unlockSpeech();
  } catch {
    /* 소리 없이 진행 */
  }
}

export type SoundStyle = 'chime' | 'beep' | 'bell' | 'alarm' | 'rise';
export type SoundVolume = 1 | 2 | 3;
export type TickStyle = 'tick' | 'beep' | 'wood' | 'voice-en' | 'voice-ko';
export const TICK_LABEL: Record<TickStyle, string> = {
  tick: '틱 (짧고 높게)',
  beep: '삑 (전자음)',
  wood: '톡 (낮고 둥글게)',
  'voice-en': '음성 · 영어 (three, two, one)',
  'voice-ko': '음성 · 한국어 (셋, 둘, 하나)',
};
const isVoice = (t?: TickStyle): t is 'voice-en' | 'voice-ko' => t === 'voice-en' || t === 'voice-ko';

// ─── 음성 카운트다운 ─────────────────────────────────────────
// 웹: 브라우저 음성 합성(speechSynthesis). 안드로이드 앱: 폰의 TTS 엔진.
const NUM_EN = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const NUM_KO = ['', '하나', '둘', '셋', '넷', '다섯', '여섯', '일곱', '여덟', '아홉', '열'];
/** 말소리가 나오기까지 걸리는 시간만큼 조금 일찍 말하기 시작 */
const SPEAK_LEAD_MS = 120;

let speechUnlocked = false;
function unlockSpeech() {
  if (speechUnlocked || Capacitor.isNativePlatform()) return;
  try {
    // 아이폰: 첫 탭 안에서 한 번 말해 둬야 나중에 말할 수 있음
    const u = new SpeechSynthesisUtterance(' ');
    u.volume = 0;
    window.speechSynthesis.speak(u);
    speechUnlocked = true;
  } catch {
    /* 지원 안 함 */
  }
}

function speak(text: string, lang: 'en-US' | 'ko-KR') {
  if (Capacitor.isNativePlatform()) {
    void import('@capacitor-community/text-to-speech')
      .then(({ TextToSpeech }) => TextToSpeech.speak({ text, lang, rate: 1.15, volume: 1, queueStrategy: 0 }))
      .catch(() => {});
    return;
  }
  try {
    const s = window.speechSynthesis;
    if (!s) return;
    s.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang;
    u.rate = 1.15;
    u.volume = 1;
    const v = s.getVoices().find((x) => x.lang.replace('_', '-').startsWith(lang.slice(0, 2)));
    if (v) u.voice = v;
    s.speak(u);
  } catch {
    /* 지원 안 함 */
  }
}

const sayNumber = (k: number, t: 'voice-en' | 'voice-ko') =>
  speak((t === 'voice-en' ? NUM_EN : NUM_KO)[k] ?? String(k), t === 'voice-en' ? 'en-US' : 'ko-KR');

let voiceTimers: number[] = [];
function clearVoice() {
  for (const t of voiceTimers) clearTimeout(t);
  voiceTimers = [];
}
/** endAtMs(ms) 기준 N…1초 전에 숫자를 말하도록 예약 */
function scheduleVoice(endAtMs: number, o: SoundOptions) {
  clearVoice();
  const n = countdownSec(o);
  if (!n || !isVoice(o.tick)) return;
  const t = o.tick;
  for (let k = n; k >= 1; k--) {
    const wait = endAtMs - k * 1000 - SPEAK_LEAD_MS - Date.now();
    if (wait < 0) continue;
    voiceTimers.push(window.setTimeout(() => sayNumber(k, t), wait));
  }
}
export const COUNTDOWN_CHOICES = [0, 3, 5, 10] as const;
/** 카운트다운 초 (예전 true/false 설정도 읽음) */
export const countdownSec = (o: Pick<SoundOptions, 'countdown'>): number =>
  o.countdown === true ? 3 : typeof o.countdown === 'number' ? o.countdown : 0;
export interface SoundOptions {
  style: SoundStyle;
  volume: SoundVolume;
  /** 몇 번 반복할지 */
  repeat: 1 | 2 | 3;
  /** 끝나기 몇 초 전부터 1초마다 짧게 '틱' (0 = 끔). 예전 설정의 true는 3초 */
  countdown: number | boolean;
  /** 카운트다운 틱 소리 */
  tick?: TickStyle;
}

export const SOUND_STYLE_LABEL: Record<SoundStyle, string> = {
  chime: '띵동 (두 음)',
  beep: '삐삐삐 (전자음)',
  bell: '종소리',
  alarm: '알람 (경고음)',
  rise: '올라가는 세 음',
};
export const SOUND_VOLUME_LABEL: Record<SoundVolume, string> = { 1: '보통', 2: '크게', 3: '아주 크게' };

export const DEFAULT_SOUND: SoundOptions = { style: 'chime', volume: 2, repeat: 1, countdown: 0, tick: 'tick' };
let opts: SoundOptions = DEFAULT_SOUND;
export function setSoundOptions(o: Partial<SoundOptions>) {
  opts = { ...DEFAULT_SOUND, ...o };
}

interface Note {
  dt: number;
  freq: number;
  dur: number;
  type: OscillatorType;
  /** 음 크기 비율 (0~1) */
  level?: number;
}

/** 소리 종류별 음표. 끝(초)도 함께 */
function pattern(style: SoundStyle): { notes: Note[]; len: number } {
  switch (style) {
    case 'beep': {
      const notes = [0, 0.18, 0.36].map((dt) => ({ dt, freq: 2093, dur: 0.11, type: 'square' as const, level: 0.55 }));
      return { notes, len: 0.5 };
    }
    case 'bell': {
      // 기본음 + 배음으로 '댕' 하는 소리, 길게 울림
      const notes: Note[] = [
        { dt: 0, freq: 880, dur: 1.1, type: 'sine' },
        { dt: 0, freq: 1760, dur: 0.7, type: 'sine', level: 0.5 },
        { dt: 0, freq: 2640, dur: 0.4, type: 'sine', level: 0.3 },
      ];
      return { notes, len: 1.0 };
    }
    case 'alarm': {
      const notes: Note[] = [];
      for (let i = 0; i < 6; i++) notes.push({ dt: i * 0.15, freq: i % 2 ? 1568 : 1976, dur: 0.13, type: 'sawtooth', level: 0.5 });
      return { notes, len: 0.9 };
    }
    case 'rise': {
      const notes = [1047, 1319, 1568].map((freq, i) => ({ dt: i * 0.14, freq, dur: 0.22, type: 'triangle' as const }));
      return { notes, len: 0.5 };
    }
    default:
      return {
        notes: [
          { dt: 0, freq: 988, dur: 0.22, type: 'triangle' },
          { dt: 0.13, freq: 1319, dur: 0.3, type: 'triangle' },
        ],
        len: 0.45,
      };
  }
}

const PEAK: Record<SoundVolume, number> = { 1: 0.35, 2: 0.75, 3: 1 };

/** 소리를 크게 키워도 찢어지지 않도록 압축기를 거쳐 내보냄 */
let out: AudioNode | null = null;
function output(): AudioNode {
  if (out && out.context === ctx) return out;
  const comp = ctx!.createDynamicsCompressor();
  comp.threshold.value = -18;
  comp.knee.value = 6;
  comp.ratio.value = 8;
  comp.attack.value = 0.002;
  comp.release.value = 0.15;
  const makeup = ctx!.createGain();
  makeup.gain.value = 1.8;
  comp.connect(makeup).connect(ctx!.destination);
  out = comp;
  return out;
}

function tone(n: Note, t0: number, peak: number): OscillatorNode {
  const osc = ctx!.createOscillator();
  const gain = ctx!.createGain();
  osc.type = n.type;
  osc.frequency.value = n.freq;
  const t = t0 + n.dt;
  const p = Math.max(0.001, peak * (n.level ?? 1));
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(p, t + 0.01);
  if (n.type === 'square' || n.type === 'sawtooth') gain.gain.setValueAtTime(p, t + n.dur * 0.7);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + n.dur);
  osc.connect(gain).connect(output());
  osc.start(t);
  osc.stop(t + n.dur + 0.02);
  return osc;
}

/** 알림음 (반복 포함). at = AudioContext 시각. 만든 노드를 돌려줘서 취소할 수 있게 함 */
function chimeAt(at: number, o: SoundOptions = opts): OscillatorNode[] {
  if (!ctx) return [];
  const { notes, len } = pattern(o.style);
  const peak = PEAK[o.volume] ?? PEAK[2];
  const nodes: OscillatorNode[] = [];
  for (let r = 0; r < o.repeat; r++) {
    const t0 = at + r * (len + 0.3);
    for (const n of notes) nodes.push(tone(n, t0, peak));
  }
  return nodes;
}

const TICK_NOTE: Record<'tick' | 'beep' | 'wood', Note> = {
  tick: { dt: 0, freq: 1500, dur: 0.05, type: 'sine' },
  beep: { dt: 0, freq: 1760, dur: 0.09, type: 'square', level: 0.5 },
  wood: { dt: 0, freq: 620, dur: 0.08, type: 'triangle' },
};

/** 끝나기 N…1초 전 짧은 틱. 마지막 3초는 조금 더 높고 크게 */
function ticksBefore(endAt: number, o: SoundOptions): OscillatorNode[] {
  const n = countdownSec(o);
  if (!ctx || !n || isVoice(o.tick)) return [];
  const base = TICK_NOTE[o.tick as keyof typeof TICK_NOTE] ?? TICK_NOTE.tick;
  const peak = PEAK[o.volume] ?? PEAK[2];
  const out: OscillatorNode[] = [];
  for (let k = n; k >= 1; k--) {
    const at = endAt - k;
    if (at <= ctx.currentTime + 0.05) continue;
    const last = k <= 3;
    out.push(tone({ ...base, freq: base.freq * (last ? 1.25 : 1) }, at, peak * (last ? 0.7 : 0.45)));
  }
  return out;
}

let scheduled: { endAt: number; startAt: number; nodes: OscillatorNode[] } | null = null;
/** 오디오가 깨어나길 기다리는 예약 (그 사이 취소되면 null) */
let wanted: number | null = null;

export function cancelChime() {
  wanted = null;
  clearVoice();
  if (!scheduled) return;
  for (const n of scheduled.nodes) {
    try {
      n.stop();
    } catch {
      /* 이미 끝남 */
    }
  }
  scheduled = null;
}

/** 휴식이 끝나는 시각(endAt, ms)에 알림음을 미리 예약. 휴식 시간을 바꾸면 다시 부르면 됨 */
export function scheduleChime(endAt: number) {
  cancelChime();
  scheduleVoice(endAt, opts);
  if (!ctx) return;
  wanted = endAt;
  // 방금 탭해서 깨우는 중이면 깨어난 뒤 예약
  if (ctx.state !== 'running') {
    void ctx.resume().then(() => {
      if (wanted === endAt && ctx?.state === 'running') scheduleChime(endAt); // 음성 예약도 다시 함
    }, () => {});
    return;
  }
  const delay = (endAt - Date.now()) / 1000;
  if (delay < 0.3) return;
  setTransientSession();
  const startAt = ctx.currentTime + delay;
  scheduled = { endAt, startAt, nodes: [...ticksBefore(startAt, opts), ...chimeAt(startAt)] };
}

/**
 * 휴식 종료 시 알림음. 예약해 둔 소리가 이미(또는 지금) 울렸다면 다시 울리지 않음.
 * 오디오가 멈춰 있어서 예약이 울리지 못했다면 깨워서 지금 울림.
 */
export function beep(endAt?: number) {
  if (!ctx) return;
  if (scheduled && scheduled.endAt === endAt) {
    const played = ctx.state === 'running' && ctx.currentTime >= scheduled.startAt - 0.05;
    if (played) {
      scheduled = null;
      return;
    }
    cancelChime();
  }
  setTransientSession();
  const play = () => chimeAt(ctx!.currentTime + 0.02);
  if (ctx.state === 'running') play();
  else void ctx.resume().then(play, () => {});
}

/** 설정에서 미리 듣기 (o를 주면 그 설정으로) */
export function previewChime(o?: Partial<SoundOptions>) {
  unlockAudio();
  if (!ctx) return;
  const use = { ...opts, ...(o ?? {}) };
  const play = () => {
    const t = ctx!.currentTime + 0.05;
    const n = Math.min(3, countdownSec(use)); // 미리 듣기는 마지막 3초만
    if (n && isVoice(use.tick)) {
      scheduleVoice(Date.now() + 300 + n * 1000, { ...use, countdown: n });
      chimeAt(t + 0.25 + n, use);
    } else if (n) {
      ticksBefore(t + n, { ...use, countdown: n });
      chimeAt(t + n, use);
    } else chimeAt(t, use);
  };
  if (ctx.state === 'running') play();
  else void ctx.resume().then(play, () => {});
}

export function buzz() {
  try {
    navigator.vibrate?.([200, 100, 200]);
  } catch {
    /* 지원 안 함 */
  }
}
