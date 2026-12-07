import { Fragment, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { LEVEL_COLOR } from '../components/BodyMap';
import { ask, askText } from '../components/Dialog';
import { Icon } from '../components/Icon';
import { ProgramHistory } from '../components/ProgramHistory';
import { RoutineLine } from '../components/RoutineSummary';
import { ActionSheet } from '../components/Sheet';
import { SUB_LABEL } from '../data/muscles';
import {
  PROGRAM_MAX_DAYS,
  PROGRAM_MAX_WEEKS,
  PROGRAM_MIN_DAYS,
  RECOVERY_STATUS_LABEL,
  analyzeProgram,
  dayLabel,
  fmtSets,
  levelOfResidual,
  weeksOf,
  type ProgramAnalysis,
  type RecoveryIssue,
} from '../lib/program';
import { anchorFor, programToday, weekIndex, yesterday } from '../lib/programToday';
import { uid } from '../lib/util';
import { socialReady } from '../lib/socialApi';
import { useMaps, useStore } from '../store';
import type { MuscleGroup, Program, Routine } from '../types';
import { MuscleRow } from './Stats';

const MAIN_GROUPS: MuscleGroup[] = ['chest', 'back', 'shoulders', 'legs', 'arms', 'core'];
const STATUS_COLOR = { ok: 'var(--text-3)', tight: LEVEL_COLOR[1], short: LEVEL_COLOR[3] };
const PROGRAM_NOTE =
  '회복 점검은 계획한 세트 수로 계산한 단순 추정치예요. 하루 간격(24시간)으로 같은 시각에 운동한다고 보고 계산하며, 수면·식사·운동 강도·컨디션에 따라 실제 회복은 사람마다 차이가 클 수 있어요.';

/** 루틴 / 프로그램 전환 */
export function RoutineTabs({ cur }: { cur: 'routines' | 'programs' }) {
  const navigate = useNavigate();
  return (
    <div className="seg" style={{ marginBottom: 14 }}>
      <button className={cur === 'routines' ? 'on' : ''} onClick={() => navigate('/routines', { replace: true })}>
        루틴
      </button>
      <button className={cur === 'programs' ? 'on' : ''} onClick={() => navigate('/programs', { replace: true })}>
        프로그램
      </button>
    </div>
  );
}

function useRoutineMap() {
  const routines = useStore((s) => s.routines);
  return useMemo(() => new Map(routines.map((r) => [r.id, r])), [routines]);
}

function useAnalysis(p: Program): ProgramAnalysis {
  const maps = useMaps();
  const routines = useRoutineMap();
  return useMemo(() => analyzeProgram(p, routines, maps.ex), [p, routines, maps.ex]);
}

/** "부족 1 · 빠듯 2" / "회복 문제 없음" */
function IssueSummary({ a }: { a: ProgramAnalysis }) {
  const short = a.issues.filter((x) => x.status === 'short').length;
  const tight = a.issues.filter((x) => x.status === 'tight').length;
  if (!a.trainingDays) return <span className="faint">루틴을 배치해 보세요</span>;
  if (!short && !tight) return <span>회복 문제 없음</span>;
  return (
    <span>
      회복{' '}
      {short > 0 && <b style={{ color: STATUS_COLOR.short }}>부족 {short}</b>}
      {short > 0 && tight > 0 && ' · '}
      {tight > 0 && <b style={{ color: STATUS_COLOR.tight }}>빠듯 {tight}</b>}
    </span>
  );
}

function DayStrip({ p, routines, weekStart }: { p: Program; routines: Map<string, Routine>; weekStart: 0 | 1 }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: `repeat(${weeksOf(p) >= 2 ? 7 : p.days.length}, 1fr)`, gap: 3, marginTop: 8 }}>
      {p.days.map((id, i) => {
        const r = id ? routines.get(id) : undefined;
        return (
          <div key={i} style={{ textAlign: 'center', minWidth: 0 }}>
            {(weeksOf(p) < 2 || i < 7) && <div className="tiny faint">{dayLabel(i, p, weekStart, true)}</div>}
            <div
              className="tiny ellipsis"
              style={{
                marginTop: 2,
                padding: '4px 2px',
                borderRadius: 6,
                fontWeight: 700,
                background: r ? 'var(--accent-soft)' : 'var(--surface-2)',
                color: r ? 'var(--text)' : 'var(--text-3)',
              }}
            >
              {r ? r.name : '휴식'}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function Programs() {
  const programs = useStore((s) => s.programs ?? []);
  const weekStart = useStore((s) => s.settings.weekStart);
  const routines = useRoutineMap();

  return (
    <div className="page">
      <div className="page-head">
        <h1>루틴</h1>
        <Link to="/programs/new" className="btn primary sm">
          <Icon name="plus" size={16} /> 새 프로그램
        </Link>
      </div>
      <RoutineTabs cur="programs" />
      {programs.length === 0 && (
        <div className="empty">
          프로그램이 없어요.
          <br />
          만들어 둔 루틴을 날짜 칸에 배치해 PPL×2, PPL·휴식·UL 같은 순환 프로그램을 짜고
          <br />
          주당 볼륨과 부위별 회복이 맞는지 미리 점검해 보세요.
        </div>
      )}
      {programs.map((p) => (
        <ProgramCard key={p.id} p={p} routines={routines} weekStart={weekStart} />
      ))}
    </div>
  );
}

function ProgramCard({ p, routines, weekStart }: { p: Program; routines: Map<string, Routine>; weekStart: 0 | 1 }) {
  const a = useAnalysis(p);
  const current = useStore((s) => s.settings.program?.id === p.id);
  return (
    <Link to={`/programs/${p.id}`} className="card" style={{ display: 'block', boxShadow: current ? 'inset 0 0 0 2px var(--accent)' : undefined }}>
      <div className="row" style={{ gap: 6 }}>
        <div style={{ fontWeight: 700, fontSize: 16 }} className="ellipsis grow">
          {p.name}
        </div>
        {socialReady && p.shared && <span className="tag" style={{ flex: 'none' }}>공유</span>}
        {current && (
          <span className="tiny" style={{ color: 'var(--accent)', fontWeight: 700, flex: 'none' }}>
            진행 중
          </span>
        )}
      </div>
      <div className="tiny muted" style={{ marginTop: 2 }}>
        {weeksOf(p) >= 2 ? `${weeksOf(p)}주 프로그램` : `${p.days.length}일 사이클`} · 주 {fmtSets(a.perWeek)}회 운동 · <IssueSummary a={a} />
      </div>
      <DayStrip p={p} routines={routines} weekStart={weekStart} />
    </Link>
  );
}

export function ProgramEdit() {
  const { id } = useParams();
  const isNew = id === 'new';
  const stored = useStore((s) => (s.programs ?? []).find((p) => p.id === id));
  const saveProgram = useStore((s) => s.saveProgram);
  const deleteProgram = useStore((s) => s.deleteProgram);
  const allRoutines = useStore((s) => s.routines);
  const saveRoutine = useStore((s) => s.saveRoutine);
  const weekStart = useStore((s) => s.settings.weekStart);
  const routines = useRoutineMap();
  const maps = useMaps();
  const navigate = useNavigate();

  const [draft, setDraft] = useState<Program>(
    () => stored ?? { id: 'p-' + uid(), name: '', days: Array(7).fill(null), createdAt: Date.now() },
  );
  const [dirty, setDirty] = useState(isNew);
  const [picking, setPicking] = useState<number | null>(null);
  const [open, setOpen] = useState<MuscleGroup | null>(null);
  const a = useAnalysis(draft);
  const N = draft.days.length;
  // 고를 수 있는 루틴: 일반 루틴 + 이 프로그램에서 만든 하루 운동
  const routineList = useMemo(
    () => allRoutines.filter((r) => !r.programOnly || draft.days.includes(r.id)),
    [allRoutines, draft.days],
  );

  /** 지금 프로그램을 저장하고 하루 운동 편집 화면으로 (돌아오면 이 프로그램 화면) */
  const editDay = (next: Program, routineId: string) => {
    saveProgram({ ...next, name: next.name.trim() || '새 프로그램' });
    setDraft(next);
    setDirty(false);
    if (isNew) navigate(`/programs/${next.id}`, { replace: true });
    navigate(`/routines/${routineId}`);
  };
  /** 루틴 없이 이 날 운동을 바로 만들기 */
  const newDay = async (i: number) => {
    const name = await askText({ title: `${dayLabel(i, draft, weekStart)}에 할 운동`, message: '이름을 정하고 운동을 골라요. 루틴 목록에는 안 보이고 이 프로그램에서만 써요.', placeholder: '예: Push, 하체 데이' });
    if (!name) return;
    const r: Routine = { id: 'r-' + uid(), name, items: [], createdAt: Date.now(), programOnly: true };
    saveRoutine(r);
    editDay({ ...draft, days: draft.days.map((d, j) => (j === i ? r.id : d)) }, r.id);
  };

  useEffect(() => {
    if (!isNew && !stored) navigate('/programs', { replace: true });
  }, [isNew, stored, navigate]);

  const update = (fn: (p: Program) => Program) => {
    setDraft(fn);
    setDirty(true);
  };
  const resize = (days: (string | null)[], n: number) => (n > days.length ? [...days, ...Array(n - days.length).fill(null)] : days.slice(0, n));
  const setLength = (n: number) => update((p) => ({ ...p, days: resize(p.days, n) }));
  const W = weeksOf(draft);
  const byWeek = W > 0 && (draft.weeks ?? 0) >= 2;
  /** 요일 기준 w주 (1이면 일반 7일 사이클) */
  const setWeeks = (w: number) =>
    update((p) => {
      const { weeks: _w, ...rest } = p;
      return { ...rest, days: resize(p.days, w * 7), ...(w >= 2 ? { weeks: w } : {}) };
    });
  const setMode = (weeksMode: boolean) => {
    if (weeksMode === byWeek) return;
    if (weeksMode) setWeeks(Math.max(2, Math.min(PROGRAM_MAX_WEEKS, Math.round(N / 7) || 2)));
    else
      update((p) => {
        const { weeks: _w, ...rest } = p;
        return { ...rest, days: resize(p.days, Math.min(PROGRAM_MAX_DAYS, Math.max(PROGRAM_MIN_DAYS, 7))) };
      });
  };
  const copyPrevWeek = (w: number) =>
    update((p) => ({ ...p, days: p.days.map((d, i) => (Math.floor(i / 7) === w ? p.days[i - 7] : d)) }));
  const label = (d: number) => {
    const r = draft.days[d % N] ? routines.get(draft.days[d % N]!) : undefined;
    return `${dayLabel(d % N, draft, weekStart)}${d >= N ? '(다음 사이클)' : ''} ${r?.name ?? ''}`.trim();
  };

  return (
    <div className="page">
      <div className="page-head">
        <button
          className="icon-btn"
          onClick={async () => {
            if (
              !dirty ||
              (await ask({ title: '저장하지 않고 나갈까요?', message: '바꾼 내용이 사라져요.', ok: '나가기', cancel: '계속 편집', danger: true }))
            )
              navigate(-1);
          }}
          aria-label="뒤로"
        >
          <Icon name="back" />
        </button>
        <h1 className="small">{isNew ? '새 프로그램' : '프로그램 편집'}</h1>
        <button
          className="btn primary sm"
          onClick={() => {
            saveProgram({ ...draft, name: draft.name.trim() || '새 프로그램' });
            setDirty(false);
            navigate('/programs', { replace: true });
          }}
        >
          저장
        </button>
      </div>

      <input
        value={draft.name}
        onChange={(e) => update((p) => ({ ...p, name: e.target.value }))}
        placeholder="프로그램 이름 (예: PPL 주 2회)"
        style={{ fontSize: 18, fontWeight: 700, background: 'var(--surface)', marginBottom: 14 }}
        autoFocus={isNew}
      />

      {socialReady && (
        <button
          className="card row"
          style={{ width: '100%', gap: 10, textAlign: 'left', padding: '10px 14px', marginTop: -4 }}
          role="switch"
          aria-checked={!!draft.shared}
          onClick={() => update((p) => ({ ...p, shared: p.shared ? undefined : true }))}
        >
          <Icon name="users" size={18} />
          <span className="grow">
            <span className="small" style={{ fontWeight: 600 }}>
              {draft.shared ? '친구에게 공유' : '비공개'}
            </span>
            <span className="tiny faint" style={{ display: 'block' }}>
              {draft.shared ? '친구가 이 프로그램(하루 운동 포함)을 보고 가져갈 수 있어요' : '나만 보는 프로그램이에요'}
            </span>
          </span>
          <span className={'switch' + (draft.shared ? ' on' : '')} aria-hidden="true" />
        </button>
      )}

      <div className="seg" style={{ marginBottom: 10 }}>
        <button className={!byWeek ? 'on' : ''} onClick={() => setMode(false)}>
          일수 순환
        </button>
        <button className={byWeek ? 'on' : ''} onClick={() => setMode(true)}>
          여러 주 (요일 기준)
        </button>
      </div>
      <div className="section-title" style={{ marginTop: 0 }}>
        {byWeek ? '기간' : '사이클'}
        {byWeek ? (
          <span className="row" style={{ gap: 6 }}>
            <button className="icon-btn" aria-label="한 주 줄이기" disabled={W <= 2} onClick={() => setWeeks(W - 1)}>
              <Icon name="minus" size={18} />
            </button>
            <span className="tnum" style={{ fontWeight: 700, minWidth: 36, textAlign: 'center' }}>
              {W}주
            </span>
            <button className="icon-btn" aria-label="한 주 늘리기" disabled={W >= PROGRAM_MAX_WEEKS} onClick={() => setWeeks(W + 1)}>
              <Icon name="plus" size={18} />
            </button>
          </span>
        ) : (
          <span className="row" style={{ gap: 6 }}>
            <button className="icon-btn" aria-label="하루 줄이기" disabled={N <= PROGRAM_MIN_DAYS} onClick={() => setLength(N - 1)}>
              <Icon name="minus" size={18} />
            </button>
            <span className="tnum" style={{ fontWeight: 700, minWidth: 36, textAlign: 'center' }}>
              {N}일
            </span>
            <button className="icon-btn" aria-label="하루 늘리기" disabled={N >= PROGRAM_MAX_DAYS} onClick={() => setLength(N + 1)}>
              <Icon name="plus" size={18} />
            </button>
          </span>
        )}
      </div>
      <div className="tiny faint" style={{ margin: '-4px 2px 8px' }}>
        {byWeek
          ? `${W}주 동안 주마다 다른 루틴을 둘 수 있어요 (예: 마지막 주 디로드). ${W}주가 끝나면 1주차부터 다시 시작해요. 볼륨은 주 평균이에요.`
          : N === 7
            ? '7일이면 요일로 보여요 (주 시작 요일 설정 기준).'
            : `${N}일마다 반복해요. 볼륨은 주당으로 환산해 비교해요.`}
      </div>
      <div className="tiny faint" style={{ margin: '-4px 2px 8px' }}>
        칸을 눌러 만들어 둔 루틴을 고르거나, 루틴 없이 그날 할 운동을 바로 만들 수 있어요.
      </div>
      <div className="list" style={{ marginBottom: 14 }}>
        {draft.days.map((rid, i) => {
          const r = rid ? routines.get(rid) : undefined;
          return (
            <Fragment key={i}>
            {byWeek && i % 7 === 0 && (
              <div className="row week-head">
                <b className="grow">{i / 7 + 1}주차</b>
                {i > 0 && (
                  <button className="btn ghost sm" onClick={() => copyPrevWeek(i / 7)}>
                    <Icon name="copy" size={14} /> 지난 주 그대로
                  </button>
                )}
              </div>
            )}
            <button className="list-item" onClick={() => setPicking(i)}>
              <span className="tnum" style={{ width: 44, flex: 'none', fontWeight: 700, color: 'var(--text-2)' }}>
                {byWeek ? dayLabel(i, draft, weekStart, true) : dayLabel(i, N, weekStart)}
              </span>
              <span className="grow" style={{ minWidth: 0 }}>
                <div className="ellipsis" style={{ fontWeight: 600, color: r ? 'var(--text)' : 'var(--text-3)' }}>
                  {r ? r.name : '휴식'}
                  {r?.programOnly && <span className="tiny faint" style={{ fontWeight: 500 }}> · 이 프로그램 전용</span>}
                </div>
                {r && r.items.length === 0 && <div className="tiny" style={{ color: 'var(--warn)' }}>운동이 아직 없어요 · 눌러서 추가</div>}
                {r && (
                  <div className="tiny muted ellipsis">
                    <RoutineLine r={r} />
                  </div>
                )}
              </span>
              <Icon name="down" size={16} />
            </button>
            </Fragment>
          );
        })}
      </div>

      <div className="section-title">
        회복 점검
        <span className="small muted" style={{ fontWeight: 500 }}>
          <IssueSummary a={a} />
        </span>
      </div>
      <div className="card">
        <div className="small muted">
          주 {fmtSets(a.perWeek)}회 운동 · 휴식 {N - a.trainingDays}일 / {N}일
        </div>
        {a.issues.length > 0 && (
          <div style={{ marginTop: 10 }}>
            {a.issues.map((x, i) => (
              <IssueRow key={i} x={x} from={label(x.from)} to={label(x.to)} />
            ))}
          </div>
        )}
        {a.trainingDays > 0 && a.issues.length === 0 && (
          <div className="small" style={{ marginTop: 8 }}>
            모든 부위가 다음에 다시 쓰이기 전에 회복될 것으로 보여요.
          </div>
        )}
        {a.subs.length > 0 && N <= 14 && <RecoveryGrid a={a} weekStart={weekStart} />}
        <p className="tiny faint" style={{ margin: '10px 0 0' }}>
          {PROGRAM_NOTE}
        </p>
      </div>

      <div className="section-title">
        주당 세트 · 권장량
        {N !== 7 && <span className="tiny faint">× 7 / {N}일로 환산</span>}
      </div>
      <div className="card" style={{ padding: '4px 14px' }}>
        {MAIN_GROUPS.map((g) => (
          <MuscleRow
            key={g}
            group={g}
            bucket={a.weekly.get(g)}
            weeks={1}
            prevWeeks={1}
            open={open === g}
            onToggle={() => setOpen(open === g ? null : g)}
            exName={(id) => maps.ex.get(id)?.name ?? '?'}
          />
        ))}
      </div>
      <p className="tiny faint" style={{ margin: '6px 2px 0' }}>
        통계 화면과 같은 기준이에요. 운동의 주 타깃 부위에만 1세트로 세고, 보조 부위는 세지 않아요 (회복 점검에서만 0.5세트로 넣어요).
      </p>

      {!isNew && stored && <ProgramHistory p={stored} />}
      {!isNew && stored && <ProgressControls p={stored} />}

      {!isNew && (
        <button
          className="btn danger block"
          style={{ marginTop: 18 }}
          onClick={async () => {
            if (await ask({ title: '프로그램 삭제', message: '이 프로그램을 삭제할까요? 루틴과 운동 기록은 그대로 남아요.', ok: '삭제', danger: true })) {
              deleteProgram(draft.id);
              navigate('/programs', { replace: true });
            }
          }}
        >
          프로그램 삭제
        </button>
      )}

      {picking != null && (
        <ActionSheet
          title={`${dayLabel(picking, draft, weekStart)}에 할 루틴`}
          onClose={() => setPicking(null)}
          actions={[
            ...routineList.map((r) => ({
              label: r.name,
              active: draft.days[picking] === r.id,
              onClick: () => update((p) => ({ ...p, days: p.days.map((d, j) => (j === picking ? r.id : d)) })),
            })),
            {
              label: '휴식',
              active: draft.days[picking] == null,
              onClick: () => update((p) => ({ ...p, days: p.days.map((d, j) => (j === picking ? null : d)) })),
            },
            ...(draft.days[picking] && routines.get(draft.days[picking]!)
              ? [{ label: `✎ ${routines.get(draft.days[picking]!)!.name} 운동 편집`, onClick: () => editDay(draft, draft.days[picking]!) }]
              : []),
            { label: '＋ 루틴 없이 이 날 운동 새로 만들기', onClick: () => void newDay(picking) },
          ]}
        />
      )}
    </div>
  );
}

function IssueRow({ x, from, to }: { x: RecoveryIssue; from: string; to: string }) {
  const gapDays = x.gapHours / 24;
  const more = Math.max(1, x.needDays - gapDays);
  return (
    <div style={{ padding: '8px 0', borderTop: '1px solid var(--line)' }}>
      <div className="row small" style={{ gap: 6 }}>
        <span style={{ width: 10, height: 10, borderRadius: 3, background: STATUS_COLOR[x.status], flex: 'none' }} />
        <b className="grow">{SUB_LABEL[x.sub]}</b>
        <b style={{ color: STATUS_COLOR[x.status] }}>{RECOVERY_STATUS_LABEL[x.status]}</b>
      </div>
      <div className="tiny muted" style={{ marginTop: 3 }}>
        {from} → {to}
      </div>
      <div className="tiny muted tnum">
        약 {fmtSets(x.amount)}세트 자극(보조 0.5 포함) · 회복에 약 {x.hours}시간, 다음 사용까지 {x.gapHours}시간
      </div>
      <div className="tiny" style={{ marginTop: 3, color: 'var(--text-2)' }}>
        {x.reduceTo != null
          ? `이 날 ${SUB_LABEL[x.sub]} 자극을 약 ${fmtSets(x.reduceTo)}세트 이하로 줄이거나, 사이에 ${more}일 더 쉬어 보세요.`
          : `세트를 줄이기보다 사이에 ${more}일 더 두거나 다른 날로 옮기는 편이 나아요.`}
      </div>
    </div>
  );
}

/** 부위 × 날짜 표: 숫자 칸은 그날 자극, 색 칸은 남은 피로, 테두리는 피로가 남은 채로 다시 쓰는 날 */
function RecoveryGrid({ a, weekStart }: { a: ProgramAnalysis; weekStart: 0 | 1 }) {
  const N = a.days;
  const cols = `56px repeat(${N}, minmax(0, 1fr))`;
  return (
    <div style={{ marginTop: 14 }}>
      <div style={{ display: 'grid', gridTemplateColumns: cols, gap: 2, alignItems: 'center' }}>
        <span />
        {Array.from({ length: N }, (_, d) => (
          <span key={d} className="tiny faint" style={{ textAlign: 'center', opacity: a.load[d].size ? 1 : 0.6 }}>
            {dayLabel(d, N, weekStart, true)}
          </span>
        ))}
        {a.subs.map((sub) => (
          <RowCells key={sub} a={a} sub={sub} />
        ))}
      </div>
      <div className="row tiny faint" style={{ marginTop: 8, gap: 10, flexWrap: 'wrap' }}>
        <span>숫자: 그날 자극(세트)</span>
        <span className="row" style={{ gap: 4 }}>
          <span style={{ width: 10, height: 10, borderRadius: 3, background: LEVEL_COLOR[1], opacity: 0.55 }} />
          남은 피로
        </span>
        <span className="row" style={{ gap: 4 }}>
          <span style={{ width: 10, height: 10, borderRadius: 3, boxShadow: `inset 0 0 0 2px ${LEVEL_COLOR[3]}` }} />
          피로가 남은 채로 다시 운동
        </span>
      </div>
    </div>
  );
}

function RowCells({ a, sub }: { a: ProgramAnalysis; sub: (typeof a.subs)[number] }) {
  return (
    <>
      <span className="tiny ellipsis" style={{ color: 'var(--text-2)' }}>
        {SUB_LABEL[sub]}
      </span>
      {a.load.map((m, d) => {
        const amount = m.get(sub) ?? 0;
        const lv = levelOfResidual(a.before[d].get(sub));
        const hit = amount > 0;
        return (
          <span
            key={d}
            className="tnum"
            title={hit ? `${fmtSets(amount)}세트` : undefined}
            style={{
              height: 20,
              borderRadius: 4,
              fontSize: 10,
              fontWeight: 700,
              lineHeight: '20px',
              textAlign: 'center',
              overflow: 'hidden',
              color: hit ? '#fff' : 'transparent',
              background: hit ? 'var(--accent)' : lv > 0 ? LEVEL_COLOR[lv] : 'var(--surface-2)',
              opacity: hit ? 1 : lv > 0 ? 0.55 : 1,
              boxShadow: hit && lv > 0 ? `inset 0 0 0 2px ${LEVEL_COLOR[lv]}` : undefined,
            }}
          >
            {hit ? fmtSets(Math.round(amount)) : ''}
          </span>
        );
      })}
    </>
  );
}

/** 프로그램 진행: 홈에서 오늘 루틴을 추천받기 */
function ProgressControls({ p }: { p: Program }) {
  const progress = useStore((s) => s.settings.program);
  const updateSettings = useStore((s) => s.updateSettings);
  const programs = useStore((s) => s.programs ?? []);
  const workouts = useStore((s) => s.workouts);
  const weekStart = useStore((s) => s.settings.weekStart);
  const routines = useRoutineMap();
  const [picking, setPicking] = useState(false);
  const current = progress?.id === p.id;
  const W = weeksOf(p);
  const weekly = W > 0;
  const plan = current ? programToday(progress, programs, routines, workouts, weekStart) : null;
  const setStart = (i: number) => updateSettings({ program: { id: p.id, next: i, at: yesterday() } });
  /** 여러 주 프로그램: 이번 주를 w주차(0부터)로 */
  const setWeek = (w: number) => updateSettings({ program: { id: p.id, next: 0, at: yesterday(), anchor: anchorFor(w, weekStart) } });
  const curWeek = current && progress && W >= 2 ? weekIndex(progress, W, weekStart) : null;
  const slotName = (i: number) => {
    const r = p.days[i] ? routines.get(p.days[i]!) : undefined;
    return `${dayLabel(i, p, weekStart)}${weekly ? '요일' : ''} · ${r?.name ?? '휴식'}`;
  };

  return (
    <>
      <div className="section-title">진행</div>
      <div className="card">
        {current ? (
          <>
            <div className="small" style={{ fontWeight: 700, color: 'var(--accent)' }}>
              진행 중 · 홈에서 오늘 할 루틴을 추천해요
            </div>
            {plan && (
              <div className="small muted" style={{ marginTop: 4 }}>
                {plan.doneToday
                  ? `오늘 운동 완료 · 다음은 ${plan.weekly ? (plan.next ? slotName(plan.next.idx) : '-') : slotName(plan.idx)}`
                  : `오늘: ${slotName(plan.idx)}`}
              </div>
            )}
            <div className="row" style={{ gap: 8, marginTop: 10 }}>
              {(!weekly || W >= 2) && (
                <button className="btn sm grow" onClick={() => setPicking(true)}>
                  {W >= 2 ? `이번 주 = ${(curWeek ?? 0) + 1}주차 · 바꾸기` : '오늘 위치 바꾸기'}
                </button>
              )}
              <button className="btn sm grow" onClick={() => updateSettings({ program: null })}>
                진행 그만하기
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="small muted">
              {W >= 2
                ? `진행하면 요일에 맞춰 홈에 오늘 할 루틴이 떠요. 이번 주를 몇 주차로 할지 골라요.`
                : weekly
                ? '진행하면 요일에 맞춰 홈에 오늘 할 루틴이 떠요.'
                : `진행하면 순서대로 홈에 오늘 할 루틴이 떠요. 하루를 빼먹어도 다음 루틴이 기다려요.`}
              {progress && ' 지금 진행 중인 다른 프로그램은 멈춰요.'}
            </div>
            <button
              className="btn primary block"
              style={{ marginTop: 10 }}
              disabled={!p.days.some(Boolean)}
              onClick={() => (W === 1 ? setStart(0) : setPicking(true))}
            >
              이 프로그램 진행하기
            </button>
          </>
        )}
      </div>
      {picking && W >= 2 && (
        <ActionSheet
          title="이번 주는 몇 주차인가요?"
          onClose={() => setPicking(false)}
          actions={Array.from({ length: W }, (_, w) => ({
            label: `${w + 1}주차${w === 0 ? ' (처음부터)' : ''}`,
            active: curWeek === w,
            onClick: () => setWeek(w),
          }))}
        />
      )}
      {picking && W < 2 && (
        <ActionSheet
          title="오늘은 몇째 날인가요?"
          onClose={() => setPicking(false)}
          actions={p.days.map((_, i) => ({
            label: slotName(i),
            active: !!plan && !plan.doneToday && plan.idx === i,
            onClick: () => setStart(i),
          }))}
        />
      )}
    </>
  );
}
