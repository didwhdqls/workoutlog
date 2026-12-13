-- ─────────────────────────────────────────────────────────────
-- 운동기록 친구 기능 서버 (Supabase)
-- Supabase 대시보드 → SQL Editor → 이 파일 내용을 통째로 붙여 넣고 Run.
-- 여러 번 실행해도 됩니다 (함수는 새로 덮어씀, 데이터는 그대로).
--
-- 구조
-- - 자체 로그인: 아이디 + 비밀번호 + 복구 코드 (이메일 없음). Supabase Auth는 쓰지 않음.
-- - 테이블은 모두 wl 스키마에 두고 앱(anon 키)은 직접 못 읽음.
--   앱은 public.wl_* 함수만 부를 수 있고, 함수 안에서 로그인 토큰과 친구 관계를 확인.
-- - 서버에 올라가는 것: 아이디·닉네임, 공유한 운동 요약(최근 40일), 공유한 루틴.
-- ─────────────────────────────────────────────────────────────

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

create schema if not exists wl;
-- 푸시 알림을 보내는 Edge Function을 부를 때 씀 (Supabase에 기본으로 있음, 없으면 메시지는 되고 푸시만 안 감)
do $$
begin
  create extension if not exists pg_net;
exception when others then
  raise notice 'pg_net 없음: 푸시 알림 없이 진행';
end $$;
revoke all on schema wl from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on schema wl from anon, authenticated';
  end if;
end $$;

create table if not exists wl.users (
  id uuid primary key default gen_random_uuid(),
  username text not null unique,
  nickname text not null,
  pw_hash text not null,
  recovery_hash text not null,
  fails int not null default 0,
  locked_until timestamptz,
  created_at timestamptz not null default now()
);

-- 프로필 사진 (작게 줄인 JPEG data URL). avatar_at = 바꾼 때 (앱 캐시 버전)
alter table wl.users add column if not exists avatar text;
alter table wl.users add column if not exists avatar_at timestamptz;
-- 목표 (친구에게 보이는 가벼운 표시): {k: bulk|leanbulk|cut|maintain|strength|other, t: 기타 직접 입력, n: 한 줄 메모}
alter table wl.users add column if not exists goal jsonb;
-- 캐릭터 (꾸미기 + 부위별 근육 단계 + 오늘 펌핑 부위). 친구 프로필에서 보여 줌
alter table wl.users add column if not exists character jsonb;

create table if not exists wl.sessions (
  token_hash text primary key,
  user_id uuid not null references wl.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  used_at timestamptz not null default now()
);
create index if not exists sessions_user on wl.sessions (user_id);

create table if not exists wl.requests (
  from_id uuid not null references wl.users (id) on delete cascade,
  to_id uuid not null references wl.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (from_id, to_id)
);
create index if not exists requests_to on wl.requests (to_id);

create table if not exists wl.friends (
  user_id uuid not null references wl.users (id) on delete cascade,
  friend_id uuid not null references wl.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, friend_id)
);

create table if not exists wl.posts (
  user_id uuid not null references wl.users (id) on delete cascade,
  workout_id text not null,
  at timestamptz not null,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, workout_id)
);
create index if not exists posts_user_at on wl.posts (user_id, at desc);

create table if not exists wl.routines (
  user_id uuid not null references wl.users (id) on delete cascade,
  routine_id text not null,
  pos int not null default 0,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, routine_id)
);

create table if not exists wl.programs (
  user_id uuid not null references wl.users (id) on delete cascade,
  program_id text not null,
  pos int not null default 0,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, program_id)
);

/** 이모지 반응(👏💪🔥…): 친구 운동(post)에 누름. 한 사람이 이모지마다 하나씩. 운동이 지워지면 같이 지워짐 */
create table if not exists wl.cheers (
  post_user uuid not null,
  workout_id text not null,
  from_id uuid not null references wl.users (id) on delete cascade,
  emoji text not null default '👏',
  at timestamptz not null default now(),
  primary key (post_user, workout_id, from_id, emoji),
  foreign key (post_user, workout_id) references wl.posts (user_id, workout_id) on delete cascade
);
-- 예전 버전(이모지 없이 👏 하나)에서 올리기
alter table wl.cheers add column if not exists emoji text not null default '👏';
do $$
begin
  if (select array_length(conkey, 1) from pg_constraint where conrelid = 'wl.cheers'::regclass and contype = 'p') = 3 then
    alter table wl.cheers drop constraint cheers_pkey;
    alter table wl.cheers add primary key (post_user, workout_id, from_id, emoji);
  end if;
end $$;

/** 댓글: 친구 운동(post)에. 운동이 지워지면 같이 지워짐 */
create table if not exists wl.comments (
  id uuid primary key default gen_random_uuid(),
  post_user uuid not null,
  workout_id text not null,
  from_id uuid not null references wl.users (id) on delete cascade,
  body text not null,
  at timestamptz not null default now(),
  foreign key (post_user, workout_id) references wl.posts (user_id, workout_id) on delete cascade
);
create index if not exists comments_post on wl.comments (post_user, workout_id, at);

/** 1:1 메시지. a < b (두 사람 id를 정렬). 30일 지나면 지움 */
create table if not exists wl.messages (
  id uuid primary key default gen_random_uuid(),
  a uuid not null references wl.users (id) on delete cascade,
  b uuid not null references wl.users (id) on delete cascade,
  from_id uuid not null references wl.users (id) on delete cascade,
  body text not null default '',
  ref jsonb,
  at timestamptz not null default now()
);
create index if not exists messages_pair on wl.messages (a, b, at desc);
create index if not exists messages_at on wl.messages (at);

