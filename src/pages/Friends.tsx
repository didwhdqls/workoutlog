import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ask, notify } from '../components/Dialog';
import { Icon } from '../components/Icon';
import { Sheet } from '../components/Sheet';
import { dayKey, parseDayKey } from '../lib/calendar';
import { errorText, rpc, socialReady, type AuthResult, type CheerNote, type Comment, REACTIONS, type FriendsInfo, type Post, type Profile, type ProgramData, type Relation, type RoutineData, type SUser } from '../lib/socialApi';
import { planProgramImport, planRoutineImport } from '../lib/socialImport';
import { imageToAvatar, putAvatar, useAvatarSrc } from '../lib/avatar';
import { GoalSheet, GoalTag } from '../components/Goal';
import { CharacterStage } from './Profile';
import { GroupsSection } from './Groups';
import { sanitizeLook } from '../character/types';
import { ActionSheet } from '../components/Sheet';
import { dayLabel as slotLabel, weeksOf } from '../lib/program';
import { fmtDurationLong, fmtTime } from '../lib/util';
import { fmtVolume } from '../lib/stats';
import { call, signedIn, syncSocial, useSocial } from '../social';
import { useStore } from '../store';
import { dismissNudge, loadNudges, replyNudge, sendNudge, useNudges, useSentToday } from '../lib/nudges';

// 탭을 오가도 깜빡이지 않게 마지막으로 받은 것을 들고 있음
let cache: { friends: FriendsInfo | null; feed: Post[]; more: boolean; cheers: CheerNote[] } = { friends: null, feed: [], more: false, cheers: [] };
const PAGE = 30;

export function Friends() {
  const token = useSocial((s) => s.token);
  const recovery = useSocial((s) => s.recovery);
  if (!socialReady)
    return (
      <div className="page">
        <div className="page-head">
          <h1>친구</h1>
        </div>
        <div className="empty">친구 기능 서버를 준비하고 있어요.</div>
      </div>
    );
  return (
    <>
      {token ? <FriendsHome /> : <AuthScreen />}
      {recovery && <RecoverySheet code={recovery} />}
    </>
  );
}

// ─── 로그인 · 가입 · 복구 ────────────────────────────────────
type AuthMode = 'login' | 'signup' | 'recover';

