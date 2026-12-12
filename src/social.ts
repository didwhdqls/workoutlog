import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { latestBodyweight } from './lib/stats';
import { rpc, socialReady, SocialError, type AuthResult, type SUser } from './lib/socialApi';
import { hashOf, postData, programData, routineData, SHARE_DAYS, workoutShared } from './lib/socialData';
import { useStore } from './store';
import { characterLevels } from './lib/characterLevels';
import { DEFAULT_LOOK, type CharacterShare } from './character/types';
import { dayKey } from './lib/calendar';
import { setAvatarFetcher } from './lib/avatar';

/**
 * 친구 기능 로그인 상태와 서버 동기화 기록.
 * 운동 기록 백업(내보내기)과 섞이지 않게 따로 저장합니다.
 */
interface SocialState {
  token: string | null;
  me: SUser | null;
  /** 서버에 올린 운동 id → 내용 해시 */
  posted: Record<string, string>;
  /** 서버에 올린 공유 루틴 목록 해시 */
  routinesHash: string | null;
  /** 서버에 올린 공유 프로그램 목록 해시 */
  programsHash: string | null;
  /** 서버에 올린 캐릭터 해시 */
  characterHash?: string | null;
  /** 확인한 마지막 응원 시각 (이후 응원만 알림) */
  cheersSeen?: number;
  /** 안 읽은 메시지 수 (탭 배지) */
  unread?: number;
  /** 메시지 푸시 알림 (없으면 켬) */
  pushOn?: boolean;
  /** 서버에 등록한 이 기기의 푸시 토큰 */
  pushToken?: string | null;
  /** 가입·복구 직후 보여 줄 복구 코드 (확인 누를 때까지 남김) */
  recovery: string | null;
  /** 마지막 동기화 문제 (null = 정상) */
  syncError: string | null;
}

export const useSocial = create<SocialState>()(
  persist(
    (): SocialState => ({ token: null, me: null, posted: {}, routinesHash: null, programsHash: null, recovery: null, syncError: null }),
    {
      name: 'workoutlog-social-v1',
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({ token: s.token, me: s.me, posted: s.posted, routinesHash: s.routinesHash, programsHash: s.programsHash, characterHash: s.characterHash, recovery: s.recovery, cheersSeen: s.cheersSeen, pushOn: s.pushOn, pushToken: s.pushToken }),
    },
  ),
);

export function signedIn(r: AuthResult) {
  useSocial.setState({ token: r.token, me: r.user, posted: {}, routinesHash: null, programsHash: null, characterHash: null, recovery: r.recovery ?? null, syncError: null, cheersSeen: undefined });
  void syncSocial();
}

export function signOutLocal() {
  useSocial.setState({
    token: null,
    me: null,
    posted: {},
    routinesHash: null,
    programsHash: null,
    characterHash: null,
    recovery: null,
    syncError: null,
    cheersSeen: undefined,
    unread: 0,
    pushToken: null,
  });
}

/** 안 읽은 메시지 수 새로 받기 */
export async function refreshUnread() {
  if (!socialReady || !useSocial.getState().token) return;
  try {
    const n = await call<number>('wl_unread');
    useSocial.setState({ unread: n });
  } catch {
    /* 다음에 */
  }
}

/** 로그인이 필요한 호출. 토큰이 만료됐으면 로그아웃 상태로 */
export async function call<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const token = useSocial.getState().token;
  if (!token) throw new SocialError('auth');
  try {
    return await rpc<T>(fn, { p_token: token, ...args });
  } catch (e) {
    if (e instanceof SocialError && e.code === 'auth') signOutLocal();
    throw e;
  }
}

let running: Promise<void> | null = null;
let again = false;

/** 공유하는 운동·루틴을 서버와 맞춤 (바뀐 것만 올림). 여러 번 불러도 한 번씩 차례로 */
export function syncSocial(): Promise<void> {
  if (!socialReady || !useSocial.getState().token) return Promise.resolve();
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    try {
      do {
        again = false;
        await syncOnce();
      } while (again);
      useSocial.setState({ syncError: null });
    } catch (e) {
      useSocial.setState({ syncError: e instanceof SocialError ? e.code : 'network' });
    } finally {
      running = null;
    }
  })();
  return running;
}

