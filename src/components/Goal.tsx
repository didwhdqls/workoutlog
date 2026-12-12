import { useState } from 'react';
import { errorText, GOALS, type Goal, type GoalKey, type SUser } from '../lib/socialApi';
import { call, useSocial } from '../social';
import { notify } from './Dialog';
import { Sheet } from './Sheet';

/** 목표 이름 (기타는 직접 입력한 글) */
export function goalLabel(g: Goal) {
  const def = GOALS.find((x) => x.k === g.k) ?? GOALS[GOALS.length - 1];
  return { emoji: def.emoji, label: g.k === 'other' ? g.t || def.label : def.label };
}

/** 이름 옆 작은 목표 태그. withNote면 한 줄 메모까지 */
export function GoalTag({ g, withNote }: { g?: Goal | null; withNote?: boolean }) {
  if (!g) return null;
  const { emoji, label } = goalLabel(g);
  return (
    <span className="goal-tag" title={g.n ? `${label} · ${g.n}` : label}>
      <span aria-hidden="true">{emoji}</span> {label}
      {withNote && g.n && <span className="goal-note"> · {g.n}</span>}
    </span>
  );
}

/** 내 목표 고르기 */
export function GoalSheet({ user, onClose, onSaved }: { user: SUser; onClose: () => void; onSaved?: (u: SUser) => void }) {
  const [k, setK] = useState<GoalKey | null>(user.goal?.k ?? null);
  const [t, setT] = useState(user.goal?.t ?? '');
  const [n, setN] = useState(user.goal?.n ?? '');
  const [busy, setBusy] = useState(false);

  const save = async (clear = false) => {
    setBusy(true);
    try {
      const u = await call<SUser>('wl_set_goal', clear ? { p_goal: null, p_text: null, p_note: null } : { p_goal: k, p_text: k === 'other' ? t : null, p_note: n });
      useSocial.setState({ me: u });
      onSaved?.(u);
      onClose();
    } catch (e) {
      await notify('목표를 저장하지 못했어요', errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const ok = !!k && (k !== 'other' || t.trim().length > 0);

  return (
    <Sheet
      title="내 목표"
      onClose={onClose}
      footer={
        <div className="row" style={{ gap: 8 }}>
          {user.goal && (
            <button className="btn ghost" style={{ color: 'var(--danger)' }} disabled={busy} onClick={() => void save(true)}>
              목표 지우기
            </button>
          )}
          <button className="btn primary grow" disabled={!ok || busy} onClick={() => void save()}>
            저장
          </button>
        </div>
      }
    >
      <p className="small muted" style={{ marginTop: 0 }}>
        친구 목록·피드·프로필에서 내 이름 옆에 보여요.
      </p>
      <div className="chips wrap" style={{ marginBottom: 14 }}>
        {GOALS.map((g) => (
          <button key={g.k} className={'chip' + (k === g.k ? ' on' : '')} onClick={() => setK(g.k)}>
            {g.emoji} {g.label}
          </button>
        ))}
      </div>
      {k === 'other' && (
        <div className="field">
          <label htmlFor="goal-t">목표</label>
          <input id="goal-t" value={t} onChange={(e) => setT(e.target.value)} maxLength={20} placeholder="예: 철인 3종 준비" autoFocus />
        </div>
      )}
      <div className="field">
        <label htmlFor="goal-n">한 줄 메모 (선택)</label>
        <input id="goal-n" value={n} onChange={(e) => setN(e.target.value)} maxLength={40} placeholder="예: 3월까지 75kg" />
      </div>
    </Sheet>
  );
}
