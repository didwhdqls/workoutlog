import type { DataState } from '../store';
import type { SetTag } from '../types';
import { buildSeed, SEED_V21_MOVE, SEED_V4_HIDDEN, SEED_VERSION, T_BAR_STAND } from './seed';

/** 기본 카탈로그에 새로 추가된 운동/기구를 기존 사용자 데이터에 합칩니다. (기존 항목은 건드리지 않음) */
export function mergeSeed(state: DataState): DataState {
  const seed = buildSeed();
  const exercises = [...state.exercises];
  const exIds = new Set(exercises.map((x) => x.id));
  const vIds = new Set(state.variants.map((x) => x.id));
  // 새 기본 운동은 목록 맨 끝이 아니라 시드에서 바로 앞 운동 뒤에 끼워 넣음 (예: 로우 로우 → 하이 로우 다음)
  seed.exercises.forEach((x, i) => {
    if (exIds.has(x.id)) return;
    const at = i > 0 ? exercises.findIndex((y) => y.id === seed.exercises[i - 1].id) : -1;
    if (at < 0) exercises.push(x);
    else exercises.splice(at + 1, 0, x);
    exIds.add(x.id);
  });
  let variants = [...state.variants, ...seed.variants.filter((x) => !vIds.has(x.id))];

  // v4: 가슴 패드형 T바 머신을 '머신 T바 로우'로 분리.
  // 예전 T바 로우의 브랜드 머신은 기록·루틴·진행 중 운동에 쓰인 적이 없을 때만 숨김 (쓴 기록은 그대로 둠)
  if ((state.seedVersion ?? 0) < 4) {
    const used = new Set<string>();
    for (const w of state.workouts) for (const e of w.exercises) if (e.variantId) used.add(e.variantId);
    for (const e of state.active?.exercises ?? []) if (e.variantId) used.add(e.variantId);
    for (const r of state.routines) for (const it of r.items) if (it.variantId) used.add(it.variantId);
    variants = variants.map((v) => {
      if (SEED_V4_HIDDEN.includes(v.id) && !v.archived && !used.has(v.id)) return { ...v, archived: true };
      if (v.id === 't-bar-row:m-generic-plate' && !v.model) return { ...v, model: T_BAR_STAND };
      return v;
    });
  }

  // v5: 이름 변경. 사용자가 직접 바꾼 이름은 그대로 둠
  const exercisesOut =
    (state.seedVersion ?? 0) < 5
      ? exercises.map((x) => (x.id === 'machine-t-bar-row' && x.name === '머신 T바 로우' ? { ...x, name: '체스트 서포티드 T바 로우' } : x))
      : exercises;

  // v18: 승모를 어깨에서 등으로. 슈러그와 '승모'를 주 부위로 고른 운동은 등 운동으로 옮김
  const exercisesV18 =
    (state.seedVersion ?? 0) < 18
      ? exercisesOut.map((x) => (x.muscle === 'shoulders' && (x.id === 'shrug' || x.sub === 'traps') ? { ...x, muscle: 'back' as const } : x))
      : exercisesOut;

  // v21: 스쿼트 프레스를 별도 운동으로. 예전 스쿼트 기구(v20)로 남긴 기록·루틴은 새 운동으로 옮기고 예전 기구는 지움
  let { workouts, routines, active } = state;
  if ((state.seedVersion ?? 0) < 21) {
    const moveEntry = <T extends { exerciseId: string; variantId: string | null }>(e: T): T => {
      const to = e.variantId ? SEED_V21_MOVE[e.variantId] : undefined;
      return to ? { ...e, exerciseId: 'squat-press', variantId: to } : e;
    };
    workouts = workouts.map((w) => ({ ...w, exercises: w.exercises.map(moveEntry) }));
    routines = routines.map((r) => ({ ...r, items: r.items.map(moveEntry) }));
    if (active) active = { ...active, exercises: active.exercises.map(moveEntry) };
    variants = variants.filter((v) => !SEED_V21_MOVE[v.id]);
  }

  // v24: 예전 세트 종류 failure·restpause → 일반 세트 + 표시
  if ((state.seedVersion ?? 0) < 24) {
    const fix = <T extends { kind?: string; tags?: SetTag[] }>(s: T): T => {
      if (s.kind !== 'failure' && s.kind !== 'restpause') return s;
      const tag = s.kind as SetTag;
      return { ...s, kind: 'normal', tags: [...(s.tags ?? []).filter((t) => t !== tag), tag] };
    };
    workouts = workouts.map((w) => ({ ...w, exercises: w.exercises.map((e) => ({ ...e, sets: e.sets.map(fix) })) }));
    routines = routines.map((r) => ({ ...r, items: r.items.map((it) => ({ ...it, sets: it.sets.map(fix) })) }));
    if (active) active = { ...active, exercises: active.exercises.map((e) => ({ ...e, sets: e.sets.map(fix) })) };
  }

  // v27: 데드리프트는 하체(햄스트링) 운동, 등은 보조. 사용자가 다른 부위로 바꿔 둔 건 그대로
  const exercisesV27 =
    (state.seedVersion ?? 0) < 27
      ? exercisesV18.map((x) => (x.id === 'deadlift' && x.muscle === 'back' ? { ...x, muscle: 'legs' as const, sub: undefined } : x))
      : exercisesV18;

  return { ...state, exercises: exercisesV27, variants, workouts, routines, active, seedVersion: SEED_VERSION };
}
