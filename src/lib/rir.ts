import type { Grip, SetEntry, Workout } from '../types';
import { ASSISTED, e1rm } from './stats';

/**
 * 추정 RIR (Reps In Reserve: 몇 개 더 할 수 있었나).
 * 1) 기준: 그 기구·그립으로 한 최근 8주 기록의 최고 추정 1RM (12회 이하 세트만, 이번 운동 제외)
 * 2) 이 무게의 예상 최대 횟수 = 30 × (기준 1RM ÷ 무게 − 1)  (화면의 1RM과 같은 Epley 식)
 * 3) RIR = 예상 최대 횟수 − 실제 횟수 + 보정
 * 4) 보정: 사용자가 입력한 체감 RPE(→ RIR = 10 − RPE)와 그때의 추정이 평균적으로 얼마나 달랐는지 (기구별, 최근 8개)
 * 5) 세트 간 피로: 같은 운동의 앞 세트를 한계에 가깝게 했을수록 다음 세트의 예상 최대 횟수를 줄임.
 *    앞 세트의 여유가 적을수록, 휴식이 짧을수록 많이 줄이고, 뒤 세트로 갈수록 줄어드는 폭은 작아짐 (capacityBefore).
 *    예) 첫 세트 10회(여유 1, 최대 11회) → 다음 세트 예상 최대 약 8회라 7회면 RIR 약 1
 */
const DAY = 86400000;
export const RIR_WINDOW_DAYS = 56;
export const RIR_MIN_SESSIONS = 3;
const MAX_REF_REPS = 12;
const MAX_REPS = 15;
const MAX_CORRECTIONS = 8;

/** 체감으로 입력한 RIR (RPE 우선, 예전 직접 RIR도 읽음) */
export const feltRir = (s: SetEntry): number | null => (s.rpe != null ? Math.max(0, 10 - s.rpe) : s.rir != null ? s.rir : null);

const sameGrip = (a?: Grip | null, b?: Grip | null) => (a ?? null) === (b ?? null);

export interface RirBase {
  e1rm: number;
  from: { weight: number; reps: number; date: number };
  sessions: number;
  /** 직접 고친 기록으로 맞춘 보정값 (+면 추정보다 여유가 더 있었음) */
  offset: number;
  corrections: number;
}

/** at 시각 기준 최근 8주 기록의 기준 1RM (보정 없음) */
function reference(workouts: Workout[], variantId: string, grip: Grip | undefined, at: number) {
  const from = at - RIR_WINDOW_DAYS * DAY;
  let best: { e: number; weight: number; reps: number; date: number } | null = null;
  let sessions = 0;
  for (const w of workouts) {
    if (w.startedAt >= at || w.startedAt < from) continue;
    let used = false;
    for (const x of w.exercises) {
      if (x.variantId !== variantId || !sameGrip(x.grip, grip)) continue;
      for (const s of x.sets) {
        if (!s.done || s.kind === 'warmup') continue;
        used = true;
        if (s.kind === 'drop') continue; // 지친 상태라 기준(최고 1RM)으로 쓰지 않음
        if ((s.reps ?? 0) > MAX_REF_REPS) continue;
        const e = e1rm(s.weight, s.reps);
        if (e != null && (!best || e > best.e)) best = { e, weight: s.weight!, reps: s.reps!, date: w.startedAt };
      }
    }
    if (used) sessions++;
  }
  return { best, sessions };
}

/** 쌩쌩할 때 이 무게로 할 수 있는 최대 횟수 */
const freshMax = (e: number, weight: number) => 30 * (e / weight - 1);

/** 보정 없는 예상 RIR (소수). cap = 앞 세트 피로 뒤 남은 힘 (1 = 첫 세트) */
function rawRir(e: number, weight: number, reps: number, cap = 1): number {
  return freshMax(e, weight) * cap - reps;
}

/** 앞 세트를 한계까지(여유 0) 했을 때 다음 세트에서 줄어드는 비율. 휴식이 짧을수록 큼 */
function fatigueK(restSec: number | undefined): number {
  const r = Math.max(90, Math.min(180, restSec ?? 120));
  return 0.4 - ((r - 90) / 90) * 0.08;
}
const DROP_FATIGUE = 0.1;
/** 뒤 세트로 갈수록 줄어드는 폭이 작아짐 (실제로 10 → 7 → 6 → 5처럼) */
const LATER_SETS = 0.7;

/**
 * target 세트 직전까지 같은 운동의 앞 세트들로 남은 힘 (1 = 첫 세트처럼).
 * 앞 세트마다 줄어드는 비율 = K ÷ (1 + 0.35 × 그 세트 여유²) × 0.7^(몇 번째 세트)
 * → 여유 0이면 약 37%, 1이면 약 28%, 3이면 약 9% (휴식 2분 기준, 첫 세트 뒤)
 */
