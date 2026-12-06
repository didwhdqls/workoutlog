import { SUBS_BY_GROUP, subMuscleOf, type SubMuscle } from '../data/muscles';
import type { Exercise, MuscleGroup, Program, Routine } from '../types';
import { exerciseLoad, hitRecoveryHours, levelOf, type FatigueLevel } from './fatigue';
import { countSets } from './stats';
import type { MuscleBucket } from './weekly';

/**
 * 순환 프로그램 점검.
 * - 볼륨: 사이클 전체의 세트(주 타깃 부위만 1세트, 통계와 같은 방식)를 주당으로 환산 (× 7 / 사이클 일수)
 * - 회복: 홈의 '근육 회복 상태'와 같은 계산식(주 부위 1 + 보조 부위 0.5, 부위별 회복 시간)으로
 *   사이클을 여러 번 반복해 돌린 뒤, 그 부위를 다시 쓰는 날 시작 시점에 남아 있는 피로를 봅니다.
 *   하루 = 24시간 간격으로 같은 시각에 운동한다고 가정합니다.
 */

export const PROGRAM_MIN_DAYS = 2;
export const PROGRAM_MAX_DAYS = 14;

export type RecoveryStatus = 'ok' | 'tight' | 'short';
export const RECOVERY_STATUS_LABEL: Record<RecoveryStatus, string> = { ok: '충분', tight: '빠듯', short: '부족' };
/** 남은 피로 점수 → 판정 (홈의 단계와 같은 기준: 0.5 미만 회복됨, 3 미만 조금 피로) */
export const statusOfResidual = (r: number): RecoveryStatus => (r < 0.5 ? 'ok' : r < 3 ? 'tight' : 'short');

export interface RecoveryIssue {
  sub: SubMuscle;
  /** 부하를 준 날 (0부터) */
  from: number;
  /** 다음에 그 부위를 쓰는 날. 사이클을 넘어가면 일수보다 큼 */
  to: number;
  /** 그날 그 부위 자극(보조 0.5 포함 세트) */
  amount: number;
  /** 그 자극이 다 풀리는 데 걸리는 시간 */
  hours: number;
  gapHours: number;
  /** 다음 운동 시작 때 남은 피로 */
  residual: number;
  status: RecoveryStatus;
  /** 이 정도 이하로 줄이면 회복이 맞음 (줄여서 해결되지 않으면 null) */
  reduceTo: number | null;
  /** 간격을 이만큼(일) 두면 회복이 맞음 */
  needDays: number;
}

export interface ProgramAnalysis {
  days: number;
  /** 운동하는 날 수 (휴식 제외) */
  trainingDays: number;
  /** 주당 운동 횟수 (환산) */
  perWeek: number;
  /** 날마다 부위별 자극 (보조 0.5 포함) */
  load: Map<SubMuscle, number>[];
  /** 날마다, 그날 시작할 때 남아 있는 부위별 피로 (사이클을 계속 돌렸을 때) */
  before: Map<SubMuscle, number>[];
  /** 자극이 있는 부위 (몸 순서) */
  subs: SubMuscle[];
  issues: RecoveryIssue[];
  /** 부위 그룹별 주당 세트 (주 부위 기준) */
  weekly: Map<MuscleGroup, MuscleBucket>;
}

const DAY_H = 24;
const SUB_ORDER = Object.values(SUBS_BY_GROUP).flat();
const round1 = (n: number) => Math.round(n * 10) / 10;

/** 그 부위의 자극 목록에서 시각 t(시간) 직전까지 남은 피로 */
function residualAt(hits: { at: number; amount: number; hours: number }[], t: number): number {
  let s = 0;
  for (const h of hits) if (h.at < t) s += h.amount * Math.max(0, 1 - (t - h.at) / h.hours);
  return s;
}

/** 간격 gapH 안에 혼자서도 회복되는 최대 자극량 (정수 세트). 의미 있게 줄일 수 없으면 null */
function reduceTarget(sub: SubMuscle, amount: number, gapH: number): number | null {
  for (let a = Math.ceil(amount) - 1; a >= 2; a--) {
    const h = hitRecoveryHours(sub, a);
    if (a * Math.max(0, 1 - gapH / h) < 0.5) return a;
  }
  return null;
}

export function routineLoad(r: Routine | undefined, ex: Map<string, Exercise>): Map<SubMuscle, number> {
  const out = new Map<SubMuscle, number>();
  if (!r) return out;
  for (const it of r.items) {
    const n = countSets(it.sets, false);
    if (!n) continue;
    for (const [sub, k] of exerciseLoad(ex.get(it.exerciseId))) out.set(sub, (out.get(sub) ?? 0) + n * k);
  }
  return out;
}

