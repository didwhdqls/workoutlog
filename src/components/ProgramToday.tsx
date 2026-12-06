import { useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { SUB_LABEL, type SubMuscle } from '../data/muscles';
import type { MuscleFatigue } from '../lib/fatigue';
import { dayLabel, routineLoad, weeksOf } from '../lib/program';
import { programToday } from '../lib/programToday';
import { dayKey } from '../lib/calendar';
import { settleCycle, slotStates, type SlotState } from '../lib/programCycle';
import { cycleBlocks, fmtSummary, overloadReport, type BlockSummary } from '../lib/overload';
import { useMaps, useStore } from '../store';
import type { Program, ProgramCycleResult, Routine } from '../types';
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
  const skipSlot = useStore((s) => s.skipProgramSlot);
  const settle = useStore((s) => s.settleProgram);
  const cycles = useStore((s) => s.programCycles);
  const maps = useMaps();
  // 사이클 준비 (7일 사이클은 주가 바뀌었으면 지난주 기록)
  useEffect(() => {
    settle();
  }, [settle, progress?.id, programs]);
  const routines = useMemo(() => new Map(routinesList.map((r) => [r.id, r])), [routinesList]);
  const plan = useMemo(
    () => programToday(progress, programs, routines, workouts, weekStart),
    [progress, programs, routines, workouts, weekStart],
  );
  if (!plan) return null;
  const mine = (cycles ?? []).filter((c) => c.programId === plan.program.id);

  const N = plan.program.days.length;
  const day = (i: number) => (plan.weekly ? `${dayLabel(i, plan.program, weekStart)}요일` : dayLabel(i, N, weekStart));
  const W = weeksOf(plan.program);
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

  // 오늘 칸을 미완료로 넘기고 다음 칸을 오늘로
  const skip = skipSlot;
  const cycle = progress ? settleCycle(progress, plan.program, routines, weekStart).progress.cycle : undefined;
  const states = slotStates(plan.program, routines, cycle, plan.idx, plan.doneToday);
  const justEnded = mine.find((c) => dayKey(c.recordedAt) === dayKey(Date.now()));

  return (
    <div className="card" style={{ marginTop: 12, boxShadow: 'inset 0 0 0 1px var(--accent-soft)' }}>
      <Link to={`/programs/${plan.program.id}`} className="row tiny muted" style={{ gap: 4 }}>
        <span className="grow ellipsis">
          오늘의 프로그램 · {plan.program.name} · {day(plan.idx)}
        </span>
        <Icon name="chevron" size={14} />
      </Link>

      {justEnded && (
        <CycleBanner
          r={justEnded}
          weeks={W}
          count={mine.filter((c) => c.complete).length}
          overload={endedSummary(plan.program, cycles ?? [], workouts, maps.tracks, justEnded.id)}
        />
      )}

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
              <div className="tiny faint" style={{ marginTop: 4, textAlign: 'center' }}>
                휴식일 운동은 오늘 기록으로만 남고 사이클 진행에는 들어가지 않아요
              </div>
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

      <CycleStrip p={plan.program} states={states} weeks={W} todayIdx={plan.idx} weekStart={weekStart} routines={routines} history={mine} />
    </div>
  );
}

const MARK: Record<SlotState, string> = { done: '✓', skip: '✕', missed: '✕', today: '', todo: '', rest: '–', before: '' };

/** 이번 사이클 칸별 진행 + 지난 사이클 메달 */
function CycleStrip({
  p,
  states,
  weeks,
  todayIdx,
  weekStart,
  routines,
  history,
}: {
  p: Program;
  states: SlotState[];
  /** 0 = 일수 순환, 1 = 한 주, 2 이상 = 여러 주 */
  weeks: number;
  todayIdx: number;
  weekStart: 0 | 1;
  routines: Map<string, Routine>;
  history: ProgramCycleResult[];
}) {
  const train = states.filter((s) => s !== 'rest' && s !== 'before');
  const done = train.filter((s) => s === 'done').length;
  const medals = history.filter((c) => c.complete).length;
  // 여러 주 프로그램은 이번 주 칸만 보여 줌
  const wk = weeks >= 2 ? Math.floor(todayIdx / 7) : 0;
  const shown = weeks >= 2 ? states.map((s, i) => [s, i] as const).slice(wk * 7, wk * 7 + 7) : states.map((s, i) => [s, i] as const);
  return (
    <div className="cycle-box">
      <div className="cycle-strip">
        {shown.map(([s, i]) => {
          const r = p.days[i] ? routines.get(p.days[i]!) : undefined;
          return (
            <div key={i} className={'cycle-slot s-' + s} title={r?.name ?? '휴식'}>
              <span className="cycle-dot">{MARK[s]}</span>
              <span className="cycle-lbl">{dayLabel(i, p, weekStart, true)}</span>
            </div>
          );
        })}
      </div>
      <div className="row tiny muted" style={{ gap: 6, marginTop: 6 }}>
        <span className="grow">
          {weeks >= 2 ? `${wk + 1}/${weeks}주차 · ${weeks}주 진행` : weeks === 1 ? '이번 주' : '이번 사이클'} {done}/{train.length}
        </span>
        {history.length > 0 && (
          <span className="cycle-medals">
            완료 <b>🏅 {medals}</b>
            {history.length > medals && <span> · 미완료 {history.length - medals}</span>}
          </span>
        )}
      </div>
    </div>
  );
}

/** 사이클이 끝난 날 홈에 띄우는 표시 */
function endedSummary(
  p: Program,
  results: ProgramCycleResult[],
  workouts: Parameters<typeof cycleBlocks>[3],
  tracks: Parameters<typeof cycleBlocks>[4],
  id: string,
): BlockSummary | null {
  const blocks = cycleBlocks(p, results, undefined, workouts, tracks);
  const i = blocks.findIndex((b) => b.result?.id === id);
  const s = i >= 0 ? overloadReport(blocks, tracks).summaries[i] : null;
  return s && s.compared ? s : null;
}

function CycleBanner({ r, weeks, count, overload }: { r: ProgramCycleResult; weeks: number; count: number; overload: BlockSummary | null }) {
  const weekly = weeks === 1;
  const unit = weeks >= 2 ? '사이클' : weekly ? '주' : '사이클';
  return r.complete ? (
    <div className="cycle-banner ok">
      <div className="cycle-medal">🏅</div>
      <div>
        <div style={{ fontWeight: 800 }}>{weeks >= 2 ? `${weeks}주 프로그램 완료!` : weekly ? '이번 주 프로그램 완료!' : '프로그램 사이클 완료!'}</div>
        <div className="tiny">
          운동 {r.total}일 모두 계획대로 해냈어요 · 완료 {unit} {count}번째
        </div>
        {overload && <div className="tiny">지난 사이클 대비 {fmtSummary(overload)}</div>}
      </div>
    </div>
  ) : (
    <div className="cycle-banner">
      <div>
        <div style={{ fontWeight: 700 }}>{weeks >= 2 ? `${weeks}주 프로그램` : weekly ? '지난 주' : '이번 사이클'} 마침 · {r.done}/{r.total} 완료</div>
        <div className="tiny muted">건너뛰거나 지나친 날이 있어 미완료로 남았어요. 다음 {unit}엔 🏅에 도전!</div>
        {overload && <div className="tiny muted">지난 사이클 대비 {fmtSummary(overload)}</div>}
      </div>
    </div>
  );
}
