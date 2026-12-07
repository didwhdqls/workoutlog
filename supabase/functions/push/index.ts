// 운동기록 메시지 푸시 알림 보내기 (Supabase Edge Function 'push')
//
// 메시지를 보내면 DB(wl_send)가 wl.push_queue에 알림을 넣고 이 함수를 부릅니다.
// 이 함수는 큐를 비우면서 Firebase Cloud Messaging(FCM)으로 안드로이드 폰에 알림을 보냅니다.
// 누가 이 주소를 불러도 큐에 쌓인 알림을 보내는 것 말고는 하는 일이 없습니다.
//
// 필요한 비밀 값 (Supabase 대시보드 → Edge Functions → Secrets):
//   FCM_SERVICE_ACCOUNT : Firebase 서비스 계정 키 JSON 파일 내용 전체
// SUPABASE_DB_URL 은 Supabase가 자동으로 넣어 줍니다.
// 배포할 때 'Verify JWT'(JWT 확인)는 끕니다 (DB가 키 없이 부름).

import postgres from 'npm:postgres@3.4.5';

const sql = postgres(Deno.env.get('SUPABASE_DB_URL')!, { prepare: false, max: 1 });

interface ServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
}

const b64url = (data: ArrayBuffer | string) => {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data);
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

let cached: { token: string; exp: number } | null = null;

/** 서비스 계정으로 FCM 접근 토큰 받기 (1시간짜리, 재사용) */
async function accessToken(sa: ServiceAccount): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  if (cached && cached.exp - 60 > now) return cached.token;
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = b64url(
    JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    }),
  );
  const pem = sa.private_key.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(`${header}.${claim}`));
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${header}.${claim}.${b64url(sig)}` }),
  });
  if (!res.ok) throw new Error('token ' + res.status + ' ' + (await res.text()));
  const j = await res.json();
  cached = { token: j.access_token, exp: now + (j.expires_in ?? 3600) };
  return cached.token;
}

Deno.serve(async () => {
  const raw = Deno.env.get('FCM_SERVICE_ACCOUNT');
  if (!raw) return new Response('FCM_SERVICE_ACCOUNT not set', { status: 500 });
  const sa = JSON.parse(raw) as ServiceAccount;

  // 하루 넘게 못 보낸 알림은 버림
  await sql`delete from wl.push_queue where at < now() - interval '1 day'`;
  let sent = 0;
  for (let round = 0; round < 5; round++) {
    const jobs = await sql<{ id: number; user_id: string; title: string; body: string; data: Record<string, unknown> }[]>`
      delete from wl.push_queue
      where id in (select id from wl.push_queue order by id limit 50 for update skip locked)
      returning id, user_id, title, body, data`;
    if (!jobs.length) break;
    const token = await accessToken(sa);
    for (const job of jobs) {
      const devices = await sql<{ token: string }[]>`select token from wl.push_tokens where user_id = ${job.user_id}`;
      const data = Object.fromEntries(Object.entries(job.data ?? {}).map(([k, v]) => [k, String(v)]));
      for (const d of devices) {
        const res = await fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: {
              token: d.token,
              notification: { title: job.title, body: job.body },
              data,
              android: {
                priority: 'high',
                notification: { channel_id: 'chat', tag: data.peer ? `chat-${data.peer}` : undefined, icon: 'ic_stat_rest', color: '#6b8afd' },
              },
            },
          }),
        });
        if (res.ok) sent++;
        else {
          const text = await res.text();
          // 앱을 지웠거나 토큰이 바뀐 기기는 지움
          if (res.status === 404 || text.includes('UNREGISTERED')) {
            await sql`delete from wl.push_tokens where token = ${d.token}`;
          } else console.error('fcm', res.status, text);
        }
      }
    }
  }
  return new Response(JSON.stringify({ sent }), { headers: { 'Content-Type': 'application/json' } });
});
