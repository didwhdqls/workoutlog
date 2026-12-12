import type { Program, ProgramProgress, Routine, Workout, WorkoutPlan } from '../types';
import { dayKey, parseDayKey } from './calendar';
import { programToday } from './programToday';

/**
 * 운동 예약 도우미.
 * 프로그램이 우선: 예약은 프로그램 추천과 따로 보여 주고, 프로그램 운동이 있는 날 예약하면 먼저 확인을 받음.
 */

/** 그날 0시 */
const dayStart = (k: string) => parseDayKey(k)!.getTime();

/** 예약 시각 (시간이 없으면 그날 0시) */
export function planAt(p: WorkoutPlan): number {
  const d = parseDayKey(p.date)!;
  if (p.time) {
    const [h, m] = p.time.split(':').map(Number);
    d.setHours(h, m, 0, 0);
  }
  return d.getTime();
}

/** 날짜·시간 순 */
export const sortPlans = (ps: WorkoutPlan[]) => [...ps].sort((a, b) => planAt(a) - planAt(b) || a.createdAt - b.createdAt);

/**
 * 그날 진행 중인 프로그램에 계획된 운동 (없거나 이미 했으면 null).
 * - 요일 기준(7일·여러 주) 프로그램: 그날 요일·주차 칸
 * - 일수 순환 프로그램: 오늘 차례부터 하루에 한 칸씩 진행한다고 보고 계산 (빼먹으면 달라질 수 있음)
 */
export function programRoutineOn(
  date: string,
  progress: ProgramProgress | null | undefined,
  programs: Program[],
  routines: Map<string, Routine>,
  workouts: Workout[],
  weekStart: 0 | 1,
  now = Date.now(),
): { program: Program; routine: Routine } | null {
  const todayKey = dayKey(now);
  if (date < todayKey) return null;
  const at = dayStart(date) + 12 * 3600e3;
  const today = programToday(progress, programs, routines, workouts, weekStart, now);
  if (!today) return null;
  const p = today.program;
  if (today.weekly) {
    const plan = programToday(progress, programs, routines, workouts, weekStart, date === todayKey ? now : at);
    if (!plan?.routine) return null;
    if (date === todayKey && plan.doneToday) return null;
    return { program: p, routine: plan.routine };
  }
  const ahead = Math.round((dayStart(date) - dayStart(todayKey)) / 864e5);
  if (ahead === 0) return today.routine && !today.doneToday ? { program: p, routine: today.routine } : null;
  // 오늘 이미 했으면 today.idx가 내일 칸
  const N = p.days.length;
  const idx = (today.idx + ahead - (today.doneToday ? 1 : 0)) % N;
  const id = p.days[idx];
  const r = id ? routines.get(id) : undefined;
  return r && r.items.length ? { program: p, routine: r } : null;
}

/** 문장 앞머리: '오늘' / '내일' / '12월 13일 (일)에' */
export function onDayLabel(date: string, now = Date.now()) {
  const l = planDayLabel(date, now);
  return l === '오늘' || l === '내일' ? l : `${l}에`;
}

/** 'M월 D일 (요일)' */
export function planDayLabel(date: string, now = Date.now()) {
  const t = dayKey(now);
  if (date === t) return '오늘';
  const d = parseDayKey(date)!;
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  if (date === dayKey(tomorrow.getTime())) return '내일';
  return `${d.getMonth() + 1}월 ${d.getDate()}일 (${'일월화수목금토'[d.getDay()]})`;
}
