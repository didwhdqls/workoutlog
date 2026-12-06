import { useMemo, useState } from 'react';
import { dayLabel } from '../lib/program';
import { cycleBlocks, overloadReport, TREND_LABEL, TREND_MARK, type Trend } from '../lib/overload';
import { fmtSet, variantName } from '../lib/util';
import { useMaps, useStore } from '../store';
import type { Program } from '../types';

const TREND_COLOR: Record<Trend, string> = { up: 'var(--ok)', same: 'var(--text-3)', down: 'var(--danger)' };
const fmtDay = (ts: number) => {
  const d = new Date(ts);
  return `${d.getMonth() + 1}.${d.getDate()}`;
};

/** 프로그램 화면: 사이클별 기록과 운동별 점진적 과부하 */
export function ProgramHistory({ p }: { p: Program }) {
  const results = useStore((s) => s.programCycles);
  const progress = useStore((s) => s.settings.program);
  const workouts = useStore((s) => s.workouts);
  const routinesList = useStore((s) => s.routines);
  const gyms = useStore((s) => s.gyms);
  const weekStart = useStore((s) => s.settings.weekStart);
  const maps = useMaps();
  const [showAll, setShowAll] = useState(false);
  const current = progress?.id === p.id ? progress.cycle : undefined;

  const report = useMemo(() => {
    const blocks = cycleBlocks(p, results ?? [], current, workouts, maps.tracks);
    return overloadReport(blocks, maps.tracks);
  }, [p, results, current, workouts, maps.tracks]);

  const N = p.days.length;
  const routineName = (i: number) => {
    const id = p.days[i];
    return (id && routinesList.find((r) => r.id === id)?.name) || '';
  };
  // 칸 순서 → 운동 순서(처음 나온 순)로
  const bySlot = useMemo(() => {
    const m = new Map<number, typeof report.exercises>();
    for (const e of report.exercises) m.set(e.idx, [...(m.get(e.idx) ?? []), e]);
    return [...m.entries()].sort((a, b) => a[0] - b[0]);
  }, [report]);

  if (!report.blocks.length && !(results ?? []).some((r) => r.programId === p.id)) {
    if (progress?.id !== p.id) return null;
    return (
      <>
        <div className="section-title">진행 기록 · 점진적 과부하</div>
        <div className="card small muted">
          이 프로그램 차례대로 운동하면 사이클마다 같은 날 운동끼리 비교해서 무게·반복 수가 늘었는지 보여줘요.
        </div>
      </>
    );
  }

  const cycles = report.blocks.map((b, i) => ({ b, s: report.summaries[i], n: i + 1 })).reverse();
  const shownCycles = showAll ? cycles : cycles.slice(0, 4);

  return (
    <>
      <div className="section-title">진행 기록 · 점진적 과부하</div>

      {report.deload && (
        <div className="card" style={{ boxShadow: 'inset 0 0 0 1px var(--warn)' }}>
          <div style={{ fontWeight: 700, color: 'var(--warn)' }}>디로드 주간을 고려해 보세요</div>
          <div className="small muted" style={{ marginTop: 2 }}>
            지난 사이클에 기록이 떨어진 운동이 많아요
            {' '}(피로가 쌓였을 수 있어요). 한 사이클 동안 무게나 세트를 30~50% 줄여 회복하면 다시 오르는 경우가 많아요.
          </div>
        </div>
      )}

      <div className="card">
        <div className="list">
          {shownCycles.map(({ b, s, n }) => (
            <div key={b.result?.id ?? 'cur'} className="row" style={{ gap: 8, padding: '7px 0' }}>
              <span className="tnum small" style={{ width: 28, flex: 'none', fontWeight: 700 }}>
                #{n}
              </span>
              <span className="grow small">
                {b.result ? (b.result.complete ? '🏅 완료' : `미완료 ${b.result.done}/${b.result.total}`) : '진행 중'}
                <span className="tiny faint">
                  {' '}
                  · {fmtDay(b.start)}
                  {b.result && `–${fmtDay(b.result.end)}`}
                </span>
              </span>
              <span className="tiny tnum" style={{ color: s.compared ? 'var(--text-2)' : 'var(--text-3)' }}>
                {s.compared ? (
                  <>
                    <b style={{ color: TREND_COLOR.up }}>▲{s.up}</b> <span>={s.same}</span>{' '}
                    <b style={{ color: TREND_COLOR.down }}>▼{s.down}</b>
                  </>
                ) : n === 1 ? (
                  '첫 기록'
                ) : (
                  '-'
                )}
              </span>
            </div>
          ))}
        </div>
        {cycles.length > 4 && (
          <button className="btn ghost sm block" style={{ marginTop: 4 }} onClick={() => setShowAll((v) => !v)}>
            {showAll ? '접기' : `${cycles.length - 4}개 더 보기`}
          </button>
        )}
      </div>

      {bySlot.length > 0 && (
        <div className="card">
          {bySlot.map(([idx, list]) => (
            <div key={idx} style={{ marginBottom: 10 }}>
              <div className="tiny muted" style={{ fontWeight: 700, marginBottom: 4 }}>
                {dayLabel(idx, N, weekStart)}
                {N === 7 ? '요일' : ''} · {routineName(idx)}
              </div>
              {list.map((e) => {
                const ex = maps.ex.get(e.exerciseId);
                const v = e.variantId ? maps.v.get(e.variantId) : undefined;
                const track = ex?.track ?? 'weight';
                const pts = e.points.slice(-4);
                return (
                  <div key={e.key} className="ol-row">
                    <div className="row" style={{ gap: 6 }}>
                      <span className="small grow ellipsis" style={{ fontWeight: 600 }}>
                        {ex?.name ?? '?'}
                        {v && <span className="tiny faint"> · {variantName(v, gyms)}</span>}
                      </span>
                      {e.stagnant && <span className="tag warn">정체</span>}
                      {e.last && (
                        <span className="tiny" style={{ color: TREND_COLOR[e.last], fontWeight: 700 }}>
                          {TREND_MARK[e.last]} {TREND_LABEL[e.last]}
                        </span>
                      )}
                    </div>
                    <div className="tiny muted tnum ellipsis">
                      {e.points.length > pts.length && '… → '}
                      {pts.map((x) => fmtSet(x.top, track, v?.unit)).join(' → ')}
                      {e.points.length === 1 && <span className="faint"> (다음 사이클부터 비교)</span>}
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
          <p className="tiny faint" style={{ margin: 0 }}>
            사이클마다 같은 날 운동의 탑 세트(워밍업·드롭 제외)를 같은 기구·그립끼리 비교해요. 무게가 같으면 반복 수로,
            엇갈리면 추정 1RM으로 판정해요. 최근 3번 비교에서 한 번도 오르지 않으면 '정체'로 표시해요.
          </p>
        </div>
      )}
    </>
  );
}
