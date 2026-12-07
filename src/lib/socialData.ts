import type { Exercise, Program, ProgramCycleResult, Routine, Settings, TrackType, Variant, Workout } from '../types';
import { findPRs, topSet, workoutVolumeKg } from './stats';
import { fmtSet, variantName } from './util';
import type { PostData, RoutineData } from './socialApi';

/** 친구에게 올리는 운동 범위 (서버는 40일 지난 것을 지움, 피드는 30일) */
export const SHARE_DAYS = 30;

export const workoutShared = (w: Workout, settings: Settings) => w.share ?? settings.shareWorkouts ?? true;

interface Ctx {
  ex: Map<string, Exercise>;
  v: Map<string, Variant>;
  tracks: Record<string, TrackType>;
  programs: Program[];
  cycles: ProgramCycleResult[];
  workouts: Workout[];
  bw: number | null;
}

/** 친구에게 보여 줄 운동 요약. 운동·기구 이름은 여기서 글자로 풀어서 보냄 (친구 앱에 없는 운동이어도 보이게) */
export function postData(w: Workout, c: Ctx): PostData {
  const ex = w.exercises
    .map((e) => {
      const x = c.ex.get(e.exerciseId);
      const v = e.variantId ? c.v.get(e.variantId) : undefined;
      const done = e.sets.filter((s) => s.done && s.kind !== 'warmup');
      if (!done.length) return null;
      const track = x?.track ?? 'weight';
      const top = topSet(done, track);
      return {
        n: x?.name ?? '운동',
        ...(v ? { v: variantName(v) } : {}),
        s: done.length,
        ...(top ? { top: fmtSet(top, track, v?.unit) } : {}),
      };
    })
    .filter((x): x is NonNullable<typeof x> => !!x);
  const prog = w.programSlot ? c.programs.find((p) => p.id === w.programSlot!.programId) : undefined;
  const cyc = c.cycles.find((r) => r.workoutId === w.id);
  const prs = findPRs(w, c.workouts, c.tracks).size;
  return {
    v: 1,
    name: w.name,
    start: w.startedAt,
    end: w.endedAt ?? w.startedAt,
    vol: Math.round(workoutVolumeKg(w, c.v, c.ex, c.bw)),
    sets: ex.reduce((n, x) => n + x.s, 0),
    ex,
    ...(prog ? { plan: prog.name } : {}),
    ...(cyc ? { cycle: { done: cyc.done, total: cyc.total, complete: cyc.complete } } : {}),
    ...(prs ? { prs } : {}),
  };
}

export function routineData(r: Routine, c: Pick<Ctx, 'ex' | 'v'>): RoutineData {
  return {
    v: 1,
    name: r.name,
    ex: r.items.map((it) => {
      const x = c.ex.get(it.exerciseId);
      const v = it.variantId ? c.v.get(it.variantId) : undefined;
      const work = it.sets.filter((s) => s.kind !== 'warmup');
      const track = x?.track ?? 'weight';
      // 세트 계획 한 줄 (같은 값이 이어지면 한 번만): "60kg × 10 / 70kg × 8"
      const parts = [...new Set(work.map((s) => fmtSet(s, track, v?.unit)).filter((t) => t !== '-'))];
      return {
        n: x?.name ?? '운동',
        ...(v ? { v: variantName(v) } : {}),
        s: work.length || it.sets.length,
        ...(parts.length ? { d: parts.slice(0, 3).join(' / ') + (parts.length > 3 ? ' …' : '') } : {}),
      };
    }),
  };
}

/** 바뀌었는지 비교용 짧은 해시 */
export function hashOf(x: unknown): string {
  const s = JSON.stringify(x);
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36) + s.length.toString(36);
}
