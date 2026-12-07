import { create } from 'zustand';
import type { SUser } from './socialApi';

/**
 * 친구 프로필 사진 캐시.
 * 서버는 사람마다 사진 버전(avatar_v)만 알려 주고, 사진은 바뀌었을 때만 모아서 받아 둡니다 (이 기기에 저장).
 */
type Entry = { v: number; src: string | null };
const KEY = 'workoutlog-avatars-v1';
const MAX = 300;

function load(): Record<string, Entry> {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, Entry>;
  } catch {
    return {};
  }
}
function save(m: Record<string, Entry>) {
  try {
    const keys = Object.keys(m);
    if (keys.length > MAX) for (const k of keys.slice(0, keys.length - MAX)) delete m[k];
    localStorage.setItem(KEY, JSON.stringify(m));
  } catch {
    /* 저장 공간이 없으면 그냥 이번만 씀 */
  }
}

export const useAvatars = create<Record<string, Entry>>(() => load());

/** 서버에서 사진 받아 오는 함수 (social.ts가 로그인 토큰과 함께 넣어 줌) */
let fetcher: ((ids: string[]) => Promise<Record<string, string>>) | null = null;
export const setAvatarFetcher = (f: typeof fetcher) => {
  fetcher = f;
};

const want = new Map<string, number>();
let timer: ReturnType<typeof setTimeout> | undefined;

function flush() {
  timer = undefined;
  if (!fetcher || !want.size) return;
  const batch = [...want.entries()].slice(0, 100);
  for (const [id] of batch) want.delete(id);
  fetcher(batch.map(([id]) => id))
    .then((got) => {
      const next = { ...useAvatars.getState() };
      for (const [id, v] of batch) next[id] = { v, src: got[id] ?? null };
      useAvatars.setState(next, true);
      save(next);
    })
    .catch(() => {
      /* 다음에 다시 */
    });
  if (want.size) timer = setTimeout(flush, 50);
}

/** 이 사람 사진 (없거나 받는 중이면 null) */
export function useAvatarSrc(u: Pick<SUser, 'id' | 'avatar_v'>): string | null {
  const e = useAvatars((s) => s[u.id]);
  const v = u.avatar_v ?? 0;
  if (!v) return null;
  if (!e || e.v !== v) {
    if (want.get(u.id) !== v) {
      want.set(u.id, v);
      clearTimeout(timer);
      timer = setTimeout(flush, 30);
    }
    // 예전 사진이라도 있으면 새 사진이 올 때까지 보여 줌
    return e?.src ?? null;
  }
  return e.src;
}

/** 내가 방금 바꾼 사진은 바로 캐시에 */
export function putAvatar(id: string, v: number | null | undefined, src: string | null) {
  const next = { ...useAvatars.getState(), [id]: { v: v ?? 0, src } };
  useAvatars.setState(next, true);
  save(next);
}

/** 고른 사진 → 가운데를 정사각형으로 잘라 128px JPEG data URL */
export async function imageToAvatar(file: File, size = 128): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, bad) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => bad(new Error('image'));
      i.src = url;
    });
    const s = Math.min(img.naturalWidth, img.naturalHeight);
    if (!s) throw new Error('image');
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, size, size);
    ctx.drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, size, size);
    return c.toDataURL('image/jpeg', 0.85);
  } finally {
    URL.revokeObjectURL(url);
  }
}
