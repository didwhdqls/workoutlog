import { useMemo } from 'react';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { immer } from 'zustand/middleware/immer';
import { mergeSeed } from './data/mergeSeed';
import { buildSeed, SEED_VERSION } from './data/seed';
import { convertWeight, dropWeight, findPrevious, lastGrip, latestBodyweight, pickVariant } from './lib/stats';
import { defaultWorkoutName, newSet, uid } from './lib/util';
import { linkWithNext, normalizeSupersets, setGroupKind, unlinkSuperset, type GroupKind } from './lib/superset';
import { programToday, yesterday } from './lib/programToday';
import { markSlot, settleCycle } from './lib/programCycle';
import { dayKey } from './lib/calendar';
import type {
  Exercise,
  Grip,
  Gym,
  Program,
  ProgramCycleResult,
  BodyLog,
  RestTimer,
  Routine,
  RoutineItem,
  SetEntry,
  Settings,
  Variant,
  Workout,
  WorkoutExercise,
  WorkoutReview,
  WeightUnit,
  WorkoutPlan,
} from './types';

export interface DataState {
  exercises: Exercise[];
  variants: Variant[];
  gyms: Gym[];
  routines: Routine[];
  /** 순환 프로그램 (루틴을 날짜 칸에 배치) */
  programs: Program[];
  /** 체성분(인바디) 기록. 최신순 */
  bodyLogs: BodyLog[];
  /** 끝난 프로그램 사이클. 최신순 */
  programCycles: ProgramCycleResult[];
  /** 운동 예약 (날짜순 아님) */
  plans: WorkoutPlan[];
  /** 완료된 운동. 최신순 */
  workouts: Workout[];
  active: Workout | null;
  rest: RestTimer | null;
  settings: Settings;
  seedVersion: number;
}