/** 대화마다 마지막으로 읽은 때 */
create table if not exists wl.chat_reads (
  user_id uuid not null references wl.users (id) on delete cascade,
  peer_id uuid not null references wl.users (id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (user_id, peer_id)
);

/** 푸시 알림: 기기 토큰 (알림을 켠 기기만) */
create table if not exists wl.push_tokens (
  token text primary key,
  user_id uuid not null references wl.users (id) on delete cascade,
  platform text not null default 'android',
  updated_at timestamptz not null default now()
);
create index if not exists push_tokens_user on wl.push_tokens (user_id);

/** 보낼 푸시 (Edge Function 'push'가 가져가서 보내고 지움) */
create table if not exists wl.push_queue (
  id bigserial primary key,
  user_id uuid not null references wl.users (id) on delete cascade,
  title text not null,
  body text not null,
  data jsonb not null default '{}'::jsonb,
  at timestamptz not null default now()
);

/** 같이 운동하자 (kind: invite = 제안, reply = '나도 좋아요' 답장). 7일 지나면 지움 */
create table if not exists wl.nudges (
  id uuid primary key default gen_random_uuid(),
  from_id uuid not null references wl.users (id) on delete cascade,
  to_id uuid not null references wl.users (id) on delete cascade,
  kind text not null default 'invite',
  at timestamptz not null default now(),
  replied boolean not null default false,
  dismissed boolean not null default false
);
create index if not exists nudges_to on wl.nudges (to_id, at desc);
create index if not exists nudges_from on wl.nudges (from_id, at desc);

/** 그룹 (2~6명): 캐릭터 무대·그룹 채팅 */
create table if not exists wl.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  owner uuid references wl.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create table if not exists wl.group_members (
  group_id uuid not null references wl.groups (id) on delete cascade,
  user_id uuid not null references wl.users (id) on delete cascade,
  joined_at timestamptz not null default now(),
  read_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index if not exists group_members_user on wl.group_members (user_id);
/** 받은 그룹 초대 (수락하면 멤버) */
create table if not exists wl.group_invites (
  group_id uuid not null references wl.groups (id) on delete cascade,
  user_id uuid not null references wl.users (id) on delete cascade,
  from_id uuid not null references wl.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index if not exists group_invites_user on wl.group_invites (user_id);
/** 그룹 채팅 (30일 보관) */
create table if not exists wl.group_messages (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references wl.groups (id) on delete cascade,
  from_id uuid not null references wl.users (id) on delete cascade,
  body text not null default '',
  ref jsonb,
  at timestamptz not null default now()
);
create index if not exists group_messages_group on wl.group_messages (group_id, at desc);

-- ── 내부 도우미 (wl 스키마: 앱에서 직접 못 부름) ──────────────

create or replace function wl.err(code text) returns void
language plpgsql as $$
begin
  raise exception using message = code, errcode = 'P0001';
end $$;

create or replace function wl.sha(t text) returns text
language sql immutable as $$
  select encode(extensions.digest(t, 'sha256'), 'hex')
$$;

create or replace function wl.new_session(uid uuid) returns text
language plpgsql as $$
declare
  t text := encode(extensions.gen_random_bytes(32), 'hex');
begin
  insert into wl.sessions (token_hash, user_id) values (wl.sha(t), uid);
  -- 한 계정당 기기(로그인) 20개까지
  delete from wl.sessions s
  where s.user_id = uid
    and s.token_hash not in (select token_hash from wl.sessions where user_id = uid order by used_at desc limit 20);
  return t;
end $$;

/** 복구 코드: 헷갈리는 글자(0 O 1 I L) 뺀 12자, XXXX-XXXX-XXXX */
create or replace function wl.new_recovery() returns text
language plpgsql as $$
declare
  abc text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  b bytea := extensions.gen_random_bytes(12);
  out text := '';
begin
  for i in 0..11 loop
    out := out || substr(abc, (get_byte(b, i) % length(abc)) + 1, 1);
    if i in (3, 7) then out := out || '-'; end if;
  end loop;
  return out;
end $$;

create or replace function wl.norm_recovery(c text) returns text
language sql immutable as $$
  select upper(regexp_replace(coalesce(c, ''), '[^A-Za-z0-9]', '', 'g'))
$$;

create or replace function wl.hash(p text) returns text
language sql as $$
  select extensions.crypt(p, extensions.gen_salt('bf', 8))
$$;

create or replace function wl.ok(p text, h text) returns boolean
language sql as $$
  select h is not null and extensions.crypt(p, h) = h
$$;

/** 로그인 토큰 → 사용자 id (180일 안 쓰면 만료) */
create or replace function wl.auth(p_token text) returns uuid
language plpgsql as $$
declare
  uid uuid;
  used timestamptz;
begin
  select user_id, used_at into uid, used from wl.sessions where token_hash = wl.sha(coalesce(p_token, ''));
  if uid is null or used < now() - interval '180 days' then
    perform wl.err('auth');
  end if;
  if used < now() - interval '1 hour' then
    update wl.sessions set used_at = now() where token_hash = wl.sha(p_token);
  end if;
  return uid;
end $$;

create or replace function wl.user_json(uid uuid) returns jsonb
language sql stable as $$
  select jsonb_build_object('id', id, 'username', username, 'nickname', nickname,
                            'avatar_v', (extract(epoch from avatar_at) * 1000)::bigint, 'goal', goal)
  from wl.users where id = uid
$$;

create or replace function wl.is_friend(a uuid, b uuid) returns boolean
language sql stable as $$
  select exists (select 1 from wl.friends where user_id = a and friend_id = b)
$$;

create or replace function wl.check_password(p text) returns void
language plpgsql as $$
begin
  if p is null or length(p) < 6 or length(p) > 72 then perform wl.err('bad_password'); end if;
end $$;

create or replace function wl.check_nickname(n text) returns text
language plpgsql as $$
declare
  t text := btrim(coalesce(n, ''));
begin
  if length(t) < 1 or length(t) > 20 then perform wl.err('bad_nickname'); end if;
  return t;
end $$;

-- ── 계정 ────────────────────────────────────────────────────

create or replace function public.wl_signup(p_username text, p_password text, p_nickname text) returns jsonb
language plpgsql security definer set search_path = wl, public as $$
declare
  u text := lower(btrim(coalesce(p_username, '')));
  n text;
  rc text := wl.new_recovery();
  uid uuid;
begin
  if u !~ '^[a-z0-9_]{3,20}$' then perform wl.err('bad_username'); end if;
  perform wl.check_password(p_password);
  n := wl.check_nickname(p_nickname);
  if exists (select 1 from wl.users where username = u) then perform wl.err('username_taken'); end if;
  insert into wl.users (username, nickname, pw_hash, recovery_hash)
  values (u, n, wl.hash(p_password), wl.hash(wl.norm_recovery(rc)))
  returning id into uid;
  return jsonb_build_object('token', wl.new_session(uid), 'recovery', rc, 'user', wl.user_json(uid));
end $$;

/** 틀리면 오류 대신 {error}를 돌려줌 (실패 횟수를 남겨야 해서) */
create or replace function public.wl_login(p_username text, p_password text) returns jsonb
language plpgsql security definer set search_path = wl, public as $$
declare
  r wl.users;
begin
  select * into r from wl.users where username = lower(btrim(coalesce(p_username, '')));
  if r.id is null then return jsonb_build_object('error', 'bad_login'); end if;
  if r.locked_until > now() then return jsonb_build_object('error', 'locked'); end if;
  if not wl.ok(coalesce(p_password, ''), r.pw_hash) then
    update wl.users
    set fails = case when fails >= 4 then 0 else fails + 1 end,
        locked_until = case when fails >= 4 then now() + interval '10 minutes' else locked_until end
    where id = r.id;
    return jsonb_build_object('error', 'bad_login');
  end if;
  update wl.users set fails = 0, locked_until = null where id = r.id;
  return jsonb_build_object('token', wl.new_session(r.id), 'user', wl.user_json(r.id));
end $$;

/** 복구 코드로 새 비밀번호. 쓴 복구 코드는 버리고 새 코드를 줌. 다른 기기 로그인은 모두 끊음 */
create or replace function public.wl_recover(p_username text, p_code text, p_password text) returns jsonb
language plpgsql security definer set search_path = wl, public as $$
declare
  r wl.users;
  rc text;
begin
  select * into r from wl.users where username = lower(btrim(coalesce(p_username, '')));
  if r.id is null then return jsonb_build_object('error', 'bad_recovery'); end if;
  if r.locked_until > now() then return jsonb_build_object('error', 'locked'); end if;
  if not wl.ok(wl.norm_recovery(p_code), r.recovery_hash) then
    update wl.users
    set fails = case when fails >= 4 then 0 else fails + 1 end,
        locked_until = case when fails >= 4 then now() + interval '10 minutes' else locked_until end
    where id = r.id;
    return jsonb_build_object('error', 'bad_recovery');
  end if;
  if p_password is null or length(p_password) < 6 or length(p_password) > 72 then
    return jsonb_build_object('error', 'bad_password');
  end if;
  rc := wl.new_recovery();
  update wl.users
  set pw_hash = wl.hash(p_password), recovery_hash = wl.hash(wl.norm_recovery(rc)), fails = 0, locked_until = null
  where id = r.id;
  delete from wl.sessions where user_id = r.id;
  return jsonb_build_object('token', wl.new_session(r.id), 'recovery', rc, 'user', wl.user_json(r.id));
end $$;

create or replace function public.wl_me(p_token text) returns jsonb
language plpgsql security definer set search_path = wl, public as $$
begin
  return wl.user_json(wl.auth(p_token));
end $$;

create or replace function public.wl_logout(p_token text) returns jsonb
language plpgsql security definer set search_path = wl, public as $$
begin
  delete from wl.sessions where token_hash = wl.sha(coalesce(p_token, ''));
  return '{}'::jsonb;
end $$;

create or replace function public.wl_set_nickname(p_token text, p_nickname text) returns jsonb
language plpgsql security definer set search_path = wl, public as $$
declare
  uid uuid := wl.auth(p_token);
begin
  update wl.users set nickname = wl.check_nickname(p_nickname) where id = uid;
  return wl.user_json(uid);
end $$;

create or replace function public.wl_change_password(p_token text, p_old text, p_new text) returns jsonb
language plpgsql security definer set search_path = wl, public as $$
declare
  uid uuid := wl.auth(p_token);
begin
  if not wl.ok(coalesce(p_old, ''), (select pw_hash from wl.users where id = uid)) then
    return jsonb_build_object('error', 'bad_login');
  end if;
  perform wl.check_password(p_new);
  update wl.users set pw_hash = wl.hash(p_new) where id = uid;
  -- 이 기기만 남기고 다른 기기 로그인은 끊음
  delete from wl.sessions where user_id = uid and token_hash <> wl.sha(p_token);
  return '{}'::jsonb;
end $$;

/** 로그인한 상태에서 복구 코드 새로 받기 (예전 코드는 못 씀) */
create or replace function public.wl_new_recovery(p_token text, p_password text) returns jsonb
language plpgsql security definer set search_path = wl, public as $$
declare
  uid uuid := wl.auth(p_token);
  rc text := wl.new_recovery();
begin
  if not wl.ok(coalesce(p_password, ''), (select pw_hash from wl.users where id = uid)) then
    return jsonb_build_object('error', 'bad_login');
  end if;
  update wl.users set recovery_hash = wl.hash(wl.norm_recovery(rc)) where id = uid;
  return jsonb_build_object('recovery', rc);
end $$;

/** 계정과 서버에 올린 것 모두 지움 (폰의 운동 기록은 그대로) */
create or replace function public.wl_delete_account(p_token text, p_password text) returns jsonb
language plpgsql security definer set search_path = wl, public as $$
declare
  uid uuid := wl.auth(p_token);
begin
  if not wl.ok(coalesce(p_password, ''), (select pw_hash from wl.users where id = uid)) then
    return jsonb_build_object('error', 'bad_login');
  end if;
  delete from wl.users where id = uid;
  return '{}'::jsonb;
end $$;

-- ── 친구 ────────────────────────────────────────────────────

/** 아이디로 찾기 (정확히 같은 아이디만). relation: self / friend / outgoing / incoming / none */
create or replace function public.wl_find(p_token text, p_username text) returns jsonb
language plpgsql security definer set search_path = wl, public as $$
declare
  me uuid := wl.auth(p_token);
  them uuid;
begin
  select id into them from wl.users where username = lower(btrim(coalesce(p_username, '')));
  if them is null then return null; end if;
  return wl.user_json(them) || jsonb_build_object('relation',
    case
      when them = me then 'self'
      when wl.is_friend(me, them) then 'friend'
      when exists (select 1 from wl.requests where from_id = me and to_id = them) then 'outgoing'
      when exists (select 1 from wl.requests where from_id = them and to_id = me) then 'incoming'
      else 'none'
    end);
end $$;

create or replace function wl.befriend(a uuid, b uuid) returns void
language plpgsql as $$
begin
  if (select count(*) from wl.friends where user_id = a) >= 300 or (select count(*) from wl.friends where user_id = b) >= 300 then
    perform wl.err('too_many_friends');
  end if;
  insert into wl.friends (user_id, friend_id) values (a, b), (b, a) on conflict do nothing;
  delete from wl.requests where (from_id = a and to_id = b) or (from_id = b and to_id = a);
end $$;

/** 친구 요청. 상대가 이미 나에게 요청했으면 바로 친구 */
create or replace function public.wl_request(p_token text, p_user uuid) returns jsonb
language plpgsql security definer set search_path = wl, public as $$
declare
  me uuid := wl.auth(p_token);
begin
  if p_user = me or not exists (select 1 from wl.users where id = p_user) then perform wl.err('no_user'); end if;
  if wl.is_friend(me, p_user) then return jsonb_build_object('relation', 'friend'); end if;
  if exists (select 1 from wl.requests where from_id = p_user and to_id = me) then
    perform wl.befriend(me, p_user);
    return jsonb_build_object('relation', 'friend');
  end if;
  if (select count(*) from wl.requests where from_id = me) >= 50 then perform wl.err('too_many_requests'); end if;
  insert into wl.requests (from_id, to_id) values (me, p_user) on conflict do nothing;
  return jsonb_build_object('relation', 'outgoing');
end $$;

/** 받은 요청 수락/거절 */
create or replace function public.wl_answer(p_token text, p_user uuid, p_accept boolean) returns jsonb
language plpgsql security definer set search_path = wl, public as $$
declare
  me uuid := wl.auth(p_token);
begin
  if not exists (select 1 from wl.requests where from_id = p_user and to_id = me) then
    return jsonb_build_object('relation', case when wl.is_friend(me, p_user) then 'friend' else 'none' end);
  end if;
  if p_accept then
    perform wl.befriend(me, p_user);
    return jsonb_build_object('relation', 'friend');
  end if;
  delete from wl.requests where from_id = p_user and to_id = me;
  return jsonb_build_object('relation', 'none');
end $$;

/** 친구 끊기 · 보낸 요청 취소 */
create or replace function public.wl_unfriend(p_token text, p_user uuid) returns jsonb
language plpgsql security definer set search_path = wl, public as $$
declare
  me uuid := wl.auth(p_token);
begin
  delete from wl.friends where (user_id = me and friend_id = p_user) or (user_id = p_user and friend_id = me);
  delete from wl.requests where (from_id = me and to_id = p_user) or (from_id = p_user and to_id = me);
  return jsonb_build_object('relation', 'none');
end $$;

/** 친구 목록 + 받은/보낸 요청 */
create or replace function public.wl_friends(p_token text) returns jsonb
language plpgsql security definer set search_path = wl, public as $$
declare
  me uuid := wl.auth(p_token);
begin
  return jsonb_build_object(
    'me', wl.user_json(me),
    'friends', coalesce((
      select jsonb_agg(wl.user_json(f.friend_id) || jsonb_build_object(
               'since', f.created_at,
               'last_at', (select max(p.at) from wl.posts p where p.user_id = f.friend_id))
             order by u.nickname)
      from wl.friends f join wl.users u on u.id = f.friend_id
      where f.user_id = me), '[]'::jsonb),
    'incoming', coalesce((
      select jsonb_agg(wl.user_json(r.from_id) || jsonb_build_object('at', r.created_at) order by r.created_at desc)
      from wl.requests r where r.to_id = me), '[]'::jsonb),
    'outgoing', coalesce((
      select jsonb_agg(wl.user_json(r.to_id) || jsonb_build_object('at', r.created_at) order by r.created_at desc)
      from wl.requests r where r.from_id = me), '[]'::jsonb)
  );
end $$;

-- ── 공유한 운동 · 루틴 ───────────────────────────────────────

/**
 * 내 운동 요약 올리기/지우기.
 * p_put: [{id, at(ms), data}], p_del: 지울 운동 id 목록. 40일 지난 내 운동은 서버에서 정리.
 */
create or replace function public.wl_sync_posts(p_token text, p_put jsonb, p_del text[]) returns jsonb
language plpgsql security definer set search_path = wl, public as $$
declare
  me uuid := wl.auth(p_token);
  x jsonb;
begin
  if p_del is not null and array_length(p_del, 1) > 0 then
    delete from wl.posts where user_id = me and workout_id = any (p_del);
  end if;
  if jsonb_typeof(p_put) = 'array' then
    if jsonb_array_length(p_put) > 100 then perform wl.err('too_big'); end if;
    for x in select * from jsonb_array_elements(p_put) loop
      if length(x::text) > 30000 then perform wl.err('too_big'); end if;
      insert into wl.posts (user_id, workout_id, at, data, updated_at)
      values (me, x ->> 'id', to_timestamp((x ->> 'at')::double precision / 1000), x -> 'data', now())
      on conflict (user_id, workout_id) do update set at = excluded.at, data = excluded.data, updated_at = now();
    end loop;
  end if;
  delete from wl.posts where user_id = me and at < now() - interval '40 days';
  return jsonb_build_object('count', (select count(*) from wl.posts where user_id = me));
end $$;

/** 공유한 루틴 통째로 바꾸기. p_items: [{id, data}] (순서대로). 목록에 없는 루틴은 서버에서 지움 */
create or replace function public.wl_sync_routines(p_token text, p_items jsonb) returns jsonb
language plpgsql security definer set search_path = wl, public as $$
declare
  me uuid := wl.auth(p_token);
  x jsonb;
  i int := 0;
begin
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 100 then perform wl.err('too_big'); end if;
  delete from wl.routines
  where user_id = me and routine_id not in (select e ->> 'id' from jsonb_array_elements(p_items) e);
  for x in select * from jsonb_array_elements(p_items) loop
    if length(x::text) > 60000 then perform wl.err('too_big'); end if;
    insert into wl.routines (user_id, routine_id, pos, data, updated_at)
    values (me, x ->> 'id', i, x -> 'data', now())
    on conflict (user_id, routine_id) do update set pos = excluded.pos, data = excluded.data, updated_at = now();
    i := i + 1;
  end loop;
  return jsonb_build_object('count', i);
end $$;

drop function if exists wl.post_json(wl.posts);
/** 운동 하나 + 응원한 사람들 (viewer: 보는 사람) */
create or replace function wl.post_json(p wl.posts, viewer uuid) returns jsonb
language sql stable as $$
  select jsonb_build_object(
    'user', wl.user_json(p.user_id),
    'id', p.workout_id,
    'at', (extract(epoch from p.at) * 1000)::bigint,
    'data', p.data,
    'cheers', coalesce((
      select jsonb_agg(jsonb_build_object('id', u.id, 'nickname', u.nickname, 'emoji', c.emoji) order by c.at)
      from wl.cheers c join wl.users u on u.id = c.from_id
      where c.post_user = p.user_id and c.workout_id = p.workout_id
        and (c.from_id = viewer or c.from_id = p.user_id or wl.is_friend(viewer, c.from_id) or p.user_id = viewer)
    ), '[]'::jsonb),
    'comments', (select count(*) from wl.comments m where m.post_user = p.user_id and m.workout_id = p.workout_id))
$$;

create or replace function wl.comment_list(owner uuid, wid text) returns jsonb
language sql stable as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'user', wl.user_json(m.from_id), 'body', m.body,
                                               'at', (extract(epoch from m.at) * 1000)::bigint) order by m.at), '[]'::jsonb)
  from wl.comments m where m.post_user = owner and m.workout_id = wid