function capacityBefore(e: number, sets: SetEntry[], target: SetEntry, offset: number, restSec?: number): number {
  const K = fatigueK(restSec);
  let cap = 1;
  let n = 0;
  for (const p of sets) {
    if (p.id === target.id) break;
    if (!p.done || p.kind === 'warmup') continue;
    if (p.kind === 'drop') {
      cap *= 1 - DROP_FATIGUE;
      continue;
    }
    if (!p.weight || !p.reps) continue;
    const felt = feltRir(p);
    const left = felt != null ? felt : Math.max(0, freshMax(e, p.weight) * cap + offset - p.reps);
    cap *= 1 - (K / (1 + 0.35 * left * left)) * LATER_SETS ** n;
    n++;
  }
  return cap;
}

/** 이 기구로 RIR을 추정할 수 있으면 기준을 돌려줌 */
export function rirBase(
  workouts: Workout[],
  exerciseId: string,
  variantId: string | null,
  grip: Grip | undefined,
  at: number,
): RirBase | null {
  if (!variantId || ASSISTED.has(exerciseId)) return null;
  const { best, sessions } = reference(workouts, variantId, grip, at);
  if (!best || sessions < RIR_MIN_SESSIONS) return null;

  // 직접 고친 RIR → 그때의 추정과 비교해 평균 차이
  const diffs: number[] = [];
  const sorted = workouts.filter((w) => w.startedAt < at).sort((a, b) => b.startedAt - a.startedAt);
  outer: for (const w of sorted) {
    for (const x of w.exercises) {
      if (x.variantId !== variantId || !sameGrip(x.grip, grip)) continue;
      for (const s of x.sets) {
        const felt = feltRir(s);
        if (felt == null || !s.done || !s.weight || !s.reps) continue;
        const ref = reference(workouts, variantId, grip, w.startedAt).best;
        if (!ref) continue;
        diffs.push(felt - rawRir(ref.e, s.weight, s.reps, capacityBefore(ref.e, x.sets, s, 0, x.restSec)));
        if (diffs.length >= MAX_CORRECTIONS) break outer;
      }
    }
  }
  const avg = diffs.length ? diffs.reduce((a, b) => a + b, 0) / diffs.length : 0;
  const offset = Math.max(-4, Math.min(4, Math.round(avg * 2) / 2));
  return { e1rm: best.e, from: { weight: best.weight, reps: best.reps, date: best.date }, sessions, offset, corrections: diffs.length };
}

export type RirBand = 'pr' | 'limit' | 'hard' | 'moderate' | 'easy';
export const RIR_BAND_LABEL: Record<RirBand, string> = {
  pr: '기록 갱신급',
  limit: '한계',
  hard: '힘들게',
  moderate: '보통',
  easy: '여유',
};

export interface RirResult {
  /** 표시할 RIR (0 이상, 체감 입력이면 0.5 단위). 무게가 너무 가벼우면 null */
  rir: number | null;
  /** 입력한 체감 RPE */
  rpe?: number;
  band: RirBand;
  /** 직접 고친 값인지 */
  manual: boolean;
  /** 보정 전 추정 (근거 화면용) */
  raw: number | null;
  /** 앞 세트 피로를 반영한 이 무게의 예상 최대 횟수 (근거 화면용) */
  maxReps?: number;
  /** 앞 세트 피로로 줄어든 비율 (0~1) */
  fatigue?: number;
}

export const bandOf = (rir: number): RirBand => (rir < 0.5 ? 'limit' : rir <= 2 ? 'hard' : rir <= 4 ? 'moderate' : 'easy');

/**
 * 세트 하나의 RIR. 추정할 수 없는 세트면 null.
 * sets·restSec: 같은 운동의 세트 목록과 휴식 시간 (앞 세트 피로 반영용)
 */
export function rirOf(base: RirBase | null, s: SetEntry, sets: SetEntry[] = [], restSec?: number): RirResult | null {
  // 드롭 세트는 앞 세트로 지친 상태라 평소 기록 기준 추정이 맞지 않음
  if (!s.done || s.kind === 'warmup' || s.kind === 'drop') return null;
  const cap = base ? capacityBefore(base.e1rm, sets, s, base.offset, restSec) : 1;
  const extra = base && s.weight ? { maxReps: freshMax(base.e1rm, s.weight) * cap, fatigue: 1 - cap } : {};
  const felt = feltRir(s);
  if (felt != null)
    return { rir: felt, rpe: s.rpe, band: bandOf(felt), manual: true, raw: base && s.weight && s.reps ? rawRir(base.e1rm, s.weight, s.reps, cap) : null, ...extra };
  if (!base || !s.weight || !s.reps || s.reps > MAX_REPS) return null;
  if (s.weight < base.e1rm * 0.5) return { rir: null, band: 'easy', manual: false, raw: null };
  const raw = rawRir(base.e1rm, s.weight, s.reps, cap);
  const adj = raw + base.offset;
  // 기록 갱신급은 쌩쌩할 때 기준으로도 넘었을 때만 (피로 예상보다 잘한 건 '한계')
  if (rawRir(base.e1rm, s.weight, s.reps) + base.offset < -0.5) return { rir: 0, band: 'pr', manual: false, raw, ...extra };
  const rir = Math.max(0, Math.round(adj * 2) / 2);
  return { rir, band: bandOf(rir), manual: false, raw, ...extra };
}
