import type { Exercise, Grip, SetEntry, SetKind, TrackType, Variant, WeightUnit, Workout, WorkoutExercise } from '../types';

const sameGrip = (a?: Grip | null, b?: Grip | null) => (a ?? null) === (b ?? null);

// workouts 배열은 항상 최신순(startedAt 내림차순)으로 유지된다고 가정합니다.

const LB = 0.45359237;

/** 무게를 다른 단위로 (kg ↔ lb, 소수 1자리). 칸이 섞이면 그대로 */
export function convertWeight(w: number | null, from: WeightUnit, to: WeightUnit): number | null {
  if (w == null || from === to || from === 'level' || to === 'level') return w;
  const f = from === 'kg' ? 1 / LB : LB;
  return Math.round(w * f * 10) / 10;
}

export function toKg(w: number, unit: WeightUnit): number | null {
  if (unit === 'kg') return w;
  if (unit === 'lb') return w * LB;
  return null; // '칸' 단위는 kg 로 환산할 수 없음
}

/** Epley 추정 1RM. 15회 초과는 신뢰도가 낮아 제외 */
export function e1rm(weight: number | null, reps: number | null): number | null {
  if (!weight || !reps || reps <= 0 || reps > 15) return null;
  if (reps === 1) return weight;
  return weight * (1 + reps / 30);
}

/** 추정 1RM → 추정 5RM (같은 Epley 식을 거꾸로: 1RM ÷ (1 + 5/30)) */
export const e5rmFrom = (oneRm: number) => oneRm / (1 + 5 / 30);

export const isWorkSet = (s: SetEntry) => s.done && s.kind !== 'warmup';

/**
 * 세트마다 세트 수로 칠 값. 본 세트와 그 뒤에 이어 붙인 드롭 세트들은 묶어서 1세트로 셉니다
 * (본 세트가 1, 드롭은 0). 앞에 셀 세트가 없는 드롭(본 세트를 안 했거나 맨 앞)은 그 드롭이 1. 워밍업은 0.
 * doneOnly면 완료한 세트만 셉니다 (루틴 계획은 false). 볼륨(kg)에는 드롭 세트도 그대로 들어갑니다.
 */
export function setCounts(sets: { kind?: SetKind; done?: boolean }[], doneOnly = true): number[] {
  let open = false; // 지금 이어지는 묶음을 이미 1세트로 셌는지
  return sets.map((s) => {
    const on = !doneOnly || !!s.done;
    if (s.kind === 'drop') {
      if (!on || open) return 0;
      open = true;
      return 1;
    }
    open = on && s.kind !== 'warmup';
    return open ? 1 : 0;
  });
}
/** 세트 수 합 (드롭 묶음 = 1세트) */
export const countSets = (sets: { kind?: SetKind; done?: boolean }[], doneOnly = true) =>
  setCounts(sets, doneOnly).reduce((a, b) => a + b, 0);

/** 드롭 세트 추천 무게: 바로 앞 세트의 약 80%, 기구 단위에 맞춰 반올림 (kg 2.5 · lb 5 · 칸 1) */
export const DROP_RATIO = 0.8;
export function dropWeight(prev: number | null | undefined, unit: WeightUnit | undefined): number | null {
  if (prev == null || prev <= 0) return null;
  const step = unit === 'lb' ? 5 : unit === 'level' ? 1 : 2.5;
  const w = Math.round((prev * DROP_RATIO) / step) * step;
  return w > 0 && w < prev ? w : Math.max(0, prev - step) || null;
}

// ─── 볼륨 ────────────────────────────────────────────────────
/** 무게를 기구가 받쳐 주는(어시스트) 운동: 실제 부하 = 체중 − 보조 무게 */
export const ASSISTED = new Set(['assisted-pull-up', 'assisted-dip']);
/**
 * 기록·통계에서 쓸 기준. 어시스트 운동은 무게(보조)로 실력을 비교하기 어려워
 * 최고 무게·추정 1RM 없이 횟수로만 봄 (볼륨 계산은 그대로).
 */
