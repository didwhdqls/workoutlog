/**
 * 친구 기능 서버(Supabase) 호출. 서버 쪽은 supabase/schema.sql.
 * 앱은 public.wl_* 함수만 부르고, 로그인은 함수에 토큰을 넘겨서 확인합니다.
 */

/** Supabase 프로젝트 주소와 공개 키 (anon / publishable). 공개해도 되는 값 */
const DEFAULT_URL = 'https://luibzetnzszeohxhtfsv.supabase.co';
const DEFAULT_KEY = 'sb_publishable_yb36cpc4KMNnxQiUrW0p3w_95gV166i';

const URL_ = ((import.meta.env.VITE_SOCIAL_URL as string | undefined) || DEFAULT_URL).replace(/\/+$/, '');
const KEY = (import.meta.env.VITE_SOCIAL_KEY as string | undefined) || DEFAULT_KEY;

/** 서버가 연결돼 있는지 (없으면 친구 탭에 '준비 중') */
export const socialReady = !!URL_ && !!KEY;

export class SocialError extends Error {
  constructor(public code: string) {
    super(code);
  }
}

export async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  if (!socialReady) throw new SocialError('not_ready');
  const headers: Record<string, string> = { apikey: KEY, 'Content-Type': 'application/json' };
  // 예전 anon 키(JWT)는 Authorization에도 넣어야 함. 새 publishable 키는 apikey만
  if (KEY.startsWith('eyJ')) headers.Authorization = `Bearer ${KEY}`;
  let res: Response;
  try {
    res = await fetch(`${URL_}/rest/v1/rpc/${fn}`, { method: 'POST', headers, body: JSON.stringify(args) });
  } catch {
    throw new SocialError('network');
  }
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    /* 빈 응답 */
  }
  if (!res.ok) {
    const msg = (body as { message?: string } | null)?.message;
    throw new SocialError(msg && /^[a-z_]+$/.test(msg) ? msg : 'server');
  }
  const err = (body as { error?: string } | null)?.error;
  if (typeof err === 'string') throw new SocialError(err);
  return body as T;
}

const ERROR_TEXT: Record<string, string> = {
  network: '인터넷에 연결되지 않았어요.',
  server: '서버에 문제가 있어요. 잠시 뒤에 다시 시도해 주세요.',
  not_ready: '친구 기능 서버가 아직 준비되지 않았어요.',
  auth: '로그인이 만료됐어요. 다시 로그인해 주세요.',
  bad_username: '아이디는 영문 소문자·숫자·밑줄(_)로 3~20자예요.',
  bad_password: '비밀번호는 6자 이상이에요.',
  bad_nickname: '닉네임은 1~20자예요.',
  username_taken: '이미 있는 아이디예요.',
  bad_login: '아이디나 비밀번호가 맞지 않아요.',
  locked: '여러 번 틀려서 10분 동안 잠겼어요. 잠시 뒤에 다시 시도해 주세요.',
  bad_recovery: '아이디나 복구 코드가 맞지 않아요.',
  no_user: '사용자를 찾지 못했어요.',
  not_friend: '친구만 볼 수 있어요.',
  too_many_friends: '친구는 300명까지예요.',
  too_many_requests: '보낸 친구 요청이 너무 많아요. 수락을 기다리는 요청을 정리해 주세요.',
  too_big: '올릴 내용이 너무 커요.',
  group_full: '그룹은 초대 중인 사람까지 6명이 최대예요.',
  bad_group_name: '그룹 이름은 1~20자예요.',
  not_member: '이 그룹 멤버가 아니에요.',
  no_invite: '초대가 취소됐거나 이미 처리됐어요.',
  too_many_groups: '그룹은 20개까지 들어갈 수 있어요.',
  bad_message: '메시지는 1000자까지예요.',
  too_fast: '메시지를 너무 빨리 보내고 있어요. 잠시 뒤에 보내 주세요.',
  bad_comment: '댓글은 1~300자예요.',
  bad_goal: '목표는 20자, 메모는 40자까지예요.',
  bad_image: '이 사진은 쓸 수 없어요. 다른 사진을 골라 주세요.',
  no_post: '친구가 이 운동을 지웠거나 공유를 껐어요.',
  already_nudged: '오늘은 이미 보냈어요. 내일 다시 보낼 수 있어요.',
  no_nudge: '이미 처리된 알림이에요.',
};

/** 오류(또는 오류 코드) → 안내 문구 */
export const errorText = (e: unknown) =>
  ERROR_TEXT[e instanceof SocialError ? e.code : typeof e === 'string' ? e : 'network'] ?? '문제가 생겼어요. 다시 시도해 주세요.';

// ─── 서버 응답 모양 ──────────────────────────────────────────
export interface SUser {
  id: string;
  username: string;
  nickname: string;
  /** 프로필 사진 버전 (바꾼 시각). 없으면 사진 없음 */
  avatar_v?: number | null;
  /** 목표 (친구에게 보이는 표시) */
  goal?: Goal | null;
}

export type GoalKey = 'bulk' | 'leanbulk' | 'cut' | 'maintain' | 'strength' | 'other';
/** k: 목표, t: 기타일 때 직접 입력, n: 한 줄 메모 */
export interface Goal {
  k: GoalKey;
  t?: string;
  n?: string;
}
export const GOALS: { k: GoalKey; emoji: string; label: string }[] = [
  { k: 'bulk', emoji: '🍚', label: '벌크업' },
  { k: 'leanbulk', emoji: '📈', label: '린매스업' },
  { k: 'cut', emoji: '✂️', label: '커팅' },
  { k: 'maintain', emoji: '⚖️', label: '유지' },
  { k: 'strength', emoji: '🏋️', label: '스트랭스 증가' },
  { k: 'other', emoji: '🎯', label: '기타' },
];
export type Relation = 'self' | 'friend' | 'outgoing' | 'incoming' | 'none';

