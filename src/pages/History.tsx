import { Confetti } from '../components/Confetti';
import { socialReady } from '../lib/socialApi';
import { workoutShared } from '../lib/socialData';
import { useSocial } from '../social';
import { vsLastCycle } from '../lib/overload';
import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ask, askText } from '../components/Dialog';
import { Icon } from '../components/Icon';
import { ReviewCard, reviewSummary } from '../components/ReviewCard';
import { WhenSheet } from '../components/WhenSheet';
import { RoutinePickSheet } from '../components/RoutinePickSheet';
import { BodyMap } from '../components/BodyMap';
import { RirChip, RirSheet } from '../components/RirSheet';
import { rirBase, rirOf, type RirBase } from '../lib/rir';
import { fatigueAt } from '../lib/fatigue';
import { findPRs, fmtVolume, latestBodyweight, workoutSetCount, workoutVolumeKg } from '../lib/stats';
import { dayKey, dayLabel, parseDayKey, workoutsByDay } from '../lib/calendar';
import { fmtDate, fmtDurationLong, fmtSet, fmtTime, variantName } from '../lib/util';
import { useMaps, useStore } from '../store';
import { GRIP_LABEL, SET_TAG_TAG, type Workout, type WorkoutPlan } from '../types';
import { PlanSheet } from '../components/PlanSheet';
import { sortPlans } from '../lib/plans';
import { Stats } from './Stats';

export function WorkoutCard({ w }: { w: Workout }) {
  const maps = useMaps();
  const bw = useStore((st) => latestBodyweight(st.workouts));
  const volume = workoutVolumeKg(w, maps.v, maps.ex, bw);
  return (
    <Link to={`/history/${w.id}`} className="card" style={{ display: 'block' }}>
      <div className="row">
        <div className="grow">
          <div style={{ fontWeight: 700 }} className="ellipsis">
            {w.name}
          </div>
          <div className="tiny muted">
            {fmtDate(w.startedAt)}
            {w.gymId && maps.gym.get(w.gymId) && ` · ${maps.gym.get(w.gymId)!.name}`}
          </div>
        </div>
        <Icon name="chevron" size={18} />
      </div>
      <div className="row tiny muted" style={{ gap: 12, margin: '8px 0 6px' }}>
        <span>
          <Icon name="timer" size={13} /> {fmtDurationLong((w.endedAt ?? w.startedAt) - w.startedAt)}
        </span>
        <span>{workoutSetCount(w)}세트</span>
        {volume > 0 && <span>{fmtVolume(volume)}</span>}
      </div>
      {w.exercises.slice(0, 5).map((e) => {
        const v = e.variantId ? maps.v.get(e.variantId) : undefined;
        return (
          <div key={e.id} className="small ellipsis">
            <span className="faint">{e.sets.length} ×</span> {maps.ex.get(e.exerciseId)?.name ?? '?'}
            {v && <span className="faint"> · {variantName(v)}</span>}
          </div>
        );
      })}
      {w.exercises.length > 5 && <div className="tiny faint">외 {w.exercises.length - 5}개</div>}
      {(w.review || w.note) && (
        <div className="tiny muted" style={{ marginTop: 6, paddingTop: 6, borderTop: '1px solid var(--line)' }}>
          {reviewSummary(w.review)}
          {w.review?.tags?.length ? <span className="faint">{reviewSummary(w.review) ? ' · ' : ''}{w.review.tags.join(', ')}</span> : null}
          {w.note && <div className="ellipsis faint">“{w.note}”</div>}
        </div>
      )}
    </Link>
  );
}

