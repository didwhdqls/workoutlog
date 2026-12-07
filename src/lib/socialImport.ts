import { EQUIPMENT_ORDER, MUSCLE_ORDER, type Equipment, type Exercise, type MuscleGroup, type Program, type Routine, type RoutineItem, type TrackType, type Variant, type WeightUnit } from '../types';
import type { ProgramData, ShareDefs, ShareItem } from './socialApi';
import { uid } from './util';

/**
 * 친구가 공유한 루틴·프로그램을 내 것으로 복사.
 * 운동·기구는 id가 같은 게 있으면 그대로 쓰고(기본 운동), 없으면 이름·구성이 같은 걸 찾고,
 * 그래도 없으면 친구 것과 똑같이 새로 만듦 (헬스장 지정은 뺌).
 */
export interface ImportPlan {
  exercises: Exercise[];
  variants: Variant[];
  routines: Routine[];
  program?: Program;
}

interface Have {
  exercises: Exercise[];
  variants: Variant[];
}

const TRACKS: TrackType[] = ['weight', 'reps', 'time'];
const UNITS: WeightUnit[] = ['kg', 'lb', 'level'];
const norm = (t: string) => t.trim().toLowerCase().replace(/\s+/g, ' ');

function mapper(defs: ShareDefs, have: Have, plan: ImportPlan) {
  const exs = [...have.exercises];
  const vs = [...have.variants];
  const exDone = new Map<string, string | null>();
  const vDone = new Map<string, string | null>();

  const ex = (id: string): string | null => {
    if (exDone.has(id)) return exDone.get(id) ?? null;
    const def = defs.ex.find((x) => x.id === id);
    let out: string | null = null;
    if (exs.some((x) => x.id === id) && (!def || !id.startsWith('c-'))) out = id;
    else if (def) {
      const same = exs.filter((x) => norm(x.name) === norm(def.name));
      const pick = same.find((x) => !x.archived) ?? same[0];
      if (pick) out = pick.id;
      else {
        const x: Exercise = {
          id: 'c-' + uid(),
          name: def.name,
          muscle: (MUSCLE_ORDER as string[]).includes(def.muscle) ? (def.muscle as MuscleGroup) : 'other',
          track: (TRACKS as string[]).includes(def.track) ? (def.track as TrackType) : 'weight',
          ...(def.sub ? { sub: def.sub } : {}),
          ...(def.secondary ? { secondary: def.secondary } : {}),
          ...(def.unilateral != null ? { unilateral: def.unilateral } : {}),
          custom: true,
        };
        exs.push(x);
        plan.exercises.push(x);
        out = x.id;
      }
    }
    exDone.set(id, out);
    return out;
  };

  const variant = (id: string | null, exerciseId: string): string | null => {
    if (!id) return null;
    const key = id + '>' + exerciseId;
    if (vDone.has(key)) return vDone.get(key) ?? null;
    const def = defs.v.find((x) => x.id === id);
    let out: string | null = null;
    const local = vs.find((x) => x.id === id);
    if (local && local.exerciseId === exerciseId && (!def || !local.custom)) out = id;
    else if (def && (EQUIPMENT_ORDER as string[]).includes(def.equipment)) {
      const same = vs.filter(
        (x) =>
          x.exerciseId === exerciseId &&
          x.equipment === def.equipment &&
          (x.brand ?? '') === (def.brand ?? '') &&
          (x.loading ?? '') === (def.loading ?? '') &&
          (x.model ?? '') === (def.model ?? '') &&
          (x.label ?? '') === (def.label ?? '') &&
          x.unit === def.unit,
      );
      const pick = same.find((x) => !x.archived) ?? same[0];
      if (pick) out = pick.id;
      else {
        const v: Variant = {
          id: `${exerciseId}:c-${uid()}`,
          exerciseId,
          equipment: def.equipment as Equipment,
          unit: (UNITS as string[]).includes(def.unit) ? (def.unit as WeightUnit) : 'kg',
          gymId: null,
          ...(def.brand ? { brand: def.brand } : {}),
          ...(def.loading === 'plate' || def.loading === 'stack' ? { loading: def.loading } : {}),
          ...(def.model ? { model: def.model } : {}),
          ...(def.label ? { label: def.label } : {}),
          ...(def.perSide != null ? { perSide: def.perSide } : {}),
          custom: true,
        };
        vs.push(v);
        plan.variants.push(v);
        out = v.id;
      }
    }
    vDone.set(key, out);
    return out;
  };

  const items = (list: ShareItem[]): RoutineItem[] =>
    list.flatMap((it) => {
      const exerciseId = ex(it.exerciseId);
      if (!exerciseId) return [];
      return [
        {
          id: uid(),
          exerciseId,
          variantId: variant(it.variantId, exerciseId),
          ...(it.grip ? { grip: it.grip as RoutineItem['grip'] } : {}),
          sets: it.sets.map((s) => ({
            weight: s.weight,
            reps: s.reps,
            time: s.time,
            ...(s.kind === 'warmup' || s.kind === 'drop' || s.kind === 'normal' ? { kind: s.kind } : {}),
            ...(s.tags?.length ? { tags: s.tags.filter((t) => t === 'restpause' || t === 'failure') as ('restpause' | 'failure')[] } : {}),
          })),
          restSec: it.restSec,
          ...(it.superset ? { superset: it.superset } : {}),
          ...(it.supersetKind ? { supersetKind: it.supersetKind } : {}),
        },
      ];
    });

  return { items };
}

/** 이름이 겹치면 뒤에 (친구 닉네임) */
const uniqueName = (name: string, taken: string[], from: string) => (taken.some((t) => norm(t) === norm(name)) ? `${name} (${from})` : name);

export function planRoutineImport(
  data: { name: string; full: { items: ShareItem[]; defs: ShareDefs } },
  have: Have & { routines: Routine[] },
  from: string,
): ImportPlan {
  const plan: ImportPlan = { exercises: [], variants: [], routines: [] };
  const m = mapper(data.full.defs, have, plan);
  const taken = have.routines.filter((r) => !r.programOnly).map((r) => r.name);
  plan.routines.push({ id: 'r-' + uid(), name: uniqueName(data.name, taken, from), items: m.items(data.full.items), createdAt: Date.now() });
  return plan;
}

/** 프로그램 가져오기: 그 프로그램의 하루 운동은 '이 프로그램 전용' 루틴으로 */
export function planProgramImport(data: ProgramData, have: Have & { routines: Routine[]; programs: Program[] }, from: string): ImportPlan {
  const plan: ImportPlan = { exercises: [], variants: [], routines: [] };
  const m = mapper(data.defs, have, plan);
  const now = Date.now();
  const rs: Routine[] = data.routines.map((r) => ({ id: 'r-' + uid(), name: r.name, items: m.items(r.items), createdAt: now, programOnly: true }));
  plan.routines.push(...rs);
  const days = data.days.map((i) => (i != null && rs[i] ? rs[i].id : null));
  plan.program = {
    id: 'p-' + uid(),
    name: uniqueName(data.name, have.programs.map((p) => p.name), from),
    days,
    createdAt: now,
    ...(data.weeks && data.weeks >= 2 && days.length === data.weeks * 7 ? { weeks: data.weeks } : {}),
  };
  return plan;
}
