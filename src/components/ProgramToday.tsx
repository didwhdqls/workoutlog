import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { SUB_LABEL, type SubMuscle } from '../data/muscles';
import type { MuscleFatigue } from '../lib/fatigue';
import { dayLabel, routineLoad } from '../lib/program';
import { programToday, yesterday } from '../lib/programToday';
import { useMaps, useStore } from '../store';
import type { Routine } from '../types';
import { Icon } from './Icon';
import { RoutineLine } from './RoutineSummary';

/** 홈: 진행 중인 프로그램의 오늘 루틴 */
export function ProgramTodayCard({ fatigue, onStart }: { fatigue: Map<SubMuscle, MuscleFatigue>; onStart: (routineId: string) => void }) {
  const progress = useStore((s) => s.settings.program);
  const programs = useStore((s) => s.programs ?? []);
  const routinesList = useStore((s) => s.routines);
  const workouts = useStore((s) => s.workouts);
  const weekStart = useStore((s) => s.settings.weekStart);
  const active = useStore((s) => s.active);
  const updateSettings = useStore((s) => s.updateSettings);
  const maps = useMaps();
  const routines = useMemo(() => new Map(routinesList.map((r) => [r.id, r])), [routinesList]);
  const plan = useMemo(
    () => programToday(progress, programs, routines, workouts, weekStart),
    [progress, programs, routines, workouts, weekStart],
  );
  if (!plan) return null;

  const N = plan.program.days.length;
  const day = (i: number) => (plan.weekly ? `${dayLabel(i, N, weekStart)}요일` : dayLabel(i, N, weekStart));
  // 오늘 이미 했으면: 7일 사이클은 다음 루틴, 순서 사이클은 오늘 칸(= 다음 차례)
  const upcoming: { idx: number; routine: Routine } | null = plan.doneToday
    ? plan.weekly
      ? plan.next
      : plan.routine
        ? { idx: plan.idx, routine: plan.routine }
        : plan.next
    : plan.routine
      ? { idx: plan.idx, routine: plan.routine }
      : null;
  const resting = !plan.doneToday && !plan.routine;
  const showStart = !plan.doneToday && plan.routine;

  // 오늘 루틴에 들어간 부위 중 아직 '피로' 이상인 곳 (추정)
  const tired = showStart
    ? [...routineLoad(plan.routine!, maps.ex).entries()]
        .filter(([sub, n]) => n >= 1 && (fatigue.get(sub)?.level ?? 0) >= 2)
        .map(([sub]) => SUB_LABEL[sub])
    : [];

  const skip = () => {
    // 오늘 칸을 넘기고 다음 칸을 오늘로
    updateSettings({ program: { id: plan.program.id, next: (plan.idx + 1) % N, at: yesterday() } });
  };

  return (
    <div className="card" style={{ marginTop: 12, boxShadow: 'inset 0 0 0 1px var(--accent-soft)' }}>
      <Link to={`/programs/${plan.program.id}`} className="row tiny muted" style={{ gap: 4 }}>
        <span className="grow ellipsis">
          오늘의 프로그램 · {plan.program.name} · {day(plan.idx)}
        </span>
        <Icon name="chevron" size={14} />
      </Link>

      {showStart && (
        <>
          <div style={{ fontSize: 20, fontWeight: 800, marginTop: 4 }}>{plan.routine!.name}</div>
          <div className="tiny muted ellipsis">
            <RoutineLine r={plan.routine!} />
          </div>
          {tired.length > 0 && (
            <div className="tiny" style={{ marginTop: 6, color: 'var(--warn)' }}>
              아직 회복 중: {tired.join(' · ')} (추정)
            </div>
          )}
          <div className="row" style={{ gap: 8, marginTop: 10 }}>
            <button className="btn primary grow" disabled={!!active} onClick={() => onStart(plan.routine!.id)}>
              <Icon name="play" size={16} /> 시작
            </button>
            {!plan.weekly && (
              <button className="btn" onClick={skip}>
                건너뛰기
              </button>
            )}
          </div>
        </>
      )}

      {resting && (
        <>
          <div style={{ fontSize: 20, fontWeight: 800, marginTop: 4 }}>오늘은 휴식</div>
          {plan.next && (
            <>
              <div className="small muted">
                다음: {plan.next.routine.name} ({day(plan.next.idx)})
              </div>
              <button className="btn soft block sm" style={{ marginTop: 10 }} disabled={!!active} onClick={() => onStart(plan.next!.routine.id)}>
                <Icon name="play" size={14} /> 그래도 {plan.next.routine.name} 하기
              </button>
            </>
          )}
        </>
      )}

      {plan.doneToday && (
        <>
          <div style={{ fontSize: 18, fontWeight: 800, marginTop: 4 }}>
            <Icon name="check" size={18} /> 오늘 운동 완료
          </div>
          {upcoming && (
            <div className="small muted">
              다음: {upcoming.routine.name} ({day(upcoming.idx)})
            </div>
          )}
        </>
      )}
    </div>
  );
}
