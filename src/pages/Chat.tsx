import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ask, notify } from '../components/Dialog';
import { Icon } from '../components/Icon';
import { Sheet } from '../components/Sheet';
import { dayKey } from '../lib/calendar';
import { errorText, socialReady, type ChatSummary, type FriendsInfo, type GroupDetail, type GroupSummary, type Message, type MessageRef, type Profile, type SUser } from '../lib/socialApi';
import { fmtTime } from '../lib/util';
import { call, refreshUnread, useSocial } from '../social';
import { Avatar } from './Friends';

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

const preview = (m: Message) =>
  m.body || (m.ref?.type === 'post' ? `🏋️ ${m.ref.name}` : m.ref?.type === 'routine' ? `📋 ${m.ref.name}` : '');

// ─── 대화 목록 ──────────────────────────────────────────────
let listCache: ChatSummary[] | null = null;

export function ChatList() {
  const token = useSocial((s) => s.token);
  const me = useSocial((s) => s.me);
  const navigate = useNavigate();
  const [chats, setChats] = useState<ChatSummary[] | null>(listCache);
  const [groups, setGroups] = useState<GroupSummary[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);

  const load = useCallback(async () => {
    try {
      const [r, gs] = await Promise.all([call<ChatSummary[]>('wl_chats'), call<{ groups: GroupSummary[] }>('wl_groups').catch(() => ({ groups: [] as GroupSummary[] }))]);
      listCache = r;
      setChats(r);
      setGroups(gs.groups);
      setErr(null);
      void refreshUnread();
    } catch (e) {
      setErr(errorText(e));
    }
  }, []);

  useEffect(() => {
    if (!token) return;
    void load();
    const t = setInterval(() => document.visibilityState === 'visible' && void load(), 10000);
    return () => clearInterval(t);
  }, [load, token]);

  if (!socialReady || !token)
    return (
      <div className="page">
        <div className="page-head">
          <button className="icon-btn" onClick={() => navigate(-1)} aria-label="뒤로">
            <Icon name="back" />
          </button>
          <h1 className="small">메시지</h1>
        </div>
        <div className="empty">
          친구 탭에서 로그인하면 친구와 메시지를 주고받을 수 있어요.
          <div style={{ marginTop: 12 }}>
            <Link to="/friends" className="btn soft sm">
              친구 탭으로
            </Link>
          </div>
        </div>
      </div>
    );

  return (
    <div className="page">
      <div className="page-head">
        <button className="icon-btn" onClick={() => navigate(-1)} aria-label="뒤로">
          <Icon name="back" />
        </button>
        <h1 className="small">메시지</h1>
        <button className="btn primary sm" style={{ marginLeft: 'auto' }} onClick={() => setPicking(true)}>
          <Icon name="plus" size={16} /> 새 메시지
        </button>
      </div>
      {err && <div className="card small" style={{ boxShadow: 'inset 0 0 0 1px var(--warn)' }}>{err}</div>}
      {chats === null && !err && <div className="empty">불러오는 중…</div>}
      {groups.length > 0 && (
        <div className="list" style={{ marginBottom: 12 }}>
          {groups.map((g) => (
            <Link key={g.id} to={`/groups/${g.id}/chat`} className="list-item" style={{ gap: 10 }}>
              <span style={{ width: 42, height: 42, borderRadius: 21, background: 'var(--accent-soft)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 20, flex: 'none' }}>👥</span>
              <div className="grow" style={{ minWidth: 0 }}>
                <div className="row" style={{ gap: 6 }}>
                  <span className="grow ellipsis" style={{ fontWeight: 700 }}>
                    {g.name} <span className="tiny muted" style={{ fontWeight: 500 }}>{g.members.length}</span>
                  </span>
                  {g.last && <span className="tiny faint" style={{ flex: 'none' }}>{ago(g.last.at)}</span>}
                </div>
                <div className="row" style={{ gap: 6 }}>
                  <span className={'small ellipsis grow ' + (g.unread ? '' : 'muted')} style={{ fontWeight: g.unread ? 600 : 400 }}>
                    {g.last ? g.last.body || (g.last.ref ? `${g.last.ref.type === 'post' ? '🏋️' : '📋'} ${g.last.ref.name}` : '') : '그룹 채팅'}
                  </span>
                  {g.unread > 0 && <span className="badge">{g.unread > 99 ? '99+' : g.unread}</span>}
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
      {chats?.length === 0 && groups.length === 0 && (
        <div className="empty">
          아직 주고받은 메시지가 없어요.
          <br />
          메시지는 30일 동안 보관돼요.
        </div>
      )}
      {chats && chats.length > 0 && (
        <div className="list">
          {chats.map((c) => (
            <Link key={c.user.id} to={`/chats/${c.user.id}`} className="list-item" style={{ gap: 10 }}>
              <Avatar u={c.user} size={42} />
              <div className="grow" style={{ minWidth: 0 }}>
                <div className="row" style={{ gap: 6 }}>
                  <span className="grow ellipsis" style={{ fontWeight: 700 }}>
                    {c.user.nickname}
                  </span>
                  <span className="tiny faint" style={{ flex: 'none' }}>
                    {ago(c.last.at)}
                  </span>
                </div>
                <div className="row" style={{ gap: 6 }}>
                  <span className={'small ellipsis grow ' + (c.unread ? '' : 'muted')} style={{ fontWeight: c.unread ? 600 : 400 }}>
                    {c.last.from === me?.id && <span className="faint">나: </span>}
                    {preview(c.last)}
                  </span>
                  {c.unread > 0 && <span className="badge">{c.unread > 99 ? '99+' : c.unread}</span>}
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
      <p className="tiny faint" style={{ margin: '12px 2px' }}>
        메시지는 친구끼리만 주고받을 수 있고, 30일이 지나면 서버에서 지워져요.
      </p>
      {picking && <PickFriendSheet onClose={() => setPicking(false)} onPick={(u) => navigate(`/chats/${u.id}`)} />}
    </div>
  );
}

function PickFriendSheet({ onClose, onPick }: { onClose: () => void; onPick: (u: SUser) => void }) {
  const [friends, setFriends] = useState<SUser[] | null>(null);
  useEffect(() => {
    call<FriendsInfo>('wl_friends')
      .then((f) => setFriends(f.friends))
      .catch(() => setFriends([]));
  }, []);
  return (
    <Sheet title="누구에게 보낼까요?" onClose={onClose}>
      {friends === null && <div className="small muted">불러오는 중…</div>}
      {friends?.length === 0 && <div className="small muted">친구가 없어요. 친구 탭에서 친구를 추가해 주세요.</div>}
      {friends?.map((u) => (
        <button
          key={u.id}
          className="list-item"
          onClick={() => {
            onClose();
            onPick(u);
          }}
        >
          <Avatar u={u} />
          <div className="grow" style={{ textAlign: 'left' }}>
            <div style={{ fontWeight: 700 }}>{u.nickname}</div>
            <div className="tiny faint">@{u.username}</div>
          </div>
        </button>
      ))}
    </Sheet>
  );
}

// ─── 대화방 ─────────────────────────────────────────────────
export function ChatRoom() {
  const { uid = '' } = useParams();
  const navigate = useNavigate();
  const me = useSocial((s) => s.me);
  const [peer, setPeer] = useState<SUser | null>(null);
  const [msgs, setMsgs] = useState<Message[] | null>(null);
  const [peerRead, setPeerRead] = useState<number | null>(null);
  const [more, setMore] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [attach, setAttach] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const msgsRef = useRef<Message[]>([]);
  msgsRef.current = msgs ?? [];

  // 상대 정보: 대화 목록이나 친구 목록에서
  useEffect(() => {
    const hit = listCache?.find((c) => c.user.id === uid)?.user;
    if (hit) setPeer(hit);
    call<FriendsInfo>('wl_friends')
      .then((f) => {
        const u = f.friends.find((x) => x.id === uid);
        if (u) setPeer(u);
        else setErr('친구만 메시지를 주고받을 수 있어요.');
      })
      .catch((e) => setErr(errorText(e)));
  }, [uid]);

  const merge = (add: Message[]) =>
    setMsgs((cur) => {
      const m = new Map((cur ?? []).map((x) => [x.id, x]));
      for (const x of add) m.set(x.id, x);
      return [...m.values()].sort((a, b) => a.at - b.at);
    });

  const poll = useCallback(async () => {
    const last = msgsRef.current[msgsRef.current.length - 1];
    try {
      const r = await call<{ messages: Message[]; peer_read: number | null }>('wl_messages', {
        p_peer: uid,
        p_after: last ? last.at : null,
        p_before: null,
      });
      if (!last) setMore(r.messages.length === 50);
      merge(r.messages);
      setPeerRead(r.peer_read);
      if (r.messages.some((m) => m.from !== me?.id)) void refreshUnread();
    } catch (e) {
      setErr(errorText(e));
    }
  }, [uid, me?.id]);

  useEffect(() => {
    setMsgs(null);
    msgsRef.current = [];
    void poll().then(() => void refreshUnread());
    const t = setInterval(() => document.visibilityState === 'visible' && void poll(), 3000);
    const onVis = () => document.visibilityState === 'visible' && void poll();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [poll]);

  // 맨 아래 보고 있으면 새 메시지가 오면 따라 내려감
  useEffect(() => {
    const onScroll = () => {
      stick.current = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 120;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  useLayoutEffect(() => {
    if (stick.current) bottom.current?.scrollIntoView({ block: 'end' });
  }, [msgs]);

  const older = async () => {
    const first = msgs?.[0];
    if (!first) return;
    stick.current = false;
    try {
      const r = await call<{ messages: Message[] }>('wl_messages', { p_peer: uid, p_after: null, p_before: first.at });
      setMore(r.messages.length === 50);
      merge(r.messages);
    } catch (e) {
      await notify('불러오지 못했어요', errorText(e));
    }
  };

  const send = async (body: string, ref: MessageRef | null = null) => {
    if (sending || (!body.trim() && !ref)) return;
    setSending(true);
    stick.current = true;
    try {
      const m = await call<Message>('wl_send', { p_peer: uid, p_body: body, p_ref: ref });
      merge([m]);
      if (!ref) setText('');
    } catch (e) {
      await notify('보내지 못했어요', errorText(e));
    } finally {
      setSending(false);
    }
  };

  const remove = async (m: Message) => {
    if (!(await ask({ title: '이 메시지를 지울까요?', message: '상대 화면에서도 지워져요.', ok: '지우기', danger: true }))) return;
    try {
      await call('wl_delete_message', { p_id: m.id });
      setMsgs((cur) => (cur ?? []).filter((x) => x.id !== m.id));
    } catch (e) {
      await notify('지우지 못했어요', errorText(e));
    }
  };

  // 내가 보낸 마지막 메시지를 상대가 읽었는지
  const lastMine = useMemo(() => [...(msgs ?? [])].reverse().find((m) => m.from === me?.id), [msgs, me?.id]);

  return (
    <div className="page chat-page">
      <div className="page-head">
        <button className="icon-btn" onClick={() => navigate(-1)} aria-label="뒤로">
          <Icon name="back" />
        </button>
        {peer ? (
          <Link to={`/friends/${peer.id}`} className="row" style={{ gap: 8, minWidth: 0 }}>
            <Avatar u={peer} size={30} />
            <h1 className="small ellipsis">{peer.nickname}</h1>
          </Link>
        ) : (
          <h1 className="small">메시지</h1>
        )}
      </div>

      {err && <div className="empty">{err}</div>}
      {!err && msgs === null && <div className="empty">불러오는 중…</div>}
      {!err && msgs && (
        <>
          {more && (
            <button className="btn ghost sm block" onClick={() => void older()}>
              이전 메시지
            </button>
          )}
          {msgs.length === 0 && <div className="empty">첫 메시지를 보내 보세요. 메시지는 30일 동안 보관돼요.</div>}
          <div className="chat">
            {msgs.map((m, i) => {
              const mine = m.from === me?.id;
              const prev = msgs[i - 1];
              const newDay = !prev || dayKey(prev.at) !== dayKey(m.at);
              const d = new Date(m.at);
              return (
                <div key={m.id}>
                  {newDay && (
                    <div className="chat-day">
                      {d.getMonth() + 1}월 {d.getDate()}일 ({'일월화수목금토'[d.getDay()]})
                    </div>
                  )}
                  <div className={'chat-row' + (mine ? ' mine' : '')}>
                    <div
                      className={'bubble' + (m.ref ? ' card-bubble' : '')}
                      onContextMenu={(e) => {
                        if (!mine) return;
                        e.preventDefault();
                        void remove(m);
                      }}
                    >
                      {m.ref && <RefCard r={m.ref} />}
                      {m.body && <div className="bubble-text">{m.body}</div>}
                    </div>
                    <div className="chat-meta">
                      {mine && m.id === lastMine?.id && peerRead != null && peerRead >= m.at && <span className="read">읽음</span>}
                      <span>{fmtTime(m.at)}</span>
                      {mine && (
                        <button className="chat-del" aria-label="메시지 지우기" onClick={() => void remove(m)}>
                          ×
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          <div ref={bottom} />
          <form
            className="row comment-box"
            style={{ gap: 8 }}
            onSubmit={(e) => {
              e.preventDefault();
              void send(text);
            }}
          >
            <button type="button" className="icon-btn" aria-label="운동·루틴 보내기" onClick={() => setAttach(true)}>
              <Icon name="plus" />
            </button>
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="메시지"
              maxLength={1000}
              enterKeyHint="send"
              style={{ flex: 1 }}
            />
            <button type="submit" className="btn primary" disabled={!text.trim() || sending}>
              보내기
            </button>
          </form>
        </>
      )}
      {attach && me && <AttachSheet me={me} onClose={() => setAttach(false)} onPick={(r) => void send('', r)} />}
    </div>
  );
}

/** 메시지 속 운동·루틴 카드: 누르면 자세히 */
function RefCard({ r }: { r: MessageRef }) {
  const to = r.type === 'post' ? `/friends/${r.user}/w/${encodeURIComponent(r.id)}` : `/friends/${r.user}`;
  return (
    <Link to={to} className="ref-card">
      <span style={{ fontSize: 20 }}>{r.type === 'post' ? '🏋️' : '📋'}</span>
      <span className="grow" style={{ minWidth: 0 }}>
        <span className="tiny muted" style={{ display: 'block' }}>
          {r.type === 'post' ? '운동 기록' : '루틴'}
        </span>
        <span className="ellipsis" style={{ display: 'block', fontWeight: 700 }}>
          {r.name}
        </span>
        {r.sub && (
          <span className="tiny muted ellipsis" style={{ display: 'block' }}>
            {r.sub}
          </span>
        )}
      </span>
      <Icon name="chevron" size={16} />
    </Link>
  );
}

/** 보낼 수 있는 것: 친구에게 공유 중인 내 운동(최근 30일)과 공유 루틴 */
function AttachSheet({ me, onClose, onPick }: { me: SUser; onClose: () => void; onPick: (r: MessageRef) => void }) {
  const [p, setP] = useState<Profile | null>(null);
  useEffect(() => {
    call<Profile>('wl_profile', { p_user: me.id })
      .then(setP)
      .catch(() => setP({ user: me, posts: [], routines: [] }));
  }, [me]);
  const pick = (r: MessageRef) => {
    onClose();
    onPick(r);
  };
  return (
    <Sheet title="운동·루틴 보내기" onClose={onClose}>
      {!p && <div className="small muted">불러오는 중…</div>}
      {p && (
        <>
          <div className="section-title" style={{ marginTop: 0 }}>
            내 운동 (공유 중, 최근 30일)
          </div>
          {p.posts.length === 0 && <div className="small faint">공유 중인 운동이 없어요.</div>}
          {p.posts.slice(0, 20).map((x) => (
            <button
              key={x.id}
              className="list-item"
              onClick={() =>
                pick({
                  type: 'post',
                  user: me.id,
                  id: x.id,
                  name: x.data.name,
                  sub: `${new Date(x.at).getMonth() + 1}월 ${new Date(x.at).getDate()}일 · ${x.data.sets}세트 · 운동 ${x.data.ex.length}개`,
                })
              }
            >
              <span style={{ fontSize: 18 }}>🏋️</span>
              <span className="grow ellipsis" style={{ textAlign: 'left' }}>
                {x.data.name}
                <span className="tiny faint"> · {ago(x.at)}</span>
              </span>
            </button>
          ))}
          <div className="section-title">내 루틴 (공유 중)</div>
          {p.routines.length === 0 && <div className="small faint">공유 중인 루틴이 없어요. 루틴 편집에서 '친구에게 공유'를 켜면 보낼 수 있어요.</div>}
          {p.routines.map((r) => (
            <button key={r.id} className="list-item" onClick={() => pick({ type: 'routine', user: me.id, id: r.id, name: r.data.name, sub: `운동 ${r.data.ex.length}개` })}>
              <span style={{ fontSize: 18 }}>📋</span>
              <span className="grow ellipsis" style={{ textAlign: 'left' }}>
                {r.data.name}
              </span>
            </button>
          ))}
        </>
      )}
    </Sheet>
  );
}

// ─── 그룹 채팅 ──────────────────────────────────────────────
export function GroupChatRoom() {
  const { gid = '' } = useParams();
  const navigate = useNavigate();
  const me = useSocial((s) => s.me);
  const [g, setG] = useState<GroupDetail | null>(null);
  const [msgs, setMsgs] = useState<Message[] | null>(null);
  const [more, setMore] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [attach, setAttach] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);
  const stick = useRef(true);
  const msgsRef = useRef<Message[]>([]);
  msgsRef.current = msgs ?? [];

  useEffect(() => {
    call<GroupDetail>('wl_group', { p_group: gid })
      .then(setG)
      .catch((e) => setErr(errorText(e)));
  }, [gid]);
  const users = useMemo(() => new Map((g?.members ?? []).map((m) => [m.id, m as SUser])), [g]);

  const merge = (add: Message[]) =>
    setMsgs((cur) => {
      const m = new Map((cur ?? []).map((x) => [x.id, x]));
      for (const x of add) m.set(x.id, x);
      return [...m.values()].sort((a, b) => a.at - b.at);
    });

  const poll = useCallback(async () => {
    const last = msgsRef.current[msgsRef.current.length - 1];
    try {
      const r = await call<Message[]>('wl_group_messages', { p_group: gid, p_after: last ? last.at : null, p_before: null });
      if (!last) setMore(r.length === 50);
      merge(r);
      if (r.some((m) => m.from !== me?.id)) void refreshUnread();
    } catch (e) {
      setErr(errorText(e));
    }
  }, [gid, me?.id]);

  useEffect(() => {
    setMsgs(null);
    msgsRef.current = [];
    void poll().then(() => void refreshUnread());
    const t = setInterval(() => document.visibilityState === 'visible' && void poll(), 3000);
    const onVis = () => document.visibilityState === 'visible' && void poll();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [poll]);

  useEffect(() => {
    const onScroll = () => {
      stick.current = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 120;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  useLayoutEffect(() => {
    if (stick.current) bottom.current?.scrollIntoView({ block: 'end' });
  }, [msgs]);

  const older = async () => {
    const first = msgs?.[0];
    if (!first) return;
    stick.current = false;
    try {
      const r = await call<Message[]>('wl_group_messages', { p_group: gid, p_after: null, p_before: first.at });
      setMore(r.length === 50);
      merge(r);
    } catch (e) {
      await notify('불러오지 못했어요', errorText(e));
    }
  };
  const send = async (body: string, ref: MessageRef | null = null) => {
    if (sending || (!body.trim() && !ref)) return;
    setSending(true);
    stick.current = true;
    try {
      const m = await call<Message>('wl_group_send', { p_group: gid, p_body: body, p_ref: ref });
      merge([m]);
      if (!ref) setText('');
    } catch (e) {
      await notify('보내지 못했어요', errorText(e));
    } finally {
      setSending(false);
    }
  };
  const remove = async (m: Message) => {
    if (!(await ask({ title: '이 메시지를 지울까요?', message: '다른 멤버 화면에서도 지워져요.', ok: '지우기', danger: true }))) return;
    try {
      await call('wl_group_delete_message', { p_id: m.id });
      setMsgs((cur) => (cur ?? []).filter((x) => x.id !== m.id));
    } catch (e) {
      await notify('지우지 못했어요', errorText(e));
    }
  };

  return (
    <div className="page chat-page">
      <div className="page-head">
        <button className="icon-btn" onClick={() => navigate(-1)} aria-label="뒤로">
          <Icon name="back" />
        </button>
        <Link to={`/groups/${gid}`} style={{ minWidth: 0 }}>
          <h1 className="small ellipsis">{g?.name ?? '그룹 채팅'}</h1>
          {g && <div className="tiny muted">{g.members.length}명</div>}
        </Link>
      </div>
      {err && <div className="empty">{err}</div>}
      {!err && msgs === null && <div className="empty">불러오는 중…</div>}
      {!err && msgs && (
        <>
          {more && (
            <button className="btn ghost sm block" onClick={() => void older()}>
              이전 메시지
            </button>
          )}
          {msgs.length === 0 && <div className="empty">첫 메시지를 보내 보세요. 메시지는 30일 동안 보관돼요.</div>}
          <div className="chat">
            {msgs.map((m, i) => {
              const mine = m.from === me?.id;
              const prev = msgs[i - 1];
              const newDay = !prev || dayKey(prev.at) !== dayKey(m.at);
              const showName = !mine && (newDay || prev?.from !== m.from);
              const u = users.get(m.from);
              const d = new Date(m.at);
              return (
                <div key={m.id}>
                  {newDay && (
                    <div className="chat-day">
                      {d.getMonth() + 1}월 {d.getDate()}일 ({'일월화수목금토'[d.getDay()]})
                    </div>
                  )}
                  {showName && (
                    <div className="row tiny" style={{ gap: 6, margin: '6px 0 2px' }}>
                      {u ? <Avatar u={u} size={22} /> : null}
                      <b>{u?.nickname ?? '나간 멤버'}</b>
                    </div>
                  )}
                  <div className={'chat-row' + (mine ? ' mine' : '')}>
                    <div className={'bubble' + (m.ref ? ' card-bubble' : '')}>
                      {m.ref && <RefCard r={m.ref} />}
                      {m.body && <div className="bubble-text">{m.body}</div>}
                    </div>
                    <div className="chat-meta">
                      <span>{fmtTime(m.at)}</span>
                      {mine && (
                        <button className="chat-del" aria-label="메시지 지우기" onClick={() => void remove(m)}>
                          ×
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          <div ref={bottom} />
          <form
            className="row comment-box"
            style={{ gap: 8 }}
            onSubmit={(e) => {
              e.preventDefault();
              void send(text);
            }}
          >
            <button type="button" className="icon-btn" aria-label="운동·루틴 보내기" onClick={() => setAttach(true)}>
              <Icon name="plus" />
            </button>
            <input value={text} onChange={(e) => setText(e.target.value)} placeholder="메시지" maxLength={1000} enterKeyHint="send" style={{ flex: 1 }} />
            <button type="submit" className="btn primary" disabled={!text.trim() || sending}>
              보내기
            </button>
          </form>
        </>
      )}
      {attach && me && <AttachSheet me={me} onClose={() => setAttach(false)} onPick={(r) => void send('', r)} />}
    </div>
  );
}
