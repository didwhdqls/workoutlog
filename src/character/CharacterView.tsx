import { useEffect, useRef } from 'react';
import { createCharacter, type CharacterApi } from './scene';
import type { Levels, Look, Part, PoseKey } from './types';

/**
 * 3D 캐릭터 화면 (프로필 탭에서 필요할 때만 불러옴: React.lazy).
 * pose를 바꾸면 그 포즈로, 캐릭터를 누르면 다음 포즈로 (onPose로 알려 줌).
 */
export default function CharacterView({
  look,
  levels,
  pump,
  lean = 0,
  pose,
  onPose,
  height = 380,
  frontKey,
}: {
  look: Look;
  levels: Levels;
  pump: Part[];
  lean?: number;
  pose: PoseKey;
  onPose?: (k: PoseKey) => void;
  height?: number;
  /** 값이 바뀌면 정면으로 돌림 */
  frontKey?: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const api = useRef<CharacterApi | null>(null);
  const onPoseRef = useRef(onPose);
  onPoseRef.current = onPose;

  useEffect(() => {
    if (!ref.current) return;
    let a: CharacterApi | null = null;
    try {
      a = createCharacter(ref.current, { look, levels, pump, lean, onPose: (k) => onPoseRef.current?.(k) });
      api.current = a;
    } catch {
      api.current = null;
    }
    return () => {
      a?.dispose();
      api.current = null;
    };
    // 처음 한 번만 만들고, 바뀌는 값은 아래에서 넘겨 줌
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => api.current?.setLook(look), [look]);
  useEffect(() => api.current?.setLevels(levels), [levels]);
  useEffect(() => api.current?.setPump(pump), [pump]);
  useEffect(() => api.current?.setLean(lean), [lean]);
  useEffect(() => api.current?.setPose(pose), [pose]);
  useEffect(() => { if (frontKey) api.current?.front(); }, [frontKey]);

  return <canvas ref={ref} className="char-canvas" style={{ height }} aria-label="3D 캐릭터. 끌어서 돌리고 누르면 다음 포즈" />;
}