export const statTrack = (exerciseId: string, track: TrackType): TrackType => (ASSISTED.has(exerciseId) ? 'reps' : track);

/**
 * 한 운동 항목의 세트 볼륨 계산 방법
 *  - external: 무게 × 횟수 (일반)
 *  - bodyweight: (체중 + 추가 무게) × 횟수 — 풀업·딥스처럼 기구가 '맨몸'인 운동 (복근 운동은 몸 전체를 들지 않아 제외)
 *  - assisted: (체중 − 보조 무게) × 횟수 — 어시스트 풀업·딥스
 */
export type LoadMode = 'external' | 'bodyweight' | 'assisted';

export function loadMode(entry: WorkoutExercise, ex: Exercise | undefined, variant: Variant | undefined): LoadMode {
  if (ASSISTED.has(entry.exerciseId)) return 'assisted';
  if (variant?.equipment === 'bodyweight' && ex?.muscle !== 'core' && ex?.muscle !== 'cardio') return 'bodyweight';
  return 'external';
}

// ─── 한쪽 무게 (볼륨 ×2) ─────────────────────────────────────
/** 덤벨 1개를 두 손으로 드는 운동: 덤벨이어도 입력 무게가 전체 무게 */
const SINGLE_DUMBBELL = new Set(['overhead-triceps']);
/** 한쪽씩 양쪽을 다 하는 운동: 어떤 기구든 입력 무게는 한쪽 무게 */
const UNILATERAL = new Set([
  'dumbbell-row',
  'one-arm-lateral-raise',
  'one-arm-rear-delt-fly',
  'bayesian-curl',
  'one-arm-lat-pulldown',
  'one-arm-high-row',
  'one-arm-seated-row',
  'one-leg-press',
  'one-leg-squat-press',
]);

/** 운동 id 또는 운동 자체 (직접 만든 원암 운동은 운동에 표시가 있어서 운동을 넘겨야 함) */
type ExRef = string | Pick<Exercise, 'id' | 'unilateral'>;
const exId = (r: ExRef) => (typeof r === 'string' ? r : r.id);

/** 한 팔·한 다리씩 하는 운동인지: 운동에 정해 둔 값 → 기본 운동 내장 값 */
export function isUnilateral(r: ExRef): boolean {
  return (typeof r !== 'string' && r.unilateral != null ? r.unilateral : undefined) ?? UNILATERAL.has(exId(r));
}

/** 기구를 따로 정하지 않았을 때의 기본값 */
export function defaultPerSide(r: ExRef, equipment: Variant['equipment'] | undefined): boolean {
  if (isUnilateral(r)) return true;
  return equipment === 'dumbbell' && !SINGLE_DUMBBELL.has(exId(r));
}
export function isPerSide(r: ExRef, v: Variant | undefined): boolean {
  return v?.perSide ?? defaultPerSide(r, v?.equipment);
}
/** 볼륨 계산 배수: 한쪽 무게로 적는 기구는 2 (예: 덤벨 5kg 레터럴 레이즈 10회 = 100kg) */
export const loadFactor = (r: ExRef, v: Variant | undefined) => (isPerSide(r, v) ? 2 : 1);

/**
 * 세트 하나의 볼륨(kg). bw는 그날 체중 (없으면 맨몸·어시스트 운동은 0).
 * factor: 한쪽 무게로 적은 기구면 2 (맨몸·어시스트는 체중 기준이라 쓰지 않음)
 */
export function setVolumeKg(s: SetEntry, mode: LoadMode, unit: WeightUnit, bw: number | null, factor = 1): number {
  const reps = s.reps ?? 0;
  if (reps <= 0) return 0;
  const w = s.weight != null ? toKg(s.weight, unit) : 0;
  if (mode === 'bodyweight') return bw ? (bw + (w ?? 0)) * reps : 0;
  if (mode === 'assisted') return bw && w != null ? Math.max(0, bw - w) * reps : 0;
  return s.weight != null && w != null ? w * reps * factor : 0;
}

