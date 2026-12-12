import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { dayKey } from '../lib/calendar';
import { planDayLabel, programRoutineOn, sortPlans } from '../lib/plans';
import { useStore } from '../store';
import type { WorkoutPlan } from '../types';
import { ask } from './Dialog';
import { Icon } from './Icon';
import { PlanSheet } from './PlanSheet';

/** 홈: 예약한 운동 (오늘 · 지난 예약 · 다가오는 예약). 프로그램 카드 아래에 */
export function PlanCards() {
  const plans = useStore((s) => s.plans ?? []);
  const routines = useStore((s) => s.routines);
  const active = useStore((s) => s.active);
  const startWorkout = useStore((s) => s.startWorkout);
  const savePlan = useStore((s) => s.savePlan);
  const deletePlan = useStore((s) => s.deletePlan);
  const navigate = useNavigate();
  const [edit, setEdit] = useState<WorkoutPlan | 'new' | null>(null);
  const todayKey = dayKey(Date.now());
  const rname = (id: string) => routines.find((r) => r.id === id)?.name ?? '루틴';

  const { today, missed, upcoming } = useMemo(() => {
    const s = sortPlans(plans);
    const limit = new Date();
    limit.setDate(limit.getDate() + 14);
    const lk = dayKey(limit.getTime());
    return {
      today: s.filter((p) => p.date === todayKey),
      missed: s.filter((p) => p.date < todayKey),
      upcoming: s.filter((p) => p.date > todayKey && p.date <= lk),
    };
  }, [plans, todayKey]);
  const later = plans.filter((p) => p.date > todayKey).length - upcoming.length;

  const moveToToday = async (p: WorkoutPlan) => {
    const st = useStore.getState();
    const rmap = new Map(st.routines.map((r) => [r.id, r]));
    const c = programRoutineOn(todayKey, st.settings.program, st.programs ?? [], rmap, st.workouts, st.settings.weekStart);
    if (
      c &&
      !(await ask({
        title: '그래도 오늘 할까요?',
        message: `오늘 '${c.program.name}' 프로그램의 계획된 운동(${c.routine.name})이 있어요. 프로그램 운동은 그대로 두고 이 운동을 오늘로 옮겨요.`,
        ok: '오늘로 옮기기',
      }))
    )
      return;
    savePlan({ ...p, date: todayKey });
  };

  if (!plans.length)
    return (
      <>
        <button className="btn ghost block sm" style={{ marginTop: 6 }} onClick={() => setEdit('new')}>
          <Icon name="calendar" size={15} /> 운동 예약하기
        </button>
        {edit && <PlanSheet plan={edit === 'new' ? undefined : edit} onClose={() => setEdit(null)} />}
      </>
    );

  return (
    <>
      <div className="section-title">
        예약한 운동
        <button className="btn ghost sm" onClick={() => setEdit('new')}>
          <Icon name="plus" size={14} /> 예약
        </button>
      </div>

      {missed.map((p) => (
        <div key={p.id} className="card" style={{ boxShadow: 'inset 0 0 0 1px var(--warn)' }}>
          <div className="small">
            <b>{planDayLabel(p.date)}</b>에 예약한 '<b>{rname(p.routineId)}</b>' 운동을 아직 안 했어요
          </div>
          <div className="row" style={{ gap: 8, marginTop: 8 }}>
            <button className="btn soft sm" onClick={() => void moveToToday(p)}>
              오늘 하기
            </button>
            <button className="btn ghost sm" onClick={() => setEdit(p)}>
              다른 날로
            </button>
            <span className="grow" />
            <button className="btn ghost sm" style={{ color: 'var(--danger)' }} onClick={() => deletePlan(p.id)}>
              지우기
            </button>
          </div>
        </div>
      ))}

      {today.map((p) => (
        <div key={p.id} className="card plan-card">
          <div className="row" style={{ gap: 10 }}>
            <button className="grow" style={{ textAlign: 'left', minWidth: 0 }} onClick={() => setEdit(p)}>
              <div className="tiny" style={{ color: 'var(--accent)', fontWeight: 700 }}>
                오늘 예약{p.time && ` · ${p.time}`}
              </div>
              <div className="ellipsis" style={{ fontWeight: 800, fontSize: 17 }}>
                {rname(p.routineId)}
              </div>
              {p.note && <div className="tiny muted ellipsis">{p.note}</div>}
            </button>
            <button
              className="btn primary sm"
              disabled={!!active}
              onClick={() => {
                startWorkout({ routineId: p.routineId, planId: p.id });
                navigate('/workout');
              }}
            >
              <Icon name="play" size={14} /> 시작
            </button>
          </div>
        </div>
      ))}

      {upcoming.length > 0 && (
        <div className="card">
          {upcoming.map((p) => (
            <button key={p.id} className="row" style={{ width: '100%', gap: 10, padding: '5px 0', textAlign: 'left' }} onClick={() => setEdit(p)}>
              <span className="tiny muted" style={{ width: 92, flex: 'none' }}>
                {planDayLabel(p.date)}
                {p.time && ` ${p.time}`}
              </span>
              <span className="small grow ellipsis" style={{ fontWeight: 600 }}>
                {rname(p.routineId)}
              </span>
              {p.notify && p.time && <span className="tiny faint">🔔</span>}
            </button>
          ))}
          {later > 0 && <div className="tiny faint" style={{ marginTop: 4 }}>2주 뒤 예약 {later}개는 기록 탭 달력에서 볼 수 있어요.</div>}
        </div>
      )}

      {edit && <PlanSheet plan={edit === 'new' ? undefined : edit} onClose={() => setEdit(null)} />}
    </>
  );
}