export function History() {
  const workouts = useStore((s) => s.workouts);
  const active = useStore((s) => s.active);
  const maps = useMaps();
  const [params, setParams] = useSearchParams();
  // ?d=YYYY-MM-DD 로 들어오면 그날을 고른 상태 (홈의 주간 달력에서 누를 때)
  const picked = params.get('d');
  const pickedDate = picked ? parseDayKey(picked) : null;
  const navigate = useNavigate();
  const startWorkout = useStore((s) => s.startWorkout);
  const [backdating, setBackdating] = useState(false);
  // 날짜를 고른 뒤 빈 운동/루틴 고르기 (at 없음 = 오늘 지금부터)
  const [pickAt, setPickAt] = useState<{ at?: { startedAt: number; endedAt: number } } | null>(null);
  const [cursor, setCursor] = useState(() => {
    const d = pickedDate ?? new Date();
    return { y: d.getFullYear(), m: d.getMonth() };
  });

  const byDay = useMemo(() => workoutsByDay(workouts, maps.ex), [workouts, maps.ex]);
  const routines = useStore((s) => s.routines);
  const plans = useStore((s) => s.plans ?? []);
  const [planEdit, setPlanEdit] = useState<WorkoutPlan | 'new' | null>(null);
  const routineMap = useMemo(() => new Map(routines.map((r) => [r.id, r])), [routines]);
  const inMonth = useMemo(
    () =>
      workouts.filter((w) => {
        const d = new Date(w.startedAt);
        return d.getFullYear() === cursor.y && d.getMonth() === cursor.m;
      }),
    [workouts, cursor],
  );
  const shown = picked ? (byDay.get(picked)?.workouts ?? []) : inMonth;
  const activeKey = active ? dayKey(active.startedAt) : null;
  const daysTrained = new Set(inMonth.map((w) => dayKey(w.startedAt))).size;

  const first = new Date(cursor.y, cursor.m, 1).getDay();
  const count = new Date(cursor.y, cursor.m + 1, 0).getDate();
  const todayKey = dayKey(Date.now());
  const move = (d: number) => {
    setParams({}, { replace: true });
    setCursor((c) => {
      const m = c.m + d;
      return { y: c.y + Math.floor(m / 12), m: ((m % 12) + 12) % 12 };
    });
  };

  return (
    <div className="page">
      <div className="page-head">
        <h1>기록</h1>
      </div>
      <div className="card">
        <div className="row" style={{ marginBottom: 10 }}>
          <button className="icon-btn" onClick={() => move(-1)} aria-label="이전 달">
            <Icon name="back" size={18} />
          </button>
          <div className="grow" style={{ textAlign: 'center', fontWeight: 700 }}>
            {cursor.y}년 {cursor.m + 1}월
            <div className="tiny muted" style={{ fontWeight: 500 }}>
              {daysTrained}일 · {inMonth.length}회 운동
            </div>
          </div>
          <button className="icon-btn" onClick={() => move(1)} aria-label="다음 달">
            <Icon name="chevron" size={18} />
          </button>
        </div>
        <div className="cal">
          {['일', '월', '화', '수', '목', '금', '토'].map((d) => (
            <div key={d} className="dow">
              {d}
            </div>
          ))}
          {Array.from({ length: first }, (_, i) => (
            <div key={'b' + i} />
          ))}
          {Array.from({ length: count }, (_, i) => i + 1).map((d) => {
            const k = dayKey(new Date(cursor.y, cursor.m, d).getTime());
            const info = byDay.get(k);
            const dayPlans = k >= todayKey ? plans.filter((p) => p.date === k) : [];
            const planName = dayPlans.length ? routineMap.get(dayPlans[0].routineId)?.name ?? '예약' : '';
            const cls = ['day', info && 'has', !info && dayPlans.length > 0 && 'planned', k === todayKey && 'today', k === picked && 'picked', k === activeKey && 'live']
              .filter(Boolean)
              .join(' ');
            return (
              <button
                key={d}
                className={cls}
                onClick={() => setParams(k === picked ? {} : { d: k }, { replace: true })}
                aria-label={`${cursor.m + 1}월 ${d}일${info ? ` ${dayLabel(info, routineMap)} 운동 ${info.workouts.length}회` : ''}${dayPlans.length ? ` ${planName} 예약` : ''}`}
              >
                <span className="num">{d}</span>
                {info && <span className="mus">{dayLabel(info, routineMap)}</span>}
                {!info && planName && <span className="mus">{planName}</span>}
                {info && info.workouts.length > 1 && <span className="cnt">{info.workouts.length}</span>}
              </button>
            );
          })}
        </div>
        <div className="row tiny faint" style={{ marginTop: 8, gap: 12, justifyContent: 'center' }}>
          <span>
            <span className="cal-key has" />
            운동한 날 · 루틴 이름 또는 한 부위
          </span>
          {activeKey && (
            <span>
              <span className="cal-key live" />
              진행 중
            </span>
          )}
          {plans.some((p) => p.date >= todayKey) && (
            <span>
              <span className="cal-key planned" />
              예약
            </span>
          )}
        </div>
      </div>

      <div className="section-title">
        {pickedDate ? `${pickedDate.getMonth() + 1}월 ${pickedDate.getDate()}일 운동` : `${cursor.m + 1}월 운동`}
        {picked && (
          <button className="btn ghost sm" onClick={() => setParams({}, { replace: true })}>
            {cursor.m + 1}월 전체
          </button>
        )}
      </div>
      {picked && picked >= todayKey && (
        <>
          {sortPlans(plans.filter((p) => p.date === picked)).map((p) => (
            <button key={p.id} className="card row plan-card" style={{ width: '100%', gap: 10, textAlign: 'left' }} onClick={() => setPlanEdit(p)}>
              <Icon name="calendar" size={18} />
              <span className="grow" style={{ minWidth: 0 }}>
                <span className="tiny" style={{ display: 'block', color: 'var(--accent)', fontWeight: 700 }}>
                  예약{p.time && ` · ${p.time}`}
                  {p.notify && p.time && ' · 🔔'}
                </span>
                <span className="ellipsis" style={{ display: 'block', fontWeight: 700 }}>
                  {routineMap.get(p.routineId)?.name ?? '루틴'}
                </span>
                {p.note && <span className="tiny muted ellipsis" style={{ display: 'block' }}>{p.note}</span>}
              </span>
              <Icon name="edit" size={16} />
            </button>
          ))}
          <button className="btn soft block" style={{ marginBottom: 12 }} onClick={() => setPlanEdit('new')}>
            <Icon name="calendar" size={16} /> 이 날 운동 예약하기
          </button>
        </>
      )}
      {planEdit && <PlanSheet plan={planEdit === 'new' ? undefined : planEdit} date={picked ?? undefined} onClose={() => setPlanEdit(null)} />}
      {shown.length === 0 && (!picked || picked <= todayKey) && (
        <div className="empty">{picked ? '이 날에는 기록이 없어요.' : '이 달에는 기록이 없어요.'}</div>
      )}
      {picked && picked <= todayKey && !active && (
        <button className="btn soft block" style={{ marginBottom: 12 }} onClick={() => setBackdating(true)}>
          <Icon name="plus" size={16} /> 이 날 운동 기록하기
        </button>
      )}
      {picked && active && !shown.length && (
        <p className="tiny faint" style={{ textAlign: 'center' }}>
          진행 중인 운동을 마치면 이 날짜로 새 기록을 남길 수 있어요.
        </p>
      )}
      {backdating && picked && (
        <WhenSheet
          title={`${pickedDate!.getMonth() + 1}월 ${pickedDate!.getDate()}일 운동 기록`}
          okLabel="이 날짜로 기록 시작"
          allowLive={picked === todayKey}
          defaultDate={picked}
          onConfirm={(s, e) => {
            setBackdating(false);
            setPickAt({ at: e == null ? undefined : { startedAt: s, endedAt: e } });
          }}
          onClose={() => setBackdating(false)}
        />
      )}
      {pickAt && (
        <RoutinePickSheet
          onPick={(routineId) => {
            startWorkout({ routineId, at: pickAt.at });
            navigate('/workout');
          }}
          onClose={() => setPickAt(null)}
        />
      )}
      {shown.length > 0 && (
        <Link to={`/history/list?${picked ? `d=${picked}` : `m=${cursor.y}-${String(cursor.m + 1).padStart(2, '0')}`}`} className="card row" style={{ gap: 10 }}>
          <span className="grow" style={{ minWidth: 0 }}>
            <span style={{ display: 'block', fontWeight: 700 }}>
              {picked ? '이 날' : `${cursor.m + 1}월`} 운동 {shown.length}개
            </span>
            <span className="tiny muted ellipsis" style={{ display: 'block' }}>
              {shown.slice(0, 4).map((w) => w.name).join(' · ')}
              {shown.length > 4 && ` 외 ${shown.length - 4}개`}
            </span>
          </span>
          <span className="small" style={{ color: 'var(--accent)', fontWeight: 700, flex: 'none' }}>
            기록 상세 보기
          </span>
          <Icon name="chevron" size={16} />
        </Link>
      )}

      <Stats embedded />
    </div>
  );
}

