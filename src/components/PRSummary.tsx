import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { findPRs, statTrack } from '../lib/stats';
import { fmtSet, fmtShortDate, variantTitle } from '../lib/util';
import { useMaps, useStore } from '../store';
import type { SetEntry } from '../types';
import { Icon } from './Icon';

interface Row {
  key: string;
  exerciseId: string;
  variantId: string;
  labels: string[];
  set: SetEntry;
  date: number;
}

const SHOW = 4;

/** 기간 [start, end) 안에 갱신한 개인 기록(PR). 같은 기구는 한 줄로 묶음 */
export function PRSummary({ start, end, unitWord }: { start: number; end: number; unitWord: string }) {
  const workouts = useStore((s) => s.workouts);
  const maps = useMaps();
  const [all, setAll] = useState(false);

  const rows = useMemo(() => {
    const byVariant = new Map<string, Row>();
    for (const w of workouts) {
      if (w.startedAt < start || w.startedAt >= end) continue;
      const prs = findPRs(w, workouts, maps.tracks);
      if (!prs.size) continue;
      for (const e of w.exercises) {
        if (!e.variantId) continue;
        for (const s of e.sets) {
          const labels = prs.get(s.id);
          if (!labels) continue;
          const r = byVariant.get(e.variantId);
          if (!r) {
            byVariant.set(e.variantId, { key: e.variantId, exerciseId: e.exerciseId, variantId: e.variantId, labels: [...labels], set: s, date: w.startedAt });
            continue;
          }
          for (const l of labels) if (!r.labels.includes(l)) r.labels.push(l);
          // 더 나중(또는 더 무거운) 기록을 대표로
          if (w.startedAt > r.date || ((s.weight ?? 0) > (r.set.weight ?? 0) && w.startedAt === r.date)) {
            r.set = s;
            r.date = w.startedAt;
          }
        }
      }
    }
    return [...byVariant.values()].sort((a, b) => b.date - a.date);
  }, [workouts, start, end, maps.tracks]);

  const shown = all ? rows : rows.slice(0, SHOW);

  return (
    <>
      <div className="section-title">
        <span>
          <Icon name="trophy" size={15} /> PR 갱신
        </span>
        {rows.length > 0 && <span className="tiny faint">{rows.length}개 기구</span>}
      </div>
      <div className="card" style={{ padding: rows.length ? '4px 14px' : undefined }}>
        {rows.length === 0 && <div className="small muted">이번 {unitWord}에 갱신한 기록이 아직 없어요.</div>}
        {shown.map((r) => {
          const ex = maps.ex.get(r.exerciseId);
          const v = maps.v.get(r.variantId);
          return (
            <Link key={r.key} to={`/exercises/${r.exerciseId}/v/${encodeURIComponent(r.variantId)}`} className="row pr-row">
              <div className="grow" style={{ minWidth: 0 }}>
                <div className="small" style={{ fontWeight: 700 }}>
                  {ex?.name ?? '운동'}
                  {v && <span className="muted" style={{ fontWeight: 400 }}> · {variantTitle(v)}</span>}
                </div>
                <div className="tiny muted">{r.labels.join(' · ')}</div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div className="small tnum" style={{ fontWeight: 700 }}>
                  {fmtSet(r.set, statTrack(r.exerciseId, maps.tracks[r.exerciseId] ?? 'weight'), v?.unit)}
                </div>
                <div className="tiny faint">{fmtShortDate(r.date)}</div>
              </div>
            </Link>
          );
        })}
        {rows.length > SHOW && (
          <button className="btn ghost sm" style={{ width: '100%', margin: '2px 0 6px' }} onClick={() => setAll((x) => !x)}>
            {all ? '접기' : `${rows.length - SHOW}개 더 보기`}
          </button>
        )}
      </div>
    </>
  );
}
