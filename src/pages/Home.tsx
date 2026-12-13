import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Icon } from '../components/Icon';
import { fmtVolume, latestBodyweight } from '../lib/stats';
import { dayKey, dayLabel, workoutsByDay } from '../lib/calendar';
import { computeWeek, startOfWeek } from '../lib/weekly';

const DOW = ['일', '월', '화', '수', '목', '금', '토'];
import { fmtDate, fmtDurationLong } from '../lib/util';
import { useMaps, useStore } from '../store';
import { MUSCLE_LABEL } from '../types';
import { ActiveTime } from './ActiveWorkout';
import { Sheet } from '../components/Sheet';
import { NOTICES } from '../lib/notices';
import { WhenSheet } from '../components/WhenSheet';
import { RoutineLine } from '../components/RoutineSummary';
import { BodyMap, FatigueList } from '../components/BodyMap';
import { RECOVERY_NOTE, fatigueAt } from '../lib/fatigue';
import { WorkoutCard } from './History';
import { ProgramTodayCard } from '../components/ProgramToday';
import { PlanCards } from '../components/PlanCards';

export function Home() {
  const active = useStore((s) => s.active);
  const routines = useStore((s) => s.routines);
  const workouts = useStore((s) => s.workouts);
  const startWorkout = useStore((s) => s.startWorkout);
  const maps = useMaps();
  const navigate = useNavigate();

  const weekStartDay = useStore((s) => s.settings.weekStart ?? 1);
  const noticeSeen = useStore((s) => s.settings.noticeSeen);
  const updateSettings = useStore((s) => s.updateSettings);
  const [noticeOpen, setNoticeOpen] = useState(false);
  const hasNew = !!NOTICES[0] && NOTICES[0].id !== noticeSeen;
  const openNotices = () => {
    setNoticeOpen(true);
    if (NOTICES[0]) updateSettings({ noticeSeen: NOTICES[0].id });
  };
  const bw = useStore((s) => latestBodyweight(s.workouts));
  // 통계 화면과 같은 규칙(워밍업·유산소 제외)으로 이번 주 집계
  const week = useMemo(
    () => computeWeek(workouts, startOfWeek(Date.now(), weekStartDay), maps.ex, maps.v, bw),
    [workouts, weekStartDay, maps, bw],
  );
  // 이번 주 7일 달력
  const weekStartTs = startOfWeek(Date.now(), weekStartDay);
  const byDay = useMemo(() => workoutsByDay(workouts, maps.ex), [workouts, maps.ex]);
  const routineMap = useMemo(() => new Map(routines.map((r) => [r.id, r])), [routines]);
  const todayKey = dayKey(Date.now());
  const activeKey = active ? dayKey(active.startedAt) : null;
  const plans = useStore((s) => s.plans ?? []);
  const plannedOn = (k: string) => plans.find((p) => p.date === k);

  // 지금 부위별 회복 상태 (1분마다 다시 계산할 필요는 없어 화면을 열 때 기준)
  const fatigue = useMemo(() => fatigueAt(workouts, maps.ex), [workouts, maps.ex]);
  const anyFatigue = [...fatigue.values()].some((f) => f.level > 0);
  const [showFatigueList, setShowFatigueList] = useState(false);

  const topMuscles = [...week.muscles.entries()].filter(([, b]) => b.sets > 0).sort((a, b) => b[1].sets - a[1].sets);

  const quick = useMemo(
    () =>
      routines
        .filter((r) => !r.programOnly)
        .sort((a, b) => (b.lastUsedAt ?? b.createdAt) - (a.lastUsedAt ?? a.createdAt))
        .slice(0, 4),
    [routines],
  );
  const pastRoutines = useMemo(
    () => routines.filter((r) => !r.programOnly && r.items.length > 0).sort((a, b) => (b.lastUsedAt ?? b.createdAt) - (a.lastUsedAt ?? a.createdAt)),
    [routines],
  );

  const [backdating, setBackdating] = useState(false);
  // 지난 운동: 날짜를 고른 뒤 빈 운동/루틴 고르기
  const [pastAt, setPastAt] = useState<{ startedAt: number; endedAt: number } | null>(null);
  const start = (routineId?: string, at?: { startedAt: number; endedAt: number }) => {
    startWorkout({ routineId, at });
    navigate('/workout');
  };

  return (
    <div className="page">
      <div className="page-head">
        <h1>운동기록</h1>
        <span className="row" style={{ gap: 2 }}>
          <button className="icon-btn notice-btn" aria-label={hasNew ? '공지사항 (새 공지 있음)' : '공지사항'} onClick={openNotices}>
            <Icon name="bell" />
            {hasNew && <span className="notice-dot" />}
          </button>
          <Link to="/settings" className="icon-btn" aria-label="설정">
            <Icon name="settings" />
          </Link>
        </span>
      </div>
      {noticeOpen && <NoticeSheet onClose={() => setNoticeOpen(false)} />}
      <p className="muted small" style={{ margin: '-6px 2px 16px' }}>
        {fmtDate(Date.now())}
      </p>

      {active ? (
        <Link to="/workout" className="card" style={{ display: 'block', background: 'var(--accent)', color: 'var(--accent-ink)' }}>
          <div className="row">
            <span className="live-dot" />
            <span className="small" style={{ fontWeight: 600 }}>
              운동 진행 중
            </span>
          </div>
          <div style={{ fontSize: 20, fontWeight: 800, marginTop: 4 }}>{active.name}</div>
          <div className="row small" style={{ marginTop: 2, opacity: 0.9 }}>
            <ActiveTime w={active} /> · {active.exercises.length}개 운동
            <span className="grow" />
            이어하기 <Icon name="chevron" size={16} />
          </div>
        </Link>
      ) : (
        <>
          <button className="btn primary block" style={{ height: 54, fontSize: 16 }} onClick={() => start()}>
            <Icon name="plus" /> 빈 운동 시작
          </button>
          <button className="btn ghost block sm" style={{ marginTop: 6 }} onClick={() => setBackdating(true)}>
            <Icon name="calendar" size={15} /> 지난 운동 기록하기
          </button>
        </>
      )}
      {!active && <ProgramTodayCard fatigue={fatigue} onStart={(id) => start(id)} />}
      {/* 예약은 프로그램 카드 아래 (프로그램이 우선) */}
      <PlanCards />
      {backdating && (
        <WhenSheet
          title="언제 한 운동인가요?"
          okLabel="이 날짜로 기록 시작"
          allowLive={false}
          onConfirm={(s, e) => {
            setBackdating(false);
            setPastAt({ startedAt: s, endedAt: e ?? s });
          }}
          onClose={() => setBackdating(false)}
        />
      )}
      {pastAt && (
        <Sheet title="어떤 운동을 기록할까요?" onClose={() => setPastAt(null)}>
          <button className="list-item" onClick={() => start(undefined, pastAt)}>
            <Icon name="plus" size={18} />
            <div className="grow" style={{ fontWeight: 700 }}>빈 운동으로 기록</div>
          </button>
          {pastRoutines.length > 0 && <div className="section-title">루틴으로 기록</div>}
          {pastRoutines.map((r) => (
            <button key={r.id} className="list-item" onClick={() => start(r.id, pastAt)}>
              <div className="grow ellipsis" style={{ textAlign: 'left' }}>
                <div style={{ fontWeight: 700 }}>{r.name}</div>
                <div className="tiny faint ellipsis">
                  <RoutineLine r={r} />
                </div>
              </div>
              <Icon name="chevron" size={18} />
            </button>
          ))}
          <div className="tiny faint" style={{ marginTop: 8 }}>루틴을 고르면 운동과 세트가 채워진 채로 시작해요. 실제로 한 대로 고친 뒤 끝내면 그 날짜로 저장돼요.</div>
        </Sheet>
      )}

      <div className="section-title">
        이번 주
        <Link to="/stats" className="btn ghost sm">
          통계 <Icon name="chevron" size={14} />
        </Link>
      </div>
      <div className="week-strip">
        {Array.from({ length: 7 }, (_, i) => {
          const day = new Date(weekStartTs);
          day.setDate(day.getDate() + i);
          const k = dayKey(day.getTime());
          const info = byDay.get(k);
          const planned = !info && k >= todayKey ? plannedOn(k) : undefined;
          const plannedName = planned ? routineMap.get(planned.routineId)?.name ?? '예약' : '';
          const cls = ['wd', info && 'has', planned && 'planned', k === todayKey && 'today', k === activeKey && 'live'].filter(Boolean).join(' ');
          const label = `${day.getMonth() + 1}월 ${day.getDate()}일${info ? ` ${dayLabel(info, routineMap)}` : planned ? ` ${plannedName} 예약` : ' 기록 없음'}`;
          const body = (
            <>
              <span>{DOW[day.getDay()]}</span>
              <span className="n">{day.getDate()}</span>
              <span className="m">{info ? dayLabel(info, routineMap) : k === activeKey ? '진행' : plannedName}</span>
            </>
          );
          return info || planned || k <= todayKey ? (
            <Link key={k} to={`/history?d=${k}`} className={cls} aria-label={label}>
              {body}
            </Link>
          ) : (
            <div key={k} className={cls} aria-label={label}>
              {body}
            </div>
          );
        })}
      </div>
      <Link to="/stats" className="stats" style={{ display: 'grid' }}>
        <div className="stat">
          <div className="label">운동</div>
          <div className="value">
            {week.workouts}
            <small>회</small>
          </div>
        </div>
        <div className="stat">
          <div className="label">시간</div>
          <div className="value" style={{ fontSize: week.durationMs >= 3600000 ? 18 : 22 }}>
            {week.durationMs ? fmtDurationLong(week.durationMs) : '0분'}
          </div>
        </div>
        <div className="stat">
          <div className="label">세트</div>
          <div className="value">
            {week.sets}
            <small>세트</small>
          </div>
          <div className="foot">워밍업 제외</div>
        </div>
        <div className="stat">
          <div className="label">볼륨</div>
          <div className="value">{fmtVolume(week.volumeKg)}</div>
          <div className="foot">무게 × 횟수 합계</div>
        </div>
      </Link>
      {topMuscles.length > 0 && (
        <Link to="/stats" className="chips" style={{ marginTop: 10 }}>
          {topMuscles.map(([m, b]) => (
            <span key={m} className="chip">
              {MUSCLE_LABEL[m]} <b className="tnum" style={{ color: 'var(--text)' }}>{b.sets}</b>
            </span>
          ))}
        </Link>
      )}

      {workouts.length > 0 && (
        <>
          <div className="section-title">
            근육 회복 상태
            {anyFatigue && (
              <button className="btn ghost sm" onClick={() => setShowFatigueList((x) => !x)}>
                {showFatigueList ? '접기' : '부위별 보기'}
              </button>
            )}
          </div>
          <div className="card">
            <BodyMap fatigue={fatigue} />
            {!anyFatigue && (
              <div className="small muted" style={{ textAlign: 'center', marginTop: 8 }}>
                모든 부위가 회복된 상태예요.
              </div>
            )}
            {anyFatigue && showFatigueList && <FatigueList fatigue={fatigue} />}
            <p className="tiny faint" style={{ margin: '10px 0 0', textAlign: 'center' }}>
              {RECOVERY_NOTE}
            </p>
          </div>
        </>
      )}

      <div className="section-title">
        루틴으로 시작
        <Link to="/routines" className="btn ghost sm">
          전체
        </Link>
      </div>
      {quick.length === 0 ? (
        <Link to="/routines/new" className="card" style={{ display: 'block' }}>
          <div className="title" style={{ fontWeight: 600 }}>
            첫 루틴 만들기
          </div>
          <div className="small muted">자주 하는 운동을 묶어 두면 한 번에 시작할 수 있어요.</div>
        </Link>
      ) : (
        <div className="list">
          {quick.map((r) => {
            return (
              <div key={r.id} className="list-item">
                <Link to={`/routines/${r.id}`} className="grow">
                  <div className="title ellipsis">{r.name}</div>
                  <div className="sub">
                    {r.items.length ? <RoutineLine r={r} /> : '비어 있음'}
                  </div>
                </Link>
                <button className="btn soft sm" disabled={!!active || r.items.length === 0} onClick={() => start(r.id)}>
                  <Icon name="play" size={14} /> 시작
                </button>
              </div>
            );
          })}
        </div>
      )}

      <div className="section-title">
        최근 운동
        {workouts.length > 0 && (
          <Link to="/history" className="btn ghost sm">
            전체
          </Link>
        )}
      </div>
      {workouts.length === 0 ? (
        <div className="card">
          <div style={{ fontWeight: 700, marginBottom: 6 }}>기구별로 따로 기록돼요</div>
          <div className="small muted">
            같은 시티드 로우라도 해머스트렝스 플레이트 머신, 라이프피트니스 핀 머신, 케이블은 무게감이 다르죠. 운동을 추가한 뒤{' '}
            <b style={{ color: 'var(--accent)' }}>기구</b>를 고르면 이전 기록과 최고 기록이 그 기구 기준으로만 보여요.
          </div>
        </div>
      ) : (
        workouts.slice(0, 3).map((w) => <WorkoutCard key={w.id} w={w} />)
      )}
    </div>
  );
}

function NoticeSheet({ onClose }: { onClose: () => void }) {
  return (
    <Sheet title="공지사항" onClose={onClose}>
      {NOTICES.length === 0 && <div className="small muted">아직 공지가 없어요.</div>}
      {NOTICES.map((n, i) => (
        <div key={n.id} className="notice" style={{ marginTop: i ? 18 : 0 }}>
          <div className="row" style={{ gap: 8, alignItems: 'baseline' }}>
            <b>{n.title}</b>
            <span className="tiny faint">{n.date}</span>
          </div>
          <ul className="small" style={{ margin: '6px 0 0', paddingLeft: 18, lineHeight: 1.6 }}>
            {n.items.map((t, j) => (
              <li key={j}>{t}</li>
            ))}
          </ul>
        </div>
      ))}
    </Sheet>
  );
}