/** 기록 상세 보기: 고른 날(?d=) 또는 달(?m=YYYY-MM)의 운동 목록 */
export function HistoryList() {
  const workouts = useStore((s) => s.workouts);
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const d = params.get('d');
  const m = params.get('m');
  const dd = d ? parseDayKey(d) : null;
  const list = workouts.filter((w) => (d ? dayKey(w.startedAt) === d : m ? dayKey(w.startedAt).startsWith(m) : true));
  const [y, mo] = (m ?? '').split('-').map(Number);
  const title = dd ? `${dd.getMonth() + 1}월 ${dd.getDate()}일 운동` : m ? `${y}년 ${mo}월 운동` : '운동 기록';
  return (
    <div className="page">
      <div className="page-head">
        <button className="icon-btn" onClick={() => navigate(-1)} aria-label="뒤로">
          <Icon name="back" />
        </button>
        <h1 className="small">{title}</h1>
        <span className="small muted" style={{ marginLeft: 'auto' }}>
          {list.length}개
        </span>
      </div>
      {list.length === 0 && <div className="empty">기록이 없어요.</div>}
      {list.map((w) => (
        <WorkoutCard key={w.id} w={w} />
      ))}
    </div>
  );
}

export function WorkoutDetail() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const justDone = params.get('done') === '1';
  const workouts = useStore((s) => s.workouts);
  const active = useStore((s) => s.active);
  const startWorkout = useStore((s) => s.startWorkout);
  const deleteWorkout = useStore((s) => s.deleteWorkout);
  const routineFromWorkout = useStore((s) => s.routineFromWorkout);
  const gyms = useStore((s) => s.gyms);
  const bw = useStore((s) => latestBodyweight(s.workouts));
  const maps = useMaps();
  const navigate = useNavigate();
  const w = workouts.find((x) => x.id === id);

  const vsLast = useMemo(() => (w && justDone ? vsLastCycle(w, workouts, maps.tracks) : null), [w, justDone, workouts, maps.tracks]);
  const cycleDone = useStore((s) => (s.programCycles ?? []).find((c) => c.workoutId === id));
  const prs = useMemo(() => (w ? findPRs(w, workouts, maps.tracks) : new Map<string, string[]>()), [w, workouts, maps.tracks]);
  // 운동별 추정 RIR 기준 (이 운동 전 기록으로)
  const rirBases = useMemo(() => {
    const m = new Map<string, RirBase | null>();
    if (!w) return m;
    for (const e of w.exercises)
      m.set(e.id, maps.tracks[e.exerciseId] === 'weight' ? rirBase(workouts, e.exerciseId, e.variantId, e.grip, w.startedAt) : null);
    return m;
  }, [w, workouts, maps.tracks]);
  const updateWorkout = useStore((s) => s.updateWorkout);
  const [rirFor, setRirFor] = useState<{ entryId: string; setId: string } | null>(null);
  // 이 운동을 마친 직후의 부위별 피로도 (그 전 사흘 안의 운동도 남은 만큼 반영)
  const fatigue = useMemo(() => (w ? fatigueAt(workouts, maps.ex, w.endedAt ?? w.startedAt) : null), [w, workouts, maps.ex]);
  if (!w) return <div className="empty">기록을 찾을 수 없어요.</div>;

  const volume = workoutVolumeKg(w, maps.v, maps.ex, bw);
  const gymName = w.gymId ? gyms.find((g) => g.id === w.gymId)?.name : null;

  return (
    <div className="page">
      <div className="page-head">
        <button className="icon-btn" onClick={() => (justDone ? navigate('/', { replace: true }) : navigate(-1))} aria-label="뒤로">
          <Icon name={justDone ? 'x' : 'back'} />
        </button>
        <h1 className="small">{justDone ? '운동 완료!' : w.name}</h1>
        <Link to={`/history/${w.id}/edit`} className="btn ghost sm" style={{ marginLeft: 'auto' }}>
          <Icon name="edit" size={16} /> 수정
        </Link>
      </div>

      {justDone && <Confetti />}
      {justDone && (
        <div className="card done-card" style={{ marginBottom: 12, textAlign: 'center', padding: '18px 14px' }}>
          <div className="done-stamp">
            <Icon name="check" size={18} /> {w.programSlot ? '계획대로 완료' : '오늘 운동 완료'}
          </div>
          <div style={{ fontSize: 20, fontWeight: 800 }}>{w.name}</div>
          <div className="small muted">수고했어요. 기록이 기구별로 저장됐어요.</div>
          {vsLast && (
            <div className="tiny" style={{ marginTop: 6, color: 'var(--text-2)' }}>
              지난 사이클 같은 날 대비 · <b style={{ color: 'var(--ok)' }}>향상 {vsLast.up}</b> · 유지 {vsLast.same} ·{' '}
              <b style={{ color: vsLast.down ? 'var(--danger)' : undefined }}>하락 {vsLast.down}</b>
            </div>
          )}
          {cycleDone && (
            <div className="small" style={{ marginTop: 8, fontWeight: 700, color: cycleDone.complete ? 'var(--ok)' : 'var(--text-2)' }}>
              {cycleDone.complete
                ? `🏅 프로그램 사이클 완료! ${cycleDone.total}일 모두 계획대로 해냈어요`
                : `프로그램 사이클 마침 · ${cycleDone.done}/${cycleDone.total} 완료`}
            </div>
          )}
          {prs.size > 0 && (
            <div className="pr-badge" style={{ marginTop: 10, fontSize: 13, padding: '4px 10px' }}>
              <Icon name="trophy" size={15} /> 신기록 {prs.size}개
            </div>
          )}
        </div>
      )}
      {justDone && <ReviewCard w={w} highlight />}
      <ShareRow w={w} />

      <div className="small muted" style={{ marginBottom: 10 }}>
        {fmtDate(w.startedAt, true)} · {fmtTime(w.startedAt)}–{w.endedAt ? fmtTime(w.endedAt) : ''}
        {gymName && ` · ${gymName}`}
      </div>
      <div className="stats" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
        <div className="stat">
          <div className="label">시간</div>
          <div className="value" style={{ fontSize: 18 }}>
            {fmtDurationLong((w.endedAt ?? w.startedAt) - w.startedAt)}
          </div>
        </div>
        <div className="stat">
          <div className="label">세트</div>
          <div className="value" style={{ fontSize: 18 }}>
            {workoutSetCount(w)}
          </div>
        </div>
        <div className="stat">
          <div className="label">볼륨</div>
          <div className="value" style={{ fontSize: 18 }}>
            {fmtVolume(volume)}
          </div>
        </div>
      </div>

      {fatigue && [...fatigue.values()].some((f) => f.level > 0) && (
        <div className="card" style={{ marginTop: 14 }}>
          <div style={{ fontWeight: 700, marginBottom: 2 }}>운동 직후 근육 피로도</div>
          <div className="tiny faint" style={{ marginBottom: 10 }}>
            이번 운동과 그 전 사흘 동안 한 운동을 합쳐 어림한 값이에요.
          </div>
          <BodyMap fatigue={fatigue} />
        </div>
      )}

      <div style={{ marginTop: 14 }}>
        {w.exercises.map((e) => {
          const ex = maps.ex.get(e.exerciseId);
          const v = e.variantId ? maps.v.get(e.variantId) : undefined;
          let n = 0;
          return (
            <div key={e.id} className="card">
              <Link to={v ? `/exercises/${e.exerciseId}/v/${encodeURIComponent(v.id)}` : `/exercises/${e.exerciseId}`}>
                <div style={{ fontWeight: 700 }}>{ex?.name ?? '?'}</div>
                <div className="small" style={{ color: v ? 'var(--accent)' : 'var(--warn)' }}>
                  {variantName(v, gyms)}
                  {e.grip && <span className="muted"> · {GRIP_LABEL[e.grip]}</span>}
                </div>
              </Link>
              <div style={{ marginTop: 6 }}>
                {e.sets.map((s) => (
                  <div key={s.id} className="set-line">
                    <span className="n">{s.kind === 'warmup' ? 'W' : s.kind === 'drop' ? '↳' : ++n}</span>
                    <span>{fmtSet(s, ex?.track ?? 'weight', v?.unit)}</span>
                    {s.kind === 'drop' && <span className="tag">드롭</span>}
                    {s.tags?.map((t) => (
                      <span key={t} className="tag">
                        {SET_TAG_TAG[t]}
                      </span>
                    ))}
                    {prs.get(s.id)?.map((l) => (
                      <span key={l} className="pr-badge">
                        <Icon name="trophy" size={12} /> {l}
                      </span>
                    ))}
                    {(() => {
                      const r = maps.tracks[e.exerciseId] === 'weight' ? rirOf(rirBases.get(e.id) ?? null, s, e.sets, e.restSec) : null;
                      return r ? (
                        <span style={{ marginLeft: 'auto' }}>
                          <RirChip r={r} onClick={() => setRirFor({ entryId: e.id, setId: s.id })} />
                        </span>
                      ) : null;
                    })()}
                  </div>
                ))}
              </div>
              {e.note && <div className="small muted" style={{ marginTop: 6 }}>{e.note}</div>}
            </div>
          );
        })}
      </div>

      {rirFor &&
        (() => {
          const e = w.exercises.find((x) => x.id === rirFor.entryId);
          const s = e?.sets.find((x) => x.id === rirFor.setId);
          const base = e ? (rirBases.get(e.id) ?? null) : null;
          const r = s && e ? rirOf(base, s, e.sets, e.restSec) : null;
          if (!e || !s || !r) return null;
          return (
            <RirSheet
              set={s}
              r={r}
              base={base}
              unit={(e.variantId ? maps.v.get(e.variantId)?.unit : undefined) ?? 'kg'}
              onPick={(v) => {
                updateWorkout({
                  ...w,
                  exercises: w.exercises.map((x) =>
                    x.id !== e.id ? x : { ...x, sets: x.sets.map((y) => (y.id !== s.id ? y : { ...y, rpe: v, rir: undefined })) },
                  ),
                });
                setRirFor(null);
              }}
              onClose={() => setRirFor(null)}
            />
          );
        })()}

      {!justDone && <ReviewCard w={w} />}

      <div className="stack" style={{ marginTop: 16 }}>
        <button
          className="btn soft block"
          disabled={!!active}
          onClick={() => {
            startWorkout({ copyOf: w.id });
            navigate('/workout');
          }}
        >
          <Icon name="copy" size={16} /> 이 운동 다시 하기
        </button>
        <button
          className="btn block"
          onClick={async () => {
            const name = await askText({ title: '루틴으로 저장', message: '루틴 이름을 정해 주세요.', value: w.name, ok: '저장' });
            if (name) navigate(`/routines/${routineFromWorkout(w.id, name)}`);
          }}
        >
          루틴으로 저장
        </button>
        <button
          className="btn danger block"
          onClick={async () => {
            if (await ask({ title: '기록 삭제', message: '이 운동 기록을 삭제할까요? 되돌릴 수 없어요.', ok: '삭제', danger: true })) {
              deleteWorkout(w.id);
              navigate('/history', { replace: true });
            }
          }}
        >
          기록 삭제
        </button>
      </div>
    </div>
  );
}

/** 로그인했을 때: 이 운동을 친구에게 공유할지 */
function ShareRow({ w }: { w: Workout }) {
  const me = useSocial((s) => s.me);
  const settings = useStore((s) => s.settings);
  const setShare = useStore((s) => s.setWorkoutShare);
  if (!socialReady || !me) return null;
  const on = workoutShared(w, settings);
  const def = settings.shareWorkouts ?? true;
  return (
    <button
      className="card row"
      style={{ width: '100%', gap: 10, textAlign: 'left', padding: '10px 14px' }}
      role="switch"
      aria-checked={on}
      onClick={() => setShare(w.id, !on === def ? undefined : !on)}
    >
      <Icon name="users" size={18} />
      <span className="grow">
        <span className="small" style={{ fontWeight: 600 }}>
          {on ? '친구에게 공유 중' : '친구에게 공유 안 함'}
        </span>
        <span className="tiny faint" style={{ display: 'block' }}>
          {on ? '운동 이름·종목·세트 요약이 보여요' : '이 운동은 나만 봐요'}
        </span>
      </span>
      <span className={'switch' + (on ? ' on' : '')} aria-hidden="true" />
    </button>
  );
}