async function syncOnce() {
  const d = useStore.getState();
  const s = useSocial.getState();
  if (!s.token) return;
  const ex = new Map(d.exercises.map((x) => [x.id, x]));
  const v = new Map(d.variants.map((x) => [x.id, x]));
  const tracks = Object.fromEntries(d.exercises.map((x) => [x.id, x.track]));
  const ctx = { ex, v, tracks, programs: d.programs, cycles: d.programCycles ?? [], workouts: d.workouts, bw: latestBodyweight(d.workouts) };

  // 운동
  const since = Date.now() - SHARE_DAYS * 864e5;
  const put: { id: string; at: number; data: unknown }[] = [];
  const want: Record<string, string> = {};
  for (const w of d.workouts) {
    const at = w.endedAt ?? w.startedAt;
    if (at < since || !workoutShared(w, d.settings)) continue;
    const data = postData(w, ctx);
    if (!data.ex.length) continue;
    const h = hashOf(data);
    want[w.id] = h;
    if (s.posted[w.id] !== h) put.push({ id: w.id, at, data });
  }
  const byId = new Map(d.workouts.map((w) => [w.id, w]));
  const del: string[] = [];
  for (const id of Object.keys(s.posted)) {
    if (want[id]) continue;
    const w = byId.get(id);
    // 30일 지난 운동은 서버가 알아서 지우니 그냥 잊음
    if (w && (w.endedAt ?? w.startedAt) < since && workoutShared(w, d.settings)) continue;
    del.push(id);
  }
  if (put.length || del.length) {
    for (let i = 0; i < Math.max(put.length, 1); i += 50) {
      await call('wl_sync_posts', { p_put: put.slice(i, i + 50), p_del: i === 0 ? del : [] });
    }
  }
  useSocial.setState({ posted: want });

  // 루틴
  const routines = d.routines.filter((r) => r.shared && !r.programOnly).map((r) => ({ id: r.id, data: routineData(r, ctx) }));
  const rh = hashOf(routines);
  if (rh !== s.routinesHash) {
    await call('wl_sync_routines', { p_items: routines });
    useSocial.setState({ routinesHash: rh });
  }

  // 프로그램 (그 프로그램의 하루 운동까지)
  const rmap = new Map(d.routines.map((r) => [r.id, r]));
  const programs = (d.programs ?? []).filter((p) => p.shared).map((p) => ({ id: p.id, data: programData(p, rmap, ctx) }));
  const ph = hashOf(programs);
  if (ph !== s.programsHash) {
    await call('wl_sync_programs', { p_items: programs });
    useSocial.setState({ programsHash: ph });
  }

  // 캐릭터 (꾸미기 + 최근 7일 근육 단계 + 오늘 펌핑)
  const lv = characterLevels(d.workouts, ex);
  const share: CharacterShare = { look: d.settings.character ?? DEFAULT_LOOK, lv: lv.levels, pump: lv.pump, lean: Math.round(lv.lean * 100) / 100, day: dayKey(Date.now()) };
  const chh = hashOf(share);
  if (chh !== s.characterHash) {
    await call('wl_set_character', { p_data: share });
    useSocial.setState({ characterHash: chh });
  }
}

/** 앱에 한 번: 기록·루틴·설정이 바뀌거나 다시 연결되면 잠시 뒤 동기화 */
export function startSocialSync(): () => void {
  if (!socialReady) return () => {};
  let t: ReturnType<typeof setTimeout> | undefined;
  const soon = (ms = 2000) => {
    clearTimeout(t);
    t = setTimeout(() => void syncSocial(), ms);
  };
  const unData = useStore.subscribe((a, b) => {
    if (a.workouts !== b.workouts || a.routines !== b.routines || a.programs !== b.programs || a.settings !== b.settings || a.programCycles !== b.programCycles) soon();
  });
  const unSocial = useSocial.subscribe((a, b) => {
    if (a.token && a.token !== b.token) soon(0);
  });
  const onVisible = () => {
    if (document.visibilityState !== 'visible') return;
    soon(500);
    void refreshUnread();
  };
  const onOnline = () => soon(500);
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('online', onOnline);
  soon(1500);
  // 안 읽은 메시지: 처음, 1분마다 (화면에 보일 때만), 로그인했을 때
  void refreshUnread();
  const poll = setInterval(() => document.visibilityState === 'visible' && void refreshUnread(), 60000);
  const unLogin = useSocial.subscribe((a, b) => {
    if (a.token && a.token !== b.token) void refreshUnread();
  });
  return () => {
    clearInterval(poll);
    unLogin();
    clearTimeout(t);
    unData();
    unSocial();
    document.removeEventListener('visibilitychange', onVisible);
    window.removeEventListener('online', onOnline);
  };
}

// 친구 프로필 사진은 로그인 토큰으로 받아 옴
setAvatarFetcher((ids) => call<Record<string, string>>('wl_avatars', { p_ids: ids }));