/** 가장 최근에 기록한 체중 (기록이 최신순이라 처음 나오는 값) */
export function latestBodyweight(workouts: Workout[]): number | null {
  for (const w of workouts) if (w.bodyweightKg) return w.bodyweightKg;
  return null;
}

/** 이 기록에 쓸 체중: 그날 입력한 체중 → 없으면 가장 최근에 입력한 체중 */
export const workoutBw = (w: Workout, fallback: number | null | undefined) => w.bodyweightKg ?? fallback ?? null;

// ─── "이전 기록" ─────────────────────────────────────────────
/**
 * 같은 운동 + 같은 기구로 가장 최근에 한 기록. 기구가 다르면 무게감이 다르므로 섞지 않습니다.
 * routineId를 주면 그 루틴으로 한 기록을 먼저 찾고, 없으면 루틴 상관없이 찾습니다 (sameRoutine으로 구분).
 */
export function findPrevious(
  workouts: Workout[],
  exerciseId: string,
  variantId: string | null,
  grip?: Grip | null,
  routineId?: string | null,
): { workout: Workout; entry: WorkoutExercise; sameRoutine: boolean } | null {
  if (routineId) {
    const hit = findPrevious(
      workouts.filter((w) => w.routineId === routineId),
      exerciseId,
      variantId,
      grip,
    );
    if (hit) return { ...hit, sameRoutine: true };
  }
  for (const w of workouts) {
    for (const entry of w.exercises) {
      if (entry.exerciseId === exerciseId && entry.variantId === variantId && sameGrip(entry.grip, grip) && entry.sets.some((s) => s.done)) {
        return { workout: w, entry, sameRoutine: false };
      }
    }
  }
  return null;
}

/** 이 운동·기구로 마지막에 쓴 그립 (없으면 undefined = 기본) */
export function lastGrip(workouts: Workout[], exerciseId: string, variantId: string | null): Grip | undefined {
  for (const w of workouts)
    for (const e of w.exercises)
      if (e.exerciseId === exerciseId && e.variantId === variantId && e.sets.some((s) => s.done)) return e.grip;
  return undefined;
}

export function lastVariantAtGym(workouts: Workout[], exerciseId: string, gymId: string): string | null {
  for (const w of workouts) {
    if (w.gymId !== gymId) continue;
    const hit = w.exercises.find((x) => x.exerciseId === exerciseId && x.variantId);
    if (hit) return hit.variantId;
  }
  return null;
}

export function lastVariantAny(workouts: Workout[], exerciseId: string): string | null {
  for (const w of workouts) {
    const hit = w.exercises.find((x) => x.exerciseId === exerciseId && x.variantId);
    if (hit) return hit.variantId;
  }
  return null;
}

/**
 * 운동을 추가할 때 어떤 기구를 자동 선택할지.
 * 헬스장이 정해져 있으면 "그 헬스장에서 마지막으로 쓴 기구"를 최우선으로 합니다.
 * 확신이 없으면 null 을 돌려 사용자가 직접 고르게 해서, 다른 기구에 기록이 섞이지 않게 합니다.
 */
export function pickVariant(
  workouts: Workout[],
  variants: Variant[],
  exerciseId: string,
  gymId: string | null,
  fallbackVariantId: string | null = null,
): string | null {
  const list = variants.filter((v) => v.exerciseId === exerciseId && !v.archived);
  const alive = (id: string | null) => (id && list.some((v) => v.id === id) ? id : null);

  if (gymId) {
    const atGym = alive(lastVariantAtGym(workouts, exerciseId, gymId));
    if (atGym) return atGym;
  }
  const fb = list.find((v) => v.id === fallbackVariantId);
  if (fb && (!fb.gymId || !gymId || fb.gymId === gymId)) return fb.id;
  if (gymId) {
    const tagged = list.filter((v) => v.gymId === gymId);
    if (tagged.length === 1) return tagged[0].id;
  } else {
    const any = alive(lastVariantAny(workouts, exerciseId));
    if (any) return any;
  }
  return defaultVariantId(list);
}