$$;

/** 친구들(과 나)의 최근 30일 운동. p_before(ms) 이전 것을 p_limit개 */
create or replace function public.wl_feed(p_token text, p_before bigint, p_limit int) returns jsonb
language plpgsql security definer set search_path = wl, public as $$
declare
  me uuid := wl.auth(p_token);
begin
  return coalesce((
    select jsonb_agg(wl.post_json(p, me) order by p.at desc)
    from (
      select * from wl.posts p
      where (p.user_id = me or p.user_id in (select friend_id from wl.friends where user_id = me))
        and p.at > now() - interval '30 days'
        and (p_before is null or p.at < to_timestamp(p_before::double precision / 1000))
      order by p.at desc
      limit least(greatest(coalesce(p_limit, 30), 1), 60)
    ) p), '[]'::jsonb);
end $$;

/** 친구 한 명: 최근 운동과 공유한 루틴 (친구이거나 나일 때만) */
create or replace function public.wl_profile(p_token text, p_user uuid) returns jsonb
language plpgsql security definer set search_path = wl, public as $$
declare
  me uuid := wl.auth(p_token);
begin
  if p_user <> me and not wl.is_friend(me, p_user) then perform wl.err('not_friend'); end if;
  return jsonb_build_object(
    'user', wl.user_json(p_user),
    'posts', coalesce((
      select jsonb_agg(wl.post_json(p, me) order by p.at desc)
      from (select * from wl.posts where user_id = p_user and at > now() - interval '30 days' order by at desc limit 30) p
    ), '[]'::jsonb),
    'routines', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.routine_id, 'data', r.data, 'updated_at', (extract(epoch from r.updated_at) * 1000)::bigint) order by r.pos)
      from wl.routines r where r.user_id = p_user
    ), '[]'::jsonb),
    'character', (select character from wl.users where id = p_user),
    'programs', coalesce((
      select jsonb_agg(jsonb_build_object('id', x.program_id, 'data', x.data, 'updated_at', (extract(epoch from x.updated_at) * 1000)::bigint) order by x.pos)
      from wl.programs x where x.user_id = p_user
    ), '[]'::jsonb)
  );
