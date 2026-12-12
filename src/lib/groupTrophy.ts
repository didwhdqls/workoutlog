import type { Levels, Part, PoseKey } from '../character/types';

/** 포즈마다 보는 근육 (1등 🏆 정할 때) */
const JUDGE: Record<Exclude<PoseKey, 'relax'>, Part[]> = {
  fdb: ['biceps', 'delts'],
  fls: ['lats'],
  sc: ['chest', 'biceps'],
  bdb: ['lats', 'biceps', 'hamstrings', 'calves'],
  mm: ['chest', 'delts', 'forearms'],
  ant: ['abs', 'quads'],
};

/** 그 포즈 점수 (앱도미널 앤 싸이는 체지방이 빠진 만큼 더) */
export function poseScore(pose: PoseKey, lv: Levels, lean = 0) {
  if (pose === 'relax') return 0;
  const s = JUDGE[pose].reduce((n, p) => n + (lv[p] ?? 0), 0);
  return pose === 'ant' ? s + lean * 3 : s;
}

/** 1등들 (공동 1등 포함). 아무도 근육이 없으면 없음 */
export function poseWinners(pose: PoseKey, members: { lv: Levels; lean?: number }[]): number[] {
  const scores = members.map((m) => poseScore(pose, m.lv, m.lean));
  const best = Math.max(0, ...scores);
  if (best <= 0.05) return [];
  return scores.flatMap((s, i) => (Math.abs(s - best) < 0.01 ? [i] : []));
}
