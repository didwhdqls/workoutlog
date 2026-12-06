import type { Grip, Program, ProgramCycle, ProgramCycleResult, SetEntry, TrackType, Workout } from '../types';
import { topSet } from './stats';

/**
 * 프로그램 사이클별 점진적 과부하 추적.
 * 같은 칸(예: 1일차 Push)의 같은 운동·같은 기구·같은 그립끼리, 지난 사이클의 탑 세트와 비교합니다.
 * - 무게가 같으면 반복 수로, 무게와 반복 수가 같은 쪽으로 움직이면 그 방향으로,
 *   엇갈리면 추정 1RM(±1% 안은 유지)으로 판정
 * - 워밍업·드롭 세트는 빼고 비교
 * 칸 정보(programSlot)가 있는 운동만 씁니다 (사이클 기록을 넣은 업데이트 이후 운동부터).
 */

export type Trend = 'up' | 'same' | 'down';
export const TREND_MARK: Record<Trend, string> = { up: '▲', same: '=', down: '▼' };
export const TREND_LABEL: Record<Trend, string> = { up: '향상', same: '유지', down: '하락' };

interface Point {
  /** 칸#운동|기구|그립 */
  key: string;
  idx: number;
  exerciseId: string;
  variantId: string | null;
  grip?: Grip;
  top: SetEntry;
}

export interface CycleBlock {
  /** 끝난 사이클 기록 (진행 중인 사이클이면 null) */
  result: ProgramCycleResult | null;
  start: number;
  workouts: Workout[];
  points: Map<string, Point>;
}

export interface BlockSummary {
  up: number;
  same: number;
  down: number;
  compared: number;
}

export interface ExTrend {
  key: string;
  idx: number;
  exerciseId: string;
  variantId: string | null;
  grip?: Grip;
  /** 사이클 번호(블록 순서)와 그때의 탑 세트. 오래된 순 */
  points: { block: number; top: SetEntry }[];
  last: Trend | null;
  /** 최근 3번 비교에서 한 번도 향상이 없음 */
  stagnant: boolean;
}

export interface OverloadReport {
  /** 오래된 순. 마지막이 진행 중인 사이클일 수 있음 */
  blocks: CycleBlock[];
  summaries: BlockSummary[];
  exercises: ExTrend[];
  /** 마지막으로 끝난 사이클에 하락이 많고 (돌아보기 피로·컨디션도 나쁨) → 디로드 고려 */
  deload: boolean;
}

const tOf = (w: Workout) => w.endedAt ?? w.startedAt;
const exKey = (e: { exerciseId: string; variantId: string | null; grip?: Grip }) => `${e.exerciseId}|${e.variantId ?? ''}|${e.grip ?? ''}`;
const score = (s: SetEntry, track: TrackType) =>
  track === 'time' ? s.time ?? 0 : track === 'reps' ? s.reps ?? 0 : (s.weight ?? 0) * 1000 + (s.reps ?? 0);

/** 비교에 쓸 세트: 완료한 본 세트 (워밍업·드롭 제외) */
const workSets = (sets: SetEntry[]) => sets.filter((s) => s.done && s.kind !== 'warmup' && s.kind !== 'drop');

function pointsOf(ws: Workout[], tracks: Record<string, TrackType>): Map<string, Point> {
  const out = new Map<string, Point>();
  for (const w of ws) {
    const idx = w.programSlot!.idx;
    for (const e of w.exercises) {
      const track = tracks[e.exerciseId] ?? 'weight';
      const top = topSet(workSets(e.sets), track);
      if (!top) continue;
      const key = `${idx}#${exKey(e)}`;
      const had = out.get(key);
      if (!had || score(top, track) > score(had.top, track))
        out.set(key, { key, idx, exerciseId: e.exerciseId, variantId: e.variantId, grip: e.grip, top });
    }
  }
  return out;
}

const epley = (w: number, r: number) => (r <= 1 ? w : w * (1 + r / 30));

/** 지난번(a) → 이번(b) */
export function compareTop(a: SetEntry, b: SetEntry, track: TrackType): Trend {
  const cmp = (x: number, y: number): Trend => (y > x ? 'up' : y < x ? 'down' : 'same');
  if (track === 'time') return cmp(a.time ?? 0, b.time ?? 0);
  if (track === 'reps') return cmp(a.reps ?? 0, b.reps ?? 0);
  const w0 = a.weight ?? 0;
  const w1 = b.weight ?? 0;
  const r0 = a.reps ?? 0;
  const r1 = b.reps ?? 0;
  if (w1 === w0) return cmp(r0, r1);
  if (w1 > w0 && r1 >= r0) return 'up';
  if (w1 < w0 && r1 <= r0) return 'down';
  const e0 = epley(w0, r0);
  const e1 = epley(w1, r1);
  if (!e0) return e1 > 0 ? 'up' : 'same';
  const ratio = e1 / e0;
  return ratio > 1.01 ? 'up' : ratio < 0.99 ? 'down' : 'same';
}