end $$;

/** 친구 탭 달력: 기간 안에 친구들이 운동한 때 (사람·시각만, 최근 30일) */
create or replace function public.wl_days(p_token text, p_from bigint, p_to bigint) returns jsonb
language plpgsql security definer set search_path = wl, public as $$
declare
  me uuid := wl.auth(p_token);
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object('u', p.user_id, 'at', (extract(epoch from p.at) * 1000)::bigint) order by p.at)
    from wl.posts p
    where p.user_id in (select friend_id from wl.friends where user_id = me)
      and p.at >= to_timestamp(p_from::double precision / 1000)
      and p.at < to_timestamp(p_to::double precision / 1000)
      and p.at > now() - interval '30 days'
  ), '[]'::jsonb);
end $$;

/** 달력에서 고른 날: 그 기간의 운동 (친구들과 나, 최근 30일) */
create or replace function public.wl_feed_range(p_token text, p_from bigint, p_to bigint) returns jsonb
language plpgsql security definer set search_path = wl, public as $$
declare
  me uuid := wl.auth(p_token);
begin
  return coalesce((
    select jsonb_agg(wl.post_json(p, me) order by p.at desc)
    from (
      select * from wl.posts p
      where (p.user_id = me or p.user_id in (select friend_id from wl.friends where user_id = me))
        and p.at >= to_timestamp(p_from::double precision / 1000)
        and p.at < to_timestamp(p_to::double precision / 1000)
        and p.at > now() - interval '30 days'
      order by p.at desc
      limit 100
    ) p), '[]'::jsonb);
end $$;

/** 공유한 프로그램 통째로 바꾸기. p_items: [{id, data}] (data에 그 프로그램의 루틴까지 들어 있음) */
create or replace function public.wl_sync_programs(p_token text, p_items jsonb) returns jsonb
language plpgsql security definer set search_path = wl, public as $$
declare
  me uuid := wl.auth(p_token);
  x jsonb;
  i int := 0;