function AuthScreen() {
  const [mode, setMode] = useState<AuthMode>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [nickname, setNickname] = useState('');
  const [code, setCode] = useState('');
  const [share, setShare] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const updateSettings = useStore((s) => s.updateSettings);

  const uname = username.trim().toLowerCase();
  const unameOk = /^[a-z0-9_]{3,20}$/.test(uname);
  const pwOk = password.length >= 6;
  const canSubmit =
    !busy &&
    (mode === 'login'
      ? !!uname && !!password
      : mode === 'signup'
        ? unameOk && pwOk && password === password2 && !!nickname.trim()
        : !!uname && !!code.trim() && pwOk && password === password2);

  const submit = async () => {
    if (!canSubmit) return;
    setBusy(true);
    setErr(null);
    try {
      let r: AuthResult;
      if (mode === 'login') r = await rpc<AuthResult>('wl_login', { p_username: uname, p_password: password });
      else if (mode === 'signup') {
        r = await rpc<AuthResult>('wl_signup', { p_username: uname, p_password: password, p_nickname: nickname.trim() });
        updateSettings({ shareWorkouts: share });
      } else r = await rpc<AuthResult>('wl_recover', { p_username: uname, p_code: code, p_password: password });
      cache = { friends: null, feed: [], more: false, cheers: [] };
      signedIn(r);
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const go = (m: AuthMode) => {
    setMode(m);
    setErr(null);
    setPassword('');
    setPassword2('');
  };

  return (
    <div className="page">
      <div className="page-head">
        <h1>친구</h1>
      </div>
      {mode !== 'recover' && (
        <div className="card" style={{ marginBottom: 14 }}>
          <div style={{ fontWeight: 700 }}>친구와 오늘 운동을 나눠 보세요</div>
          <div className="small muted" style={{ marginTop: 4, lineHeight: 1.5 }}>
            친구가 오늘 무슨 운동을 했는지, 어떤 루틴을 쓰는지 볼 수 있어요. 이메일이나 전화번호는 받지 않아요. 운동 기록은 지금처럼 이
            폰에 저장되고, 공유하기로 한 운동 요약과 루틴만 친구에게 보여요.
          </div>
        </div>
      )}
      {mode !== 'recover' && (
        <div className="seg" style={{ marginBottom: 14 }}>
          <button className={mode === 'login' ? 'on' : ''} onClick={() => go('login')}>
            로그인
          </button>
          <button className={mode === 'signup' ? 'on' : ''} onClick={() => go('signup')}>
            가입하기
          </button>
        </div>
      )}
      {mode === 'recover' && (
        <div className="row" style={{ gap: 6, marginBottom: 12 }}>
          <button className="icon-btn" onClick={() => go('login')} aria-label="뒤로">
            <Icon name="back" />
          </button>
          <div style={{ fontWeight: 700 }}>비밀번호 다시 정하기</div>
        </div>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <div className="field">
          <label htmlFor="au-id">아이디</label>
          <input
            id="au-id"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            autoComplete="username"
            placeholder="영문 소문자·숫자·_"
          />
          {mode === 'signup' && username && !unameOk && <div className="hint">영문 소문자·숫자·밑줄(_)로 3~20자</div>}
          {mode === 'signup' && <div className="hint">친구가 이 아이디로 나를 찾아요.</div>}
        </div>
        {mode === 'signup' && (
          <div className="field">
            <label htmlFor="au-nick">닉네임</label>
            <input id="au-nick" value={nickname} onChange={(e) => setNickname(e.target.value)} maxLength={20} placeholder="친구에게 보이는 이름" />
          </div>
        )}
        {mode === 'recover' && (
          <div className="field">
            <label htmlFor="au-code">복구 코드</label>
            <input
              id="au-code"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              placeholder="XXXX-XXXX-XXXX"
            />
            <div className="hint">가입할 때 받은 12자리 코드예요.</div>
          </div>
        )}
        <div className="field">
          <label htmlFor="au-pw">{mode === 'recover' ? '새 비밀번호' : '비밀번호'}</label>
          <input
            id="au-pw"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
          />
          {mode !== 'login' && <div className="hint">6자 이상</div>}
        </div>
        {mode !== 'login' && (
          <div className="field">
            <label htmlFor="au-pw2">비밀번호 확인</label>
            <input id="au-pw2" type="password" value={password2} onChange={(e) => setPassword2(e.target.value)} autoComplete="new-password" />
            {password2 && password !== password2 && <div className="hint" style={{ color: 'var(--danger)' }}>비밀번호가 서로 달라요</div>}
          </div>
        )}
        {mode === 'signup' && (
          <label className="row small" style={{ gap: 8, marginBottom: 14 }}>
            <input type="checkbox" checked={share} onChange={(e) => setShare(e.target.checked)} style={{ width: 18, height: 18 }} />
            <span>내 운동을 친구에게 공유 (나중에 바꿀 수 있어요)</span>
          </label>
        )}
        {err && (
          <div className="small" style={{ color: 'var(--danger)', marginBottom: 10 }}>
            {err}
          </div>
        )}
        <button type="submit" className="btn primary block" disabled={!canSubmit}>
          {busy ? '잠시만요…' : mode === 'login' ? '로그인' : mode === 'signup' ? '가입하기' : '비밀번호 바꾸고 로그인'}
        </button>
      </form>
      {mode === 'login' && (
        <button className="btn ghost sm block" style={{ marginTop: 10 }} onClick={() => go('recover')}>
          비밀번호를 잊었어요
        </button>
      )}
    </div>
  );
}

export function RecoverySheet({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  const close = async () => {
    if (!(await ask({ title: '복구 코드를 저장했나요?', message: '이 창을 닫으면 다시 볼 수 없어요.', ok: '저장했어요', cancel: '아직이요' }))) return;
    useSocial.setState({ recovery: null });
  };
  return (
    <Sheet title="복구 코드" onClose={() => void close()}>
      <p className="small muted" style={{ marginTop: 0, lineHeight: 1.5 }}>
        비밀번호를 잊었을 때 이 코드로 새 비밀번호를 정해요. 이메일이 없어서 <b>이 코드를 잃어버리면 계정을 되찾을 수 없어요.</b> 캡처하거나
        메모 앱에 저장해 두세요.
      </p>
      <div
        className="tnum"
        style={{ fontSize: 26, fontWeight: 800, letterSpacing: 2, textAlign: 'center', padding: '16px 0', background: 'var(--surface-2)', borderRadius: 12, userSelect: 'all' }}
      >
        {code}
      </div>
      <div className="row" style={{ gap: 8, marginTop: 12 }}>
        <button
          className="btn soft grow"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(code);
              setCopied(true);
            } catch {
              await notify('복사하지 못했어요', '코드를 길게 눌러 직접 복사해 주세요.');
            }
          }}
        >
          <Icon name="copy" size={16} /> {copied ? '복사했어요' : '복사'}
        </button>
        <button className="btn primary grow" onClick={() => void close()}>
          저장했어요
        </button>
      </div>
    </Sheet>
  );
}

// ─── 친구 탭 (로그인 후) ─────────────────────────────────────
function FriendsHome() {
  const me = useSocial((s) => s.me);
  const unread = useSocial((s) => s.unread ?? 0);
  const syncError = useSocial((s) => s.syncError);
  const shareDefault = useStore((s) => s.settings.shareWorkouts ?? true);
  const [friends, setFriends] = useState<FriendsInfo | null>(cache.friends);
  const [feed, setFeed] = useState<Post[]>(cache.feed);
  const [more, setMore] = useState(cache.more);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  // 달력에서 고른 날 (YYYY-MM-DD)과 그날 운동
  const [picked, setPicked] = useState<string | null>(null);
  const [dayPosts, setDayPosts] = useState<Post[] | null>(null);
  useEffect(() => {
    if (!picked) return;
    let alive = true;
    setDayPosts(null);
    const d = parseDayKey(picked)!;
    const from = d.getTime();
    const to = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
    call<Post[]>('wl_feed_range', { p_from: from, p_to: to })
      .then((r) => alive && setDayPosts(r))
      .catch((e) => alive && (setDayPosts([]), setErr(errorText(e))));
    return () => {
      alive = false;
    };
  }, [picked]);

  const [cheerNotes, setCheerNotes] = useState<CheerNote[]>(cache.cheers);
  const cheersSeen = useSocial((s) => s.cheersSeen ?? 0);
  const newCheers = cheerNotes.filter((c) => c.at > cheersSeen);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      await syncSocial();
      void loadNudges();
      const [f, p, ch] = await Promise.all([
        call<FriendsInfo>('wl_friends'),
        call<Post[]>('wl_feed', { p_before: null, p_limit: PAGE }),
        call<CheerNote[]>('wl_my_cheers').catch(() => [] as CheerNote[]),
      ]);
      setCheerNotes(ch);
      // 처음 로그인했을 때는 예전 응원을 새 알림으로 띄우지 않음
      if (useSocial.getState().cheersSeen == null) useSocial.setState({ cheersSeen: ch[0]?.at ?? 0 });
      cache = { friends: f, feed: p, more: p.length === PAGE, cheers: ch };
      setFriends(f);
      setFeed(p);
      setMore(p.length === PAGE);
      useSocial.setState({ me: f.me });
      setErr(null);
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const onVis = () => document.visibilityState === 'visible' && void load();
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [load]);

  const loadMore = async () => {
    const last = feed[feed.length - 1];
    if (!last) return;
    try {
      const p = await call<Post[]>('wl_feed', { p_before: last.at, p_limit: PAGE });
      const next = [...feed, ...p];
      cache = { ...cache, feed: next, more: p.length === PAGE };
      setFeed(next);
      setMore(p.length === PAGE);
    } catch (e) {
      await notify('불러오지 못했어요', errorText(e));
    }
  };

  const answer = async (u: SUser, accept: boolean) => {
    try {
      await call('wl_answer', { p_user: u.id, p_accept: accept });
      await load();
    } catch (e) {
      await notify('처리하지 못했어요', errorText(e));
    }
  };

  const today = dayKey(Date.now());
  const todayFriends = useMemo(() => {
    const seen = new Map<string, SUser>();
    for (const p of feed) if (p.user.id !== me?.id && dayKey(p.at) === today && !seen.has(p.user.id)) seen.set(p.user.id, p.user);
    return [...seen.values()];
  }, [feed, me, today]);

  const groups = useMemo(() => {
    const out: { key: string; label: string; posts: Post[] }[] = [];
    for (const p of feed) {
      const k = dayKey(p.at);
      let g = out[out.length - 1];
      if (!g || g.key !== k) {
        g = { key: k, label: dayLabelOf(p.at), posts: [] };
        out.push(g);
      }
      g.posts.push(p);
    }
    return out;
  }, [feed]);

  const nFriends = friends?.friends.length ?? 0;
  const todayCount = friends?.friends.filter((u) => statusOf(u.last_at).k === 'today').length ?? 0;
  const restCount = friends?.friends.filter((u) => statusOf(u.last_at).k === 'rest').length ?? 0;

  return (
    <div className="page">
      <div className="page-head">
        <h1>친구</h1>
        <span className="row" style={{ gap: 6 }}>
          <Link to="/chats" className="btn soft sm" style={{ position: 'relative' }}>
            💬 메시지
            {unread > 0 && <span className="badge tab-badge">{unread > 99 ? '99+' : unread}</span>}
          </Link>
          <button className="btn primary sm" onClick={() => setAdding(true)}>
            <Icon name="plus" size={16} /> 친구 추가
          </button>
        </span>
      </div>

      <div className="row tiny muted" style={{ gap: 6, margin: '-4px 2px 12px', flexWrap: 'wrap' }}>
        {me && (
          <Link to={`/friends/${me.id}`} className="row" style={{ gap: 6 }}>
            <Avatar u={me} size={20} />
            <span>
              <b style={{ color: 'var(--text-2)' }}>{me.nickname}</b> @{me.username}
            </span>
          </Link>
        )}
        <span>·</span>
        <Link to="/settings" style={{ textDecoration: 'underline' }}>
          내 운동 공유 {shareDefault ? '켬' : '끔'}
        </Link>
        <span>·</span>
        <button className="tiny muted" style={{ textDecoration: 'underline' }} onClick={() => setListOpen(true)}>
          친구 {nFriends}명
        </button>
      </div>

      {(err || syncError) && (
        <div className="card small" style={{ boxShadow: 'inset 0 0 0 1px var(--warn)' }}>
          {err ?? `내 운동을 올리지 못했어요. ${errorText(syncError)}`}
          <button className="btn ghost sm" style={{ marginLeft: 8 }} onClick={() => void load()}>
            다시 시도
          </button>
        </div>
      )}

      {newCheers.length > 0 && (
        <div className="card row" style={{ gap: 10, boxShadow: 'inset 0 0 0 1px var(--accent)' }}>
          <span style={{ fontSize: 22 }}>{newCheers[0].kind === 'comment' ? '💬' : (newCheers[0].emoji ?? '👏')}</span>
          <div className="grow small" style={{ minWidth: 0 }}>
            {newCheers.slice(0, 3).map((c, i) => (
              <div key={i} className="ellipsis">
                <b>{c.user.nickname}</b> {c.kind === 'comment' ? `💬 ${c.text ?? ''}` : (c.emoji ?? '👏')} <span className="muted">· {c.name}</span>
              </div>
            ))}
            {newCheers.length > 3 && <div className="tiny muted">외 {newCheers.length - 3}개</div>}
          </div>
          <button className="btn ghost sm" onClick={() => useSocial.setState({ cheersSeen: newCheers[0].at })}>
            확인
          </button>
        </div>
      )}

      <NudgeInbox />

      {friends && friends.incoming.length > 0 && (
        <>
          <div className="section-title">받은 친구 요청</div>
          <div className="card">
            {friends.incoming.map((u) => (
              <div key={u.id} className="row" style={{ gap: 8, padding: '6px 0' }}>
                <Avatar u={u} />
                <div className="grow ellipsis">
                  <div style={{ fontWeight: 700 }}>{u.nickname}</div>
                  <div className="tiny faint">@{u.username}</div>
                </div>
                <button className="btn ghost sm" onClick={() => void answer(u, false)}>
                  거절
                </button>
                <button className="btn primary sm" onClick={() => void answer(u, true)}>
                  수락
                </button>
              </div>
            ))}
          </div>
        </>
      )}

      {friends && nFriends === 0 && (
        <div className="empty">
          아직 친구가 없어요.
          <br />
          친구 아이디로 찾아서 요청을 보내 보세요.
          <div style={{ marginTop: 12 }}>
            <button className="btn soft sm" onClick={() => setAdding(true)}>
              <Icon name="plus" size={14} /> 친구 추가
            </button>
          </div>
        </div>
      )}

      {nFriends > 0 && (
        <button className="card row friend-card" onClick={() => setListOpen(true)}>
          <span style={{ fontSize: 20 }}>👥</span>
          <span className="grow" style={{ textAlign: 'left' }}>
            <b>친구 {nFriends}명</b>
            <span className="small muted">
              {' · '}
              {todayCount > 0 ? `🔥 오늘 ${todayCount}명 운동` : '오늘 운동한 친구 없음'}
              {restCount > 0 && ` · 💤 ${restCount}명 쉬는 중`}
            </span>
          </span>
          <Icon name="chevron" size={18} />
        </button>
      )}

      {nFriends > 0 && <GroupsSection />}

      {nFriends > 0 && (
        <>
          <div className="section-title">오늘 운동한 친구</div>
          {todayFriends.length ? (
            <div className="chips" style={{ marginBottom: 6 }}>
              {todayFriends.map((u) => (
                <Link key={u.id} to={`/friends/${u.id}`} className="chip on" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <Avatar u={u} size={20} /> {u.nickname}
                </Link>
              ))}
            </div>
          ) : (
            <div className="small faint" style={{ margin: '0 2px 6px' }}>
              아직 오늘 운동한 친구가 없어요.
            </div>
          )}
        </>
      )}

      {nFriends > 0 && <FriendCalendar friends={friends!.friends} picked={picked} onPick={setPicked} />}

      {picked && (
        <>
          <div className="section-title">
            {dayLabelOf(parseDayKey(picked)!.getTime())} 운동
            <button className="btn ghost sm" onClick={() => setPicked(null)}>
              전체 보기
            </button>
          </div>
          {dayPosts === null && <div className="empty">불러오는 중…</div>}
          {dayPosts?.length === 0 && <div className="empty">이 날에는 공유된 운동이 없어요.</div>}
          {dayPosts?.map((p) => <PostCard key={p.user.id + p.id} p={p} mine={p.user.id === me?.id} />)}
        </>
      )}

      {!picked && groups.map((g) => (
        <div key={g.key}>
          <div className="section-title">{g.label}</div>
          {g.posts.map((p) => (
            <PostCard key={p.user.id + p.id} p={p} mine={p.user.id === me?.id} />
          ))}
        </div>
      ))}
      {more && !picked && (
        <button className="btn ghost sm block" onClick={() => void loadMore()}>
          더 보기
        </button>
      )}
      {!picked && friends && !feed.length && nFriends > 0 && <div className="empty">최근 30일 동안 공유된 운동이 없어요.</div>}
      {loading && !friends && <div className="empty">불러오는 중…</div>}

      {adding && (
        <AddFriendSheet
          onClose={() => {
            setAdding(false);
            void load();
          }}
        />
      )}
      {listOpen && friends && <FriendListSheet info={friends} onClose={() => setListOpen(false)} onChanged={() => void load()} />}
    </div>
  );
}

function dayLabelOf(ts: number) {
  const k = dayKey(ts);
  if (k === dayKey(Date.now())) return '오늘';
  if (k === dayKey(Date.now() - 864e5)) return '어제';
  const d = new Date(ts);
  return `${d.getMonth() + 1}월 ${d.getDate()}일 (${'일월화수목금토'[d.getDay()]})`;
}

const AVATAR_HUES = [12, 40, 145, 190, 220, 265, 310, 340];
export function Avatar({ u, size = 34 }: { u: SUser; size?: number }) {
  const src = useAvatarSrc(u);
  let h = 0;
  for (const c of u.id) h = (h * 31 + c.charCodeAt(0)) | 0;
  const hue = AVATAR_HUES[Math.abs(h) % AVATAR_HUES.length];
  if (src)
    return (
      <img
        src={src}
        alt=""
        aria-hidden="true"
        width={size}
        height={size}
        style={{ width: size, height: size, flex: 'none', borderRadius: size, objectFit: 'cover', background: 'var(--surface-2)', display: 'inline-block' }}
      />
    );
  return (
    <span
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        flex: 'none',
        borderRadius: size,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontWeight: 800,
        fontSize: size * 0.45,
        color: '#fff',
        background: `hsl(${hue} 55% 48%)`,
      }}
    >
      {[...u.nickname][0] ?? '?'}
    </span>
  );
}

