import { RIR_BAND_LABEL, RIR_WINDOW_DAYS, type RirBase, type RirResult } from '../lib/rir';
import { fmtNum, fmtShortDate, unitLabel } from '../lib/util';
import type { SetEntry, WeightUnit } from '../types';
import { Sheet } from './Sheet';

const fmt1 = (n: number) => (Math.round(n * 2) / 2).toFixed(1).replace(/\.0$/, '');

/** 세트 옆 작은 칩: "RIR 2 · 힘들게" */
export function RirChip({ r, onClick }: { r: RirResult; onClick: () => void }) {
  return (
    <button className={'rir-chip ' + r.band + (r.manual ? ' manual' : '')} onClick={onClick} aria-label="RIR 보기·고치기">
      {r.rir == null ? '여유 많음' : `RIR ${r.rir} · ${RIR_BAND_LABEL[r.band]}`}
      {r.manual && <span className="rir-mark">직접</span>}
    </button>
  );
}

/** 추정 근거 + 직접 고치기 */
export function RirSheet({
  set,
  r,
  base,
  unit,
  onPick,
  onClose,
}: {
  set: SetEntry;
  r: RirResult;
  base: RirBase | null;
  unit: WeightUnit;
  onPick: (rir: number | undefined) => void;
  onClose: () => void;
}) {
  const u = unitLabel(unit);
  const maxReps = base && set.weight ? 30 * (base.e1rm / set.weight - 1) : null;
  const choices = [0, 1, 2, 3, 4, 5];
  return (
    <Sheet title="RIR · 몇 개 더 할 수 있었나" onClose={onClose}>
      <div className="small" style={{ lineHeight: 1.6 }}>
        <div>
          이 세트 <b className="tnum">{fmtNum(set.weight)}{u} × {set.reps}회</b>
        </div>
        {base ? (
          <>
            <div className="muted">
              기준: 최근 {RIR_WINDOW_DAYS / 7}주 추정 1RM <b className="tnum">{Math.round(base.e1rm)}{u}</b>
              <span className="faint">
                {' '}
                ({fmtNum(base.from.weight)}×{base.from.reps} · {fmtShortDate(base.from.date)})
              </span>
            </div>
            {maxReps != null && r.raw != null && (
              <div className="muted">
                이 무게로 예상 최대 약 <span className="tnum">{fmt1(maxReps)}회</span> → 여유 약 <span className="tnum">{fmt1(Math.max(0, r.raw))}회</span>
              </div>
            )}
            {base.offset !== 0 && (
              <div className="muted">
                직접 고친 기록 {base.corrections}개로 {base.offset > 0 ? '+' : ''}
                {fmt1(base.offset)}개 보정 중
              </div>
            )}
          </>
        ) : (
          <div className="muted">이 기구 기록이 아직 적어서 자동 추정은 없어요.</div>
        )}
      </div>

      <div className="section-title" style={{ marginTop: 14 }}>
        실제로는 몇 개 더 할 수 있었어요?
      </div>
      <div className="rir-pick">
        {choices.map((k) => (
          <button key={k} className={'chip' + (r.manual && r.rir === k ? ' on' : '')} onClick={() => onPick(k)}>
            {k === 5 ? '5+' : k}
          </button>
        ))}
      </div>
      <div className="tiny faint" style={{ marginTop: 8 }}>
        고친 값은 이 기구의 다음 추정에도 반영돼요 (최근 8개 평균).
      </div>
      {r.manual && (
        <button className="btn ghost sm" style={{ marginTop: 10 }} onClick={() => onPick(undefined)}>
          자동 추정으로 되돌리기
        </button>
      )}
    </Sheet>
  );
}
