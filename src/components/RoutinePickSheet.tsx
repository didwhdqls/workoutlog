import { useMemo } from 'react';
import { Icon } from './Icon';
import { Sheet } from './Sheet';
import { RoutineLine } from './RoutineSummary';
import { useStore } from '../store';

/** 날짜를 고른 뒤: 빈 운동 또는 루틴으로 시작 (지난 운동 기록하기) */
export function RoutinePickSheet({ onPick, onClose }: { onPick: (routineId?: string) => void; onClose: () => void }) {
  const routines = useStore((s) => s.routines);
  const list = useMemo(
    () => routines.filter((r) => !r.programOnly && r.items.length > 0).sort((a, b) => (b.lastUsedAt ?? b.createdAt) - (a.lastUsedAt ?? a.createdAt)),
    [routines],
  );
  return (
    <Sheet title="어떤 운동을 기록할까요?" onClose={onClose}>
      <button className="list-item" onClick={() => onPick()}>
        <Icon name="plus" size={18} />
        <div className="grow" style={{ fontWeight: 700 }}>
          빈 운동으로 기록
        </div>
      </button>
      {list.length > 0 && <div className="section-title">루틴으로 기록</div>}
      {list.map((r) => (
        <button key={r.id} className="list-item" onClick={() => onPick(r.id)}>
          <div className="grow ellipsis" style={{ textAlign: 'left' }}>
            <div style={{ fontWeight: 700 }}>{r.name}</div>
            <div className="tiny faint ellipsis">
              <RoutineLine r={r} />
            </div>
          </div>
          <Icon name="chevron" size={18} />
        </button>
      ))}
      <div className="tiny faint" style={{ marginTop: 8 }}>
        루틴을 고르면 운동과 세트가 채워진 채로 시작해요. 실제로 한 대로 고치거나 '모든 세트 완료'를 누른 뒤 끝내면 그 날짜로 저장돼요.
      </div>
    </Sheet>
  );
}
