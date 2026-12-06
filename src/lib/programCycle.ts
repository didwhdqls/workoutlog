import type { Program, ProgramCycle, ProgramCycleResult, ProgramProgress, Routine } from '../types';
import { uid } from './util';
import { weeksOf } from './program';
import { anchorFor, weekIndex } from './programToday';

/**
 * 프로그램 사이클 완료 기록.
 * - 7일 사이클: 달력 한 주가 한 사이클. 운동하는 요일에 그 요일 루틴을 하면 완료, 그냥 지나가면 미완료.
 * - 그 밖의 사이클: 칸 순서대로 한 바퀴. 오늘 차례 루틴을 하면 완료, '건너뛰기'는 미완료.
 * 휴식일에 한 운동이나 오늘 차례가 아닌 루틴은 사이클에 넣지 않습니다 (당일 운동으로만 남음).
 * 운동하는 칸을 모두 '완료'로 채우면 사이클 완료(🏅), 하나라도 빠지면 미완료로 기록합니다.
 */

export type SlotState = 'done' | 'skip' | 'missed' | 'today' | 'todo' | 'rest' | 'before';

const hasRoutine = (p: Program, i: number, routines: Map<string, Routine>) => {
  const id = p.days[i];
  const r = id ? routines.get(id) : undefined;
  return !!r && r.items.length > 0;
};

export const trainingSlots = (p: Program, routines: Map<string, Routine>) =>
  p.days.map((_, i) => i).filter((i) => hasRoutine(p, i, routines));

/** 이번 사이클에서 세는 칸 (시작 위치 이후의 운동 칸) */
const counted = (p: Program, routines: Map<string, Routine>, c: ProgramCycle) => trainingSlots(p, routines).filter((i) => i >= c.from);

function resultOf(p: Program, routines: Map<string, Routine>, c: ProgramCycle, end: number, now: number): ProgramCycleResult | null {
  const slots = counted(p, routines, c);
  if (!slots.length) return null;
  const done = slots.filter((i) => c.marks[i] === 'done').length;
  return { id: 'pc-' + uid(), programId: p.id, start: c.start, end, recordedAt: now, total: slots.length, done, complete: done === slots.length };
}

/** 사이클이 없으면 만들고, 7일 사이클은 주가 바뀌었으면 지난주를 기록으로 넘김 */
export function settleCycle(
  progress: ProgramProgress,
  p: Program,
  routines: Map<string, Routine>,
  weekStart: 0 | 1,
  now = Date.now(),
): { progress: ProgramProgress; result: ProgramCycleResult | null } {
  const N = p.days.length;
  const c = progress.cycle;
  const wk = weeksOf(p);
  if (wk > 0) {
    // 요일 기준: 한 주(여러 주 프로그램이면 1주차~마지막 주)가 한 사이클
    const w = weekIndex(progress, wk, weekStart, now);
    const ws = anchorFor(w, weekStart, now);
    if (!c) {
      // 중간에 시작하면 오늘 칸부터 셈
      return { progress: { ...progress, cycle: { start: ws, from: w * 7 + ((new Date(now).getDay() - weekStart + 7) % 7), marks: {} } }, result: null };
    }
    if (c.start < ws) {
      const r = c.closed ? null : resultOf(p, routines, c, ws - 1, now);
      return { progress: { ...progress, cycle: { start: ws, from: 0, marks: {} } }, result: r };
    }
    return { progress, result: null };
  }
  if (!c) return { progress: { ...progress, cycle: { start: now, from: ((progress.next % N) + N) % N, marks: {} } }, result: null };
  return { progress, result: null };
}

/** idx 칸을 완료/건너뜀으로 표시. 마지막 운동 칸이면 사이클 기록 */
export function markSlot(
  progress: ProgramProgress,
  p: Program,
  routines: Map<string, Routine>,
  weekStart: 0 | 1,
  idx: number,
  kind: 'done' | 'skip',
  at: number,
  workoutId: string | undefined,
  now = Date.now(),
): { progress: ProgramProgress; results: ProgramCycleResult[] } {
  const N = p.days.length;
  const weekly = weeksOf(p) > 0;
  const s = settleCycle(progress, p, routines, weekStart, now);
  const results = s.result ? [s.result] : [];
  let c: ProgramCycle = { ...s.progress.cycle!, marks: { ...s.progress.cycle!.marks, [idx]: kind } };
  const slots = counted(p, routines, c);
  if (!c.closed && idx === slots[slots.length - 1]) {
    const r = resultOf(p, routines, c, now, now);
    if (r) results.push(workoutId ? { ...r, workoutId } : r);
    c = weekly ? { ...c, closed: true } : { start: now, from: 0, marks: {} };
  }
  const next: ProgramProgress = weekly ? { ...s.progress, cycle: c } : { ...s.progress, next: (idx + 1) % N, at, cycle: c };
  return { progress: next, results };
}

/** 홈에 보여 줄 칸별 상태 */
export function slotStates(
  p: Program,
  routines: Map<string, Routine>,
  c: ProgramCycle | undefined,
  todayIdx: number,
  doneToday: boolean,
): SlotState[] {
  const weekly = weeksOf(p) > 0;
  return p.days.map((_, i) => {
    if (!hasRoutine(p, i, routines)) return 'rest';
    if (c && i < c.from) return 'before';
    const m = c?.marks[i];
    if (m) return m;
    if (weekly && i < todayIdx) return 'missed';
    if (i === todayIdx && !doneToday) return 'today';
    return 'todo';
  });
}
