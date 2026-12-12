import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ask, askText, notify } from '../components/Dialog';
import { Icon } from '../components/Icon';
import { RestPicker } from '../components/RestPicker';
import { ActionSheet } from '../components/Sheet';
import { DEFAULT_SOUND, previewChime, SOUND_STYLE_LABEL, SOUND_VOLUME_LABEL, TICK_LABEL, COUNTDOWN_CHOICES, countdownSec, type TickStyle, type SoundOptions, type SoundStyle, type SoundVolume } from '../lib/sound';
import { saveBackupNative } from '../lib/native';
import { fmtRest } from '../lib/util';
import { exportData, useStore, type DataState } from '../store';
import { errorText, socialReady } from '../lib/socialApi';
import { call, signOutLocal, useSocial } from '../social';
import { disablePush, enablePush, pushAvailable } from '../lib/push';
import { Avatar, RecoverySheet } from './Friends';

function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button className="list-item" onClick={() => onChange(!on)} role="switch" aria-checked={on}>
      <span className="grow">{label}</span>
      <span
        style={{
          width: 44,
          height: 26,
          borderRadius: 13,
          background: on ? 'var(--ok)' : 'var(--surface-3)',
          position: 'relative',
          transition: 'background .15s',
        }}
      >
        <span
          style={{
            position: 'absolute',
            top: 3,
            left: on ? 21 : 3,
            width: 20,
            height: 20,
            borderRadius: 10,
            background: '#fff',
            transition: 'left .15s',
          }}
        />
      </span>
    </button>
  );
}