function PostCard({ p: p0, mine, hideUser }: { p: Post; mine?: boolean; hideUser?: boolean }) {
  const [p, setP] = useState(p0);
  useEffect(() => setP(p0), [p0]);
  const navigate = useNavigate();
  const meId = useSocial((s) => s.me?.id);
  const d = p.data;
  const isMine = mine ?? p.user.id === meId;
  const go = () => navigate(postPath(p));
  const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();
  return (
    <div className="card">
      <div
        className="post-tap"
        role="link"
        tabIndex={0}
        aria-label={`${p.user.nickname} ${d.name} 자세히 보기`}
        onClick={go}
        onKeyDown={(e) => e.key === 'Enter' && go()}
      >
        <div className="row" style={{ gap: 8 }}>
          {!hideUser && (
            <Link to={`/friends/${p.user.id}`} onClick={stop}>
              <Avatar u={p.user} />
            </Link>
          )}
          <div className="grow" style={{ minWidth: 0 }}>
            {!hideUser && (
              <div className="tiny muted">
                {isMine ? (
                  <b>나</b>
                ) : (
                  <Link to={`/friends/${p.user.id}`} onClick={stop}>
                    <b style={{ color: 'var(--text-2)' }}>{p.user.nickname}</b>
                  </Link>
                )}{' '}
                {!isMine && <GoalTag g={p.user.goal} />} · {fmtTime(d.start)}
              </div>
            )}
            <div style={{ fontWeight: 700, fontSize: 16 }} className="ellipsis">
              {d.name}
            </div>
          </div>
          {d.prs ? (
            <span className="pr-badge" style={{ fontSize: 12, padding: '2px 8px' }}>
              <Icon name="trophy" size={13} /> {d.prs}
            </span>
          ) : null}
          <Icon name="chevron" size={16} />
        </div>
        <PostMeta d={d} withTime={hideUser} />
        <div style={{ marginTop: 6 }}>
          {d.ex.slice(0, 4).map((x, i) => (
            <div key={i} className="row small" style={{ gap: 6, padding: '2px 0' }}>
              <span className="grow ellipsis">
                {x.n}
                {x.v && <span className="tiny faint"> · {x.v}</span>}
              </span>
              <span className="tiny muted tnum" style={{ flex: 'none' }}>
                {x.s}세트{x.top && ` · ${x.top}`}
              </span>
            </div>
          ))}
          {d.ex.length > 4 && <div className="tiny muted" style={{ marginTop: 2 }}>운동 {d.ex.length - 4}개 더 · 눌러서 자세히 보기</div>}
        </div>
      </div>
      <Reactions p={p} isMine={isMine} onChange={setP} onComments={go} />
    </div>
  );
}

