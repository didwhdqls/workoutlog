import { PARTS, type Levels, type Part, type PoseKey } from '../character/types';

/** 포즈마다 보는 근육 (순위 정할 때) */
const JUDGE: Record<Exclude<PoseKey, 'relax'>, Part[]> = {
  lu: PARTS.map((p) => p[0]),
  fdb: ['biceps', 'delts'],
  fls: ['lats'],
  sc: ['chest', 'biceps'],
  bdb: ['lats', 'biceps', 'hamstrings', 'calves'],
  bls: ['lats', 'delts'],
  st: ['triceps', 'chest', 'calves'],
  mm: ['chest', 'delts', 'forearms'],
  ant: ['abs', 'quads'],
};

/** 그 포즈 점수 (앱도미널 앤 싸이는 체지방이 빠진 만큼 더) */
export function poseScore(pose: PoseKey, lv: Levels, lean = 0) {
  if (pose === 'relax') return 0;
  const s = JUDGE[pose].reduce((n, p) => n + (lv[p] ?? 0), 0);
  return pose === 'ant' ? s + lean * 3 : s;
}

/** 멤버마다 순위 (1~3등, 그 밖이나 근육 없음은 0). 동점이면 같은 순위 (1·1·3등) */
export function poseRanks(pose: PoseKey, members: { lv: Levels; lean?: number }[]): number[] {
  const scores = members.map((m) => poseScore(pose, m.lv, m.lean));
  return scores.map((s) => {
    if (s <= 0.05) return 0;
    const rank = 1 + scores.filter((o) => o - s >= 0.01).length;
    return rank <= 3 ? rank : 0;
  });
}
