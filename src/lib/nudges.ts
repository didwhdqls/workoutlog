import { create } from 'zustand';
import { notify } from '../components/Dialog';
import { call } from '../social';
import { dayKey } from './calendar';
import { errorText, SocialError, type Nudge, type NudgesInfo } from './socialApi';

/** 같이 운동하자: 받은 알림과 오늘 보낸 친구 */
export const useNudges = create<{ inbox: Nudge[]; sent: string[]; day: string }>(() => ({ inbox: [], sent: [], day: '' }));

export async function loadNudges() {
  try {
    const r = await call<NudgesInfo>('wl_nudges');
    useNudges.setState({ inbox: r.inbox, sent: r.sent_today, day: dayKey(Date.now()) });
  } catch {
    /* 서버가 아직 옛 버전이면 조용히 넘어감 */
  }
}

/** 오늘 이 친구에게 이미 보냈는지 */
export const useSentToday = (id: string) => useNudges((s) => s.day === dayKey(Date.now()) && s.sent.includes(id));

const markSent = (id: string) => {
  const s = useNudges.getState();
  const today = dayKey(Date.now());
  useNudges.setState({ sent: [...(s.day === today ? s.sent : []), id], day: today });
};

export async function sendNudge(id: string) {
  try {
    await call('wl_nudge', { p_user: id });
    markSent(id);
  } catch (e) {
    if (e instanceof SocialError && e.code === 'already_nudged') markSent(id);
    else await notify('보내지 못했어요', errorText(e));
  }
}

const drop = (id: string) => useNudges.setState((s) => ({ inbox: s.inbox.filter((n) => n.id !== id) }));

export async function replyNudge(n: Nudge) {
  drop(n.id);
  try {
    await call('wl_nudge_reply', { p_id: n.id });
  } catch (e) {
    await notify('보내지 못했어요', errorText(e));
  }
}

export function dismissNudge(n: Nudge) {
  drop(n.id);
  call('wl_nudge_dismiss', { p_id: n.id }).catch(() => undefined);
}