export function Settings() {
  const settings = useStore((s) => s.settings);
  const gyms = useStore((s) => s.gyms);
  const counts = { w: useStore((s) => s.workouts.length), r: useStore((s) => s.routines.length) };
  const update = useStore((s) => s.updateSettings);
  const addGym = useStore((s) => s.addGym);
  const renameGym = useStore((s) => s.renameGym);
  const deleteGym = useStore((s) => s.deleteGym);
  const importData = useStore((s) => s.importData);
  const resetAll = useStore((s) => s.resetAll);
  const navigate = useNavigate();
  const [restMenu, setRestMenu] = useState(false);
  const [soundMenu, setSoundMenu] = useState<'style' | 'volume' | 'countdown' | 'tick' | null>(null);
  const snd: SoundOptions = { ...DEFAULT_SOUND, ...(settings.soundOpts ?? {}) };
  const setSnd = (p: Partial<SoundOptions>) => {
    const next = { ...snd, ...p };
    update({ soundOpts: next });
    previewChime(next);
  };
  const fileRef = useRef<HTMLInputElement>(null);

  const doExport = async () => {
    const d = new Date();
    const name = `workoutlog-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}.json`;
    // 안드로이드 앱: 공유 창으로 (드라이브·카톡·파일 앱 등에 저장)
    try {
      if (await saveBackupNative(name, exportData())) return;
    } catch {
      await notify('백업을 만들지 못했어요', '다시 시도해 주세요.');
      return;
    }
    const blob = new Blob([exportData()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const doImport = async (file: File) => {
    try {
      const data = JSON.parse(await file.text()) as Partial<DataState> & { app?: string };
      if (data.app !== 'machinelog' || !Array.isArray(data.workouts)) throw new Error('운동기록 백업 파일 형식이 아니에요.');
      const ok = await ask({
        title: '백업 가져오기',
        message: `운동 ${data.workouts.length}개가 든 백업이에요. 지금 데이터를 이 백업으로 바꿀까요?`,
        ok: '바꾸기',
        danger: true,
      });
      if (!ok) return;
      importData(data);
      await notify('가져오기 완료');
    } catch (e) {
      await notify('가져오기 실패', (e as Error).message);
    }
  };

  return (
    <div className="page">
      <div className="page-head">
        <button className="icon-btn" onClick={() => navigate(-1)} aria-label="뒤로">
          <Icon name="back" />
        </button>
        <h1 className="small">설정</h1>
      </div>

      <div className="section-title">운동</div>
      <div className="list">
        <button className="list-item" onClick={() => setRestMenu(true)}>
          <span className="grow">기본 휴식 시간</span>
          <span className="muted">{fmtRest(settings.defaultRestSec)}</span>
          <Icon name="chevron" size={18} />
        </button>
        <button className="list-item" onClick={() => update({ weekStart: settings.weekStart === 0 ? 1 : 0 })}>
          <span className="grow">주 시작 요일 (주간 통계 기준)</span>
          <span className="muted">{settings.weekStart === 0 ? '일요일' : '월요일'}</span>
          <Icon name="swap" size={16} />
        </button>
        <Toggle label="휴식 종료 알림음" on={settings.sound} onChange={(v) => update({ sound: v })} />
        {settings.sound && (
          <>
            <button className="list-item" onClick={() => setSoundMenu('style')}>
              <span className="grow">알림음 종류</span>
              <span className="muted">{SOUND_STYLE_LABEL[snd.style]}</span>
              <Icon name="chevron" size={18} />
            </button>
            <button className="list-item" onClick={() => setSoundMenu('volume')}>
              <span className="grow">알림음 크기</span>
              <span className="muted">{SOUND_VOLUME_LABEL[snd.volume]}</span>
              <Icon name="chevron" size={18} />
            </button>
            <button className="list-item" onClick={() => setSnd({ repeat: snd.repeat === 3 ? 1 : ((snd.repeat + 1) as 2 | 3) })}>
              <span className="grow">반복 횟수</span>
              <span className="muted">{snd.repeat}번</span>
              <Icon name="swap" size={16} />
            </button>
            <button className="list-item" onClick={() => setSoundMenu('countdown')}>
              <span className="grow">
                카운트다운
                <div className="tiny faint">끝나기 전 1초마다 짧은 소리. 마지막 3초는 조금 더 높게 울려요.</div>
              </span>
              <span className="muted">{countdownSec(snd) ? `${countdownSec(snd)}초 전부터` : '끔'}</span>
              <Icon name="chevron" size={18} />
            </button>
            {countdownSec(snd) > 0 && (
              <button className="list-item" onClick={() => setSoundMenu('tick')}>
                <span className="grow">카운트다운 소리</span>
                <span className="muted">{TICK_LABEL[snd.tick ?? 'tick']}</span>
                <Icon name="chevron" size={18} />
              </button>
            )}
            <button className="list-item" onClick={() => previewChime(snd)}>
              <span className="grow">
                알림음 미리 듣기
                <div className="tiny faint">이어폰을 끼고 있으면 이어폰으로 나와요. 폰 미디어 볼륨도 함께 확인해 주세요.</div>
              </span>
              <Icon name="play" size={16} />
            </button>
          </>
        )}
        <Toggle label="휴식 종료 진동 (안드로이드)" on={settings.vibrate} onChange={(v) => update({ vibrate: v })} />
      </div>

      <div className="section-title">
        헬스장
        <button
          className="btn ghost sm"
          onClick={async () => {
            const name = await askText({ title: '새 헬스장', placeholder: '예: 회사 앞 OO짐', ok: '추가' });
            if (name) addGym(name);
          }}
        >
          <Icon name="plus" size={16} /> 추가
        </button>
      </div>
      <div className="list">
        {gyms.length === 0 && (
          <div className="list-item small muted">
            다니는 헬스장을 등록하면, 운동할 때 그 헬스장에서 마지막으로 쓴 기구가 자동으로 선택돼요.
          </div>
        )}
        {gyms.map((g) => (
          <div key={g.id} className="list-item">
            <Icon name="pin" size={18} />
            <span className="grow">{g.name}</span>
            <button
              className="icon-btn"
              aria-label="이름 바꾸기"
              onClick={async () => {
                const name = await askText({ title: '헬스장 이름 바꾸기', value: g.name, ok: '저장' });
                if (name) renameGym(g.id, name);
              }}
            >
              <Icon name="edit" size={18} />
            </button>
            <button
              className="icon-btn"
              aria-label="삭제"
              onClick={async () => {
                if (await ask({ title: '헬스장 삭제', message: `"${g.name}"을(를) 삭제할까요? 기록은 남아요.`, ok: '삭제', danger: true }))
                  deleteGym(g.id);
              }}
            >
              <Icon name="trash" size={18} />
            </button>
          </div>
        ))}
      </div>

      {socialReady && (
        <>
          <div className="section-title">친구 · 계정</div>
          <div className="list">
            <button className="list-item" onClick={() => navigate('/profile')}>
              <span className="grow">계정 설정은 프로필 탭으로 옮겼어요</span>
              <Icon name="chevron" size={18} />
            </button>
          </div>
        </>
      )}

      <div className="section-title">데이터</div>
      <p className="tiny faint" style={{ margin: '-2px 2px 8px' }}>
        기록은 이 기기의 브라우저에만 저장돼요. 폰을 바꾸거나 브라우저 데이터를 지우기 전에 백업하세요. (운동 {counts.w}개 · 루틴 {counts.r}개)
      </p>
      <div className="list">
        <button className="list-item" onClick={doExport}>
          <Icon name="download" size={18} />
          <span className="grow">백업 파일로 내보내기</span>
        </button>
        <button className="list-item" onClick={() => fileRef.current?.click()}>
          <Icon name="upload" size={18} />
          <span className="grow">백업 파일 가져오기</span>
        </button>
        <button
          className="list-item"
          style={{ color: 'var(--danger)' }}
          onClick={async () => {
            if (
              (await ask({ title: '전체 초기화', message: '모든 기록·루틴·직접 등록한 기구를 지울까요? 되돌릴 수 없어요.', ok: '다음', danger: true })) &&
              (await ask({ title: '정말 지울까요?', message: '백업하지 않았다면 기록을 되찾을 방법이 없어요.', ok: '모두 지우기', danger: true }))
            ) {
              resetAll();
              navigate('/', { replace: true });
            }
          }}
        >
          <Icon name="trash" size={18} />
          <span className="grow">전체 초기화</span>
        </button>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void doImport(f);
          e.target.value = '';
        }}
      />

      <p className="tiny faint" style={{ textAlign: 'center', marginTop: 28 }}>
        운동기록 v0.1 · 홈 화면에 추가하면 앱처럼 쓸 수 있어요
      </p>

      {soundMenu === 'style' && (
        <ActionSheet
          title="알림음 종류"
          onClose={() => setSoundMenu(null)}
          actions={(Object.keys(SOUND_STYLE_LABEL) as SoundStyle[]).map((k) => ({
            label: SOUND_STYLE_LABEL[k],
            active: snd.style === k,
            onClick: () => {
              setSoundMenu(null);
              setSnd({ style: k });
            },
          }))}
        />
      )}
      {soundMenu === 'countdown' && (
        <ActionSheet
          title="카운트다운"
          onClose={() => setSoundMenu(null)}
          actions={COUNTDOWN_CHOICES.map((k) => ({
            label: k ? `끝나기 ${k}초 전부터` : '끔',
            active: countdownSec(snd) === k,
            onClick: () => {
              setSoundMenu(null);
              setSnd({ countdown: k });
            },
          }))}
        />
      )}
      {soundMenu === 'tick' && (
        <ActionSheet
          title="카운트다운 소리"
          onClose={() => setSoundMenu(null)}
          actions={(Object.keys(TICK_LABEL) as TickStyle[]).map((k) => ({
            label: TICK_LABEL[k],
            active: (snd.tick ?? 'tick') === k,
            onClick: () => {
              setSoundMenu(null);
              setSnd({ tick: k });
            },
          }))}
        />
      )}
      {soundMenu === 'volume' && (
        <ActionSheet
          title="알림음 크기"
          onClose={() => setSoundMenu(null)}
          actions={([1, 2, 3] as SoundVolume[]).map((k) => ({
            label: SOUND_VOLUME_LABEL[k],
            active: snd.volume === k,
            onClick: () => {
              setSoundMenu(null);
              setSnd({ volume: k });
            },
          }))}
        />
      )}
      {restMenu && (
        <RestPicker
          title="기본 휴식 시간"
          value={settings.defaultRestSec}
          onPick={(sec) => update({ defaultRestSec: sec })}
          onClose={() => setRestMenu(false)}
        />
      )}
    </div>
  );
}

/** 친구 기능 계정: 공유 기본값, 닉네임·비밀번호, 복구 코드, 로그아웃·탈퇴 (프로필 탭에 있음) */
export function AccountSection() {
  const me = useSocial((s) => s.me);
  const recovery = useSocial((s) => s.recovery);
  const share = useStore((s) => s.settings.shareWorkouts ?? true);
  const pushOn = useSocial((s) => s.pushOn ?? true);
  const update = useStore((s) => s.updateSettings);
  const navigate = useNavigate();

  const run = async (fn: () => Promise<void>) => {
    try {
      await fn();
    } catch (e) {
      await notify('처리하지 못했어요', errorText(e));
    }
  };
  const password = (title: string, message?: string) => askText({ title, message, secret: true, placeholder: '비밀번호' });

  if (!me)
    return (
      <>
        <div className="section-title">친구 · 계정</div>
        <div className="list">
          <button className="list-item" onClick={() => navigate('/friends')}>
            <span className="grow">로그인 / 가입하기</span>
            <Icon name="chevron" size={18} />
          </button>
        </div>
      </>
    );

  return (
    <>
      <div className="section-title">친구 · 계정</div>
      <p className="tiny faint" style={{ margin: '-2px 2px 8px' }}>
        공유를 켜면 운동을 마칠 때 운동 이름·종목·세트 요약이 친구에게 보여요 (최근 30일). 메모·컨디션은 보이지 않아요. 운동마다 기록 화면에서
        따로 바꿀 수 있고, 루틴은 루틴 편집 화면에서 공유할지 정해요.
      </p>
      <div className="list">
        <Toggle label="내 운동을 친구에게 공유 (기본값)" on={share} onChange={(v) => update({ shareWorkouts: v })} />
        {pushAvailable() ? (
          <Toggle
            label="메시지 알림"
            on={pushOn}
            onChange={async (v) => {
              useSocial.setState({ pushOn: v });
              if (!v) return disablePush();
              if (!(await enablePush(true)))
                await notify('알림을 켜지 못했어요', '폰 설정 › 앱 › 운동기록 › 알림에서 알림을 허용해 주세요.');
            }}
          />
        ) : (
          <div className="list-item">
            <span className="grow">메시지 알림</span>
            <span className="tiny muted">안드로이드 앱에서 쓸 수 있어요</span>
          </div>
        )}
        <button className="list-item" onClick={() => navigate(`/friends/${me.id}`)}>
          <Avatar u={me} size={28} />
          <span className="grow">내 프로필 · 사진</span>
          <Icon name="chevron" size={18} />
        </button>
        <div className="list-item">
          <span className="grow">아이디</span>
          <span className="muted">@{me.username}</span>
        </div>
        <button
          className="list-item"
          onClick={() =>
            run(async () => {
              const n = await askText({ title: '닉네임', value: me.nickname, placeholder: '친구에게 보이는 이름' });
              if (!n || n === me.nickname) return;
              const u = await call<typeof me>('wl_set_nickname', { p_nickname: n });
              useSocial.setState({ me: u });
            })
          }
        >
          <span className="grow">닉네임</span>
          <span className="muted">{me.nickname}</span>
          <Icon name="chevron" size={18} />
        </button>
        <button
          className="list-item"
          onClick={() =>
            run(async () => {
              const old = await password('지금 비밀번호');
              if (old == null) return;
              const next = await askText({ title: '새 비밀번호', message: '6자 이상', secret: true });
              if (next == null) return;
              const again = await askText({ title: '새 비밀번호 확인', secret: true });
              if (again == null) return;
              if (next !== again) return notify('새 비밀번호가 서로 달라요');
              await call('wl_change_password', { p_old: old, p_new: next });
              await notify('비밀번호를 바꿨어요', '다른 기기에서는 다시 로그인해야 해요.');
            })
          }
        >
          <span className="grow">비밀번호 바꾸기</span>
          <Icon name="chevron" size={18} />
        </button>
        <button
          className="list-item"
          onClick={() =>
            run(async () => {
              const pw = await password('복구 코드 새로 받기', '새 코드를 받으면 예전 코드는 쓸 수 없어요. 비밀번호를 입력해 주세요.');
              if (pw == null) return;
              const r = await call<{ recovery: string }>('wl_new_recovery', { p_password: pw });
              useSocial.setState({ recovery: r.recovery });
            })
          }
        >
          <span className="grow">복구 코드 새로 받기</span>
          <Icon name="chevron" size={18} />
        </button>
        <button
          className="list-item"
          onClick={() =>
            run(async () => {
              if (!(await ask({ title: '로그아웃할까요?', message: '운동 기록은 이 폰에 그대로 남아요. 로그아웃하면 친구 탭과 공유가 멈춰요.', ok: '로그아웃' }))) return;
              await disablePush();
              await call('wl_logout').catch(() => undefined);
              signOutLocal();
            })
          }
        >
          <span className="grow">로그아웃</span>
        </button>
        <button
          className="list-item"
          style={{ color: 'var(--danger)' }}
          onClick={() =>
            run(async () => {
              if (
                !(await ask({
                  title: '계정을 삭제할까요?',
                  message: '친구 목록과 서버에 올린 운동·루틴이 모두 지워져요. 이 폰의 운동 기록은 그대로 남아요. 되돌릴 수 없어요.',
                  ok: '다음',
                  danger: true,
                }))
              )
                return;
              const pw = await password('비밀번호 확인', '계정을 지우려면 비밀번호를 입력해 주세요.');
              if (pw == null) return;
              await call('wl_delete_account', { p_password: pw });
              signOutLocal();
              await notify('계정을 삭제했어요');
            })
          }
        >
          <span className="grow">계정 삭제</span>
        </button>
      </div>
      {recovery && <RecoverySheet code={recovery} />}
    </>
  );
}