interface Actions {
  // 카탈로그
  addExercise: (x: Omit<Exercise, 'id' | 'custom'>) => string;
  updateExercise: (id: string, patch: Partial<Exercise>) => void;
  addVariant: (v: Omit<Variant, 'id' | 'custom'>) => string;
  updateVariant: (id: string, patch: Partial<Variant>) => void;
  /** 기구의 무게 단위 바꾸기. convert면 지난 기록·루틴 무게를 새 단위로 환산 (kg ↔ lb만) */
  changeVariantUnit: (id: string, unit: WeightUnit, convert: boolean) => void;
  // 헬스장
  addGym: (name: string) => string;
  renameGym: (id: string, name: string) => void;
  deleteGym: (id: string) => void;
  // 루틴
  saveRoutine: (r: Routine) => void;
  deleteRoutine: (id: string) => void;
  routineFromWorkout: (workoutId: string, name: string) => string;
  // 체성분
  saveBodyLog: (b: BodyLog) => void;
  deleteBodyLog: (id: string) => void;
  // 프로그램
  saveProgram: (p: Program) => void;
  deleteProgram: (id: string) => void;
  /** 홈의 '건너뛰기': 오늘 차례 칸을 미완료로 넘김 */
  skipProgramSlot: () => void;
  /** 사이클 준비 (7일 사이클은 주가 바뀌면 지난주를 기록) */
  settleProgram: () => void;
  // 진행 중 운동
  /** at: 지난 날짜로 기록할 때 시작·끝 시각. 없으면 지금부터 타이머 */
  startWorkout: (opts?: { routineId?: string; copyOf?: string; planId?: string; at?: { startedAt: number; endedAt: number } }) => void;
  // 운동 예약
  savePlan: (p: WorkoutPlan) => void;
  deletePlan: (id: string) => void;
  /** 진행 중 운동의 날짜·시간 바꾸기. endedAt이 null이면 '지금 하는 중'(타이머) */
  setActiveTime: (startedAt: number, endedAt: number | null) => void;
  setActiveGym: (gymId: string | null) => void;
  renameActive: (name: string) => void;
  /** 오늘 체중 (null = 지움) */
  setActiveBodyweight: (kg: number | null) => void;
  addExercises: (exerciseIds: string[]) => void;
  removeEntry: (entryId: string) => void;
  /**
   * 운동 바꾸기. 완료한 세트가 없으면 그 자리에서 새 운동으로 교체하고,
   * 있으면 완료한 세트는 원래 운동에 남기고(미완료 세트만 정리) 바로 아래에 새 운동을 넣음.
   */
  replaceEntry: (entryId: string, exerciseId: string) => void;
  moveEntry: (entryId: string, dir: -1 | 1) => void;
  /** 진행 중 운동의 순서를 id 목록대로 바꿈 */
  reorderEntries: (ids: string[]) => void;
  /** 이 운동을 바로 다음 운동과 묶기 (슈퍼세트 / 컴파운드 세트) */
  linkSuperset: (entryId: string, kind: GroupKind) => void;
  /** 이 운동이 든 묶음 종류 바꾸기 */
  setSupersetKind: (entryId: string, kind: GroupKind) => void;
  /** 이 운동을 슈퍼세트에서 빼기 */
  unlinkSuperset: (entryId: string) => void;
  setEntryVariant: (entryId: string, variantId: string | null) => void;
  setEntryGrip: (entryId: string, grip: Grip | undefined) => void;
  setEntryRest: (entryId: string, sec: number) => void;
  setEntryNote: (entryId: string, note: string) => void;
  addSet: (entryId: string) => void;
  /** 이 세트(와 이미 붙은 드롭 세트들) 바로 뒤에 드롭 세트 하나 추가 */
  addDropSet: (entryId: string, afterSetId: string) => void;
  removeSet: (entryId: string, setId: string) => void;
  updateSet: (entryId: string, setId: string, patch: Partial<SetEntry>) => void;
  /** 완료 체크를 토글하고, 새로 완료됐으면 true */
  toggleSet: (entryId: string, setId: string) => boolean;
  finishWorkout: () => string | null;
  discardWorkout: () => void;
  deleteWorkout: (id: string) => void;
  /** 운동 후 돌아보기·메모 저장 (기록 화면에서 바로) */
  setWorkoutReview: (id: string, review: WorkoutReview | undefined, note?: string) => void;
  /** 이 운동을 친구에게 공유할지 (undefined = 기본값 따름) */
  setWorkoutShare: (id: string, share: boolean | undefined) => void;
  /** 루틴을 친구에게 공유할지 */
  setRoutineShared: (id: string, shared: boolean) => void;
  /** 친구에게서 가져온 루틴·프로그램 (새 운동·기구 포함) 한 번에 추가 */
  addImported: (x: { exercises: Exercise[]; variants: Variant[]; routines: Routine[]; program?: Program }) => void;
  /** 완료한 기록 고치기 (같은 id를 통째로 교체) */
  updateWorkout: (w: Workout) => void;
  // 휴식 타이머
  startRest: (sec: number, label: string) => void;
  adjustRest: (delta: number) => void;
  stopRest: () => void;
  // 설정/데이터
  updateSettings: (patch: Partial<Settings>) => void;
  importData: (data: Partial<DataState>) => void;
  resetAll: () => void;
}

export type Store = DataState & Actions;

function initialState(): DataState {
  const seed = buildSeed();
  return {
    exercises: seed.exercises,
    variants: seed.variants,
    gyms: [],
    routines: [],
    programs: [],
    bodyLogs: [],
    programCycles: [],
    plans: [],
    workouts: [],
    active: null,
    rest: null,
    settings: { defaultRestSec: 90, sound: true, vibrate: true, lastGymId: null, weekStart: 1 },
    seedVersion: SEED_VERSION,
  };
}

const sortWorkouts = (ws: Workout[]) => [...ws].sort((a, b) => b.startedAt - a.startedAt);

/** 어느 프로그램에도 쓰이지 않는 프로그램 전용 루틴 지우기 */
function pruneProgramOnly(s: DataState) {
  const used = new Set((s.programs ?? []).flatMap((p) => p.days.filter((d): d is string => !!d)));
  s.routines = s.routines.filter((r) => !r.programOnly || used.has(r.id));
}