begin
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 30 then perform wl.err('too_big'); end if;
  delete from wl.programs
  where user_id = me and program_id not in (select e ->> 'id' from jsonb_array_elements(p_items) e);
  for x in select * from jsonb_array_elements(p_items) loop
    if length(x::text) > 300000 then perform wl.err('too_big'); end if;
    insert into wl.programs (user_id, program_id, pos, data, updated_at)
    values (me, x ->> 'id', i, x -> 'data', now())
    on conflict (user_id, program_id) do update set pos = excluded.pos, data = excluded.data, updated_at = now();
    i := i + 1;
  end loop;
  return jsonb_build_object('count', i);
end $$;

/** 친구 운동에 이모지 반응 (p_on = false면 취소). 친구 운동에만 */
drop function if exists public.wl_cheer(text, uuid, text, boolean);
create or replace function public.wl_cheer(p_token text, p_user uuid, p_workout text, p_emoji text, p_on boolean) returns jsonb
language plpgsql security definer set search_path = wl, public as $$
declare
  me uuid := wl.auth(p_token);
begin
  if not wl.is_friend(me, p_user) then perform wl.err('not_friend'); end if;
  if not exists (select 1 from wl.posts where user_id = p_user and workout_id = p_workout) then perform wl.err('no_post'); end if;
  if p_emoji is null or length(p_emoji) < 1 or length(p_emoji) > 8 then perform wl.err('bad_emoji'); end if;
  if p_on then
    if (select count(*) from wl.cheers where post_user = p_user and workout_id = p_workout and from_id = me) >= 10 then
      perform wl.err('too_big');
    end if;
    insert into wl.cheers (post_user, workout_id, from_id, emoji) values (p_user, p_workout, me, p_emoji) on conflict do nothing;
  else
    delete from wl.cheers where post_user = p_user and workout_id = p_workout and from_id = me and emoji = p_emoji;
  end if;
  return coalesce((select wl.post_json(p, me) from wl.posts p where p.user_id = p_user and p.workout_id = p_workout), 'null'::jsonb);
end $$;

/** 내 운동에 받은 응원 (최근 30일, 최신순) */
/** 내 운동에 받은 반응·댓글 (최근 30일, 최신순). kind: cheer / comment */
create or replace function public.wl_my_cheers(p_token text) returns jsonb
language plpgsql security definer set search_path = wl, public as $$
declare
  me uuid := wl.auth(p_token);
begin
  return coalesce((
    select jsonb_agg(x.j order by x.at desc)
    from (
      select c.at, jsonb_build_object('kind', 'cheer', 'user', wl.user_json(c.from_id), 'workout_id', c.workout_id,
                                      'name', p.data ->> 'name', 'emoji', c.emoji, 'at', (extract(epoch from c.at) * 1000)::bigint) j
      from wl.cheers c join wl.posts p on p.user_id = c.post_user and p.workout_id = c.workout_id
      where c.post_user = me and c.from_id <> me and c.at > now() - interval '30 days'
      union all
      select m.at, jsonb_build_object('kind', 'comment', 'user', wl.user_json(m.from_id), 'workout_id', m.workout_id,
                                      'name', p.data ->> 'name', 'text', left(m.body, 60), 'at', (extract(epoch from m.at) * 1000)::bigint)
      from wl.comments m join wl.posts p on p.user_id = m.post_user and p.workout_id = m.workout_id
      where m.post_user = me and m.from_id <> me and m.at > now() - interval '30 days'
      order by 1 desc
      limit 50
    ) x
  ), '[]'::jsonb);
end $$;

/** 운동 하나 자세히 + 댓글 (친구이거나 나일 때만). 없으면 null */
create or replace function public.wl_post(p_token text, p_user uuid, p_workout text) returns jsonb
language plpgsql security definer set search_path = wl, public as $$
declare
  me uuid := wl.auth(p_token);
begin
  if p_user <> me and not wl.is_friend(me, p_user) then perform wl.err('not_friend'); end if;
  return (
    select wl.post_json(p, me) || jsonb_build_object('comment_list', wl.comment_list(p.user_id, p.workout_id))
    from wl.posts p where p.user_id = p_user and p.workout_id = p_workout
  );
end $$;

/** 댓글 달기 (300자까지). 댓글 목록을 돌려줌 */
create or replace function public.wl_comment(p_token text, p_user uuid, p_workout text, p_body text) returns jsonb
language plpgsql security definer set search_path = wl, public as $$
declare
  me uuid := wl.auth(p_token);
  b text := btrim(coalesce(p_body, ''));
begin
  if p_user <> me and not wl.is_friend(me, p_user) then perform wl.err('not_friend'); end if;
  if not exists (select 1 from wl.posts where user_id = p_user and workout_id = p_workout) then perform wl.err('no_post'); end if;
  if length(b) < 1 or length(b) > 300 then perform wl.err('bad_comment'); end if;
  if (select count(*) from wl.comments where post_user = p_user and workout_id = p_workout and from_id = me) >= 50 then
    perform wl.err('too_big');
  end if;
  insert into wl.comments (post_user, workout_id, from_id, body) values (p_user, p_workout, me, b);
  return wl.comment_list(p_user, p_workout);
end $$;

/** 댓글 지우기: 내가 쓴 댓글이거나 내 운동에 달린 댓글 */
create or replace function public.wl_delete_comment(p_token text, p_id uuid) returns jsonb
language plpgsql security definer set search_path = wl, public as $$
declare
  me uuid := wl.auth(p_token);
  c wl.comments;
begin
  delete from wl.comments where id = p_id and (from_id = me or post_user = me) returning * into c;
  if c.id is null then return '[]'::jsonb; end if;
  return wl.comment_list(c.post_user, c.workout_id);
end $$;

/** 프로필 사진 바꾸기 (null이면 지움). 앱에서 128px JPEG로 줄여서 보냄 */
create or replace function public.wl_set_avatar(p_token text, p_data text) returns jsonb
language plpgsql security definer set search_path = wl, public as $$
declare
  me uuid := wl.auth(p_token);