export function analyzeProgram(p: Program, routines: Map<string, Routine>, ex: Map<string, Exercise>): ProgramAnalysis {
  const N = p.days.length;
  const dayRoutines = p.days.map((id) => (id ? routines.get(id) : undefined));
  const load = dayRoutines.map((r) => routineLoad(r, ex));
  const trainingDays = dayRoutines.filter((r) => r && r.items.length).length;

  // ── 회복 ──
  const used = new Set<SubMuscle>();
  for (const m of load) for (const [s, v] of m) if (v > 0) used.add(s);
  const subs = SUB_ORDER.filter((s) => used.has(s));
  // 가장 긴 회복(96시간)보다 넉넉히 앞 사이클까지 돌려서 '계속 반복할 때'의 상태를 봄
  const cycles = Math.ceil(96 / DAY_H / N) + 2;
  const last = cycles - 1;
  const before: Map<SubMuscle, number>[] = Array.from({ length: N }, () => new Map());
  const issues: RecoveryIssue[] = [];
  for (const sub of subs) {
    const hitDays = load.map((m, d) => ({ d, amount: m.get(sub) ?? 0 })).filter((x) => x.amount > 0);
    const hits: { at: number; amount: number; hours: number }[] = [];
    for (let c = 0; c < cycles + 1; c++)
      for (const x of hitDays) hits.push({ at: (c * N + x.d) * DAY_H, amount: x.amount, hours: hitRecoveryHours(sub, x.amount) });
    for (let d = 0; d < N; d++) {
      const r = residualAt(hits, (last * N + d) * DAY_H);
      if (r >= 0.05) before[d].set(sub, r);
    }
    // 자극한 날 → 다음에 그 부위를 쓰는 날
    hitDays.forEach((x, i) => {
      const next = i + 1 < hitDays.length ? hitDays[i + 1].d : hitDays[0].d + N;
      const gapHours = (next - x.d) * DAY_H;
      const residual = residualAt(hits, (last * N + next) * DAY_H);
      const status = statusOfResidual(residual);
      if (status === 'ok') return;
      const hours = hitRecoveryHours(sub, x.amount);
      issues.push({
        sub,
        from: x.d,
        to: next,
        amount: x.amount,
        hours,
        gapHours,
        residual,
        status,
        reduceTo: reduceTarget(sub, x.amount, gapHours),
        needDays: Math.ceil(hours / DAY_H),
      });
    });
  }
  issues.sort((a, b) => b.residual - a.residual);

  // ── 주당 볼륨 (통계와 같은 방식: 주 타깃 부위에만 1세트) ──
  const scale = 7 / N;
  const weekly = new Map<MuscleGroup, MuscleBucket>();
  for (const r of dayRoutines) {
    if (!r) continue;
    for (const it of r.items) {
      const x = ex.get(it.exerciseId);
      const g = x?.muscle ?? 'other';
      const n = countSets(it.sets, false);
      if (!n || g === 'cardio') continue;
      const b = weekly.get(g) ?? { sets: 0, volumeKg: 0, subs: new Map(), exercises: new Map() };
      b.sets += n;
      const sub = subMuscleOf(x);
      if (sub) b.subs.set(sub, (b.subs.get(sub) ?? 0) + n);
      const e = b.exercises.get(it.exerciseId) ?? { sets: 0, volumeKg: 0 };
      e.sets += n;
      b.exercises.set(it.exerciseId, e);
      weekly.set(g, b);
    }
  }
  if (scale !== 1)
    for (const b of weekly.values()) {
      b.sets = round1(b.sets * scale);
      for (const [k, v] of b.subs) b.subs.set(k, round1(v * scale));
      for (const e of b.exercises.values()) e.sets = round1(e.sets * scale);
    }

  return { days: N, trainingDays, perWeek: round1(trainingDays * scale), load, before, subs, issues, weekly };
}

/** 칸 이름: 7일 사이클이면 요일, 아니면 "1일차" */
export const PROGRAM_MAX_WEEKS = 8;
type ProgramLike = { days: unknown[]; weeks?: number };
/** 요일 기준 프로그램의 주 수 (7일 = 1, 여러 주 = 2 이상). 일수 순환이면 0 */
export function weeksOf(p: ProgramLike): number {
  const N = p.days.length;
  if (p.weeks && p.weeks >= 2 && N === p.weeks * 7) return p.weeks;
  return N === 7 ? 1 : 0;
}
export const isWeekly = (p: ProgramLike) => weeksOf(p) > 0;

/** 칸 이름. n에 프로그램을 넘기면 여러 주 프로그램은 '2주 화'처럼 (short면 요일만) */
export function dayLabel(i: number, n: number | ProgramLike, weekStart: 0 | 1, short = false): string {
  const wd = (k: number) => '일월화수목금토'[(k + weekStart) % 7];
  if (typeof n !== 'number') {
    const wk = weeksOf(n);
    if (wk >= 2) return short ? wd(i % 7) : `${Math.floor(i / 7) + 1}주 ${wd(i % 7)}`;
    n = n.days.length;
  }
  if (n === 7) return wd(i);
  return short ? String(i + 1) : `${i + 1}일차`;
}

export const levelOfResidual = (r: number | undefined): FatigueLevel => levelOf(r ?? 0);
export const fmtSets = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
