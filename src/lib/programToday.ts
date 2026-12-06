import type { Program, ProgramProgress, Routine, Workout } from '../types';
import { dayKey } from './calendar';
import { weeksOf } from './program';

/**
 * 진행 중인 프로그램에서 오늘 할 루틴 정하기.
 * - 7일 사이클: 요일 그대로 (주 시작 요일 기준으로 칸 0 = 그 요일)
 * - 그 밖의 사이클: 진행 순서. progress.next = 다음에 할 칸, progress.at = 마지막으로 칸을 넘긴 때.
 *   마지막 운동 다음 날부터 지나간 날 수만큼 휴식 칸을 소비해서, 빼먹은 날이 있어도 루틴은 밀리지 않음.
 */

export interface TodayPlan {
  program: Program;
  weekly: boolean;
  /** 오늘 칸 (오늘 이미 했으면 다음 차례 칸) */
  idx: number;
  /** 오늘 칸 루틴. 휴식이면 null */
  routine: Routine | null;
  /** 오늘 칸 다음의 첫 루틴 */
  next: { idx: number; routine: Routine } | null;
  /** 오늘 이 프로그램 루틴을 이미 끝냄 */
  doneToday: boolean;
}

const startOfDay = (ts: number) => {
  const d = new Date(ts);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
};
export const daysBetween = (a: number, b: number) => Math.round((startOfDay(b) - startOfDay(a)) / 864e5);
/** 어제 이 시각 (건너뛰기·시작 위치 정하기에 씀: 오늘 칸이 바로 그 칸이 되게) */
export const yesterday = (now = Date.now()) => startOfDay(now) - 1;

/** 그 주 첫날 0시 */
export function weekStartOf(ts: number, weekStart: 0 | 1) {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() - weekStart + 7) % 7));
  return d.getTime();
}
/** 여러 주 프로그램에서 now가 몇 주차인지 (0부터) */
export function weekIndex(progress: ProgramProgress, weeks: number, weekStart: 0 | 1, now = Date.now()) {
  if (weeks <= 1) return 0;
  const anchor = weekStartOf(progress.anchor ?? progress.at, weekStart);
  const diff = Math.round((weekStartOf(now, weekStart) - anchor) / (7 * 864e5));
  return ((diff % weeks) + weeks) % weeks;
}
/** 이번 주를 w주차(0부터)로 하는 1주차 시작일 */
export function anchorFor(w: number, weekStart: 0 | 1, now = Date.now()) {
  const d = new Date(weekStartOf(now, weekStart));
  d.setDate(d.getDate() - 7 * w);
  return d.getTime();
}

const routineAt = (p: Program, i: number, routines: Map<string, Routine>) => {
  const id = p.days[i];
  const r = id ? routines.get(id) : undefined;
  return r && r.items.length ? r : null;
};

function nextRoutine(p: Program, from: number, routines: Map<string, Routine>) {
  const N = p.days.length;
  for (let k = 1; k <= N; k++) {
    const i = (from + k) % N;
    const r = routineAt(p, i, routines);
    if (r) return { idx: i, routine: r };
  }
  return null;
}

/** 진행 중인 프로그램의 오늘 차례 (진행 중이 아니거나 루틴이 하나도 없으면 null) */
export function programToday(
  progress: ProgramProgress | null | undefined,
  programs: Program[],
  routines: Map<string, Routine>,
  workouts: Workout[],
  weekStart: 0 | 1,
  now = Date.now(),
): TodayPlan | null {
  const p = progress && programs.find((x) => x.id === progress.id);
  if (!p || !p.days.length) return null;
  const N = p.days.length;
  if (!p.days.some((_, i) => routineAt(p, i, routines))) return null;
  const wk = weeksOf(p);
  const weekly = wk > 0;
  let idx: number;
  let doneToday: boolean;
  if (weekly) {
    idx = weekIndex(progress!, wk, weekStart, now) * 7 + ((new Date(now).getDay() - weekStart + 7) % 7);
    const today = dayKey(now);
    const id = p.days[idx];
    doneToday = !!id && workouts.some((w) => w.routineId === id && dayKey(w.startedAt) === today);
  } else {
    idx = ((progress!.next % N) + N) % N;
    const elapsed = daysBetween(progress!.at, now);
    doneToday = elapsed <= 0;
    if (!doneToday) {
      // 마지막 운동 다음 날(= 첫 휴식일)부터 어제까지 지나간 날만큼 휴식 칸을 넘김
      let spare = elapsed - 1;
      for (let k = 0; k < N && spare > 0 && !routineAt(p, idx, routines); k++) {
        idx = (idx + 1) % N;
        spare--;
      }
    }
  }
  return { program: p, weekly, idx, routine: routineAt(p, idx, routines), next: nextRoutine(p, idx, routines), doneToday };
}