export interface FriendsInfo {
  me: SUser;
  friends: (SUser & { since: string; last_at: string | null })[];
  incoming: (SUser & { at: string })[];
  outgoing: (SUser & { at: string })[];
}

export interface PostExercise {
  /** 운동 이름 */
  n: string;
  /** 기구 이름 */
  v?: string;
  /** 완료 세트 수 (워밍업 제외) */
  s: number;
  /** 탑 세트 (예: "80kg × 8") */
  top?: string;
  /** 완료한 세트 전부 (자세히 보기). k: w 워밍업 · d 드롭, f: 실패 지점까지, rp: 레스트-포즈 */
  sets?: { t: string; k?: 'w' | 'd'; f?: 1; rp?: 1 }[];
}

/** 친구에게 보여 줄 운동 요약 (이름은 내 앱에서 미리 풀어서 보냄) */
export interface PostData {
  v: 1;
  name: string;
  start: number;
  end: number;
  /** 볼륨 kg */
  vol: number;
  sets: number;
  ex: PostExercise[];
  /** 진행 중인 프로그램 차례대로 한 운동이면 프로그램 이름 */
  plan?: string;
  /** 이 운동으로 프로그램 사이클을 마침 */
  cycle?: { done: number; total: number; complete: boolean };
  /** 신기록 개수 */
  prs?: number;
}

export interface Post {
  user: SUser;
  id: string;
  at: number;
  data: PostData;
  /** 이모지 반응 (내가 볼 수 있는 사람만) */
  cheers?: { id: string; nickname: string; emoji?: string }[];
  /** 댓글 수 */
  comments?: number;
  /** 자세히 볼 때만: 댓글 */
  comment_list?: Comment[];
}

export interface Comment {
  id: string;
  user: SUser;
  body: string;
  at: number;
}

/** 가져오기용: 운동·기구 정의 (친구 앱에 없으면 새로 만듦) */
export interface ShareDefs {
  ex: { id: string; name: string; muscle: string; track: string; sub?: string; secondary?: string[]; unilateral?: boolean }[];
  v: { id: string; exerciseId: string; equipment: string; brand?: string; loading?: string; model?: string; label?: string; unit: string; perSide?: boolean }[];
}
export interface ShareItem {
  exerciseId: string;
  variantId: string | null;
  grip?: string;
  sets: { weight: number | null; reps: number | null; time: number | null; kind?: string; tags?: string[] }[];
  restSec: number;
  superset?: string;
  supersetKind?: 'compound';
}

export interface RoutineData {
  v: 1;
  name: string;
  ex: { n: string; v?: string; s: number; d?: string }[];
  /** 가져오기용 전체 구성 */
  full?: { items: ShareItem[]; defs: ShareDefs };
}

export interface ProgramData {
  v: 1;
  name: string;
  /** 칸마다 routines 번호 (휴식 null) */
  days: (number | null)[];
  weeks?: number;
  routines: { name: string; items: ShareItem[] }[];
  defs: ShareDefs;
}

export interface Profile {
  user: SUser;
  posts: Post[];
  routines: { id: string; data: RoutineData; updated_at: number }[];
  programs?: { id: string; data: ProgramData; updated_at: number }[];
  /** 친구 캐릭터 (아직 안 올렸으면 null) */
  character?: import('../character/types').CharacterShare | null;
}

export interface CheerNote {
  user: SUser;
  workout_id: string;
  name: string;
  /** cheer: 이모지 반응, comment: 댓글 */
  kind?: 'cheer' | 'comment';
  emoji?: string;
  text?: string;
  at: number;
}

/** 운동 카드에 누를 수 있는 이모지 */
export const REACTIONS = ['👏', '💪', '🏋️', '🔥', '❤️', '👍'];

export interface AuthResult {
  token: string;
  user: SUser;
  recovery?: string;
}

// ─── 메시지 ─────────────────────────────────────────────────
/** 메시지에 붙이는 카드: 내 공유 운동 또는 공유 루틴 */
export type MessageRef =
  | { type: 'post'; user: string; id: string; name: string; sub?: string }
  | { type: 'routine'; user: string; id: string; name: string; sub?: string };

export interface Message {
  id: string;
  from: string;
  body: string;
  ref?: MessageRef | null;
  at: number;
}

export interface ChatSummary {
  user: SUser;
  last: Message;
  unread: number;
}

// ─── 그룹 ───────────────────────────────────────────────────
export interface GroupSummary {
  id: string;
  name: string;
  members: SUser[];
  unread: number;
  last: { from: string; body: string; ref?: MessageRef | null; at: number } | null;
}
export interface GroupInvite {
  id: string;
  name: string;
  from: SUser;
  count: number;
}
export interface GroupDetail {
  id: string;
  name: string;
  owner: string | null;
  members: (SUser & { character: import('../character/types').CharacterShare | null })[];
  invited: SUser[];
}
export const GROUP_MAX = 6;

/** 같이 운동하자 (invite: 제안, reply: '나도 좋아요' 답장) */
export interface Nudge {
  id: string;
  kind: 'invite' | 'reply';
  at: number;
  user: SUser;
}
export interface NudgesInfo {
  inbox: Nudge[];
  /** 오늘 내가 제안을 보낸 친구 id */
  sent_today: string[];
}
