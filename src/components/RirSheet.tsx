import { RIR_BAND_LABEL, RIR_WINDOW_DAYS, type RirBase, type RirResult } from '../lib/rir';
import { fmtNum, fmtShortDate, unitLabel } from '../lib/util';
import type { SetEntry, WeightUnit } from '../types';
import { Sheet } from './Sheet';

const fmt1 = (n: number) => (Math.round(n * 2) / 2).toFixed(1).replace(/\.0$/, '');

/** 세트 옆 작은 칩: 자동이면 "RIR 2 · 힘들게", 체감 입력이면 "RPE 8 · RIR 2" */
export function RirChip({ r, onClick }: { r: RirResult; onClick: () => void }) {
  let text: string;
  if (r.rir == null) text = '여유 많음';
  else if (r.rpe != null) text = `RPE ${fmt1(r.rpe)} · RIR ${fmt1(r.rir)}`;
  else text = `RIR ${fmt1(r.rir)} · ${RIR_BAND_LABEL[r.band]}`;
  return (
    <button className={'rir-chip ' + r.band + (r.manual ? ' manual' : '')} onClick={onClick} aria-label="강도 보기·체감 RPE 입력">
      {text}
      {r.manual && <span className="rir-mark">체감</span>}
    </button>
  );
}

/** RPE 고르는 칸: 숫자 + 뜻 */
const RPE_CHOICES: [number, string][] = [
  [10, '한계'],
  [9.5, '하나 더는 애매'],
  [9, '1개 더'],
  [8.5, '1~2개 더'],
  [8, '2개 더'],
  [7.5, '2~3개 더'],
  [7, '3개 더'],
  [6.5, '3~4개 더'],
  [6, '4개 이상'],
];

/** 추정 근거 + 체감 RPE 입력 */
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
  /** 고른 RPE (undefined = 입력 지우기) */
  onPick: (rpe: number | undefined) => void;
  onClose: () => void;
}) {
  const u = unitLabel(unit);
  const maxReps = r.maxReps ?? (base && set.weight ? 30 * (base.e1rm / set.weight - 1) : null);
  const tired = r.fatigue != null && r.fatigue >= 0.05 ? Math.round(r.fatigue * 100) : null;
  const est = r.raw != null && base ? Math.max(0, r.raw + base.offset) : null;
  return (
    <Sheet title="세트 강도" onClose={onClose}>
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
            {maxReps != null && est != null && (
              <div className="muted">
                이 무게로 예상 최대 약 <span className="tnum">{fmt1(maxReps)}회</span>
                {tired != null && <span className="faint"> (앞 세트 피로로 −{tired}%)</span>} → 추정 <b className="tnum">RIR {fmt1(est)}</b>
                <span className="faint"> (RPE {fmt1(Math.max(6, 10 - est))})</span>
              </div>
            )}
            {base.offset !== 0 && (
              <div className="muted">
                체감 입력 {base.corrections}개로 {base.offset > 0 ? '+' : ''}
                {fmt1(base.offset)}개 보정 중
              </div>
            )}
          </>
        ) : (
          <div className="muted">이 기구 기록이 아직 적어서 자동 추정은 없어요.</div>
        )}
      </div>

      <div className="section-title" style={{ marginTop: 14 }}>
        체감 RPE는 몇이었어요?
      </div>
      <div className="rpe-pick">
        {RPE_CHOICES.map(([k, label]) => (
          <button key={k} className={'chip' + (r.rpe === k ? ' on' : '')} onClick={() => onPick(k)}>
            <b className="tnum">{fmt1(k)}</b>
            <span className="tiny">{label}</span>
          </button>
        ))}
      </div>
      <div className="tiny faint" style={{ marginTop: 8 }}>
        RIR = 10 − RPE 로 바꿔 계산해요. 입력한 값은 이 기구의 다음 추정에도 반영돼요 (최근 8개 평균).
      </div>
      {r.manual && (
        <button className="btn ghost sm" style={{ marginTop: 10 }} onClick={() => onPick(undefined)}>
          입력 지우고 자동 추정으로
        </button>
      )}
    </Sheet>
  );
}