begin
  if p_data is not null and (p_data !~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$' or length(p_data) > 80000) then
    perform wl.err('bad_image');
  end if;
  update wl.users set avatar = p_data, avatar_at = case when p_data is null then null else now() end where id = me;
  return wl.user_json(me);
end $$;

/** 프로필 사진 여러 명 한 번에: {id: data URL}. 사진이 없는 사람은 빠짐 */
create or replace function public.wl_avatars(p_token text, p_ids uuid[]) returns jsonb
language plpgsql security definer set search_path = wl, public as $$
declare
  me uuid := wl.auth(p_token);
begin
  if array_length(p_ids, 1) > 100 then perform wl.err('too_big'); end if;
  return coalesce((select jsonb_object_agg(id, avatar) from wl.users where id = any (p_ids) and avatar is not null), '{}'::jsonb);
end $$;

-- ── 메시지 ──────────────────────────────────────────────────

/** 푸시 보내는 Edge Function을 깨움 (pg_net이 있을 때만. 없으면 그냥 넘어감) */
create or replace function wl.kick_push() returns void
language plpgsql as $$
begin
  if to_regproc('net.http_post') is null then return; end if;
  execute 'select net.http_post(url := $1, body := $2)'
  using 'https://luibzetnzszeohxhtfsv.supabase.co/functions/v1/push', '{}'::jsonb;
exception when others then
  null; -- 알림이 안 가도 메시지는 저장
end $$;

create or replace function wl.msg_json(m wl.messages) returns jsonb
language sql stable as $$
  -- ms는 내림 (반올림하면 '이전 메시지' 불러올 때 경계 메시지가 한 번 더 옴)
  select jsonb_build_object('id', m.id, 'from', m.from_id, 'body', m.body, 'ref', m.ref,
                            'at', floor(extract(epoch from m.at) * 1000)::bigint)
$$;

/** 대화 목록: 친구와의 마지막 메시지, 안 읽은 수 (최근 30일) */
create or replace function public.wl_chats(p_token text) returns jsonb
language plpgsql security definer set search_path = wl, public as $$
declare
  me uuid := wl.auth(p_token);
begin
  delete from wl.messages where at < now() - interval '30 days';
  return coalesce((
    select jsonb_agg(x.j order by x.at desc)
    from (
      select last.at, jsonb_build_object(
          'user', wl.user_json(f.friend_id),
          'last', wl.msg_json(last),
          'unread', (select count(*) from wl.messages m
                     where m.a = least(me, f.friend_id) and m.b = greatest(me, f.friend_id) and m.from_id = f.friend_id
                       and m.at > coalesce((select read_at from wl.chat_reads where user_id = me and peer_id = f.friend_id), '-infinity'))) j
      from wl.friends f
      cross join lateral (
        select * from wl.messages m where m.a = least(me, f.friend_id) and m.b = greatest(me, f.friend_id) order by m.at desc limit 1
      ) last
      where f.user_id = me
    ) x
  ), '[]'::jsonb);
end $$;

/** 안 읽은 메시지 수 (탭 배지) */
create or replace function public.wl_unread(p_token text) returns jsonb
language plpgsql security definer set search_path = wl, public as $$
declare
  me uuid := wl.auth(p_token);
begin
  return to_jsonb((
    select count(*) from wl.messages m
    join wl.friends f on f.user_id = me and f.friend_id = m.from_id
    where (m.a = me or m.b = me) and m.from_id <> me
      and m.at > coalesce((select read_at from wl.chat_reads r where r.user_id = me and r.peer_id = m.from_id), '-infinity')
      and m.at > now() - interval '30 days'
  ) + (
    select count(*) from wl.group_messages gm
    join wl.group_members mb on mb.group_id = gm.group_id and mb.user_id = me
    where gm.from_id <> me and gm.at > mb.read_at and gm.at > now() - interval '30 days'
  ) + (select count(*) from wl.group_invites where user_id = me));
end $$;

/**
 * 대화 불러오기. p_after(ms) 이후 새 메시지만, 또는 p_before(ms) 이전 50개.
 * 불러오면 읽음으로 표시. peer_read: 상대가 마지막으로 읽은 때 (읽음 표시)
 */
create or replace function public.wl_messages(p_token text, p_peer uuid, p_after bigint, p_before bigint) returns jsonb
language plpgsql security definer set search_path = wl, public as $$
declare
  me uuid := wl.auth(p_token);
  lo uuid := least(me, p_peer);
  hi uuid := greatest(me, p_peer);
begin
  if not wl.is_friend(me, p_peer) then perform wl.err('not_friend'); end if;
  insert into wl.chat_reads (user_id, peer_id, read_at) values (me, p_peer, now())
  on conflict (user_id, peer_id) do update set read_at = now();
  return jsonb_build_object(
    'messages', coalesce((
      select jsonb_agg(wl.msg_json(m) order by m.at)
      from (
        select * from wl.messages m
        where m.a = lo and m.b = hi and m.at > now() - interval '30 days'
          and (p_after is null or m.at > to_timestamp(p_after::double precision / 1000))
          and (p_before is null or m.at < to_timestamp(p_before::double precision / 1000))
        order by m.at desc
        limit 50
      ) m), '[]'::jsonb),
    'peer_read', (select (extract(epoch from read_at) * 1000)::bigint from wl.chat_reads where user_id = p_peer and peer_id = me)
  );
end $$;

/** 메시지 보내기 (글 1000자까지, 또는 운동·루틴 카드). 친구끼리만. 상대에게 푸시 */
create or replace function public.wl_send(p_token text, p_peer uuid, p_body text, p_ref jsonb) returns jsonb
language plpgsql security definer set search_path = wl, public as $$
declare
  me uuid := wl.auth(p_token);
  b text := btrim(coalesce(p_body, ''));
  m wl.messages;
  nick text;
  preview text;
begin
  if not wl.is_friend(me, p_peer) then perform wl.err('not_friend'); end if;
  if length(b) > 1000 or (length(b) = 0 and p_ref is null) then perform wl.err('bad_message'); end if;
  if p_ref is not null and (jsonb_typeof(p_ref) <> 'object' or length(p_ref::text) > 2000) then perform wl.err('bad_message'); end if;
  if (select count(*) from wl.messages where from_id = me and at > now() - interval '1 minute') >= 30 then
    perform wl.err('too_fast');
  end if;
  insert into wl.messages (a, b, from_id, body, ref) values (least(me, p_peer), greatest(me, p_peer), me, b, p_ref)
  returning * into m;
  insert into wl.chat_reads (user_id, peer_id, read_at) values (me, p_peer, now())
  on conflict (user_id, peer_id) do update set read_at = now();
  -- 상대가 알림을 켠 기기가 있으면 푸시
  if exists (select 1 from wl.push_tokens where user_id = p_peer) then
    select nickname into nick from wl.users where id = me;
    preview := case when length(b) > 0 then left(b, 120)
                    when p_ref ->> 'type' = 'post' then '🏋️ 운동 기록: ' || coalesce(p_ref ->> 'name', '')
                    when p_ref ->> 'type' = 'routine' then '📋 루틴: ' || coalesce(p_ref ->> 'name', '')
                    else '새 메시지' end;
    insert into wl.push_queue (user_id, title, body, data)
    values (p_peer, nick, preview, jsonb_build_object('type', 'chat', 'peer', me::text));
    perform wl.kick_push();
  end if;
  delete from wl.messages where at < now() - interval '30 days';
  return wl.msg_json(m);
end $$;

/** 내가 보낸 메시지 지우기 */
create or replace function public.wl_delete_message(p_token text, p_id uuid) returns jsonb
language plpgsql security definer set search_path = wl, public as $$
declare
  me uuid := wl.auth(p_token);
begin
  delete from wl.messages where id = p_id and from_id = me;
  return '{}'::jsonb;
end $$;

/** 이 기기 푸시 알림 켜기/끄기 */
create or replace function public.wl_set_push(p_token text, p_push text, p_on boolean, p_platform text) returns jsonb
language plpgsql security definer set search_path = wl, public as $$
declare
  me uuid := wl.auth(p_token);
begin
  if p_push is null or length(p_push) < 10 or length(p_push) > 4096 then perform wl.err('bad_push'); end if;
  if p_on then
    insert into wl.push_tokens (token, user_id, platform, updated_at) values (p_push, me, coalesce(p_platform, 'android'), now())
    on conflict (token) do update set user_id = me, platform = excluded.platform, updated_at = now();
    -- 한 계정당 기기 10개까지
    delete from wl.push_tokens where user_id = me
      and token not in (select token from wl.push_tokens where user_id = me order by updated_at desc limit 10);
  else
    delete from wl.push_tokens where token = p_push;
  end if;
  return jsonb_build_object('on', p_on);
end $$;

/** 목표 설정 (p_goal null이면 지움). 기타는 p_text(20자), 메모 p_note(40자)는 선택 */
create or replace function public.wl_set_goal(p_token text, p_goal text, p_text text, p_note text) returns jsonb
language plpgsql security definer set search_path = wl, public as $$
declare
  me uuid := wl.auth(p_token);
  t text := btrim(coalesce(p_text, ''));
  n text := btrim(coalesce(p_note, ''));
begin
  if p_goal is null then
    update wl.users set goal = null where id = me;
    return wl.user_json(me);
  end if;
  if p_goal not in ('bulk', 'leanbulk', 'cut', 'maintain', 'strength', 'other') then perform wl.err('bad_goal'); end if;
  if p_goal = 'other' and (length(t) < 1 or length(t) > 20) then perform wl.err('bad_goal'); end if;
  if length(n) > 40 then perform wl.err('bad_goal'); end if;
  update wl.users set goal = jsonb_strip_nulls(jsonb_build_object(
    'k', p_goal,
    't', case when p_goal = 'other' then t end,
    'n', nullif(n, ''))) where id = me;
  return wl.user_json(me);
end $$;

/** 내 캐릭터 올리기 (꾸미기·근육 단계·펌핑, 작은 JSON) */
create or replace function public.wl_set_character(p_token text, p_data jsonb) returns jsonb
language plpgsql security definer set search_path = wl, public as $$
declare
  me uuid := wl.auth(p_token);
begin
  if p_data is not null and (jsonb_typeof(p_data) <> 'object' or length(p_data::text) > 3000) then perform wl.err('too_big'); end if;
  update wl.users set character = p_data where id = me;
  return '{}'::jsonb;
end $$;

-- ── 그룹 ────────────────────────────────────────────────────

create or replace function wl.is_member(g uuid, u uuid) returns boolean
language sql stable as $$
  select exists (select 1 from wl.group_members where group_id = g and user_id = u)
$$;

/** 내 친구들을 초대 (멤버 + 대기 초대가 6명을 넘지 않게) */
create or replace function wl.invite_many(g uuid, me uuid, users uuid[]) returns void
language plpgsql as $$
declare
  u uuid;
begin
  foreach u in array coalesce(users, '{}') loop
    if u = me or wl.is_member(g, u) then continue; end if;
    if not wl.is_friend(me, u) then perform wl.err('not_friend'); end if;
    if (select count(*) from wl.group_members where group_id = g) + (select count(*) from wl.group_invites where group_id = g and user_id <> u) >= 6 then
      perform wl.err('group_full');
    end if;
    insert into wl.group_invites (group_id, user_id, from_id) values (g, u, me) on conflict do nothing;
    if exists (select 1 from wl.push_tokens where user_id = u) then
      insert into wl.push_queue (user_id, title, body, data)
      select u, (select nickname from wl.users where id = me), '그룹 「' || name || '」에 초대했어요', jsonb_build_object('type', 'group', 'group', g::text)
      from wl.groups where id = g;
    end if;
  end loop;
  perform wl.kick_push();
end $$;

/** 그룹 만들기 (이름 20자) + 친구 초대 */
create or replace function public.wl_group_create(p_token text, p_name text, p_invite uuid[]) returns jsonb
language plpgsql security definer set search_path = wl, public as $$
declare
  me uuid := wl.auth(p_token);
  n text := btrim(coalesce(p_name, ''));
  g uuid;
begin
  if length(n) < 1 or length(n) > 20 then perform wl.err('bad_group_name'); end if;
  if (select count(*) from wl.group_members where user_id = me) >= 20 then perform wl.err('too_many_groups'); end if;
  insert into wl.groups (name, owner) values (n, me) returning id into g;
  insert into wl.group_members (group_id, user_id) values (g, me);
  perform wl.invite_many(g, me, p_invite);
  return jsonb_build_object('id', g);
end $$;

/** 멤버가 친구를 더 초대 */
create or replace function public.wl_group_invite(p_token text, p_group uuid, p_users uuid[]) returns jsonb
language plpgsql security definer set search_path = wl, public as $$
declare
  me uuid := wl.auth(p_token);
begin
  if not wl.is_member(p_group, me) then perform wl.err('not_member'); end if;
  perform wl.invite_many(p_group, me, p_users);
  return '{}'::jsonb;
end $$;

/** 받은 초대 수락/거절 */
create or replace function public.wl_group_answer(p_token text, p_group uuid, p_accept boolean) returns jsonb
language plpgsql security definer set search_path = wl, public as $$
declare
  me uuid := wl.auth(p_token);
begin
  if not exists (select 1 from wl.group_invites where group_id = p_group and user_id = me) then perform wl.err('no_invite'); end if;
  delete from wl.group_invites where group_id = p_group and user_id = me;
  if p_accept then
    if (select count(*) from wl.group_members where group_id = p_group) >= 6 then perform wl.err('group_full'); end if;
    insert into wl.group_members (group_id, user_id) values (p_group, me) on conflict do nothing;
  end if;
  return jsonb_build_object('joined', p_accept);
end $$;

/** 그룹 나가기 (마지막 사람이 나가면 그룹 삭제, 방장이 나가면 다음 사람이 방장) */
create or replace function public.wl_group_leave(p_token text, p_group uuid) returns jsonb
language plpgsql security definer set search_path = wl, public as $$
declare
  me uuid := wl.auth(p_token);
begin
  delete from wl.group_members where group_id = p_group and user_id = me;
  delete from wl.group_invites where group_id = p_group and user_id = me;
  if not exists (select 1 from wl.group_members where group_id = p_group) then
    delete from wl.groups where id = p_group;
  elsif (select owner from wl.groups where id = p_group) is distinct from null and (select owner from wl.groups where id = p_group) = me then
    update wl.groups set owner = (select user_id from wl.group_members where group_id = p_group order by joined_at limit 1) where id = p_group;
  end if;
  return '{}'::jsonb;
end $$;

/** 내 그룹 목록 + 받은 초대 */
create or replace function public.wl_groups(p_token text) returns jsonb
language plpgsql security definer set search_path = wl, public as $$
declare
  me uuid := wl.auth(p_token);
begin
  delete from wl.group_messages where at < now() - interval '30 days';
  return jsonb_build_object(
    'groups', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', g.id, 'name', g.name,
        'members', (select jsonb_agg(wl.user_json(m2.user_id) order by m2.joined_at) from wl.group_members m2 where m2.group_id = g.id),
        'unread', (select count(*) from wl.group_messages gm where gm.group_id = g.id and gm.from_id <> me and gm.at > mb.read_at),
        'last', (select jsonb_build_object('from', gm.from_id, 'body', gm.body, 'ref', gm.ref, 'at', floor(extract(epoch from gm.at) * 1000)::bigint)
                 from wl.group_messages gm where gm.group_id = g.id order by gm.at desc limit 1)
      ) order by g.created_at desc)
      from wl.group_members mb join wl.groups g on g.id = mb.group_id where mb.user_id = me), '[]'::jsonb),
    'invites', coalesce((
      select jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'from', wl.user_json(i.from_id),
        'count', (select count(*) from wl.group_members where group_id = g.id)) order by i.created_at desc)
      from wl.group_invites i join wl.groups g on g.id = i.group_id where i.user_id = me), '[]'::jsonb)
  );