export const useStore = create<Store>()(
  persist(
    immer((set, get) => {
      const entry = (s: DataState, id: string) => s.active?.exercises.find((x) => x.id === id);
      /** 이전 기록을 찾을 범위: 지난 날짜로 기록 중이면 그날 이전 운동만 */
      const history = (s: DataState) => (s.active?.endedAt != null ? s.workouts.filter((w) => w.startedAt < s.active!.startedAt) : s.workouts);

      /** 새 운동 항목: 기구 자동 선택 + 이전 기록 세트 수만큼 빈 세트 */
      const makeEntry = (
        s: DataState,
        exerciseId: string,
        gymId: string | null,
        fallback: string | null = null,
        gripOverride?: Grip,
      ): WorkoutExercise => {
        const past = history(s);
        const variantId = pickVariant(past, s.variants, exerciseId, gymId, fallback);
        // 그립: 지정한 게 있으면 그것, 없으면 이 기구로 지난번에 쓴 그립
        const grip = gripOverride ?? lastGrip(past, exerciseId, variantId);
        const prev = findPrevious(past, exerciseId, variantId, grip);
        const n = prev ? Math.min(prev.entry.sets.filter((x) => x.done).length, 10) : 3;
        return {
          id: uid(),
          exerciseId,
          variantId,
          ...(grip ? { grip } : {}),
          restSec: prev?.entry.restSec ?? s.settings.defaultRestSec,
          sets: Array.from({ length: Math.max(n, 1) }, () => newSet()),
        };
      };

      return {
        ...initialState(),

        // ── 카탈로그 ──
        addExercise: (x) => {
          const id = 'c-' + uid();
          set((s) => {
            s.exercises.push({ ...x, id, custom: true });
          });
          return id;
        },
        updateExercise: (id, patch) =>
          set((s) => {
            const x = s.exercises.find((e) => e.id === id);
            if (x) Object.assign(x, patch);
          }),
        addVariant: (v) => {
          const id = `${v.exerciseId}:c-${uid()}`;
          set((s) => {
            s.variants.push({ ...v, id, custom: true });
          });
          return id;
        },
        updateVariant: (id, patch) =>
          set((s) => {
            const v = s.variants.find((x) => x.id === id);
            if (v) Object.assign(v, patch);
          }),
        changeVariantUnit: (id, unit, convert) =>
          set((s) => {
            const v = s.variants.find((x) => x.id === id);
            if (!v) return;
            const from = v.unit ?? 'kg';
            v.unit = unit;
            if (!convert || from === unit || from === 'level' || unit === 'level') return;
            const conv = (w: number | null) => convertWeight(w, from, unit);
            for (const w of s.workouts) for (const e of w.exercises) if (e.variantId === id) for (const st of e.sets) st.weight = conv(st.weight);
            for (const r of s.routines) for (const it of r.items) if (it.variantId === id) for (const p of it.sets) p.weight = conv(p.weight);
          }),

        // ── 헬스장 ──
        addGym: (name) => {
          const id = 'g-' + uid();
          set((s) => {
            s.gyms.push({ id, name: name.trim() });
          });
          return id;
        },
        renameGym: (id, name) =>
          set((s) => {
            const g = s.gyms.find((x) => x.id === id);
            if (g) g.name = name.trim();
          }),
        deleteGym: (id) =>
          set((s) => {
            s.gyms = s.gyms.filter((g) => g.id !== id);
            for (const v of s.variants) if (v.gymId === id) v.gymId = null;
            if (s.settings.lastGymId === id) s.settings.lastGymId = null;
            if (s.active?.gymId === id) s.active.gymId = null;
            // 지난 기록의 gymId 는 남겨 둡니다(이름만 사라짐).
          }),

        // ── 루틴 ──
        saveRoutine: (r) =>
          set((s) => {
            const i = s.routines.findIndex((x) => x.id === r.id);
            if (i >= 0) s.routines[i] = r;
            else s.routines.unshift(r);
          }),
        deleteRoutine: (id) =>
          set((s) => {
            s.routines = s.routines.filter((r) => r.id !== id);
            // 프로그램에서 이 루틴을 쓰던 칸은 휴식으로
            for (const p of s.programs ?? []) p.days = p.days.map((d) => (d === id ? null : d));
            s.plans = (s.plans ?? []).filter((p) => p.routineId !== id);
          }),
        // ── 체성분 ──
        saveBodyLog: (b) =>
          set((s) => {
            const rest = (s.bodyLogs ?? []).filter((x) => x.id !== b.id);
            s.bodyLogs = [b, ...rest].sort((x, y) => y.at - x.at);
          }),
        deleteBodyLog: (id) =>
          set((s) => {
            s.bodyLogs = (s.bodyLogs ?? []).filter((x) => x.id !== id);
          }),
        // ── 프로그램 ──
        saveProgram: (p) =>
          set((s) => {
            if (!s.programs) s.programs = [];
            const i = s.programs.findIndex((x) => x.id === p.id);
            // 진행 중인 프로그램의 칸 수가 바뀌면 이번 사이클은 새로 셈
            if (i >= 0 && s.programs[i].days.length !== p.days.length && s.settings.program?.id === p.id) delete s.settings.program.cycle;
            if (i >= 0) s.programs[i] = p;
            else s.programs.unshift(p);
            pruneProgramOnly(s);
          }),
        deleteProgram: (id) =>
          set((s) => {
            s.programs = (s.programs ?? []).filter((p) => p.id !== id);
            if (s.settings.program?.id === id) s.settings.program = null;
            s.programCycles = (s.programCycles ?? []).filter((c) => c.programId !== id);
            pruneProgramOnly(s);
          }),
        skipProgramSlot: () => {
          const st = get();
          const routines = new Map(st.routines.map((r) => [r.id, r]));
          const plan = programToday(st.settings.program, st.programs ?? [], routines, st.workouts, st.settings.weekStart);
          if (!plan || plan.weekly || !st.settings.program) return;
          const r = markSlot(st.settings.program, plan.program, routines, st.settings.weekStart, plan.idx, 'skip', yesterday(), undefined);
          set((s) => {
            s.settings.program = r.progress;
            if (r.results.length) s.programCycles = [...r.results.reverse(), ...(s.programCycles ?? [])];
          });
        },
        settleProgram: () => {
          const st = get();
          const prog = st.settings.program;
          const p = prog && (st.programs ?? []).find((x) => x.id === prog.id);
          if (!prog || !p) return;
          const r = settleCycle(prog, p, new Map(st.routines.map((x) => [x.id, x])), st.settings.weekStart);
          if (r.progress === prog && !r.result) return;
          set((s) => {
            s.settings.program = r.progress;
            if (r.result) s.programCycles = [r.result, ...(s.programCycles ?? [])];
          });
        },
        routineFromWorkout: (workoutId, name) => {
          const w = get().workouts.find((x) => x.id === workoutId);
          const id = 'r-' + uid();
          if (!w) return id;
          const items: RoutineItem[] = w.exercises.map((x) => ({
            id: uid(),
            exerciseId: x.exerciseId,
            variantId: x.variantId,
            ...(x.grip ? { grip: x.grip } : {}),
            ...(x.superset ? { superset: x.superset } : {}),
            ...(x.supersetKind ? { supersetKind: x.supersetKind } : {}),
            restSec: x.restSec,
            sets: x.sets
              .filter((st) => st.done)
              .map((st) => ({
                weight: st.weight,
                reps: st.reps,
                time: st.time,
                ...(st.kind !== 'normal' ? { kind: st.kind } : {}),
                ...(st.tags?.length ? { tags: [...st.tags] } : {}),
              })),
          }));
          set((s) => {
            s.routines.unshift({ id, name, items, createdAt: Date.now() });
          });
          return id;
        },

        // ── 진행 중 운동 ──
        startWorkout: (opts = {}) =>
          set((s) => {
            if (s.active) return;
            const gymId = s.settings.lastGymId && s.gyms.some((g) => g.id === s.settings.lastGymId) ? s.settings.lastGymId : null;
            const now = opts.at?.startedAt ?? Date.now();
            const w: Workout = {
              id: 'w-' + uid(),
              name: defaultWorkoutName(now),
              startedAt: now,
              gymId,
              routineId: null,
              exercises: [],
            };
            if (opts.at) w.endedAt = opts.at.endedAt;
            if (opts.planId) w.planId = opts.planId;
            // 먼저 넣어 두어야 아래에서 기구·이전 기록을 고를 때 날짜 기준이 맞음
            s.active = w;
            // 체중은 지난번 기록 값을 미리 채워 둠 (운동 화면에서 바로 고칠 수 있음)
            const lastBw = latestBodyweight(history(s));
            const lastW = history(s).find((x) => x.bodyweightKg != null);
            const lastBody = (s.bodyLogs ?? []).find((b) => b.weightKg != null);
            if (lastBody && (!lastW || lastBody.at > lastW.startedAt)) w.bodyweightKg = lastBody.weightKg;
            else if (lastBw) w.bodyweightKg = lastBw;
            const routine = opts.routineId ? s.routines.find((r) => r.id === opts.routineId) : undefined;
            const copy = opts.copyOf ? s.workouts.find((x) => x.id === opts.copyOf) : undefined;
            if (routine) {
              w.name = routine.name;
              w.routineId = routine.id;
              routine.lastUsedAt = Date.now();
              for (const item of routine.items) {
                const e = makeEntry(s, item.exerciseId, gymId, item.variantId, item.grip);
                e.restSec = item.restSec;
                if (item.superset) e.superset = item.superset;
                if (item.supersetKind) e.supersetKind = item.supersetKind;
                // 루틴에 적힌 무게는 루틴의 기본 기구 기준입니다. 오늘 다른 기구라면 무게는 비우고
                // 그 기구의 이전 기록(회색 힌트)을 보여 줍니다.
                const sameMachine = e.variantId === item.variantId && (!item.grip || e.grip === item.grip);
                e.sets = (item.sets.length ? item.sets : [{ weight: null, reps: null, time: null }]).map((p) =>
                  newSet({
                    weight: sameMachine ? p.weight : null,
                    reps: p.reps,
                    time: p.time,
                    kind: p.kind ?? 'normal',
                    ...(p.tags?.length ? { tags: [...p.tags] } : {}),
                  }),
                );
                w.exercises.push(e);
              }
            } else if (copy) {
              w.name = copy.name;
              w.routineId = copy.routineId;
              for (const x of copy.exercises) {
                const e = makeEntry(s, x.exerciseId, gymId, x.variantId, x.grip);
                e.restSec = x.restSec;
                if (x.superset) e.superset = x.superset;
                if (x.supersetKind) e.supersetKind = x.supersetKind;
                e.sets = x.sets.filter((st) => st.done).map((st) => newSet({ kind: st.kind, ...(st.tags?.length ? { tags: [...st.tags] } : {}) }));
                if (e.sets.length === 0) e.sets = [newSet()];
                w.exercises.push(e);
              }
            }
          }),
        setActiveTime: (startedAt, endedAt) =>
          set((s) => {
            const a = s.active;
            if (!a) return;
            // 이름을 손대지 않았다면 바뀐 시간에 맞는 이름으로 (아침/오후/저녁 운동)
            if (a.name === defaultWorkoutName(a.startedAt)) a.name = defaultWorkoutName(startedAt);
            a.startedAt = startedAt;
            if (endedAt == null) delete a.endedAt;
            else a.endedAt = endedAt;
          }),
        setActiveGym: (gymId) =>
          set((s) => {
            if (!s.active) return;
            s.active.gymId = gymId;
            s.settings.lastGymId = gymId;
            // 아직 한 세트도 안 한 운동은 새 헬스장 기준으로 기구를 다시 고릅니다.
            // 확신할 수 없으면(null) 비워서 다른 헬스장 기구에 기록이 섞이지 않게 합니다.
            for (const e of s.active.exercises) {
              if (e.sets.some((x) => x.done)) continue;
              const v = pickVariant(s.workouts, s.variants, e.exerciseId, gymId, null);
              if (v !== e.variantId) {
                e.variantId = v;
                for (const st of e.sets) st.weight = null;
              }
            }
          }),
        setActiveBodyweight: (kg) =>
          set((s) => {
            if (!s.active) return;
            if (kg && kg > 0) s.active.bodyweightKg = kg;
            else delete s.active.bodyweightKg;
          }),
        renameActive: (name) =>
          set((s) => {
            if (s.active) s.active.name = name;
          }),
        addExercises: (ids) =>
          set((s) => {
            if (!s.active) return;
            for (const id of ids) s.active.exercises.push(makeEntry(s, id, s.active.gymId));
          }),
        replaceEntry: (entryId, exerciseId) =>
          set((s) => {
            const list = s.active?.exercises;
            if (!list || !s.active) return;
            const i = list.findIndex((x) => x.id === entryId);
            if (i < 0) return;
            const old = list[i];
            const fresh = makeEntry(s, exerciseId, s.active.gymId);
            fresh.restSec = old.restSec;
            // 슈퍼세트 자리는 새 운동이 이어받음
            if (old.superset) fresh.superset = old.superset;
            if (old.supersetKind) fresh.supersetKind = old.supersetKind;
            if (old.sets.some((x) => x.done)) {
              old.sets = old.sets.filter((x) => x.done);
              list.splice(i + 1, 0, fresh);
            } else {
              list[i] = fresh;
            }
          }),
        removeEntry: (entryId) =>
          set((s) => {
            if (s.active) s.active.exercises = normalizeSupersets(s.active.exercises.filter((x) => x.id !== entryId));
          }),
        moveEntry: (entryId, dir) =>
          set((s) => {
            const list = s.active?.exercises;
            if (!list) return;
            const i = list.findIndex((x) => x.id === entryId);
            const j = i + dir;
            if (i < 0 || j < 0 || j >= list.length) return;
            [list[i], list[j]] = [list[j], list[i]];
            s.active!.exercises = normalizeSupersets(list);
          }),
        reorderEntries: (ids) =>
          set((s) => {
            if (!s.active) return;
            const byId = new Map(s.active.exercises.map((x) => [x.id, x]));
            const next = ids.map((id) => byId.get(id)).filter((x): x is WorkoutExercise => !!x);
            // 목록에 없던 항목(그 사이 추가된 운동)은 뒤에 붙임
            for (const x of s.active.exercises) if (!ids.includes(x.id)) next.push(x);
            s.active.exercises = normalizeSupersets(next);
          }),
        linkSuperset: (entryId, kind) =>
          set((s) => {
            if (s.active) s.active.exercises = linkWithNext(s.active.exercises, entryId, kind);
          }),
        setSupersetKind: (entryId, kind) =>
          set((s) => {
            if (s.active) s.active.exercises = setGroupKind(s.active.exercises, entryId, kind);
          }),
        unlinkSuperset: (entryId) =>
          set((s) => {
            if (s.active) s.active.exercises = unlinkSuperset(s.active.exercises, entryId);
          }),
        setEntryVariant: (entryId, variantId) =>
          set((s) => {
            const e = entry(s, entryId);
            if (!e) return;
            const changed = e.variantId !== variantId;
            e.variantId = variantId;
            // 기구가 바뀌면 아직 완료 안 한 세트의 무게는 의미가 없어지므로 비웁니다.
            if (changed) for (const st of e.sets) if (!st.done) st.weight = null;
          }),
        setEntryGrip: (entryId, grip) =>
          set((s) => {
            const e = entry(s, entryId);
            if (!e || (e.grip ?? null) === (grip ?? null)) return;
            if (grip) e.grip = grip;
            else delete e.grip;
            // 그립이 바뀌면 무게감이 달라지므로 아직 안 한 세트의 무게는 비움 (이전 기록도 그 그립 기준으로 바뀜)
            for (const st of e.sets) if (!st.done) st.weight = null;
          }),
        setEntryRest: (entryId, sec) =>
          set((s) => {
            const e = entry(s, entryId);
            if (e) e.restSec = sec;
          }),
        setEntryNote: (entryId, note) =>
          set((s) => {
            const e = entry(s, entryId);
            if (e) e.note = note;
          }),
        addSet: (entryId) =>
          set((s) => {
            const e = entry(s, entryId);
            if (!e) return;
            // 드롭 세트 다음에 새 세트를 넣으면 드롭 전 본 세트 값을 따름
            const last = [...e.sets].reverse().find((x) => x.kind !== 'drop') ?? e.sets[e.sets.length - 1];
            e.sets.push(newSet(last ? { weight: last.weight, reps: last.reps, time: last.time } : {}));
          }),
        addDropSet: (entryId, afterSetId) =>
          set((s) => {
            const e = entry(s, entryId);
            if (!e) return;
            let i = e.sets.findIndex((x) => x.id === afterSetId);
            if (i < 0) return;
            while (e.sets[i + 1]?.kind === 'drop') i++;
            // 무게는 비워 두면 앞 세트의 약 80%가 힌트로 보이고, 완료할 때 그 값으로 채워짐
            e.sets.splice(i + 1, 0, newSet({ kind: 'drop' }));
          }),
        removeSet: (entryId, setId) =>
          set((s) => {
            const e = entry(s, entryId);
            if (e) e.sets = e.sets.filter((x) => x.id !== setId);
          }),
        updateSet: (entryId, setId, patch) =>
          set((s) => {
            const st = entry(s, entryId)?.sets.find((x) => x.id === setId);
            if (st) Object.assign(st, patch);
          }),
        toggleSet: (entryId, setId) => {
          let nowDone = false;
          set((s) => {
            const e = entry(s, entryId);
            const st = e?.sets.find((x) => x.id === setId);
            if (!e || !st) return;
            if (!st.done) {
              // 빈 칸이면 이전 기록(같은 기구) 값으로 채웁니다.
              // (화면의 회색 힌트와 같은 순서: 지난번 같은 세트 → 바로 위 세트 → 지난번 마지막 세트)
              const idx = e.sets.indexOf(st);
              const prevSets =
                findPrevious(history(s), e.exerciseId, e.variantId, e.grip, s.active?.routineId)?.entry.sets.filter((x) => x.done) ?? [];
              const prev = prevSets[idx];
              const last = prevSets[prevSets.length - 1];
              const above = e.sets[idx - 1];
              if (st.kind === 'drop') {
                // 드롭 세트: 지난번에도 이 자리가 드롭이었으면 그 값, 아니면 바로 앞 세트의 약 80%
                const unit = e.variantId ? s.variants.find((v) => v.id === e.variantId)?.unit : undefined;
                const same = prev?.kind === 'drop' ? prev : undefined;
                if (st.weight == null) st.weight = same?.weight ?? dropWeight(above?.weight, unit);
                if (st.reps == null) st.reps = same?.reps ?? above?.reps ?? null;
              }
              if (st.weight == null) st.weight = prev?.weight ?? above?.weight ?? last?.weight ?? null;
              if (st.reps == null) st.reps = prev?.reps ?? above?.reps ?? last?.reps ?? null;
              if (st.time == null) st.time = prev?.time ?? above?.time ?? last?.time ?? null;
            }
            st.done = !st.done;
            nowDone = st.done;
          });
          return nowDone;
        },
        finishWorkout: () => {
          const a = get().active;
          if (!a) return null;
          const exercises = a.exercises
            .map((e) => ({ ...e, sets: e.sets.filter((x) => x.done) }))
            .filter((e) => e.sets.length > 0);
          if (exercises.length === 0) return null;
          // 지난 날짜로 기록한 운동은 정해 둔 끝 시각, 아니면 지금
          const done: Workout = { ...a, exercises, endedAt: a.endedAt ?? Date.now() };
          // 진행 중인 프로그램의 오늘 차례 루틴이면 그 칸을 완료로 (휴식일 운동·다른 루틴·지난 날짜 기록은 사이클에 안 넣음)
          const st = get();
          const now = Date.now();
          let moved: ReturnType<typeof markSlot> | null = null;
          if (st.settings.program && done.routineId && dayKey(done.endedAt!) === dayKey(now)) {
            const routines = new Map(st.routines.map((r) => [r.id, r]));
            const plan = programToday(st.settings.program, st.programs ?? [], routines, st.workouts, st.settings.weekStart, now);
            if (plan && !plan.doneToday && plan.routine?.id === done.routineId) {
              moved = markSlot(st.settings.program, plan.program, routines, st.settings.weekStart, plan.idx, 'done', done.endedAt!, done.id, now);
              done.programSlot = { programId: plan.program.id, idx: plan.idx };
            }
          }
          set((s) => {
            if (moved) {
              s.settings.program = moved.progress;
              if (moved.results.length) s.programCycles = [...moved.results.reverse(), ...(s.programCycles ?? [])];
            }
            s.workouts = sortWorkouts([done, ...s.workouts]);
            s.active = null;
            s.rest = null;
            if (done.gymId) s.settings.lastGymId = done.gymId;
            // 예약한 운동을 했으면 예약을 지움 (예약으로 시작했거나, 그날 같은 루틴을 했으면)
            const dk = dayKey(done.startedAt);
            s.plans = (s.plans ?? []).filter((p) => p.id !== done.planId && !(p.date === dk && done.routineId && p.routineId === done.routineId));
          });
          return done.id;
        },
        savePlan: (p) =>
          set((s) => {
            if (!s.plans) s.plans = [];
            const i = s.plans.findIndex((x) => x.id === p.id);
            if (i >= 0) s.plans[i] = p;
            else s.plans.push(p);
          }),
        deletePlan: (id) =>
          set((s) => {
            s.plans = (s.plans ?? []).filter((p) => p.id !== id);
          }),
        discardWorkout: () =>
          set((s) => {
            s.active = null;
            s.rest = null;
          }),
        setWorkoutShare: (id, share) =>
          set((s) => {
            const w = s.workouts.find((x) => x.id === id);
            if (!w) return;
            if (share === undefined) delete w.share;
            else w.share = share;
          }),
        addImported: (x) =>
          set((s) => {
            s.exercises.push(...x.exercises);
            s.variants.push(...x.variants);
            s.routines.unshift(...x.routines);
            if (x.program) {
              if (!s.programs) s.programs = [];
              s.programs.unshift(x.program);
            }
          }),
        setRoutineShared: (id, shared) =>
          set((s) => {
            const r = s.routines.find((x) => x.id === id);
            if (!r) return;
            if (shared) r.shared = true;
            else delete r.shared;
          }),
        setWorkoutReview: (id, review, note) =>
          set((s) => {
            const w = s.workouts.find((x) => x.id === id);
            if (!w) return;
            if (review && Object.keys(review).length) w.review = review;
            else delete w.review;
            if (note !== undefined) {
              if (note.trim()) w.note = note;
              else delete w.note;
            }
          }),
        updateWorkout: (w) =>
          set((s) => {
            s.workouts = sortWorkouts(s.workouts.map((x) => (x.id === w.id ? w : x)));
          }),
        deleteWorkout: (id) =>
          set((s) => {
            s.workouts = s.workouts.filter((w) => w.id !== id);
          }),

        // ── 휴식 타이머 ──
        startRest: (sec, label) =>
          set((s) => {
            s.rest = sec > 0 ? { endAt: Date.now() + sec * 1000, total: sec, label } : null;
          }),
        adjustRest: (delta) =>
          set((s) => {
            if (!s.rest) return;
            s.rest.endAt += delta * 1000;
            s.rest.total = Math.max(1, s.rest.total + delta);
            if (s.rest.endAt <= Date.now()) s.rest = null;
          }),
        stopRest: () =>
          set((s) => {
            s.rest = null;
          }),

        // ── 설정/데이터 ──
        updateSettings: (patch) =>
          set((s) => {
            Object.assign(s.settings, patch);
          }),
        importData: (data) =>
          set(() => {
            const base = initialState();
            const merged = mergeSeed({
              ...base,
              ...data,
              settings: { ...base.settings, ...(data.settings ?? {}) },
              workouts: sortWorkouts(data.workouts ?? []),
              rest: null,
            } as DataState);
            return merged;
          }),
        resetAll: () => set(() => initialState()),
      };
    }),
    {
      name: 'machinelog-v1',
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: (s): DataState => ({
        exercises: s.exercises,
        variants: s.variants,
        gyms: s.gyms,
        routines: s.routines,
        programs: s.programs,
        bodyLogs: s.bodyLogs,
        programCycles: s.programCycles,
        plans: s.plans,
        workouts: s.workouts,
        active: s.active,
        rest: s.rest,
        settings: s.settings,
        seedVersion: s.seedVersion,
      }),
      merge: (persisted, current) => {
        const p = persisted as Partial<DataState> | undefined;
        if (!p) return current;
        const next = { ...current, ...p, settings: { ...current.settings, ...(p.settings ?? {}) } };
        return (p.seedVersion ?? 0) < SEED_VERSION ? { ...next, ...mergeSeed(next) } : next;
      },
    },
  ),
);

export function exportData(): string {
  const s = useStore.getState();
  const data: DataState & { app: string; exportedAt: string } = {
    app: 'machinelog',
    exportedAt: new Date().toISOString(),
    exercises: s.exercises,
    variants: s.variants,
    gyms: s.gyms,
    routines: s.routines,
    programs: s.programs,
    bodyLogs: s.bodyLogs,
    programCycles: s.programCycles,
    plans: s.plans,
    workouts: s.workouts,
    active: s.active,
    rest: null,
    settings: s.settings,
    seedVersion: s.seedVersion,
  };
  return JSON.stringify(data, null, 2);
}

// ─── 자주 쓰는 셀렉터 훅 ─────────────────────────────────────
export function useMaps() {
  const exercises = useStore((s) => s.exercises);
  const variants = useStore((s) => s.variants);
  const gyms = useStore((s) => s.gyms);
  return useMemo(
    () => ({
      ex: new Map(exercises.map((x) => [x.id, x])),
      v: new Map(variants.map((x) => [x.id, x])),
      gym: new Map(gyms.map((x) => [x.id, x])),
      tracks: Object.fromEntries(exercises.map((x) => [x.id, x.track])) as Record<string, Exercise['track']>,
    }),
    [exercises, variants, gyms],
  );
}
