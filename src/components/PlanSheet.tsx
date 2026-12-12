import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { dayKey } from '../lib/calendar';
import { isNative } from '../lib/native';
import { onDayLabel, programRoutineOn } from '../lib/plans';
import { uid } from '../lib/util';
import { useStore } from '../store';
import type { WorkoutPlan } from '../types';
import { ask } from './Dialog';
import { Sheet } from './Sheet';

/** 운동 예약하기 / 고치기. 프로그램 운동이 있는 날이면 먼저 확인 */
export function PlanSheet({ plan, date, onClose }: { plan?: WorkoutPlan; date?: string; onClose: () => void }) {
  const routines = useStore((s) => s.routines);
  const programs = useStore((s) => s.programs ?? []);
  const progress = useStore((s) => s.settings.program);
  const workouts = useStore((s) => s.workouts);
  const weekStart = useStore((s) => s.settings.weekStart);
  const savePlan = useStore((s) => s.savePlan);
  const deletePlan = useStore((s) => s.deletePlan);
  const todayKey = dayKey(Date.now());

  const list = useMemo(() => routines.filter((r) => !r.programOnly && r.items.length > 0), [routines]);
  const [d, setD] = useState(plan?.date ?? (date && date >= todayKey ? date : todayKey));
  const [routineId, setRoutineId] = useState(plan?.routineId ?? list[0]?.id ?? '');
  const [time, setTime] = useState(plan?.time ?? '');
  const [notify, setNotify] = useState(plan?.notify ?? true);
  const [note, setNote] = useState(plan?.note ?? '');

  const save = async () => {
    if (!routineId || !d) return;
    const rmap = new Map(routines.map((r) => [r.id, r]));
    // 프로그램이 우선: 그날 계획된 프로그램 운동이 있으면 한 번 더 확인 (하루에 두 번 할 수도 있어서 막지는 않음)
    const conflict = d !== plan?.date ? programRoutineOn(d, progress, programs, rmap, workouts, weekStart) : null;
    if (
      conflict &&
      !(await ask({
        title: '그래도 예약할까요?',
        message: `${onDayLabel(d)} '${conflict.program.name}' 프로그램의 계획된 운동(${conflict.routine.name})이 있어요. 프로그램 운동은 그대로 두고 이 운동을 따로 예약해요.`,
        ok: '예약하기',
      }))
    )
      return;
    savePlan({
      id: plan?.id ?? 'pl-' + uid(),
      date: d,
      routineId,
      ...(time ? { time, notify } : {}),
      ...(note.trim() ? { note: note.trim() } : {}),
      createdAt: plan?.createdAt ?? Date.now(),
    });
    onClose();
  };

  return (
    <Sheet
      title={plan ? '예약 고치기' : '운동 예약'}
      onClose={onClose}
      footer={
        <div className="row" style={{ gap: 8 }}>
          {plan && (
            <button
              className="btn ghost"
              style={{ color: 'var(--danger)' }}
              onClick={async () => {
                if (await ask({ title: '이 예약을 지울까요?', ok: '지우기', danger: true })) {
                  deletePlan(plan.id);
                  onClose();
                }
              }}
            >
              지우기
            </button>
          )}
          <button className="btn primary grow" disabled={!routineId || !d} onClick={() => void save()}>
            {plan ? '저장' : '예약하기'}
          </button>
        </div>
      }
    >
      <div className="field">
        <label htmlFor="pl-date">날짜</label>
        <input id="pl-date" type="date" value={d} min={todayKey} onChange={(e) => setD(e.target.value)} />
      </div>
      <div className="field">
        <label>루틴</label>
        {list.length === 0 ? (
          <div className="small muted">
            예약할 루틴이 없어요.{' '}
            <Link to="/routines/new" onClick={onClose} style={{ textDecoration: 'underline' }}>
              루틴 만들기
            </Link>
          </div>
        ) : (
          <div className="chips wrap">
            {list.map((r) => (
              <button key={r.id} className={'chip' + (r.id === routineId ? ' on' : '')} onClick={() => setRoutineId(r.id)}>
                {r.name}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="field">
        <label htmlFor="pl-time">시간 (선택)</label>
        <div className="row" style={{ gap: 8 }}>
          <input id="pl-time" type="time" value={time} onChange={(e) => setTime(e.target.value)} style={{ flex: 1 }} />
          {time && (
            <button className="btn ghost sm" onClick={() => setTime('')}>
              시간 빼기
            </button>
          )}
        </div>
        {time && isNative() && (
          <label className="row small" style={{ gap: 8, marginTop: 8 }}>
            <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} style={{ width: 18, height: 18 }} />
            <span>이 시간에 알림 받기</span>
          </label>
        )}
        {time && !isNative() && <div className="hint">알림은 안드로이드 앱에서 받을 수 있어요.</div>}
      </div>
      <div className="field">
        <label htmlFor="pl-note">메모 (선택)</label>
        <input id="pl-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={100} placeholder="예: 친구랑, 회사 헬스장" />
      </div>
    </Sheet>
  );
}
