import type { Levels, Part, PoseKey } from '../character/types';

/**
 * 포즈마다 보는 근육과 비중 (순위 정할 때).
 * 주인공 근육은 2~3, 같이 보이는 부위는 0.3~1.
 * 전면 포즈는 앞쪽(가슴·복근·대퇴사두 등), 백 포즈는 뒤쪽(둔근·햄스트링·종아리 등)도 같이 봄.
 * lean: 체지방이 빠진 정도(0~1)에 곱하는 점수
 */
type Judge = { parts: Partial<Record<Part, number>>; lean?: number };
export const JUDGE: Record<Exclude<PoseKey, 'relax'>, Judge> = {
  // 라인업: 앞에서 보이는 부위만 고르게 + 체지방
  lu: { parts: { lats: 1, upperBack: 0.5, delts: 1, chest: 1, abs: 1, quads: 1.5, biceps: 0.5, triceps: 0.5, forearms: 0.3 }, lean: 3 },
  fdb: { parts: { biceps: 3, delts: 2, chest: 0.5, lats: 0.5, upperBack: 0.3, abs: 0.5, quads: 1, forearms: 0.3, calves: 0.3 } },
  fls: { parts: { lats: 3, upperBack: 0.5, delts: 1, chest: 1, abs: 0.5, quads: 1, biceps: 0.3, calves: 0.3 } },
  sc: { parts: { chest: 3, biceps: 2, delts: 1, triceps: 0.5, quads: 0.5, calves: 0.5, abs: 0.3 } },
  bdb: { parts: { lats: 1.5, upperBack: 1.5, biceps: 2, delts: 1, hamstrings: 1.5, glutes: 1, calves: 1, triceps: 0.5 } },
  bls: { parts: { lats: 3, upperBack: 1, delts: 1, glutes: 0.5, hamstrings: 1, calves: 0.5, triceps: 0.5 } },
  st: { parts: { triceps: 3, chest: 1, delts: 1, quads: 0.5, hamstrings: 0.5, calves: 0.5, abs: 0.3 } },
  ant: { parts: { abs: 3, quads: 2, chest: 0.3, delts: 0.3 }, lean: 6 },
  mm: { parts: { chest: 2, delts: 2, forearms: 1.5, biceps: 1, triceps: 1, upperBack: 1, lats: 0.5, abs: 0.5, quads: 1 } },
};

/** 그 포즈 점수 */
export function poseScore(pose: PoseKey, lv: Levels, lean = 0) {
  if (pose === 'relax') return 0;
  const j = JUDGE[pose];
  let s = 0;
  for (const [p, w] of Object.entries(j.parts) as [Part, number][]) s += (lv[p] ?? 0) * w;
  return s + (j.lean ?? 0) * lean;
}

/** 점수 → 순위 (1~3등, 그 밖이나 점수 거의 0은 0). 동점이면 같은 순위 (1·1·3등) */
function ranksOf(scores: number[], min = 0.05, eps = 0.01): number[] {
  return scores.map((s) => {
    if (s <= min) return 0;
    const rank = 1 + scores.filter((o) => o - s >= eps).length;
    return rank <= 3 ? rank : 0;
  });
}

/** 멤버마다 그 포즈 순위 */
export function poseRanks(pose: PoseKey, members: { lv: Levels; lean?: number }[]): number[] {
  return ranksOf(members.map((m) => poseScore(pose, m.lv, m.lean)));
}

/** 그 포즈 만점 (모든 부위 3단계 + 체지방 최대) */
const maxScore = (j: Judge) => Object.values(j.parts).reduce((n, w) => n + 3 * (w ?? 0), 0) + (j.lean ?? 0);

/**
 * 종합 점수: 포즈마다 만점 대비 비율(0~1)을 더함 → 모든 포즈가 같은 비중.
 * (포즈 9개면 0~9)
 */
export function overallScore(lv: Levels, lean = 0) {
  return (Object.keys(JUDGE) as (keyof typeof JUDGE)[]).reduce((n, k) => n + poseScore(k, lv, lean) / maxScore(JUDGE[k]), 0);
}

export function overallRanks(members: { lv: Levels; lean?: number }[]): number[] {
  return ranksOf(members.map((m) => overallScore(m.lv, m.lean)), 0.01, 0.002);
}
