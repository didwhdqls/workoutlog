import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ask, notify } from '../components/Dialog';
import { Icon } from '../components/Icon';
import { Sheet } from '../components/Sheet';
import { dayKey } from '../lib/calendar';
import { overallRanks, poseRanks } from '../lib/groupTrophy';
import { errorText, GROUP_MAX, type FriendsInfo, type GroupDetail, type GroupInvite, type GroupSummary, type SUser } from '../lib/socialApi';
import { call, refreshUnread, useSocial } from '../social';
import { POSE_NAME, POSE_ORDER, sanitizeLook, type PoseKey } from '../character/types';
import { Avatar } from './Friends';

const GroupStageView = lazy(() => import('../character/GroupStageView'));

let listCache: { groups: GroupSummary[]; invites: GroupInvite[] } | null = null;

/** 친구 탭의 그룹 칸: 받은 초대, 내 그룹, 그룹 만들기 */
export function GroupsSection() {
  const [data, setData] = useState(listCache);
  const [creating, setCreating] = useState(false);
  const navigate = useNavigate();
  const load = useCallback(async () => {
    try {
      const r = await call<{ groups: GroupSummary[]; invites: GroupInvite[] }>('wl_groups');
      listCache = r;
      setData(r);
    } catch {
      /* 친구 탭 다른 부분은 그대로 */
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const answer = async (g: GroupInvite, accept: boolean) => {
    try {
      await call('wl_group_answer', { p_group: g.id, p_accept: accept });
      await load();
      void refreshUnread();
      if (accept) navigate(`/groups/${g.id}`);
    } catch (e) {
      await notify('처리하지 못했어요', errorText(e));
      await load();
    }
  };

  return (
    <>
      <div className="section-title">
        그룹
        <button className="btn ghost sm" onClick={() => setCreating(true)}>
          <Icon name="plus" size={14} /> 그룹 만들기
        </button>
      </div>
      {data?.invites.map((g) => (
        <div key={g.id} className="card" style={{ boxShadow: 'inset 0 0 0 1px var(--accent)' }}>
          <div className="small">
            <b>{g.from.nickname}</b>님이 그룹 <b>「{g.name}」</b>에 초대했어요 <span className="tiny muted">· {g.count}명</span>
          </div>
          <div className="row" style={{ gap: 8, marginTop: 8 }}>
            <button className="btn primary sm" onClick={() => void answer(g, true)}>
              들어가기
            </button>
            <button className="btn ghost sm" onClick={() => void answer(g, false)}>
              거절
            </button>
          </div>
        </div>
      ))}
      {data && data.groups.length === 0 && data.invites.length === 0 && (
        <div className="small faint" style={{ margin: '0 2px 6px' }}>
          친구 2~6명이 모여 캐릭터를 나란히 세우고 포즈를 겨뤄 보세요. 그룹 채팅도 할 수 있어요.
        </div>
      )}
      {data?.groups.map((g) => (
        <Link key={g.id} to={`/groups/${g.id}`} className="card row" style={{ gap: 10 }}>
          <span className="row" style={{ flex: 'none' }}>
            {g.members.slice(0, 4).map((u, i) => (
              <span key={u.id} style={{ marginLeft: i ? -10 : 0, borderRadius: 20, boxShadow: '0 0 0 2px var(--surface)', display: 'inline-flex' }}>
                <Avatar u={u} size={28} />
              </span>
            ))}
          </span>
          <span className="grow" style={{ minWidth: 0 }}>
            <span className="ellipsis" style={{ display: 'block', fontWeight: 700 }}>
              {g.name} <span className="tiny muted" style={{ fontWeight: 500 }}>{g.members.length}명</span>
            </span>
            <span className="tiny muted ellipsis" style={{ display: 'block' }}>
              {g.last ? g.last.body || (g.last.ref ? `${g.last.ref.type === 'post' ? '🏋️' : '📋'} ${g.last.ref.name}` : '') : '캐릭터 무대 · 그룹 채팅'}
            </span>
          </span>
          {g.unread > 0 && <span className="badge">{g.unread > 99 ? '99+' : g.unread}</span>}
          <Icon name="chevron" size={16} />
        </Link>
      ))}
      {creating && (
        <FriendPickSheet
          title="그룹 만들기"
          withName
          max={GROUP_MAX - 1}
          onClose={() => setCreating(false)}
          onDone={async (ids, name) => {
            const r = await call<{ id: string }>('wl_group_create', { p_name: name, p_invite: ids });
            setCreating(false);
            void load();
            navigate(`/groups/${r.id}`);
          }}
        />
      )}
    </>
  );
}

/** 친구 고르기 (그룹 만들기·초대) */
function FriendPickSheet({
  title,
  withName,
  max,
  exclude = [],
  onClose,
  onDone,
}: {
  title: string;
  withName?: boolean;
  max: number;
  exclude?: string[];
  onClose: () => void;
  onDone: (ids: string[], name: string) => Promise<void>;
}) {
  const [friends, setFriends] = useState<SUser[] | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    call<FriendsInfo>('wl_friends')
      .then((f) => setFriends(f.friends.filter((u) => !exclude.includes(u.id))))
      .catch(() => setFriends([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length >= max ? p : [...p, id]));
  const ok = (!withName || name.trim().length > 0) && (withName || picked.length > 0) && !busy;
  return (
    <Sheet
      title={title}
      onClose={onClose}
      footer={
        <button
          className="btn primary block"
          disabled={!ok}
          onClick={async () => {
            setBusy(true);
            try {
              await onDone(picked, name.trim());
            } catch (e) {
              await notify('처리하지 못했어요', errorText(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          {withName ? (picked.length ? `만들고 ${picked.length}명 초대` : '만들기') : `${picked.length}명 초대`}
        </button>
      }
    >
      {withName && (
        <div className="field">
          <label htmlFor="grp-name">그룹 이름</label>
          <input id="grp-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={20} placeholder="예: 아침반 3대장" autoFocus />
        </div>
      )}
      <div className="tiny muted" style={{ marginBottom: 6 }}>
        친구 초대 · {picked.length}/{max}명 (그룹은 나까지 최대 {GROUP_MAX}명, 초대받은 친구가 수락하면 들어와요)
      </div>
      {friends === null && <div className="small muted">불러오는 중…</div>}
      {friends?.length === 0 && <div className="small muted">초대할 친구가 없어요.</div>}
      {friends?.map((u) => {
        const on = picked.includes(u.id);
        return (
          <button key={u.id} className="list-item" onClick={() => toggle(u.id)} aria-pressed={on} disabled={!on && picked.length >= max}>
            <Avatar u={u} />
            <span className="grow" style={{ textAlign: 'left' }}>
              <span style={{ display: 'block', fontWeight: 700 }}>{u.nickname}</span>
              <span className="tiny faint">@{u.username}</span>
            </span>
            <span className={'switch' + (on ? ' on' : '')} aria-hidden="true" />
          </button>
        );
      })}
    </Sheet>
  );
}

// ─── 그룹 하나: 캐릭터 무대 ──────────────────────────────────
export function GroupPage() {
  const { gid = '' } = useParams();
  const navigate = useNavigate();
  const me = useSocial((s) => s.me);
  const [g, setG] = useState<GroupDetail | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pose, setPose] = useState<PoseKey>('relax');
  const [front, setFront] = useState(0);
  const [posedown, setPosedown] = useState(false);
  // 종합 순위 보기 (모스트 머스큘러 다음). 캐릭터는 라인업 자세로
  const [overall, setOverall] = useState(false);
  const showPose = (k: PoseKey) => {
    setOverall(false);
    setPose(k);
  };
  const showOverall = () => {
    setOverall(true);
    setPose('lu');
  };
  const [inviting, setInviting] = useState(false);
  const [unread, setUnread] = useState(0);
  const timer = useRef<ReturnType<typeof setInterval> | undefined>(undefined);

  const load = useCallback(async () => {
    try {
      setG(await call<GroupDetail>('wl_group', { p_group: gid }));
      const list = await call<{ groups: GroupSummary[] }>('wl_groups');
      setUnread(list.groups.find((x) => x.id === gid)?.unread ?? 0);
    } catch (e) {
      setErr(errorText(e));
    }
  }, [gid]);
  useEffect(() => {
    void load();
  }, [load]);

  // 포즈다운: 라인업과 규정 포즈를 차례로 (3.5초씩), 마지막에 종합 순위
  useEffect(() => {
    clearInterval(timer.current);
    if (!posedown) return;
    let i = 0;
    showPose(POSE_ORDER[0]);
    timer.current = setInterval(() => {
      i++;
      if (i < POSE_ORDER.length) showPose(POSE_ORDER[i]);
      else if (i === POSE_ORDER.length) showOverall(); // 마지막은 종합 순위 (그대로 둠)
      else {
        clearInterval(timer.current);
        setPosedown(false);
      }
    }, 3500);
    return () => clearInterval(timer.current);
  }, [posedown]);

  const today = dayKey(Date.now());
  const members = useMemo(
    () =>
      (g?.members ?? []).map((m) => ({
        look: sanitizeLook(m.character?.look),
        levels: m.character?.lv ?? {},
        pump: m.character?.day === today ? (m.character?.pump ?? []) : [],
        lean: typeof m.character?.lean === 'number' ? m.character.lean : 0,
      })),
    [g, today],
  );
  const judged = useMemo(() => members.map((m) => ({ lv: m.levels, lean: m.lean })), [members]);
  const ranks = useMemo(() => (overall ? overallRanks(judged) : poseRanks(pose, judged)), [overall, pose, judged]);
  const names = g ? g.members.map((m) => (m.id === me?.id ? '나' : m.nickname)) : [];
  const podium = overall ? [1, 2, 3].flatMap((r) => names.filter((_, i) => ranks[i] === r).map((n) => `${['', '🥇', '🥈', '🥉'][r]}${n}`)).join(' ') : '';
  const next = () => {
    setPosedown(false);
    if (overall) return showPose(POSE_ORDER[0]);
    const i = POSE_ORDER.indexOf(pose as (typeof POSE_ORDER)[number]);
    if (i === POSE_ORDER.length - 1) showOverall();
    else showPose(POSE_ORDER[(i + 1) % POSE_ORDER.length]);
  };

  const leave = async () => {
    if (!g || !(await ask({ title: `「${g.name}」 그룹에서 나갈까요?`, message: '다시 들어오려면 멤버에게 초대받아야 해요.', ok: '나가기', danger: true }))) return;
    try {
      await call('wl_group_leave', { p_group: gid });
      listCache = null;
      navigate('/friends', { replace: true });
    } catch (e) {
      await notify('나가지 못했어요', errorText(e));
    }
  };

  const room = g ? GROUP_MAX - g.members.length - g.invited.length : 0;
  // 한 줄로 서니까 사람이 많을수록 무대를 낮게 (가로가 넓어져 캐릭터가 덜 작아짐)
  const stageH = !g || g.members.length <= 3 ? 400 : g.members.length === 4 ? 340 : 300;
  return (
    <div className="page">
      <div className="page-head">
        <button className="icon-btn" onClick={() => navigate(-1)} aria-label="뒤로">
          <Icon name="back" />
        </button>
        <h1 className="small ellipsis">{g?.name ?? '그룹'}</h1>
        {g && (
          <Link to={`/groups/${gid}/chat`} className="btn soft sm" style={{ marginLeft: 'auto', position: 'relative' }}>
            💬 그룹 채팅
            {unread > 0 && <span className="badge tab-badge">{unread > 99 ? '99+' : unread}</span>}
          </Link>
        )}
      </div>
      {err && <div className="empty">{err}</div>}
      {!g && !err && <div className="empty">불러오는 중…</div>}
      {g && (
        <>
          <div className="char-stage">
            <Suspense fallback={<div className="char-loading" style={{ height: stageH }}>무대 준비 중…</div>}>
              <GroupStageView
                key={g.members.map((m) => m.id).join(',')}
                members={members}
                names={names}
                ranks={ranks}
                pose={pose}
                frontKey={front}
                onTap={next}
                height={stageH}
              />
            </Suspense>
            <div className="char-tools">
              <button className="btn soft sm" onClick={() => setFront((n) => n + 1)}>
                정면
              </button>
            </div>
            <div className="char-hint">{overall ? `🏆 종합 순위${podium ? ' · ' + podium : ''}` : pose === 'relax' ? '끌어서 돌리기 · 눌러서 다음 포즈' : POSE_NAME[pose]}</div>
          </div>
          <div className="row" style={{ gap: 8, marginBottom: 8 }}>
            <button className={'btn sm ' + (posedown ? 'primary' : 'soft')} onClick={() => setPosedown((v) => !v)}>
              🏆 {posedown ? '포즈다운 멈추기' : '포즈다운'}
            </button>
            <span className="tiny muted grow">라인업부터 규정 포즈를 차례로 하고, 포즈마다 그 근육이 큰 순서로 🥇🥈🥉, 마지막에 종합 순위</span>
          </div>
          <div className="chips" style={{ marginBottom: 6 }}>
            {POSE_ORDER.map((k) => (
              <button
                key={k}
                className={'chip' + (!overall && pose === k ? ' on' : '')}
                onClick={() => {
                  setPosedown(false);
                  showPose(k);
                }}
              >
                {POSE_NAME[k]}
              </button>
            ))}
            <button
              className={'chip' + (overall ? ' on' : '')}
              onClick={() => {
                setPosedown(false);
                showOverall();
              }}
            >
              🏆 종합
            </button>
            <button
              className={'chip' + (!overall && pose === 'relax' ? ' on' : '')}
              onClick={() => {
                setPosedown(false);
                showPose('relax');
              }}
            >
              편하게
            </button>
          </div>

          <div className="section-title">
            멤버 {g.members.length}/{GROUP_MAX}
            {room > 0 && (
              <button className="btn ghost sm" onClick={() => setInviting(true)}>
                <Icon name="plus" size={14} /> 친구 초대
              </button>
            )}
          </div>
          <div className="card">
            {g.members.map((m) => (
              <Link key={m.id} to={`/friends/${m.id}`} className="row" style={{ gap: 10, padding: '6px 0' }}>
                <Avatar u={m} />
                <span className="grow" style={{ minWidth: 0 }}>
                  <span style={{ display: 'block', fontWeight: 700 }}>
                    {m.id === me?.id ? '나' : m.nickname}
                    {g.owner === m.id && <span className="tag" style={{ marginLeft: 6 }}>방장</span>}
                  </span>
                  <span className="tiny faint">@{m.username}{!m.character && ' · 아직 캐릭터가 없어요'}</span>
                </span>
              </Link>
            ))}
            {g.invited.map((u) => (
              <div key={u.id} className="row" style={{ gap: 10, padding: '6px 0', opacity: 0.6 }}>
                <Avatar u={u} />
                <span className="grow small">
                  {u.nickname} <span className="tiny faint">· 초대 수락 기다리는 중</span>
                </span>
              </div>
            ))}
          </div>
          <button className="btn ghost sm block" style={{ marginTop: 12, color: 'var(--danger)' }} onClick={() => void leave()}>
            그룹 나가기
          </button>
        </>
      )}
      {inviting && g && (
        <FriendPickSheet
          title="친구 초대"
          max={room}
          exclude={[...g.members.map((m) => m.id), ...g.invited.map((u) => u.id)]}
          onClose={() => setInviting(false)}
          onDone={async (ids) => {
            await call('wl_group_invite', { p_group: gid, p_users: ids });
            setInviting(false);
            void load();
          }}
        />
      )}
    </div>
  );
}
