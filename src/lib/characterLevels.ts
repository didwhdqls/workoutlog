import type { Exercise, Workout } from '../types';
import type { SubMuscle } from '../data/muscles';
import { exerciseLoad } from './fatigue';
import { countSets, isWorkSet } from './stats';
import { dayKey } from './calendar';
import { PARTS, WEEKLY_TARGET, MAX_WEEKS, LEAN_WEEKS, LEAN_WEEKLY_SETS, type Levels, type Part } from '../character/types';

/** 세부 부위 → 캐릭터 부위 */
const PART_OF: Record<SubMuscle, Part> = {
  chest: 'chest',
  'upper-chest': 'chest',
  lats: 'lats',
  'mid-back': 'upperBack',
  'lower-back': 'upperBack',
  traps: 'upperBack',
  'front-delt': 'delts',
  'side-delt': 'delts',
  'rear-delt': 'delts',
  quads: 'quads',
  adductors: 'quads',
  hamstrings: 'hamstrings',
  glutes: 'glutes',
  calves: 'calves',
  biceps: 'biceps',
  triceps: 'triceps',
  forearms: 'forearms',
  abs: 'abs',
};

const WEEK = 7 * 864e5;
/** 유산소 이만큼(초)을 체지방 계산에서 1세트로 침 (20분) */
export const CARDIO_SEC_PER_SET = 20 * 60;
/**
 * 목표 대비 한 만큼 → 그 주 성장 (0~1주). 조금 모자라도 거의 다 자라게 완만한 곡선
 * 예: 목표의 50% → 0.62주, 75% → 0.82주, 90% → 0.93주, 100% 이상 → 1주
 */
export const weekCredit = (ratio: number) => Math.min(1, Math.max(0, ratio) ** 0.7);
/** 한 주를 통째로 쉬면 줄어드는 만큼 (주 단위) */
const REST_LOSS = 1;
/** 계산에 넣는 지난 주 수 */
const LOOKBACK = 30;

/**
 * 캐릭터 근육 성장 (부위별 0~13주, 약 3개월이면 최대).
 * 오늘부터 거꾸로 7일씩 끊어서, 오래된 주부터 차례로:
 *  - 그 주에 목표 볼륨을 채우면 +1주, 조금 모자라도 그만큼 거의 다 (목표의 절반 → +0.62주, 75% → +0.82주)
 *  - 한 주 동안 그 부위를 아예 안 하면 −1주 (조금씩 줄어듦)
 * 세트 수는 주동근 1세트, 보조로 쓴 부위 0.5세트로 셈.
 * 체지방(lean 0~1): 한 주 전체 세트가 20세트면 +1주, 적으면 한 만큼, 아예 쉬면 −1주. 13주 꾸준하면 가장 날렵.
 * 유산소는 근육 성장 없이 체지방에만: 20분 = 1세트.
 * levels: 캐릭터에 넘기는 0~3, pump: 오늘 운동한 부위.
 */
export function characterLevels(workouts: Workout[], ex: Map<string, Exercise>, now = Date.now()) {
  const today = dayKey(now);
  // weeks[i] = 지금부터 i주 전 (0 = 최근 7일)
  const weeks = Array.from({ length: LOOKBACK }, () => Object.fromEntries(PARTS.map(([k]) => [k, 0])) as Record<Part, number>);
  const pump = new Set<Part>();
  const totals = new Array(LOOKBACK).fill(0) as number[];
  let first = Infinity;
  for (const w of workouts) {
    const t = w.endedAt ?? w.startedAt;
    if (t > now) continue;
    first = Math.min(first, t);
    const i = Math.floor((now - t) / WEEK);
    if (i >= LOOKBACK) continue;
    for (const e of w.exercises) {
      // 유산소: 세트 대신 시간으로 체지방에만 반영 (20분 = 1세트)
      if (ex.get(e.exerciseId)?.muscle === 'cardio') {
        totals[i] += e.sets.filter(isWorkSet).reduce((t, s) => t + (s.time ?? 0), 0) / CARDIO_SEC_PER_SET;
        continue;
      }
      const n = countSets(e.sets);
      if (!n) continue;
      totals[i] += n;
      for (const [sub, amount] of exerciseLoad(ex.get(e.exerciseId))) {
        const part = PART_OF[sub];
        if (!part) continue;
        weeks[i][part] += n * amount;
        if (dayKey(t) === today) pump.add(part);
      }
    }
  }
  // 앱을 쓰기 시작하기 전 주는 '쉰 주'로 치지 않음
  const startIdx = Math.min(LOOKBACK - 1, Math.floor((now - first) / WEEK));
  const growth = Object.fromEntries(PARTS.map(([k]) => [k, 0])) as Record<Part, number>;
  for (const [k] of PARTS) {
    let g = 0;
    for (let i = startIdx; i >= 0; i--) {
      const s = weeks[i][k];
      if (s <= 0) g -= REST_LOSS;
      else g += weekCredit(s / WEEKLY_TARGET[k]);
      g = Math.max(0, Math.min(MAX_WEEKS, g));
    }
    growth[k] = Math.round(g * 100) / 100;
  }
  let lw = 0;
  for (let i = startIdx; i >= 0; i--) {
    lw += totals[i] <= 0 ? -REST_LOSS : Math.min(1, totals[i] / LEAN_WEEKLY_SETS);
    lw = Math.max(0, Math.min(LEAN_WEEKS, lw));
  }
  const levels: Levels = {};
  for (const [k] of PARTS) levels[k] = (growth[k] / MAX_WEEKS) * 3;
  const weekSets = Object.fromEntries(PARTS.map(([k]) => [k, Math.round(weeks[0][k] * 10) / 10])) as Record<Part, number>;
  return { levels, growth, weekSets, pump: [...pump], leanWeeks: Math.round(lw * 100) / 100, lean: lw / LEAN_WEEKS, weekTotal: totals[0] };
}