/**
 * 기록이 전혀 없을 때의 기본 기구.
 * 기구가 하나뿐이거나 프리웨이트만 있으면(벤치 프레스 → 바벨) 첫 번째를,
 * 머신이 섞여 있으면(시티드 로우 등) null 을 돌려 사용자가 직접 고르게 합니다.
 */
export function defaultVariantId(list: Variant[]): string | null {
  if (list.length === 1) return list[0].id;
  if (list.length > 0 && !list.some((v) => v.equipment === 'machine')) return list[0].id;
  return null;
}

// ─── 기구별 기록 ─────────────────────────────────────────────
export interface Session {
  workoutId: string;
  date: number;
  sets: SetEntry[];
  maxWeight: number | null;
  bestE1rm: number | null;
  maxReps: number | null;
  maxTime: number | null;
  volume: number;
}

/** grip을 주면 그 그립 기록만 (null = 기본 그립), 생략하면 그립 상관없이 전부 */
export function variantSessions(workouts: Workout[], variantId: string, grip?: Grip | null, factor = 1): Session[] {
  const out: Session[] = [];
  for (const w of workouts) {
    const sets = w.exercises
      .filter((x) => x.variantId === variantId && (grip === undefined || sameGrip(x.grip, grip)))
      .flatMap((x) => x.sets.filter((s) => s.done));
    if (sets.length === 0) continue;
    out.push(summarize(w.id, w.startedAt, sets, factor));
  }
  return out;
}

function summarize(workoutId: string, date: number, sets: SetEntry[], factor = 1): Session {
  let maxWeight: number | null = null;
  let bestE1rm: number | null = null;
  let maxReps: number | null = null;
  let maxTime: number | null = null;
  let volume = 0;
  for (const s of sets) {
    if (s.kind === 'warmup') continue;
    if (s.weight != null && (s.reps ?? 0) > 0) maxWeight = Math.max(maxWeight ?? -Infinity, s.weight);
    const e = s.kind === 'drop' ? null : e1rm(s.weight, s.reps);
    if (e != null) bestE1rm = Math.max(bestE1rm ?? -Infinity, e);
    if (s.reps != null) maxReps = Math.max(maxReps ?? -Infinity, s.reps);
    if (s.time != null) maxTime = Math.max(maxTime ?? -Infinity, s.time);
    volume += (s.weight ?? 0) * (s.reps ?? 0) * factor;
  }
  return { workoutId, date, sets, maxWeight, bestE1rm, maxReps, maxTime, volume };
}

export interface VariantSummary {
  sessions: number;
  lastAt: number | null;
  maxWeight: number | null;
  bestE1rm: number | null;
  maxReps: number | null;
  maxTime: number | null;
  lastBest: SetEntry | null;
  /** 추정 1RM이 나온 세트와 날짜 */
  e1rmFrom: { set: SetEntry; date: number } | null;
}

export function summarizeVariant(sessions: Session[], track: TrackType): VariantSummary {
  const pick = (k: 'maxWeight' | 'bestE1rm' | 'maxReps' | 'maxTime') =>
    sessions.reduce<number | null>((a, s) => (s[k] != null && (a == null || s[k]! > a) ? s[k] : a), null);
  return {
    sessions: sessions.length,
    lastAt: sessions[0]?.date ?? null,
    maxWeight: pick('maxWeight'),
    bestE1rm: pick('bestE1rm'),
    maxReps: pick('maxReps'),
    maxTime: pick('maxTime'),
    lastBest: sessions[0] ? topSet(sessions[0].sets, track) : null,
    e1rmFrom: track === 'weight' ? bestE1rmSet(sessions) : null,
  };
}

/** 한 세션에서 가장 잘한 세트 */
function bestE1rmSet(sessions: Session[]): { set: SetEntry; date: number } | null {
  let out: { set: SetEntry; date: number; e: number } | null = null;
  for (const s of sessions)
    for (const x of s.sets) {
      if (x.kind === 'warmup' || x.kind === 'drop') continue;
      const e = e1rm(x.weight, x.reps);
      if (e != null && (!out || e > out.e)) out = { set: x, date: s.date, e };
    }
  return out && { set: out.set, date: out.date };
}