const postPath = (p: Post) => `/friends/${p.user.id}/w/${encodeURIComponent(p.id)}`;

function PostMeta({ d, withTime }: { d: Post['data']; withTime?: boolean }) {
  return (
    <>
      <div className="tiny muted tnum" style={{ marginTop: 4 }}>
        {withTime && `${fmtTime(d.start)} · `}
        {fmtDurationLong(d.end - d.start)} · {d.sets}세트{d.vol > 0 && ` · ${fmtVolume(d.vol)}`}
      </div>
      {(d.plan || d.cycle) && (
        <div className="tiny" style={{ marginTop: 4, fontWeight: 700, color: d.cycle?.complete ? 'var(--ok)' : 'var(--text-2)' }}>
          {d.cycle
            ? d.cycle.complete
              ? `🏅 ${d.plan ?? '프로그램'} 사이클 완료!`
              : `${d.plan ?? '프로그램'} 사이클 마침 · ${d.cycle.done}/${d.cycle.total}`
            : `✓ ${d.plan} 계획대로`}
        </div>
      )}
    </>
  );
}

/** 이모지 반응 줄 + 댓글 수. 내 운동이면 받은 반응만 */
function Reactions({ p, isMine, onChange, onComments }: { p: Post; isMine: boolean; onChange: (p: Post) => void; onComments?: () => void }) {
  const meId = useSocial((s) => s.me?.id);
  const [busy, setBusy] = useState(false);
  const cheers = p.cheers ?? [];
  const emo = (c: { emoji?: string }) => c.emoji ?? '👏';
  // 이모지별 누른 사람
  const byEmoji = REACTIONS.map((e) => {
    const who = cheers.filter((c) => emo(c) === e);
    return { e, n: who.length, mine: who.some((c) => c.id === meId), names: who.map((c) => (c.id === meId ? '나' : c.nickname)) };
  });
  const react = async (e: string, on: boolean) => {
    if (busy) return;
    setBusy(true);
    // 바로 반영하고 서버 결과로 맞춤
    const optimistic = on ? [...cheers, { id: meId ?? '', nickname: '나', emoji: e }] : cheers.filter((c) => !(c.id === meId && emo(c) === e));
    onChange({ ...p, cheers: optimistic });
    try {
      const r = await call<Post | null>('wl_cheer', { p_user: p.user.id, p_workout: p.id, p_emoji: e, p_on: on });
      if (r) onChange({ ...p, ...r, comment_list: p.comment_list });
    } catch (err) {
      onChange(p);
      await notify('반응을 남기지 못했어요', errorText(err));
    } finally {
      setBusy(false);
    }
  };
  const nComments = p.comment_list?.length ?? p.comments ?? 0;
  return (
    <div className="reactions">
      {byEmoji
        .filter((x) => !isMine || x.n > 0)
        .map((x) =>
          isMine ? (
            <span key={x.e} className="react" title={x.names.join(', ')}>
              {x.e}
              <b>{x.n}</b>
            </span>
          ) : (
            <button
              key={x.e}
              className={'react' + (x.mine ? ' on' : '')}
              aria-pressed={x.mine}
              aria-label={`${x.e}${x.n ? ` ${x.n}` : ''}`}
              title={x.names.join(', ')}
              disabled={busy}
              onClick={() => void react(x.e, !x.mine)}
            >
              {x.e}
              {x.n > 0 && <b>{x.n}</b>}
            </button>
          ),
        )}
      {onComments ? (
        <button className="react" style={{ marginLeft: 'auto' }} onClick={onComments} aria-label={`댓글 ${nComments}개`}>
          💬{nComments > 0 && <b>{nComments}</b>}
        </button>
      ) : null}
    </div>
  );
}

