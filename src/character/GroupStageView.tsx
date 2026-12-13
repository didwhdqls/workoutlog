import { useEffect, useRef } from 'react';
import { createGroupStage, type GroupMember, type GroupStageApi } from './scene';
import type { PoseKey } from './types';

/** 그룹 무대 (멤버 캐릭터가 나란히). 이름표는 3D 머리 위를 따라다님 */
const MEDAL = ['', '🥇', '🥈', '🥉'];

export default function GroupStageView({
  members,
  names,
  ranks,
  pose,
  frontKey,
  onTap,
  height = 400,
}: {
  members: GroupMember[];
  names: string[];
  /** 멤버마다 포즈 순위 (1~3, 0은 없음) */
  ranks: number[];
  pose: PoseKey;
  frontKey?: number;
  onTap?: () => void;
  height?: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const labels = useRef<(HTMLDivElement | null)[]>([]);
  const api = useRef<GroupStageApi | null>(null);
  const tapRef = useRef(onTap);
  tapRef.current = onTap;

  useEffect(() => {
    if (!ref.current) return;
    let a: GroupStageApi | null = null;
    try {
      a = createGroupStage(ref.current, members, { labels: () => labels.current, onTap: () => tapRef.current?.() });
      api.current = a;
    } catch {
      api.current = null;
    }
    return () => {
      a?.dispose();
      api.current = null;
    };
    // 멤버가 바뀌면 다시 만듦 (key로)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => api.current?.setPose(pose), [pose]);
  // 포즈 중에는 1등이 가운데, 2·3등이 양옆으로
  const orderKey = pose === 'relax' || !ranks.some((r) => r > 0) ? '' : ranks.map((r, i) => [r || 99, i]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(([, i]) => i).join(',');
  useEffect(() => api.current?.setOrder(orderKey ? orderKey.split(',').map(Number) : null), [orderKey]);
  useEffect(() => { if (frontKey) api.current?.front(); }, [frontKey]);

  return (
    <div style={{ position: 'relative' }}>
      <canvas ref={ref} className="char-canvas" style={{ height }} aria-label="그룹 캐릭터 무대. 끌어서 돌리고 누르면 다음 포즈" />
      {names.map((n, i) => (
        <div key={i} ref={(el) => (labels.current[i] = el)} className="stage-label">
          {ranks[i] > 0 && (
            <span key={pose} className={`stage-trophy r${ranks[i]}`} aria-label={`${ranks[i]}등`}>
              {MEDAL[ranks[i]]}
            </span>
          )}
          {n}
        </div>
      ))}
    </div>
  );
}
