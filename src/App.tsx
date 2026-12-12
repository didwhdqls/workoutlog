import { useEffect } from 'react';
import { HashRouter, NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { DialogHost } from './components/Dialog';
import { Icon, type IconName } from './components/Icon';
import { RestTimer } from './components/RestTimer';
import { unlockAudio } from './lib/sound';
import { ActiveTime, ActiveWorkout } from './pages/ActiveWorkout';
import { ExerciseDetail, Library, VariantDetail } from './pages/Exercises';
import { History, HistoryList, WorkoutDetail } from './pages/History';
import { Profile } from './pages/Profile';
import { Friends, FriendProfile, PostDetail } from './pages/Friends';
import { ChatList, ChatRoom, GroupChatRoom } from './pages/Chat';
import { GroupPage } from './pages/Groups';
import { startPush } from './lib/push';
import { syncPlanNotifications } from './lib/native';
import { planAt } from './lib/plans';
import { Home } from './pages/Home';
import { ProgramEdit, Programs } from './pages/Programs';
import { RoutineEdit, Routines } from './pages/Routines';
import { Settings } from './pages/Settings';
import { WorkoutEdit } from './pages/WorkoutEdit';
import { socialReady } from './lib/socialApi';
import { startSocialSync, useSocial } from './social';
import { useStore } from './store';

const TABS: { to: string; label: string; icon: IconName }[] = [
  { to: '/', label: '홈', icon: 'home' },
  { to: '/routines', label: '루틴', icon: 'list' },
  { to: '/exercises', label: '운동', icon: 'dumbbell' },
  { to: '/history', label: '기록', icon: 'calendar' },
  ...(socialReady ? [{ to: '/friends', label: '친구', icon: 'users' as const }] : []),
  { to: '/profile', label: '프로필', icon: 'user' },
];

function Shell() {
  const location = useLocation();
  const navigate = useNavigate();
  const active = useStore((s) => s.active);
  const onWorkout = location.pathname === '/workout';
  const showLiveBar = !!active && !onWorkout;

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);

  // 친구에게 공유하는 운동·루틴을 서버와 맞춤 (로그인했을 때만)
  useEffect(() => startSocialSync(), []);
  // 메시지 푸시 알림 (안드로이드 앱에서 켜 둔 경우)
  useEffect(() => startPush(), []);
  // 운동 예약 알림: 예약·루틴 이름이 바뀌면 폰 알림을 다시 맞춤 (안드로이드 앱)
  const plans = useStore((s) => s.plans);
  const routines = useStore((s) => s.routines);
  useEffect(() => {
    const t = setTimeout(() => {
      const names = new Map(routines.map((r) => [r.id, r.name]));
      void syncPlanNotifications(
        (plans ?? [])
          .filter((p) => p.time && p.notify)
          .map((p) => ({
            id: p.id,
            at: planAt(p),
            title: '운동할 시간이에요 💪',
            body: `${names.get(p.routineId) ?? '예약한 운동'}${p.note ? ` · ${p.note}` : ''}`,
          })),
      );
    }, 1000);
    return () => clearTimeout(t);
  }, [plans, routines]);
  const unread = useSocial((s) => (s.token ? (s.unread ?? 0) : 0));

  // 앱 어디든 탭하면 알림음 오디오를 깨워 둠 (폰이 잠시 쉬게 한 오디오도 다시 살림)
  useEffect(() => {
    document.addEventListener('pointerdown', unlockAudio, { passive: true });
    return () => document.removeEventListener('pointerdown', unlockAudio);
  }, []);

  return (
    <div className={'app' + (showLiveBar ? ' has-bar' : '')}>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/workout" element={<ActiveWorkout />} />
        <Route path="/routines" element={<Routines />} />
        <Route path="/routines/:id" element={<RoutineEdit />} />
        <Route path="/programs" element={<Programs />} />
        <Route path="/programs/:id" element={<ProgramEdit />} />
        <Route path="/exercises" element={<Library />} />
        <Route path="/exercises/:id" element={<ExerciseDetail />} />
        <Route path="/exercises/:id/v/:vid" element={<VariantDetail />} />
        <Route path="/history" element={<History />} />
        <Route path="/history/list" element={<HistoryList />} />
        <Route path="/history/:id" element={<WorkoutDetail />} />
        <Route path="/history/:id/edit" element={<WorkoutEdit />} />
        <Route path="/stats" element={<History />} />
        <Route path="/profile" element={<Profile />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="/friends" element={<Friends />} />
        <Route path="/friends/:uid" element={<FriendProfile />} />
        <Route path="/friends/:uid/w/:wid" element={<PostDetail />} />
        <Route path="/chats" element={<ChatList />} />
        <Route path="/chats/:uid" element={<ChatRoom />} />
        <Route path="/groups/:gid" element={<GroupPage />} />
        <Route path="/groups/:gid/chat" element={<GroupChatRoom />} />
        <Route path="*" element={<Home />} />
      </Routes>

      {showLiveBar && (
        <div className="live-bar">
          <button className="live-bar-inner" onClick={() => navigate('/workout')}>
            <span className="live-dot" />
            <span className="grow ellipsis" style={{ fontWeight: 700 }}>
              {active.name}
            </span>
            <span className="small" style={{ opacity: 0.9 }}>
              <ActiveTime w={active} />
            </span>
            <Icon name="up" size={18} />
          </button>
        </div>
      )}

      <RestTimer overTab={!onWorkout} />
      <DialogHost />

      {!onWorkout && (
        <nav className="tabbar">
          <div className="tabbar-inner">
            {TABS.map((t) => (
              <NavLink
                key={t.to}
                to={t.to}
                end={t.to === '/'}
                // 프로그램 화면도 '루틴' 탭 안에 있음
                className={({ isActive }) => (isActive || (t.to === '/routines' && location.pathname.startsWith('/programs')) || (t.to === '/history' && location.pathname === '/stats') || (t.to === '/friends' && (location.pathname.startsWith('/friends/') || location.pathname.startsWith('/chats') || location.pathname.startsWith('/groups'))) ? 'active' : '')}
              >
                <span style={{ position: 'relative', display: 'inline-flex' }}>
                  <Icon name={t.icon} size={23} />
                  {t.to === '/friends' && unread > 0 && <span className="badge tab-badge">{unread > 99 ? '99+' : unread}</span>}
                </span>
                {t.label}
              </NavLink>
            ))}
          </div>
        </nav>
      )}
    </div>
  );
}

export default function App() {
  return (
    <HashRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Shell />
    </HashRouter>
  );
}
