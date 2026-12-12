import { lazy, Suspense, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { GoalSheet, GoalTag } from '../components/Goal';
import { Icon } from '../components/Icon';
import { characterLevels } from '../lib/characterLevels';
import { socialReady } from '../lib/socialApi';
import { useSocial } from '../social';
import { useMaps, useStore } from '../store';
import { COLORS, DEFAULT_LOOK, FACES, growthLabel, HEADS, LEAN_WEEKLY_SETS, LEAN_WEEKS, leanLabel, MAX_WEEKS, PARTS, POSE_NAME, POSE_ORDER, WEEKLY_TARGET, type Look, type PoseKey } from '../character/types';
import { PhotoPicker } from './Friends';
import { AccountSection } from './Settings';

// three.js는 무거워서 프로필을 열 때만 불러옴
const CharacterView = lazy(() => import('../character/CharacterView'));

/** 캐릭터 무대: 3D 캐릭터 + 포즈 버튼 (친구 프로필에서도 씀) */
export function CharacterStage({
  look,
  levels,
  pump,
  lean = 0,
  height = 380,
}: {
  look: Look;
  levels: ReturnType<typeof characterLevels>['levels'];
  pump: ReturnType<typeof characterLevels>['pump'];
  lean?: number;
  height?: number;
}) {
  const [pose, setPose] = useState<PoseKey>('relax');
  const [front, setFront] = useState(0);
  const next = () => setPose(POSE_ORDER[(POSE_ORDER.indexOf(pose as (typeof POSE_ORDER)[number]) + 1) % POSE_ORDER.length]);
  return (
    <>
      <div className="char-stage">
        <Suspense fallback={<div className="char-loading" style={{ height }}>캐릭터 불러오는 중…</div>}>
          <CharacterView look={look} levels={levels} pump={pump} lean={lean} pose={pose} onPose={setPose} height={height} frontKey={front} />
        </Suspense>
        <div className="char-tools">
          <button className="btn soft sm" onClick={next}>
            💪 {pose === 'relax' ? '포즈' : POSE_NAME[pose]}
          </button>
          <button className="btn soft sm" onClick={() => setFront((n) => n + 1)}>
            정면
          </button>
        </div>
        <div className="char-hint">끌어서 돌리기 · 눌러서 다음 포즈</div>
      </div>
      <div className="chips" style={{ marginBottom: 6 }}>
        {POSE_ORDER.map((k) => (
          <button key={k} className={'chip' + (pose === k ? ' on' : '')} onClick={() => setPose(k)}>
            {POSE_NAME[k]}
          </button>
        ))}
        <button className={'chip' + (pose === 'relax' ? ' on' : '')} onClick={() => setPose('relax')}>
          편하게
        </button>
      </div>
    </>
  );
}

export function Profile() {
  const me = useSocial((s) => s.me);
  const token = useSocial((s) => s.token);
  const workouts = useStore((s) => s.workouts);
  const look = useStore((s) => s.settings.character ?? DEFAULT_LOOK);
  const update = useStore((s) => s.updateSettings);
  const maps = useMaps();
  const [goalOpen, setGoalOpen] = useState(false);

  // 화면을 열 때 기준 (자정이 지나면 다시 열면 바뀜)
  const char = useMemo(() => characterLevels(workouts, maps.ex), [workouts, maps.ex]);
  const setLook = (p: Partial<Look>) => update({ character: { ...look, ...p } });
  const trained = PARTS.filter(([k]) => char.growth[k] > 0).length;

  return (
    <div className="page">
      <div className="page-head">
        <h1>프로필</h1>
        <Link to="/settings" className="icon-btn" aria-label="설정" style={{ marginLeft: 'auto' }}>
          <Icon name="settings" />
        </Link>
      </div>

      {me && token ? (
        <div className="row" style={{ gap: 12, marginBottom: 14 }}>
          <PhotoPicker user={me} size={56} />
          <div className="grow" style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 800, fontSize: 19 }} className="ellipsis">
              {me.nickname}
            </div>
            <div className="small faint">@{me.username}</div>
            <div style={{ marginTop: 4 }}>
              {me.goal ? (
                <button onClick={() => setGoalOpen(true)} aria-label="목표 바꾸기">
                  <GoalTag g={me.goal} withNote /> <Icon name="edit" size={12} />
                </button>
              ) : (
                <button className="btn soft sm" onClick={() => setGoalOpen(true)}>
                  🎯 목표 설정
                </button>
              )}
            </div>
          </div>
        </div>
      ) : (
        socialReady && (
          <Link to="/friends" className="card row" style={{ gap: 10, marginBottom: 14 }}>
            <span className="grow small">
              <b>로그인하면</b> 사진·목표·캐릭터를 친구에게 보여줄 수 있어요
            </span>
            <Icon name="chevron" size={16} />
          </Link>
        )
      )}

      <CharacterStage look={look} levels={char.levels} pump={char.pump} lean={char.lean} />

      <div className="section-title">
        근육 성장
        <span className="tiny muted">{trained ? `${trained}개 부위 성장 중` : '운동하면 그 부위 근육이 붙어요'}</span>
      </div>
      <div className="card">
        <div style={{ padding: '2px 0 10px', marginBottom: 6, borderBottom: '1px solid var(--line)' }}>
          <div className="row small" style={{ gap: 8 }}>
            <span style={{ width: 72, fontWeight: 600 }}>체지방</span>
            <Meter value={char.lean} />
            <span className="tiny tnum" style={{ width: 64, textAlign: 'right', fontWeight: 700 }}>
              {leanLabel(char.lean)}
            </span>
          </div>
          <div className="tiny muted tnum" style={{ marginLeft: 80 }}>
            이번 주 전체 {char.weekTotal}/{LEAN_WEEKLY_SETS}세트{char.weekTotal >= LEAN_WEEKLY_SETS ? ' ✓' : ''} · 꾸준히 {Math.round(char.leanWeeks * 10) / 10}/{LEAN_WEEKS}주
          </div>
          <div className="tiny faint" style={{ marginLeft: 80, marginTop: 2 }}>
            꾸준히 운동할수록 지방이 빠져서 몸이 날씬해지고 근육 경계(특히 복근)가 선명해져요.
          </div>
        </div>
        {PARTS.map(([k, name]) => {
          const g = char.growth[k];
          const n = char.weekSets[k];
          const goal = WEEKLY_TARGET[k];
          return (
            <div key={k} style={{ padding: '6px 0' }}>
              <div className="row small" style={{ gap: 8 }}>
                <span style={{ width: 72, fontWeight: 600 }}>
                  {name}
                  {char.pump.includes(k) && ' 🔥'}
                </span>
                <Meter value={g / MAX_WEEKS} />
                <span className="tiny tnum" style={{ width: 64, textAlign: 'right', fontWeight: 700 }}>
                  {growthLabel(g)}
                </span>
              </div>
              <div className="tiny muted tnum" style={{ marginLeft: 80 }}>
                이번 주 {n}/{goal}세트{n >= goal ? ' ✓' : ''} · {Math.round(g * 10) / 10}/{MAX_WEEKS}주
              </div>
            </div>
          );
        })}
        <p className="tiny faint" style={{ margin: '8px 0 0', lineHeight: 1.5 }}>
          한 주(최근 7일) 동안 그 부위 목표 세트를 채우면 1주만큼 자라요. 일부만 하면 한 만큼만 자라고, {MAX_WEEKS}주(약 3개월)를 쌓으면 최대예요. 한 주를
          통째로 쉬면 1주씩 줄어들어요. 보조로 쓴 부위는 0.5세트로 세요. 막대 눈금은 1·2·3개월이에요. 🔥 = 오늘 운동한 부위(펌핑).
        </p>
      </div>

      <div className="section-title">꾸미기</div>
      <div className="card">
        <div className="tiny muted" style={{ marginBottom: 6, fontWeight: 600 }}>
          몸 색
        </div>
        <div className="chips wrap" style={{ marginBottom: 12 }}>
          {COLORS.map(([n, c]) => (
            <button key={c} className={'sw' + (look.color === c ? ' on' : '')} style={{ background: c }} aria-label={n} title={n} onClick={() => setLook({ color: c })} />
          ))}
        </div>
        <div className="tiny muted" style={{ marginBottom: 6, fontWeight: 600 }}>
          표정
        </div>
        <div className="chips wrap" style={{ marginBottom: 12 }}>
          {FACES.map(([k, n]) => (
            <button key={k} className={'chip' + (look.face === k ? ' on' : '')} onClick={() => setLook({ face: k })}>
              {n}
            </button>
          ))}
        </div>
        <div className="tiny muted" style={{ marginBottom: 6, fontWeight: 600 }}>
          머리 소품
        </div>
        <div className="chips wrap" style={{ marginBottom: 12 }}>
          {HEADS.map(([k, n]) => (
            <button key={k} className={'chip' + (look.head === k ? ' on' : '')} onClick={() => setLook({ head: k })}>
              {n}
            </button>
          ))}
        </div>
        <div className="tiny muted" style={{ marginBottom: 6, fontWeight: 600 }}>
          몸 소품
        </div>
        <div className="chips wrap">
          <button className={'chip' + (look.wrist ? ' on' : '')} aria-pressed={look.wrist} onClick={() => setLook({ wrist: !look.wrist })}>
            손목밴드
          </button>
          <button className={'chip' + (look.belt ? ' on' : '')} aria-pressed={look.belt} onClick={() => setLook({ belt: !look.belt })}>
            리프팅 벨트
          </button>
        </div>
      </div>

      {me && token && (
        <Link to={`/friends/${me.id}`} className="card row" style={{ gap: 10 }}>
          <span className="grow small">친구에게 보이는 내 프로필 보기</span>
          <Icon name="chevron" size={16} />
        </Link>
      )}

      {socialReady && <AccountSection />}

      {goalOpen && me && <GoalSheet user={me} onClose={() => setGoalOpen(false)} />}
    </div>
  );
}

/** 0~1 막대 (1·2·3개월 눈금) */
function Meter({ value }: { value: number }) {
  return (
    <span className="grow" style={{ position: 'relative', height: 8, borderRadius: 4, background: 'var(--surface-2)', overflow: 'hidden' }}>
      <span style={{ position: 'absolute', inset: 0, width: `${Math.max(0, Math.min(1, value)) * 100}%`, background: 'var(--accent)', borderRadius: 4 }} />
      {[1, 2].map((i) => (
        <span key={i} style={{ position: 'absolute', top: 0, bottom: 0, left: `${(i / 3) * 100}%`, width: 2, background: 'var(--surface)' }} />
      ))}
    </span>
  );
}
