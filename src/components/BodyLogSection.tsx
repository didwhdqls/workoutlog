import { useMemo, useState } from 'react';
import { ask } from './Dialog';
import { Icon } from './Icon';
import { LineChart, type Point } from './LineChart';
import { NumInput } from './NumInput';
import { Sheet } from './Sheet';
import { uid } from '../lib/util';
import { useStore } from '../store';
import type { BodyLog } from '../types';

/** 체성분 항목 */
type Field = 'weightKg' | 'smmKg' | 'fatPct' | 'fatKg' | 'visceral' | 'bmr' | 'score';
const FIELDS: { key: Field; label: string; unit: string; short: string; decimal: boolean; /** 늘면 좋은지 (변화 색) */ upGood: boolean | null }[] = [
  { key: 'weightKg', label: '체중', unit: 'kg', short: '체중', decimal: true, upGood: null },
  { key: 'smmKg', label: '골격근량', unit: 'kg', short: '골격근', decimal: true, upGood: true },
  { key: 'fatPct', label: '체지방률', unit: '%', short: '체지방률', decimal: true, upGood: false },
  { key: 'fatKg', label: '체지방량', unit: 'kg', short: '체지방', decimal: true, upGood: false },
  { key: 'visceral', label: '내장지방 레벨', unit: '', short: '내장지방', decimal: false, upGood: false },
  { key: 'bmr', label: '기초대사량', unit: 'kcal', short: '기초대사', decimal: false, upGood: null },
  { key: 'score', label: '인바디 점수', unit: '점', short: '점수', decimal: false, upGood: true },
];
const MAIN: Field[] = ['weightKg', 'smmKg', 'fatPct', 'fatKg'];

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
const fmtDay = (ts: number) => {
  const d = new Date(ts);
  return `${d.getFullYear() % 100}.${d.getMonth() + 1}.${d.getDate()}`;
};
const toDateInput = (ts: number) => {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const fromDateInput = (s: string) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d, 12).getTime();
};