/** 프로그램의 사이클별 기록 (끝난 사이클 + 진행 중인 사이클) */
export function cycleBlocks(
  p: Program,
  results: ProgramCycleResult[],
  current: ProgramCycle | undefined,
  workouts: Workout[],
  tracks: Record<string, TrackType>,
): CycleBlock[] {
  const mine = workouts.filter((w) => w.programSlot?.programId === p.id);
  const used = new Set<string>();
  const blocks: CycleBlock[] = [];
  const finished = results.filter((r) => r.programId === p.id).sort((a, b) => a.start - b.start);
  for (const r of finished) {
    const ws = mine.filter((w) => !used.has(w.id) && tOf(w) >= r.start && tOf(w) <= r.end);
    ws.forEach((w) => used.add(w.id));
    blocks.push({ result: r, start: r.start, workouts: ws, points: pointsOf(ws, tracks) });
  }
  if (current && !current.closed) {
    const ws = mine.filter((w) => !used.has(w.id) && tOf(w) >= current.start);
    if (ws.length) blocks.push({ result: null, start: current.start, workouts: ws, points: pointsOf(ws, tracks) });
  }
  return blocks;
}

export function overloadReport(blocks: CycleBlock[], tracks: Record<string, TrackType>): OverloadReport {
  const summaries: BlockSummary[] = blocks.map(() => ({ up: 0, same: 0, down: 0, compared: 0 }));
  const byKey = new Map<string, ExTrend & { trends: Trend[] }>();
  blocks.forEach((b, bi) => {
    for (const pt of b.points.values()) {
      let t = byKey.get(pt.key);
      if (!t) {
        t = { key: pt.key, idx: pt.idx, exerciseId: pt.exerciseId, variantId: pt.variantId, grip: pt.grip, points: [], last: null, stagnant: false, trends: [] };
        byKey.set(pt.key, t);
      }
      const prev = t.points[t.points.length - 1];
      if (prev) {
        const tr = compareTop(prev.top, pt.top, tracks[pt.exerciseId] ?? 'weight');
        t.trends.push(tr);
        summaries[bi][tr]++;
        summaries[bi].compared++;
      }
      t.points.push({ block: bi, top: pt.top });
    }
  });
  const exercises: ExTrend[] = [...byKey.values()].map(({ trends, ...t }) => ({
    ...t,
    last: trends[trends.length - 1] ?? null,
    stagnant: trends.length >= 3 && trends.slice(-3).every((x) => x !== 'up'),
  }));

  // 디로드: 마지막으로 끝난 사이클 기준
  let deload = false;
  const li = blocks.map((b) => !!b.result).lastIndexOf(true);
  if (li >= 0) {
    const s = summaries[li];
    const reviews = blocks[li].workouts.map((w) => w.review).filter((r) => !!r);
    const avg = (k: 'fatigue' | 'condition') => {
      const xs = reviews.map((r) => r![k]).filter((x): x is NonNullable<typeof x> => x != null);
      return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
    };
    const fat = avg('fatigue');
    const cond = avg('condition');
    const badReview = (fat != null && fat >= 4) || (cond != null && cond <= 2);
    const share = s.compared ? s.down / s.compared : 0;
    deload = s.down >= 2 && share >= 0.3 && (badReview || share >= 0.5);
  }
  return { blocks, summaries, exercises, deload };
}

/** 방금 한 운동을 지난 사이클의 같은 칸 운동과 비교 */
export function vsLastCycle(w: Workout, workouts: Workout[], tracks: Record<string, TrackType>): BlockSummary | null {
  const slot = w.programSlot;
  if (!slot) return null;
  const prev = workouts.find(
    (x) => x.id !== w.id && x.programSlot?.programId === slot.programId && x.programSlot.idx === slot.idx && tOf(x) < tOf(w),
  );
  if (!prev) return null;
  const a = pointsOf([prev], tracks);
  const b = pointsOf([w], tracks);
  const s: BlockSummary = { up: 0, same: 0, down: 0, compared: 0 };
  for (const [k, pt] of b) {
    const old = a.get(k);
    if (!old) continue;
    s[compareTop(old.top, pt.top, tracks[pt.exerciseId] ?? 'weight')]++;
    s.compared++;
  }
  return s.compared ? s : null;
}

export const fmtSummary = (s: BlockSummary) => `향상 ${s.up} · 유지 ${s.same} · 하락 ${s.down}`;