end $$;

/** 그룹 하나: 멤버(캐릭터 포함)와 대기 중인 초대 */
create or replace function public.wl_group(p_token text, p_group uuid) returns jsonb
language plpgsql security definer set search_path = wl, public as $$
declare
  me uuid := wl.auth(p_token);
begin
  if not wl.is_member(p_group, me) then perform wl.err('not_member'); end if;
  return (select jsonb_build_object(
    'id', g.id, 'name', g.name, 'owner', g.owner,
    'members', (select jsonb_agg(wl.user_json(m.user_id) || jsonb_build_object('character', u.character) order by m.joined_at)
                from wl.group_members m join wl.users u on u.id = m.user_id where m.group_id = g.id),
    'invited', coalesce((select jsonb_agg(wl.user_json(i.user_id)) from wl.group_invites i where i.group_id = g.id), '[]'::jsonb))
    from wl.groups g where g.id = p_group);
end $$;

/** 그룹 채팅 불러오기 (p_after 이후 새것, 또는 p_before 이전 50개). 불러오면 읽음 */
create or replace function public.wl_group_messages(p_token text, p_group uuid, p_after bigint, p_before bigint) returns jsonb
language plpgsql security definer set search_path = wl, public as $$
declare
  me uuid := wl.auth(p_token);