/** 통계 탭: 인바디·체성분 기록 */
export function BodyLogSection() {
  const logs = useStore((s) => s.bodyLogs ?? []);
  const [editing, setEditing] = useState<BodyLog | null>(null);
  const [metric, setMetric] = useState<Field>('weightKg');
  const [showAll, setShowAll] = useState(false);

  const latest = logs[0];
  /** 그 항목이 있는 기록 중 최신과 그 전 */
  const lastTwo = (k: Field) => {
    const has = logs.filter((b) => b[k] != null);
    return [has[0], has[1]] as const;
  };
  const available = FIELDS.filter((f) => logs.some((b) => b[f.key] != null));
  const cur = available.some((f) => f.key === metric) ? metric : available[0]?.key;
  const field = FIELDS.find((f) => f.key === cur);
  const points: Point[] = useMemo(
    () =>
      cur
        ? logs
            .filter((b) => b[cur] != null)
            .map((b) => ({ x: b.at, y: b[cur]!, tip: `${fmt(b[cur]!)}${field?.unit ?? ''}`, date: fmtDay(b.at) }))
            .reverse()
        : [],
    [logs, cur, field?.unit],
  );

  const newLog = (): BodyLog => {
    // 지난번 값을 미리 넣지 않고 빈 칸으로 (지난 값은 회색 힌트)
    return { id: 'b-' + uid(), at: fromDateInput(toDateInput(Date.now())) };
  };

  return (
    <>
      <div className="section-title">
        체성분 · 인바디
        <button className="btn ghost sm" onClick={() => setEditing(newLog())}>
          <Icon name="plus" size={15} /> 기록
        </button>
      </div>
      {!latest ? (
        <button className="card" style={{ display: 'block', width: '100%', textAlign: 'left' }} onClick={() => setEditing(newLog())}>
          <div style={{ fontWeight: 700 }}>인바디 결과 기록하기</div>
          <div className="small muted" style={{ marginTop: 2 }}>
            체중·골격근량·체지방률 등 측정한 항목만 적으면 돼요. 쌓이면 변화가 그래프로 보여요.
          </div>
        </button>
      ) : (
        <div className="card">
          <div className="tiny muted">최근 측정 · {fmtDay(latest.at)}</div>
          <div className="body-tiles">
            {FIELDS.filter((f) => MAIN.includes(f.key) || latest[f.key] != null).map((f) => {
              const [a, b] = lastTwo(f.key);
              if (!a) return null;
              const diff = b ? Math.round((a[f.key]! - b[f.key]!) * 10) / 10 : null;
              const good = diff == null || diff === 0 || f.upGood == null ? null : diff > 0 === f.upGood;
              return (
                <div key={f.key} className="body-tile">
                  <div className="tiny muted">{f.label}</div>
                  <div className="tnum" style={{ fontSize: 20, fontWeight: 800 }}>
                    {fmt(a[f.key]!)}
                    <span className="small muted" style={{ fontWeight: 600 }}>
                      {' '}
                      {f.unit}
                    </span>
                  </div>
                  {diff != null && (
                    <div className="tiny tnum" style={{ color: good == null ? 'var(--text-3)' : good ? 'var(--ok)' : 'var(--danger)' }}>
                      {diff === 0 ? '변화 없음' : `${diff > 0 ? '▲' : '▼'} ${fmt(Math.abs(diff))}${f.unit}`}
                      {a !== latest && <span className="faint"> · {fmtDay(a.at)}</span>}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {available.length > 0 && (
            <>
              <div className="chips" style={{ margin: '12px 0 6px' }}>
                {available.map((f) => (
                  <button key={f.key} className={'chip' + (cur === f.key ? ' on' : '')} onClick={() => setMetric(f.key)}>
                    {f.short}
                  </button>
                ))}
              </div>
              {points.length >= 2 ? (
                <LineChart points={points} unit={field?.unit ?? ''} height={160} />
              ) : (
                <div className="tiny faint" style={{ padding: '8px 2px' }}>
                  두 번 이상 기록하면 변화가 그래프로 보여요.
                </div>
              )}
            </>
          )}

          <div className="list" style={{ marginTop: 10 }}>
            {(showAll ? logs : logs.slice(0, 4)).map((b) => (
              <button key={b.id} className="list-item" style={{ padding: '8px 12px' }} onClick={() => setEditing(b)}>
                <span className="tnum small" style={{ width: 62, flex: 'none', fontWeight: 600 }}>
                  {fmtDay(b.at)}
                </span>
                <span className="grow tiny muted ellipsis tnum">
                  {FIELDS.filter((f) => b[f.key] != null)
                    .slice(0, 4)
                    .map((f) => `${f.short} ${fmt(b[f.key]!)}${f.unit}`)
                    .join(' · ')}
                </span>
                <Icon name="chevron" size={14} />
              </button>
            ))}
          </div>
          {logs.length > 4 && (
            <button className="btn ghost sm block" style={{ marginTop: 6 }} onClick={() => setShowAll((v) => !v)}>
              {showAll ? '접기' : `${logs.length - 4}개 더 보기`}
            </button>
          )}
        </div>
      )}
      <p className="tiny faint" style={{ margin: '6px 2px 0' }}>
        가장 최근에 적은 체중은 다음 운동을 시작할 때 '오늘 체중'에 미리 채워져요 (맨몸 운동 볼륨 계산용).
      </p>

      {editing && <BodyLogSheet log={editing} isNew={!logs.some((b) => b.id === editing.id)} prev={logs.find((b) => b.id !== editing.id && b.at <= editing.at)} onClose={() => setEditing(null)} />}
    </>
  );
}

function BodyLogSheet({ log, isNew, prev, onClose }: { log: BodyLog; isNew: boolean; prev?: BodyLog; onClose: () => void }) {
  const saveBodyLog = useStore((s) => s.saveBodyLog);
  const deleteBodyLog = useStore((s) => s.deleteBodyLog);
  const [draft, setDraft] = useState<BodyLog>(log);
  const set = (k: Field, v: number | null) =>
    setDraft((d) => {
      const out = { ...d };
      if (v == null) delete out[k];
      else out[k] = v;
      // 체중과 체지방량이 있으면 체지방률은 비어 있을 때만 계산해서 채움
      return out;
    });
  const filled = FIELDS.some((f) => draft[f.key] != null);
  const autoPct =
    draft.fatPct == null && draft.weightKg && draft.fatKg != null ? Math.round((draft.fatKg / draft.weightKg) * 1000) / 10 : null;

  const save = () => {
    const out = { ...draft };
    if (autoPct != null) out.fatPct = autoPct;
    if (!out.note?.trim()) delete out.note;
    saveBodyLog(out);
    onClose();
  };

  return (
    <Sheet
      title={isNew ? '체성분 기록' : '체성분 기록 수정'}
      onClose={onClose}
      footer={
        <div className="row" style={{ gap: 8 }}>
          {!isNew && (
            <button
              className="btn danger"
              onClick={async () => {
                if (await ask({ title: '기록 삭제', message: `${fmtDay(log.at)} 체성분 기록을 지울까요?`, ok: '삭제', danger: true })) {
                  deleteBodyLog(log.id);
                  onClose();
                }
              }}
            >
              삭제
            </button>
          )}
          <button className="btn primary grow" disabled={!filled} onClick={save}>
            저장
          </button>
        </div>
      }
    >
      <div className="field">
        <label>측정 날짜</label>
        <input
          type="date"
          value={toDateInput(draft.at)}
          max={toDateInput(Date.now())}
          onChange={(e) => e.target.value && setDraft((d) => ({ ...d, at: fromDateInput(e.target.value) }))}
        />
      </div>
      <div className="body-form">
        {FIELDS.map((f) => (
          <div key={f.key} className="field">
            <label>
              {f.label}
              {f.unit && <span className="faint"> ({f.unit})</span>}
            </label>
            <NumInput
              className="body-in"
              value={draft[f.key] ?? null}
              decimal={f.decimal}
              placeholder={
                f.key === 'fatPct' && autoPct != null ? `${fmt(autoPct)} (자동)` : prev?.[f.key] != null ? fmt(prev[f.key]!) : '-'
              }
              onChange={(v) => set(f.key, v)}
              ariaLabel={f.label}
            />
          </div>
        ))}
      </div>
      <div className="field">
        <label>메모</label>
        <input value={draft.note ?? ''} placeholder="예: 공복, 아침 측정" onChange={(e) => setDraft((d) => ({ ...d, note: e.target.value }))} />
      </div>
      <p className="tiny faint" style={{ margin: 0 }}>
        측정한 항목만 적으면 돼요. 회색 숫자는 지난 기록이에요. 체지방률을 비워 두면 체중과 체지방량으로 계산해서 넣어요.
      </p>
    </Sheet>
  );
}
