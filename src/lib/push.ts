// 메시지 푸시 알림 (안드로이드 앱만, Firebase 설정이 들어간 빌드에서만)
import { loadNudges } from './nudges';
import { PushNotifications } from '@capacitor/push-notifications';
import { isNative } from './native';
import { call, refreshUnread, useSocial } from '../social';

/** google-services.json을 넣고 빌드한 APK에서만 true (없으면 푸시 기능을 숨김) */
export const pushAvailable = () => isNative() && import.meta.env.VITE_PUSH === '1';

let listening = false;
let waiting: ((t: string | null) => void) | null = null;

function listen() {
  if (listening) return;
  listening = true;
  void PushNotifications.addListener('registration', (t) => {
    waiting?.(t.value);
    waiting = null;
  });
  void PushNotifications.addListener('registrationError', () => {
    waiting?.(null);
    waiting = null;
  });
  // 앱이 켜져 있을 때 온 메시지: 배지만 갱신
  void PushNotifications.addListener('pushNotificationReceived', (n) => {
    void refreshUnread();
    if (n.data?.type === 'nudge') void loadNudges();
  });
  // 알림을 누르면 그 대화로
  void PushNotifications.addListener('pushNotificationActionPerformed', (a) => {
    const data = a.notification.data ?? {};
    if (data.type === 'nudge') window.location.hash = '#/friends';
    else if (data.type === 'group' && data.group) window.location.hash = `#/groups/${data.group}/chat`;
    else if (data.peer) window.location.hash = `#/chats/${data.peer}`;
  });
}

/** 이 기기 알림 켜기: 권한 → 토큰 → 서버 등록. 성공하면 true */
export async function enablePush(ask = true): Promise<boolean> {
  if (!pushAvailable() || !useSocial.getState().token) return false;
  try {
    listen();
    let p = await PushNotifications.checkPermissions();
    if (p.receive !== 'granted') {
      if (!ask) return false;
      p = await PushNotifications.requestPermissions();
    }
    if (p.receive !== 'granted') return false;
    await PushNotifications.createChannel({
      id: 'chat',
      name: '메시지',
      description: '친구가 보낸 메시지',
      importance: 4,
      visibility: 0,
      vibration: true,
    });
    const token = await new Promise<string | null>((ok) => {
      waiting = ok;
      void PushNotifications.register().catch(() => ok(null));
      setTimeout(() => ok(null), 15000);
    });
    if (!token) return false;
    await call('wl_set_push', { p_push: token, p_on: true, p_platform: 'android' });
    useSocial.setState({ pushToken: token });
    return true;
  } catch {
    return false;
  }
}

/** 이 기기 알림 끄기 (서버에서 토큰 지움) */
export async function disablePush() {
  const t = useSocial.getState().pushToken;
  useSocial.setState({ pushToken: null });
  if (!t) return;
  try {
    await call('wl_set_push', { p_push: t, p_on: false, p_platform: 'android' });
  } catch {
    /* 로그인이 끊겼으면 서버가 나중에 정리 */
  }
}

/** 앱 시작·로그인 때: 알림을 켜 둔 상태면 토큰 등록 (처음 한 번은 권한을 물어봄) */
export function startPush(): () => void {
  if (!pushAvailable()) return () => {};
  const go = () => {
    const s = useSocial.getState();
    if (s.token && (s.pushOn ?? true)) void enablePush(true);
  };
  go();
  const un = useSocial.subscribe((a, b) => {
    if (a.token && a.token !== b.token) go();
  });
  return un;
}