begin
  if not wl.is_member(p_group, me) then perform wl.err('not_member'); end if;
  update wl.group_members set read_at = now() where group_id = p_group and user_id = me;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', m.id, 'from', m.from_id, 'body', m.body, 'ref', m.ref,
                                        'at', floor(extract(epoch from m.at) * 1000)::bigint) order by m.at)
    from (
      select * from wl.group_messages m
      where m.group_id = p_group and m.at > now() - interval '30 days'
        and (p_after is null or m.at > to_timestamp(p_after::double precision / 1000))
        and (p_before is null or m.at < to_timestamp(p_before::double precision / 1000))
      order by m.at desc limit 50
    ) m), '[]'::jsonb);
end $$;

/** 그룹 채팅 보내기 (1000자, 또는 운동·루틴 카드). 다른 멤버에게 푸시 */
create or replace function public.wl_group_send(p_token text, p_group uuid, p_body text, p_ref jsonb) returns jsonb
language plpgsql security definer set search_path = wl, public as $$
declare
  me uuid := wl.auth(p_token);
  b text := btrim(coalesce(p_body, ''));
  m wl.group_messages;
  title text;
  preview text;
begin
  if not wl.is_member(p_group, me) then perform wl.err('not_member'); end if;
  if length(b) > 1000 or (length(b) = 0 and p_ref is null) then perform wl.err('bad_message'); end if;
  if p_ref is not null and (jsonb_typeof(p_ref) <> 'object' or length(p_ref::text) > 2000) then perform wl.err('bad_message'); end if;
  if (select count(*) from wl.group_messages where from_id = me and at > now() - interval '1 minute') >= 30 then perform wl.err('too_fast'); end if;
  insert into wl.group_messages (group_id, from_id, body, ref) values (p_group, me, b, p_ref) returning * into m;
  update wl.group_members set read_at = now() where group_id = p_group and user_id = me;
  select g.name || ' · ' || u.nickname into title from wl.groups g, wl.users u where g.id = p_group and u.id = me;
  preview := case when length(b) > 0 then left(b, 120)
                  when p_ref ->> 'type' = 'post' then '🏋️ 운동 기록: ' || coalesce(p_ref ->> 'name', '')
                  when p_ref ->> 'type' = 'routine' then '📋 루틴: ' || coalesce(p_ref ->> 'name', '')
                  else '새 메시지' end;
  insert into wl.push_queue (user_id, title, body, data)
  select mb.user_id, title, preview, jsonb_build_object('type', 'group', 'group', p_group::text)
  from wl.group_members mb
  where mb.group_id = p_group and mb.user_id <> me and exists (select 1 from wl.push_tokens t where t.user_id = mb.user_id);
  if found then perform wl.kick_push(); end if;
  delete from wl.group_messages where at < now() - interval '30 days';
  return jsonb_build_object('id', m.id, 'from', m.from_id, 'body', m.body, 'ref', m.ref, 'at', floor(extract(epoch from m.at) * 1000)::bigint);
end $$;

/** 내가 보낸 그룹 메시지 지우기 */
create or replace function public.wl_group_delete_message(p_token text, p_id uuid) returns jsonb
language plpgsql security definer set search_path = wl, public as $$
declare
  me uuid := wl.auth(p_token);
begin
  delete from wl.group_messages where id = p_id and from_id = me;
  return '{}'::jsonb;
end $$;

-- ── 같이 운동하자 ───────────────────────────────────────────

/** 한국 날짜 (하루 한 번 제한용) */
create or replace function wl.kday(t timestamptz) returns date
language sql immutable as $$ select (t at time zone 'Asia/Seoul')::date $$;

/** 친구에게 '같이 운동하자' 보내기. 같은 친구에게는 하루 한 번 */
create or replace function public.wl_nudge(p_token text, p_user uuid) returns jsonb
language plpgsql security definer set search_path = wl, public as $$
declare
  me uuid := wl.auth(p_token);
  nick text;
begin
  if not wl.is_friend(me, p_user) then perform wl.err('not_friend'); end if;
  if exists (select 1 from wl.nudges where from_id = me and to_id = p_user and kind = 'invite' and wl.kday(at) = wl.kday(now())) then
    perform wl.err('already_nudged');
  end if;
  insert into wl.nudges (from_id, to_id) values (me, p_user);
  if exists (select 1 from wl.push_tokens where user_id = p_user) then
    select nickname into nick from wl.users where id = me;
    insert into wl.push_queue (user_id, title, body, data)
    values (p_user, '같이 운동해요 🏋️', nick || '님이 같이 운동하자고 합니다', jsonb_build_object('type', 'nudge', 'from', me::text));
    perform wl.kick_push();
  end if;
  delete from wl.nudges where at < now() - interval '7 days';
  return jsonb_build_object('ok', true);
end $$;

/** 받은 제안에 '나도 좋아요' (보낸 사람에게 알림) */
create or replace function public.wl_nudge_reply(p_token text, p_id uuid) returns jsonb
language plpgsql security definer set search_path = wl, public as $$
declare
  me uuid := wl.auth(p_token);
  n wl.nudges;
  nick text;
begin
  select * into n from wl.nudges where id = p_id and to_id = me and kind = 'invite';
  if not found then perform wl.err('no_nudge'); end if;
  update wl.nudges set replied = true, dismissed = true where id = p_id;
  if n.replied or not wl.is_friend(me, n.from_id) then return jsonb_build_object('ok', true); end if;
  insert into wl.nudges (from_id, to_id, kind) values (me, n.from_id, 'reply');
  if exists (select 1 from wl.push_tokens where user_id = n.from_id) then
    select nickname into nick from wl.users where id = me;
    insert into wl.push_queue (user_id, title, body, data)
    values (n.from_id, '같이 운동해요 💪', nick || '님도 좋대요!', jsonb_build_object('type', 'nudge', 'from', me::text));
    perform wl.kick_push();
  end if;
  return jsonb_build_object('ok', true);
end $$;

/** 받은 알림 닫기 (p_id 없으면 전부) */
create or replace function public.wl_nudge_dismiss(p_token text, p_id uuid) returns jsonb
language plpgsql security definer set search_path = wl, public as $$
declare
  me uuid := wl.auth(p_token);
begin
  update wl.nudges set dismissed = true where to_id = me and (p_id is null or id = p_id);
  return jsonb_build_object('ok', true);
end $$;

/**
 * inbox: 아직 안 닫은 받은 제안·답장 (최근 3일, 친구만)
 * sent_today: 오늘 내가 제안을 보낸 친구 id
 */
create or replace function public.wl_nudges(p_token text) returns jsonb
language plpgsql security definer set search_path = wl, public as $$
declare
  me uuid := wl.auth(p_token);
begin
  return jsonb_build_object(
    'inbox', coalesce((
      select jsonb_agg(jsonb_build_object('id', n.id, 'kind', n.kind, 'at', floor(extract(epoch from n.at) * 1000), 'user', wl.user_json(n.from_id)) order by n.at desc)
      from wl.nudges n
      where n.to_id = me and not n.dismissed and n.at > now() - interval '3 days' and wl.is_friend(me, n.from_id)), '[]'::jsonb),
    'sent_today', coalesce((
      select jsonb_agg(distinct n.to_id) from wl.nudges n
      where n.from_id = me and n.kind = 'invite' and wl.kday(n.at) = wl.kday(now())), '[]'::jsonb)
  );
end $$;

-- 내부 도우미는 앱에서 못 부르게
revoke all on all functions in schema wl from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on all functions in schema wl from anon, authenticated';
  end if;
end $$;