/** 몇 분 전 / 몇 시간 전 / 날짜 */
function ago(ts: number) {
  const m = Math.floor((Date.now() - ts) / 60000);
  if (m < 1) return '방금';
  if (m < 60) return `${m}분 전`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}시간 전`;
  const d = new Date(ts);
  return `${d.getMonth() + 1}월 ${d.getDate()}일`;
}

// ─── 운동 하나 자세히 + 댓글 ─────────────────────────────────
export function PostDetail() {
  const { uid = '', wid = '' } = useParams();
  const navigate = useNavigate();
  const me = useSocial((s) => s.me);
  const [p, setP] = useState<Post | null | undefined>(undefined);
  const [err, setErr] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    let alive = true;
    call<Post | null>('wl_post', { p_user: uid, p_workout: wid })
      .then((r) => alive && setP(r))
      .catch((e) => alive && setErr(errorText(e)));
    return () => {
      alive = false;
    };
  }, [uid, wid]);

  const isMine = me?.id === uid;
  const send = async () => {
    const body = text.trim();
    if (!body || sending || !p) return;
    setSending(true);
    try {
      const list = await call<Comment[]>('wl_comment', { p_user: uid, p_workout: wid, p_body: body });
      setP({ ...p, comment_list: list, comments: list.length });
      setText('');
    } catch (e) {
      await notify('댓글을 남기지 못했어요', errorText(e));
    } finally {
      setSending(false);
    }
  };
  const remove = async (c: Comment) => {
    if (!p || !(await ask({ title: '댓글을 지울까요?', ok: '지우기', danger: true }))) return;
    try {
      const list = await call<Comment[]>('wl_delete_comment', { p_id: c.id });
      setP({ ...p, comment_list: list, comments: list.length });
    } catch (e) {
      await notify('지우지 못했어요', errorText(e));
    }
  };

  const d = p?.data;
  const when = d ? new Date(d.start) : null;
  return (
    <div className="page">
      <div className="page-head">
        <button className="icon-btn" onClick={() => navigate(-1)} aria-label="뒤로">
          <Icon name="back" />
        </button>
        <h1 className="small">운동 기록</h1>
      </div>
      {err && <div className="empty">{err}</div>}
      {p === undefined && !err && <div className="empty">불러오는 중…</div>}
      {p === null && <div className="empty">친구가 이 운동을 지웠거나 공유를 껐어요.</div>}
      {p && d && when && (
        <>
          <div className="row" style={{ gap: 10, marginBottom: 10 }}>
            <Link to={`/friends/${p.user.id}`}>
              <Avatar u={p.user} size={40} />
            </Link>
            <div className="grow" style={{ minWidth: 0 }}>
              <Link to={`/friends/${p.user.id}`} className="small" style={{ fontWeight: 700 }}>
                {isMine ? '나' : p.user.nickname}
              </Link>
              <div className="tiny muted">
                {when.getMonth() + 1}월 {when.getDate()}일 ({'일월화수목금토'[when.getDay()]}) · {fmtTime(d.start)}–{fmtTime(d.end)}
              </div>
            </div>
            {d.prs ? (
              <span className="pr-badge" style={{ fontSize: 12, padding: '2px 8px' }}>
                <Icon name="trophy" size={13} /> 신기록 {d.prs}
              </span>
            ) : null}
          </div>
          <div style={{ fontSize: 20, fontWeight: 800 }}>{d.name}</div>
          <PostMeta d={d} />

          <div className="stats" style={{ gridTemplateColumns: 'repeat(3, 1fr)', marginTop: 12 }}>
            <div className="stat">
              <div className="label">시간</div>
              <div className="value" style={{ fontSize: 18 }}>
                {fmtDurationLong(d.end - d.start)}
              </div>
            </div>
            <div className="stat">
              <div className="label">세트</div>
              <div className="value" style={{ fontSize: 18 }}>
                {d.sets}
              </div>
            </div>
            <div className="stat">
              <div className="label">볼륨</div>
              <div className="value" style={{ fontSize: 18 }}>
                {d.vol > 0 ? fmtVolume(d.vol) : '-'}
              </div>
            </div>
          </div>

          {d.ex.map((x, i) => (
            <div key={i} className="card">
              <div className="row" style={{ gap: 6 }}>
                <span className="grow" style={{ fontWeight: 700 }}>
                  {x.n}
                  {x.v && <span className="tiny faint" style={{ fontWeight: 500 }}> · {x.v}</span>}
                </span>
                <span className="tiny muted">{x.s}세트</span>
              </div>
              {x.sets?.length ? (
                <div style={{ marginTop: 6 }}>
                  {(() => {
                    let n = 0;
                    return x.sets.map((st, k) => {
                      const label = st.k === 'w' ? 'W' : st.k === 'd' ? 'D' : String(++n);
                      return (
                        <div key={k} className="row small tnum" style={{ gap: 10, padding: '3px 0', color: st.k === 'w' ? 'var(--text-3)' : undefined }}>
                          <span className="tiny muted" style={{ width: 18, textAlign: 'center', fontWeight: 700 }}>
                            {label}
                          </span>
                          <span className="grow">{st.t}</span>
                          {st.rp && <span className="tag">레스트-포즈</span>}
                          {st.f && <span className="tag warn">실패</span>}
                        </div>
                      );
                    });
                  })()}
                </div>
              ) : (
                x.top && <div className="tiny muted" style={{ marginTop: 4 }}>최고 {x.top}</div>
              )}
            </div>
          ))}

          <div className="card" style={{ paddingTop: 2 }}>
            <Reactions p={p} isMine={isMine} onChange={(x) => setP(x)} />
          </div>

          <div className="section-title">댓글 {p.comment_list?.length ? p.comment_list.length : ''}</div>
          {!p.comment_list?.length && <div className="small faint" style={{ margin: '0 2px 10px' }}>첫 댓글을 남겨 보세요.</div>}
          {p.comment_list?.map((c) => (
            <div key={c.id} className="row" style={{ gap: 10, alignItems: 'flex-start', padding: '8px 2px' }}>
              <Link to={`/friends/${c.user.id}`}>
                <Avatar u={c.user} size={30} />
              </Link>
              <div className="grow" style={{ minWidth: 0 }}>
                <div className="tiny">
                  <b>{c.user.id === me?.id ? '나' : c.user.nickname}</b> <span className="faint">{ago(c.at)}</span>
                </div>
                <div className="small" style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', marginTop: 1 }}>
                  {c.body}
                </div>
              </div>
              {(c.user.id === me?.id || isMine) && (
                <button className="icon-btn" aria-label="댓글 지우기" onClick={() => void remove(c)}>
                  <Icon name="trash" size={16} />
                </button>
              )}
            </div>
          ))}
          <form
            className="row comment-box"
            style={{ gap: 8 }}
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
          >
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={isMine ? '댓글 달기' : `${p.user.nickname}님에게 댓글 달기`}
              maxLength={300}
              enterKeyHint="send"
              style={{ flex: 1 }}
            />
            <button type="submit" className="btn primary" disabled={!text.trim() || sending}>
              보내기
            </button>
          </form>
        </>
      )}
    </div>
  );
}

// ─── 친구 추가 ──────────────────────────────────────────────
function AddFriendSheet({ onClose }: { onClose: () => void }) {
  const me = useSocial((s) => s.me);
  const [q, setQ] = useState('');
  const [found, setFound] = useState<(SUser & { relation: Relation }) | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const search = async () => {
    const u = q.trim().replace(/^@/, '').toLowerCase();
    if (!u) return;
    setBusy(true);
    setErr(null);
    try {
      setFound(await call<(SUser & { relation: Relation }) | null>('wl_find', { p_username: u }));
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const act = async (fn: string, args: Record<string, unknown>) => {
    if (!found) return;
    setBusy(true);
    try {
      const r = await call<{ relation: Relation }>(fn, args);
      setFound({ ...found, relation: r.relation });
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet title="친구 추가" onClose={onClose}>
      <form
        className="row"
        style={{ gap: 8 }}
        onSubmit={(e) => {
          e.preventDefault();
          void search();
        }}
      >
        <input
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setFound(undefined);
          }}
          placeholder="친구 아이디"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          autoFocus
          enterKeyHint="search"
          style={{ flex: 1 }}
        />
        <button type="submit" className="btn primary" disabled={busy || !q.trim()}>
          <Icon name="search" size={18} />
        </button>
      </form>
      {err && (
        <div className="small" style={{ color: 'var(--danger)', marginTop: 10 }}>
          {err}
        </div>
      )}
      {found === null && <div className="small muted" style={{ marginTop: 12 }}>그 아이디를 가진 사람이 없어요.</div>}
      {found && (
        <div className="card row" style={{ gap: 10, marginTop: 12 }}>
          <Avatar u={found} />
          <div className="grow ellipsis">
            <div style={{ fontWeight: 700 }}>{found.nickname}</div>
            <div className="tiny faint">@{found.username}</div>
          </div>
          {found.relation === 'self' && <span className="small muted">나예요</span>}
          {found.relation === 'friend' && <span className="tag ok">친구</span>}
          {found.relation === 'none' && (
            <button className="btn primary sm" disabled={busy} onClick={() => void act('wl_request', { p_user: found.id })}>
              요청 보내기
            </button>
          )}
          {found.relation === 'outgoing' && (
            <button className="btn ghost sm" disabled={busy} onClick={() => void act('wl_unfriend', { p_user: found.id })}>
              요청 취소
            </button>
          )}
          {found.relation === 'incoming' && (
            <button className="btn primary sm" disabled={busy} onClick={() => void act('wl_answer', { p_user: found.id, p_accept: true })}>
              수락하기
            </button>
          )}
        </div>
      )}
      {found?.relation === 'outgoing' && <div className="tiny muted" style={{ marginTop: 6 }}>친구가 수락하면 서로의 운동이 보여요.</div>}

      <div className="section-title">내 아이디</div>
      <div className="row" style={{ gap: 8 }}>
        <div className="grow" style={{ fontWeight: 700, fontSize: 18 }}>
          @{me?.username}
        </div>
        <button
          className="btn soft sm"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(me?.username ?? '');
              setCopied(true);
            } catch {
              /* 복사 못 하면 그냥 둠 */
            }
          }}
        >
          <Icon name="copy" size={14} /> {copied ? '복사했어요' : '복사'}
        </button>
      </div>
      <div className="tiny muted" style={{ marginTop: 4 }}>친구에게 이 아이디를 알려 주면 나를 찾을 수 있어요.</div>
    </Sheet>
  );
}

/** 마지막 운동 날짜 → 상태 (k: today·recent·rest·none) */
function statusOf(lastAt: string | null | undefined) {
  if (!lastAt) return { k: 'none', label: '⚪ 기록 없음', rank: 3, days: 0 };
  const start = (t: number) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };
  const days = Math.max(0, Math.round((start(Date.now()) - start(Date.parse(lastAt))) / 864e5));
  if (days === 0) return { k: 'today', label: '🔥 오늘 운동함', rank: 0, days };
  if (days <= 2) return { k: 'recent', label: `💪 ${days === 1 ? '어제' : '2일 전'} 운동`, rank: 1, days };
  return { k: 'rest', label: `💤 ${days}일째 쉬는 중`, rank: 2, days };
}

/** 같이 운동하자 보내기 버튼 (오늘 보냈으면 '보냄 ✓') */
function NudgeButton({ id, compact }: { id: string; compact?: boolean }) {
  const sent = useSentToday(id);
  const [busy, setBusy] = useState(false);
  return (
    <button
      className={'btn sm ' + (sent ? 'ghost' : 'soft')}
      style={{ flex: 'none' }}
      disabled={sent || busy}
      aria-label={sent ? '오늘 같이 운동하자고 보냈어요' : '같이 운동하자고 보내기'}
      onClick={async () => {
        setBusy(true);
        await sendNudge(id);
        setBusy(false);
      }}
    >
      {sent ? '보냄 ✓' : compact ? '🏋️' : '🏋️ 같이 운동하자'}
    </button>
  );
}

/** 받은 '같이 운동하자'와 '나도 좋아요' */
function NudgeInbox() {
  const inbox = useNudges((s) => s.inbox);
  const navigate = useNavigate();
  if (!inbox.length) return null;
  return (
    <div className="card" style={{ boxShadow: 'inset 0 0 0 1px var(--accent)' }}>
      {inbox.slice(0, 5).map((n) => (
        <div key={n.id} className="row" style={{ gap: 8, padding: '4px 0', flexWrap: 'wrap' }}>
          <Avatar u={n.user} size={28} />
          <div className="grow small" style={{ minWidth: 140 }}>
            {n.kind === 'invite' ? (
              <>🏋️ <b>{n.user.nickname}</b>님이 같이 운동하자고 해요</>
            ) : (
              <>💪 <b>{n.user.nickname}</b>님도 좋대요!</>
            )}
            <span className="tiny faint"> · {ago(n.at)}</span>
          </div>
          <span className="row" style={{ gap: 6 }}>
            {n.kind === 'invite' && (
              <button className="btn primary sm" onClick={() => void replyNudge(n)}>
                나도 좋아요
              </button>
            )}
            <button
              className="btn soft sm"
              onClick={() => {
                dismissNudge(n);
                navigate(`/chats/${n.user.id}`);
              }}
            >
              💬 채팅
            </button>
            <button className="btn ghost sm" aria-label="닫기" onClick={() => dismissNudge(n)}>
              ✕
            </button>
          </span>
        </div>
      ))}
    </div>
  );
}

function FriendListSheet({ info, onClose, onChanged }: { info: FriendsInfo; onClose: () => void; onChanged: () => void }) {
  const navigate = useNavigate();
  // 오늘 운동 → 최근 → 쉬는 중(덜 쉰 순) → 기록 없음, 같으면 이름순
  const sorted = useMemo(
    () =>
      info.friends
        .map((u) => ({ u, st: statusOf(u.last_at) }))
        .sort((a, b) => a.st.rank - b.st.rank || a.st.days - b.st.days || a.u.nickname.localeCompare(b.u.nickname)),
    [info.friends],
  );
  const cancel = async (u: SUser) => {
    try {
      await call('wl_unfriend', { p_user: u.id });
      onChanged();
    } catch (e) {
      await notify('처리하지 못했어요', errorText(e));
    }
  };
  return (
    <Sheet title={`친구 ${info.friends.length}명`} onClose={onClose}>
      {info.friends.length === 0 && <div className="small muted">아직 친구가 없어요.</div>}
      {sorted.map(({ u, st }) => (
        <div key={u.id} className="list-item friend-row">
          <button
            className="row grow"
            style={{ gap: 10, minWidth: 0, textAlign: 'left' }}
            onClick={() => {
              onClose();
              navigate(`/friends/${u.id}`);
            }}
          >
            <Avatar u={u} />
            <div className="grow ellipsis">
              <div style={{ fontWeight: 700 }} className="ellipsis">
                {u.nickname} <GoalTag g={u.goal} />
              </div>
              <span className={`status-pill st-${st.k}`}>{st.label}</span>
            </div>
          </button>
          <NudgeButton id={u.id} compact />
        </div>
      ))}
      {info.friends.length > 0 && <div className="tiny faint" style={{ marginTop: 8 }}>🏋️를 누르면 '같이 운동하자'를 보내요 (친구마다 하루 한 번). 상태는 공유한 운동 기준이에요.</div>}
      {info.outgoing.length > 0 && (
        <>
          <div className="section-title">보낸 요청 (수락 기다리는 중)</div>
          {info.outgoing.map((u) => (
            <div key={u.id} className="row" style={{ gap: 8, padding: '6px 0' }}>
              <Avatar u={u} size={28} />
              <div className="grow ellipsis small">
                {u.nickname} <span className="tiny faint">@{u.username}</span>
              </div>
              <button className="btn ghost sm" onClick={() => void cancel(u)}>
                취소
              </button>
            </div>
          ))}
        </>
      )}
    </Sheet>
  );
}

// ─── 친구 한 명 ─────────────────────────────────────────────
export function FriendProfile() {
  const { uid = '' } = useParams();
  const navigate = useNavigate();
  const me = useSocial((s) => s.me);
  const [p, setP] = useState<Profile | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [openR, setOpenR] = useState<string | null>(null);
  const [goalOpen, setGoalOpen] = useState(false);

  useEffect(() => {
    let alive = true;
    call<Profile>('wl_profile', { p_user: uid })
      .then((r) => alive && setP(r))
      .catch((e) => alive && setErr(errorText(e)));
    return () => {
      alive = false;
    };
  }, [uid]);

  const unfriend = async () => {
    if (!p) return;
    if (!(await ask({ title: `${p.user.nickname}님과 친구를 끊을까요?`, message: '서로의 운동과 루틴이 더 이상 보이지 않아요.', ok: '친구 끊기', danger: true }))) return;
    try {
      await call('wl_unfriend', { p_user: uid });
      cache = { friends: null, feed: [], more: false, cheers: [] };
      navigate('/friends', { replace: true });
    } catch (e) {
      await notify('처리하지 못했어요', errorText(e));
    }
  };

  const isMe = me?.id === uid;
  const addImported = useStore((s) => s.addImported);
  const importRoutine = async (data: RoutineData) => {
    if (!p || !data.full) return;
    const st = useStore.getState();
    const plan = planRoutineImport({ name: data.name, full: data.full }, st, p.user.nickname);
    const extra = plan.exercises.length ? ` 내 앱에 없는 운동 ${plan.exercises.length}개도 함께 추가돼요.` : '';
    if (!(await ask({ title: `'${data.name}' 루틴을 가져올까요?`, message: `내 루틴에 복사돼요. ${p.user.nickname}님이 나중에 바꿔도 내 복사본은 그대로예요.${extra}`, ok: '가져오기' })))
      return;
    addImported(plan);
    navigate(`/routines/${plan.routines[0].id}`);
  };
  const importProgram = async (data: ProgramData) => {
    if (!p) return;
    const st = useStore.getState();
    const plan = planProgramImport(data, { ...st, programs: st.programs ?? [] }, p.user.nickname);
    const extra = plan.exercises.length ? ` 내 앱에 없는 운동 ${plan.exercises.length}개도 함께 추가돼요.` : '';
    if (
      !(await ask({
        title: `'${data.name}' 프로그램을 가져올까요?`,
        message: `하루 운동 ${data.routines.length}개와 함께 내 프로그램에 복사돼요. ${p.user.nickname}님이 나중에 바꿔도 내 복사본은 그대로예요.${extra}`,
        ok: '가져오기',
      }))
    )
      return;
    addImported(plan);
    navigate(`/programs/${plan.program!.id}`);
  };
  return (
    <div className="page">
      <div className="page-head">
        <button className="icon-btn" onClick={() => navigate(-1)} aria-label="뒤로">
          <Icon name="back" />
        </button>
        <h1 className="small">{p ? p.user.nickname : '친구'}</h1>
      </div>
      {err && <div className="empty">{err}</div>}
      {!p && !err && <div className="empty">불러오는 중…</div>}
      {p && (
        <>
          <div className="row" style={{ gap: 12, marginBottom: 6 }}>
            {isMe ? (
              <PhotoPicker user={p.user} onChanged={(u) => setP({ ...p, user: u })} />
            ) : (
              <Avatar u={p.user} size={64} />
            )}
            <div className="grow">
              <div style={{ fontWeight: 800, fontSize: 20 }}>{p.user.nickname}</div>
              <div className="small faint">@{p.user.username}</div>
              {p.user.goal ? (
                <div style={{ marginTop: 4 }}>
                  {isMe ? (
                    <button onClick={() => setGoalOpen(true)} aria-label="목표 바꾸기">
                      <GoalTag g={p.user.goal} withNote /> <Icon name="edit" size={12} />
                    </button>
                  ) : (
                    <GoalTag g={p.user.goal} withNote />
                  )}
                </div>
              ) : (
                isMe && (
                  <button className="btn soft sm" style={{ marginTop: 6 }} onClick={() => setGoalOpen(true)}>
                    🎯 목표 설정
                  </button>
                )
              )}
              {isMe && <div className="tiny muted" style={{ marginTop: 4 }}>친구에게 보이는 내 프로필이에요. 사진을 눌러 바꿔요.</div>}
            </div>
            {!isMe && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: 'none' }}>
                <Link to={`/chats/${p.user.id}`} className="btn soft sm">
                  💬 메시지
                </Link>
                <NudgeButton id={p.user.id} />
              </div>
            )}
          </div>

          {p.character && (
            <>
              <div className="section-title">{isMe ? '내 캐릭터' : `${p.user.nickname}님의 캐릭터`}</div>
              <CharacterStage
                look={sanitizeLook(p.character.look)}
                levels={p.character.lv ?? {}}
                pump={p.character.day === dayKey(Date.now()) ? (p.character.pump ?? []) : []}
                lean={typeof p.character.lean === 'number' ? p.character.lean : 0}
                height={320}
              />
            </>
          )}

          <div className="section-title">공유한 루틴</div>
          {p.routines.length === 0 && <div className="small faint" style={{ margin: '0 2px' }}>공유한 루틴이 없어요.</div>}
          {p.routines.map((r) => (
            <div key={r.id} className="card">
              <div className="row" style={{ gap: 8 }}>
                <button className="row grow" style={{ gap: 8, textAlign: 'left', minWidth: 0 }} onClick={() => setOpenR(openR === r.id ? null : r.id)}>
                  <span className="grow ellipsis" style={{ fontWeight: 700 }}>
                    {r.data.name}
                  </span>
                  <span className="tiny muted" style={{ flex: 'none' }}>
                    운동 {r.data.ex.length}개
                  </span>
                  <Icon name={openR === r.id ? 'up' : 'down'} size={16} />
                </button>
                {r.data.full && !isMe && (
                  <button className="btn soft sm" style={{ flex: 'none' }} onClick={() => void importRoutine(r.data)}>
                    <Icon name="download" size={14} /> 가져오기
                  </button>
                )}
              </div>
              {(openR === r.id ? r.data.ex : r.data.ex.slice(0, 3)).map((x, i) => (
                <div key={i} className="small" style={{ padding: '3px 0' }}>
                  <div className="row" style={{ gap: 6 }}>
                    <span className="grow ellipsis">
                      {x.s} × {x.n}
                    </span>
                  </div>
                  {openR === r.id && (x.v || x.d) && (
                    <div className="tiny faint ellipsis">{[x.v, x.d].filter(Boolean).join(' · ')}</div>
                  )}
                </div>
              ))}
              {openR !== r.id && r.data.ex.length > 3 && <div className="tiny faint">외 {r.data.ex.length - 3}개</div>}
            </div>
          ))}

          {(p.programs?.length ?? 0) > 0 && (
            <>
              <div className="section-title">공유한 프로그램</div>
              {p.programs!.map((x) => (
                <SharedProgramCard key={x.id} data={x.data} canImport={!isMe} onImport={() => void importProgram(x.data)} />
              ))}
            </>
          )}

          <div className="section-title">최근 30일 운동</div>
          {p.posts.length === 0 && <div className="small faint" style={{ margin: '0 2px' }}>공유한 운동이 없어요.</div>}
          {p.posts.map((x, i) => (
            <div key={x.id}>
              {(i === 0 || dayKey(p.posts[i - 1].at) !== dayKey(x.at)) && (
                <div className="tiny muted" style={{ margin: '10px 2px 4px', fontWeight: 700 }}>
                  {dayLabelOf(x.at)}
                </div>
              )}
              <PostCard p={x} hideUser />
            </div>
          ))}

          {isMe && goalOpen && <GoalSheet user={p.user} onClose={() => setGoalOpen(false)} onSaved={(u) => setP({ ...p, user: u })} />}
          {!isMe && (
            <button className="btn ghost sm block" style={{ marginTop: 16, color: 'var(--danger)' }} onClick={() => void unfriend()}>
              친구 끊기
            </button>
          )}
        </>
      )}
    </div>
  );
}

// ─── 친구 달력 ──────────────────────────────────────────────
const WINDOW_DAYS = 30;

/** 친구가 운동한 날 달력 (최근 30일). 날을 누르면 그날 운동만 */
function FriendCalendar({
  friends,
  picked,
  onPick,
}: {
  friends: FriendsInfo['friends'];
  picked: string | null;
  onPick: (k: string | null) => void;
}) {
  const [cursor, setCursor] = useState(() => {
    const d = new Date();
    return { y: d.getFullYear(), m: d.getMonth() };
  });
  const [days, setDays] = useState<{ u: string; at: number }[] | null>(null);
  const users = useMemo(() => new Map(friends.map((f) => [f.id, f as SUser])), [friends]);

  const from = new Date(cursor.y, cursor.m, 1).getTime();
  const to = new Date(cursor.y, cursor.m + 1, 1).getTime();
  const windowStart = Date.now() - WINDOW_DAYS * 864e5;
  const canPrev = from > windowStart;
  const canNext = to <= Date.now();

  useEffect(() => {
    let alive = true;
    call<{ u: string; at: number }[]>('wl_days', { p_from: from, p_to: to })
      .then((r) => alive && setDays(r))
      .catch(() => alive && setDays([]));
    return () => {
      alive = false;
    };
  }, [from, to, friends]);

  // 날짜 → 그날 운동한 친구 (중복 없이, 먼저 한 순)
  const byDay = useMemo(() => {
    const m = new Map<string, SUser[]>();
    for (const d of days ?? []) {
      const u = users.get(d.u);
      if (!u) continue;
      const k = dayKey(d.at);
      const list = m.get(k) ?? [];
      if (!list.some((x) => x.id === u.id)) list.push(u);
      m.set(k, list);
    }
    return m;
  }, [days, users]);

  const first = new Date(cursor.y, cursor.m, 1).getDay();
  const count = new Date(cursor.y, cursor.m + 1, 0).getDate();
  const todayKey = dayKey(Date.now());
  const windowKey = dayKey(windowStart);
  const move = (d: number) => {
    onPick(null);
    setDays(null);
    setCursor((c) => {
      const m = c.m + d;
      return { y: c.y + Math.floor(m / 12), m: ((m % 12) + 12) % 12 };
    });
  };
  const activeFriends = new Set([...byDay.values()].flat().map((u) => u.id)).size;

  return (
    <div className="card" style={{ marginTop: 12 }}>
      <div className="row" style={{ marginBottom: 10 }}>
        <button className="icon-btn" onClick={() => move(-1)} disabled={!canPrev} aria-label="이전 달">
          <Icon name="back" size={18} />
        </button>
        <div className="grow" style={{ textAlign: 'center', fontWeight: 700 }}>
          {cursor.y}년 {cursor.m + 1}월
          <div className="tiny muted" style={{ fontWeight: 500 }}>
            {days === null ? '불러오는 중…' : `운동한 날 ${byDay.size}일 · 친구 ${activeFriends}명`}
          </div>
        </div>
        <button className="icon-btn" onClick={() => move(1)} disabled={!canNext} aria-label="다음 달">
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
          const list = byDay.get(k);
          const out = k > todayKey || k < windowKey;
          const cls = ['day', list && 'has', k === todayKey && 'today', k === picked && 'picked', out && 'out'].filter(Boolean).join(' ');
          return (
            <button
              key={d}
              className={cls}
              disabled={out}
              onClick={() => onPick(k === picked ? null : k)}
              aria-label={`${cursor.m + 1}월 ${d}일${list ? ` ${list.map((u) => u.nickname).join(', ')} 운동` : ''}`}
            >
              <span className="num">{d}</span>
              {list && (
                <span className="cal-faces">
                  {list.slice(0, 3).map((u) => (
                    <Avatar key={u.id} u={u} size={13} />
                  ))}
                  {list.length > 3 && <span className="more">+{list.length - 3}</span>}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <div className="tiny faint" style={{ marginTop: 8, textAlign: 'center' }}>
        친구가 공유한 최근 30일 운동이에요. 날짜를 누르면 그날 운동만 보여요.
      </div>
    </div>
  );
}

/** 친구 프로필의 공유 프로그램: 칸별 루틴 이름 (여러 주면 1주차만 펼치고 나머지는 접음) */
function SharedProgramCard({ data, canImport, onImport }: { data: ProgramData; canImport: boolean; onImport: () => void }) {
  const weekStart = useStore((s) => s.settings.weekStart);
  const [open, setOpen] = useState(false);
  const W = weeksOf(data);
  const train = data.days.filter((d) => d != null).length;
  const kind = W >= 2 ? `${W}주 프로그램` : `${data.days.length}일 사이클`;
  const perWeek = Math.round((train / data.days.length) * 7 * 10) / 10;
  const rows = data.days.map((d, i) => ({ i, name: d != null ? data.routines[d]?.name : null }));
  const shown = open ? rows : rows.slice(0, Math.min(rows.length, 7));
  return (
    <div className="card">
      <div className="row" style={{ gap: 8 }}>
        <div className="grow" style={{ minWidth: 0 }}>
          <div className="ellipsis" style={{ fontWeight: 700 }}>
            {data.name}
          </div>
          <div className="tiny muted">
            {kind} · 주 {perWeek}회 운동 · 하루 운동 {data.routines.length}개
          </div>
        </div>
        {canImport && (
          <button className="btn soft sm" onClick={onImport}>
            <Icon name="download" size={14} /> 가져오기
          </button>
        )}
      </div>
      <div style={{ marginTop: 6 }}>
        {shown.map(({ i, name }) => (
          <Fragment key={i}>
            {W >= 2 && i % 7 === 0 && (
              <div className="tiny faint" style={{ fontWeight: 700, marginTop: i ? 6 : 0 }}>
                {i / 7 + 1}주차
              </div>
            )}
            <div className="row small" style={{ gap: 8, padding: '1px 0' }}>
              <span className="tiny muted" style={{ width: 44, flex: 'none' }}>
                {slotLabel(i, W >= 2 ? 7 : data.days.length, weekStart, W >= 1)}
              </span>
              <span className={'ellipsis ' + (name ? '' : 'faint')}>{name ?? '휴식'}</span>
            </div>
          </Fragment>
        ))}
        {rows.length > 7 && (
          <button className="tiny muted" style={{ marginTop: 4 }} onClick={() => setOpen((v) => !v)}>
            {open ? '접기' : `${rows.length - 7}칸 더 보기`}
          </button>
        )}
      </div>
    </div>
  );
}

/** 내 프로필 사진: 누르면 사진 고르기 / 지우기 */
export function PhotoPicker({ user, onChanged, size = 64 }: { user: SUser; onChanged?: (u: SUser) => void; size?: number }) {
  const [menu, setMenu] = useState(false);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const hasPhoto = !!user.avatar_v;

  const set = async (data: string | null) => {
    setBusy(true);
    try {
      const u = await call<SUser>('wl_set_avatar', { p_data: data });
      putAvatar(u.id, u.avatar_v, data);
      useSocial.setState({ me: u });
      onChanged?.(u);
    } catch (e) {
      await notify('사진을 바꾸지 못했어요', errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button
        className="photo-pick"
        style={{ width: size, height: size }}
        onClick={() => (hasPhoto ? setMenu(true) : fileRef.current?.click())}
        disabled={busy}
        aria-label="프로필 사진 바꾸기"
      >
        <Avatar u={user} size={size} />
        <span className="photo-pick-badge" aria-hidden="true">
          <Icon name={busy ? 'timer' : 'edit'} size={12} />
        </span>
      </button>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          let data: string;
          try {
            data = await imageToAvatar(f);
          } catch {
            await notify('사진을 읽지 못했어요', '다른 사진을 골라 주세요.');
            return;
          }
          await set(data);
        }}
      />
      {menu && (
        <ActionSheet
          title="프로필 사진"
          onClose={() => setMenu(false)}
          actions={[
            { label: '다른 사진 고르기', onClick: () => fileRef.current?.click() },
            { label: '사진 지우기', danger: true, onClick: () => void set(null) },
          ]}
        />
      )}
    </>
  );
}
