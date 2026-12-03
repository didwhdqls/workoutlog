import type { Program, ProgramProgress, Routine, Workout } from '../types';
import { dayKey } from './calendar';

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
  const weekly = N === 7;
  let idx: number;
  let doneToday: boolean;
  if (weekly) {
    idx = (new Date(now).getDay() - weekStart + 7) % 7;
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

/**
 * 운동을 끝냈을 때 진행 위치 넘기기 (7일 사이클은 요일 기준이라 넘길 것 없음).
 * 오늘 차례부터 앞으로 보며 끝낸 루틴이 있는 첫 칸을 찾아 그다음 칸으로.
 */
export function advanceProgress(
  progress: ProgramProgress | null | undefined,
  programs: Program[],
  routines: Map<string, Routine>,
  workouts: Workout[],
  weekStart: 0 | 1,
  finished: Workout,
): ProgramProgress | null {
  if (!progress || !finished.routineId) return null;
  const plan = programToday(progress, programs, routines, workouts, weekStart, finished.endedAt ?? finished.startedAt);
  if (!plan || plan.weekly) return null;
  const N = plan.program.days.length;
  for (let k = 0; k < N; k++) {
    const i = (plan.idx + k) % N;
    if (plan.program.days[i] === finished.routineId) return { id: progress.id, next: (i + 1) % N, at: finished.endedAt ?? finished.startedAt };
  }
  return null;
}