export function topSet(sets: SetEntry[], track: TrackType): SetEntry | null {
  const work = sets.filter((s) => s.kind !== 'warmup');
  const pool = work.length ? work : sets;
  let best: SetEntry | null = null;
  const score = (s: SetEntry) => {
    if (track === 'time') return s.time ?? 0;
    if (track === 'reps') return s.reps ?? 0;
    return (s.weight ?? 0) * 1000 + (s.reps ?? 0);
  };
  for (const s of pool) if (!best || score(s) > score(best)) best = s;
  return best;
}

// ─── 신기록(PR) ──────────────────────────────────────────────
/** 이 운동 기록에서 기구별 이전 최고를 넘긴 세트 → 라벨 */
export function findPRs(workout: Workout, all: Workout[], tracks: Record<string, TrackType>): Map<string, string[]> {
  const prs = new Map<string, string[]>();
  const before = all.filter((w) => w.id !== workout.id && w.startedAt < workout.startedAt);
  const add = (id: string, label: string) => prs.set(id, [...(prs.get(id) ?? []), label]);

  for (const entry of workout.exercises) {
    if (!entry.variantId) continue;
    // 신기록은 같은 기구·같은 그립끼리만 비교
    const prior = variantSessions(before, entry.variantId, entry.grip ?? null);
    if (prior.length === 0) continue; // 첫 기록은 PR 로 치지 않음
    const track = statTrack(entry.exerciseId, tracks[entry.exerciseId] ?? 'weight');
    const p = summarizeVariant(prior, track);
    const work = entry.sets.filter(isWorkSet);
    const best = <T,>(f: (s: SetEntry) => T | null) =>
      work.reduce<SetEntry | null>((a, s) => {
        const v = f(s);
        if (v == null) return a;
        return !a || (v as number) > (f(a) as number) ? s : a;
      }, null);

    if (track === 'weight') {
      const w = best((s) => ((s.reps ?? 0) > 0 ? s.weight : null));
      if (w && p.maxWeight != null && w.weight! > p.maxWeight) add(w.id, '최고 무게');
      const e = best((s) => (s.kind === 'drop' ? null : e1rm(s.weight, s.reps)));
      if (e && p.bestE1rm != null && e1rm(e.weight, e.reps)! > p.bestE1rm + 0.01) add(e.id, '추정 1RM');
    } else if (track === 'reps') {
      const r = best((s) => s.reps);
      if (r && p.maxReps != null && r.reps! > p.maxReps) add(r.id, '최다 횟수');
    } else {
      const t = best((s) => s.time);
      if (t && p.maxTime != null && t.time! > p.maxTime) add(t.id, '최장 시간');
    }
  }
  return prs;
}

// ─── 운동 요약 ───────────────────────────────────────────────
export function workoutVolumeKg(
  w: Workout,
  variants: Map<string, Variant>,
  ex?: Map<string, Exercise>,
  bwFallback?: number | null,
): number {
  const bw = workoutBw(w, bwFallback);
  let total = 0;
  for (const entry of w.exercises) {
    const v = entry.variantId ? variants.get(entry.variantId) : undefined;
    const mode = loadMode(entry, ex?.get(entry.exerciseId), v);
    const unit = v?.unit || 'kg';
    const f = loadFactor(ex?.get(entry.exerciseId) ?? entry.exerciseId, v);
    for (const s of entry.sets) if (isWorkSet(s)) total += setVolumeKg(s, mode, unit, bw, f);
  }
  return total;
}

export function workoutSetCount(w: Workout): number {
  return w.exercises.reduce((n, x) => n + x.sets.filter((s) => s.done).length, 0);
}

export function fmtVolume(kg: number): string {
  if (kg >= 10000) return `${(kg / 1000).toFixed(1)}t`;
  return `${Math.round(kg).toLocaleString('ko-KR')}kg`;
}
