import { useEffect, useMemo, useState } from 'react';
import { socialReady } from '../lib/socialApi';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ask } from '../components/Dialog';
import { ExercisePicker } from '../components/ExercisePicker';
import { GripChip } from '../components/GripPicker';
import { Icon } from '../components/Icon';
import { NumInput, TimeInput } from '../components/NumInput';
import { ReorderSheet } from '../components/ReorderSheet';
import { RoutineLine, RoutineSummary } from '../components/RoutineSummary';
import { RestPicker } from '../components/RestPicker';
import { RoutineTabs } from './Programs';
import { ActionSheet } from '../components/Sheet';
import { VariantPicker } from '../components/VariantPicker';
import { defaultVariantId, dropWeight } from '../lib/stats';
import { groupMenuActions, linkWithNext, normalizeSupersets, setGroupKind, supersetInfo, unlinkSuperset, type GroupKind, type SupersetInfo } from '../lib/superset';
import { fmtRest, uid, unitLabel, variantName } from '../lib/util';
import { useMaps, useStore } from '../store';
import type { PlannedSet, Routine, RoutineItem } from '../types';
import { SetNoButton, setTypeActions } from '../components/SetType';

export function Routines() {
  const allRoutines = useStore((s) => s.routines);
  // 프로그램 안에서 만든 하루 운동은 프로그램 화면에서 다룸
  const routines = useMemo(() => allRoutines.filter((r) => !r.programOnly), [allRoutines]);
  const active = useStore((s) => s.active);
  const startWorkout = useStore((s) => s.startWorkout);
  const maps = useMaps();
  const navigate = useNavigate();

  return (
    <div className="page">
      <div className="page-head">
        <h1>루틴</h1>
        <Link to="/routines/new" className="btn primary sm">
          <Icon name="plus" size={16} /> 새 루틴
        </Link>
      </div>
      <RoutineTabs cur="routines" />
      {routines.length === 0 && (
        <div className="empty">
          루틴이 없어요.
          <br />
          "가슴·삼두 데이", "등 데이"처럼 자주 하는 구성을 만들어 두세요.
        </div>
      )}
      {routines.map((r) => (
        <div key={r.id} className="card">
          <div className="row">
            <Link to={`/routines/${r.id}`} className="grow">
              <div style={{ fontWeight: 700, fontSize: 16 }} className="ellipsis">
                {r.name}
                {socialReady && r.shared && (
                  <span className="tag" style={{ marginLeft: 6, verticalAlign: 2 }}>
                    공유
                  </span>
                )}
              </div>
              <div className="tiny muted ellipsis" style={{ marginTop: 2 }}>
                <RoutineLine r={r} />
              </div>
            </Link>
            <button
              className="btn soft sm"
              disabled={!!active || r.items.length === 0}
              onClick={() => {
                startWorkout({ routineId: r.id });
                navigate('/workout');
              }}
            >
              <Icon name="play" size={14} /> 시작
            </button>
          </div>
          <Link to={`/routines/${r.id}`} style={{ display: 'block', marginTop: 6 }}>
            {r.items.map((it) => {
              const v = it.variantId ? maps.v.get(it.variantId) : null;
              return (
                <div key={it.id} className="small muted ellipsis">
                  {it.sets.length} × {maps.ex.get(it.exerciseId)?.name ?? '?'}
                  {v && <span className="faint"> · {variantName(v)}</span>}
                </div>
              );
            })}
            {r.items.length === 0 && <div className="small faint">운동이 없어요</div>}
          </Link>
        </div>
      ))}
    </div>
  );
}

export function RoutineEdit() {
  const { id } = useParams();
  const isNew = id === 'new';
  const stored = useStore((s) => s.routines.find((r) => r.id === id));
  const saveRoutine = useStore((s) => s.saveRoutine);
  const deleteRoutine = useStore((s) => s.deleteRoutine);
  const startWorkout = useStore((s) => s.startWorkout);
  const active = useStore((s) => s.active);
  const defaultRest = useStore((s) => s.settings.defaultRestSec);
  const navigate = useNavigate();

  const [draft, setDraft] = useState<Routine>(
    () => stored ?? { id: 'r-' + uid(), name: '', items: [], createdAt: Date.now() },
  );
  const [picking, setPicking] = useState(false);
  const [dirty, setDirty] = useState(isNew);

  useEffect(() => {
    if (!isNew && !stored) navigate('/routines', { replace: true });
  }, [isNew, stored, navigate]);

  const update = (fn: (r: Routine) => Routine) => {
    setDraft(fn);
    setDirty(true);
  };
  const updateItem = (itemId: string, fn: (it: RoutineItem) => RoutineItem) =>
    update((r) => ({ ...r, items: r.items.map((it) => (it.id === itemId ? fn(it) : it)) }));

  const maps = useMaps();
  const [reordering, setReordering] = useState(false);
  const ssInfo = useMemo(() => supersetInfo(draft.items), [draft.items]);

  const save = () => {
    const r = { ...draft, name: draft.name.trim() || '새 루틴' };
    saveRoutine(r);
    setDirty(false);
    return r;
  };

  return (
    <div className="page">
      <div className="page-head">
        <button
          className="icon-btn"
          onClick={async () => {
            if (
              !dirty ||
              (await ask({ title: '저장하지 않고 나갈까요?', message: '바꾼 내용이 사라져요.', ok: '나가기', cancel: '계속 편집', danger: true }))
            )
              navigate(-1);
          }}
          aria-label="뒤로"
        >
          <Icon name="back" />
        </button>
        <h1 className="small">{isNew ? '새 루틴' : draft.programOnly ? '프로그램 하루 운동' : '루틴 편집'}</h1>
        <button
          className="btn primary sm"
          onClick={() => {
            save();
            // 프로그램에서 들어왔으면 프로그램으로 돌아감
            if (draft.programOnly) navigate(-1);
            else navigate('/routines', { replace: true });
          }}
        >
          저장
        </button>
      </div>

      <input
        value={draft.name}
        onChange={(e) => update((r) => ({ ...r, name: e.target.value }))}
        placeholder="루틴 이름 (예: 등·이두 데이)"
        style={{ fontSize: 18, fontWeight: 700, background: 'var(--surface)', marginBottom: 14 }}
        autoFocus={isNew}
      />

      {socialReady && !draft.programOnly && (
        <button
          className="card row"
          style={{ width: '100%', gap: 10, textAlign: 'left', padding: '10px 14px', marginTop: -4 }}
          role="switch"
          aria-checked={!!draft.shared}
          onClick={() => update((r) => ({ ...r, shared: r.shared ? undefined : true }))}
        >
          <Icon name="users" size={18} />
          <span className="grow">
            <span className="small" style={{ fontWeight: 600 }}>
              {draft.shared ? '친구에게 공유' : '비공개'}
            </span>
            <span className="tiny faint" style={{ display: 'block' }}>
              {draft.shared ? '친구가 내 프로필에서 이 루틴을 볼 수 있어요' : '나만 보는 루틴이에요'}
            </span>
          </span>
          <span className={'switch' + (draft.shared ? ' on' : '')} aria-hidden="true" />
        </button>
      )}

      {draft.programOnly && (
        <div className="row tiny muted" style={{ margin: '-6px 2px 12px', gap: 8 }}>
          <span className="grow">프로그램에서 만든 하루 운동이라 루틴 목록에는 안 보여요.</span>
          <button className="btn ghost sm" onClick={() => update((r) => ({ ...r, programOnly: undefined }))}>
            루틴 목록에도 추가
          </button>
        </div>
      )}

      <RoutineSummary r={draft} />

      {draft.items.length > 1 && (
        <div className="section-title" style={{ marginTop: 0 }}>
          운동 {draft.items.length}개
          <button className="btn ghost sm" onClick={() => setReordering(true)}>
            <Icon name="sort" size={16} /> 순서 변경
          </button>
        </div>
      )}
      {draft.items.map((it, i) => (
        <RoutineItemCard
          key={it.id}
          item={it}
          ss={ssInfo.get(it.id)}
          onLinkNext={(k) => update((r) => ({ ...r, items: linkWithNext(r.items, it.id, k) }))}
          onSetKind={(k) => update((r) => ({ ...r, items: setGroupKind(r.items, it.id, k) }))}
          onUnlink={() => update((r) => ({ ...r, items: unlinkSuperset(r.items, it.id) }))}
          first={i === 0}
          last={i === draft.items.length - 1}
          onChange={(fn) => updateItem(it.id, fn)}
          onMove={(dir) =>
            update((r) => {
              const items = [...r.items];
              const j = i + dir;
              [items[i], items[j]] = [items[j], items[i]];
              return { ...r, items: normalizeSupersets(items) };
            })
          }
          onRemove={() => update((r) => ({ ...r, items: normalizeSupersets(r.items.filter((x) => x.id !== it.id)) }))}
          onReorder={() => setReordering(true)}
        />
      ))}

      {reordering && (
        <ReorderSheet
          items={draft.items.map((it) => {
            const v = it.variantId ? maps.v.get(it.variantId) : undefined;
            return { id: it.id, title: maps.ex.get(it.exerciseId)?.name ?? '운동', sub: `${it.sets.length}세트 · ${v ? variantName(v) : '운동할 때 고르기'}` };
          })}
          onSave={(ids) =>
            update((r) => {
              const byId = new Map(r.items.map((x) => [x.id, x]));
              return { ...r, items: normalizeSupersets(ids.map((id) => byId.get(id)!).filter(Boolean)) };
            })
          }
          onClose={() => setReordering(false)}
        />
      )}

      <button className="btn soft block" onClick={() => setPicking(true)}>
        <Icon name="plus" size={18} /> 운동 추가
      </button>

      {!isNew && (
        <>
          <button
            className="btn primary block"
            style={{ marginTop: 10 }}
            disabled={!!active || draft.items.length === 0}
            onClick={() => {
              const r = save();
              startWorkout({ routineId: r.id });
              navigate('/workout');
            }}
          >
            <Icon name="play" size={16} /> 이 루틴으로 운동 시작
          </button>
          <button
            className="btn danger block"
            style={{ marginTop: 10 }}
            onClick={async () => {
              if (await ask({ title: '루틴 삭제', message: '이 루틴을 삭제할까요? 지난 운동 기록은 남아 있어요.', ok: '삭제', danger: true })) {
                deleteRoutine(draft.id);
                if (draft.programOnly) navigate(-1);
                else navigate('/routines', { replace: true });
              }
            }}
          >
            루틴 삭제
          </button>
        </>
      )}

      {picking && (
        <ExercisePicker
          onClose={() => setPicking(false)}
          onPick={(ids) => {
            const vs = useStore.getState().variants;
            update((r) => ({
              ...r,
              items: [
                ...r.items,
                ...ids.map((exerciseId) => {
                  // 기구가 하나뿐이거나 프리웨이트만 있으면 기본값으로, 머신이 섞여 있으면 "운동할 때 고르기"
                  const variantId = defaultVariantId(vs.filter((v) => v.exerciseId === exerciseId && !v.archived));
                  return {
                    id: uid(),
                    exerciseId,
                    variantId,
                    restSec: defaultRest,
                    sets: Array.from({ length: 3 }, () => ({ weight: null, reps: null, time: null })),
                  };
                }),
              ],
            }));
          }}
        />
      )}
    </div>
  );
}

function RoutineItemCard({
  item,
  ss,
  onLinkNext,
  onSetKind,
  onUnlink,
  first,
  last,
  onChange,
  onMove,
  onRemove,
  onReorder,
}: {
  item: RoutineItem;
  ss?: SupersetInfo;
  onLinkNext: (kind: GroupKind) => void;
  onSetKind: (kind: GroupKind) => void;
  onUnlink: () => void;
  first: boolean;
  last: boolean;
  onChange: (fn: (it: RoutineItem) => RoutineItem) => void;
  onMove: (dir: -1 | 1) => void;
  onRemove: () => void;
  onReorder: () => void;
}) {
  const maps = useMaps();
  const gyms = useStore((s) => s.gyms);
  const exercise = maps.ex.get(item.exerciseId);
  const variant = item.variantId ? maps.v.get(item.variantId) : undefined;
  const track = exercise?.track ?? 'weight';
  const [menu, setMenu] = useState(false);
  const [restMenu, setRestMenu] = useState(false);
  const [pickVariant, setPickVariant] = useState(false);
  const [replacing, setReplacing] = useState(false);
  const [setMenuAt, setSetMenuAt] = useState<number | null>(null);
  // 세트 번호: 워밍업 W, 드롭은 앞 세트 번호에 붙임(2D), 나머지 1부터
  let no = 0;
  const labels = item.sets.map((s) => (s.kind === 'warmup' ? 'W' : s.kind === 'drop' ? `${Math.max(no, 1)}D` : String(++no)));
  const setSets = (fn: (sets: PlannedSet[]) => PlannedSet[]) => onChange((it) => ({ ...it, sets: fn(it.sets) }));

  /** 다른 운동으로 교체: 세트 수·횟수·휴식은 유지, 무게는 기구가 달라지므로 비움 */
  const replaceWith = (exerciseId: string) => {
    const vs = useStore.getState().variants.filter((v) => v.exerciseId === exerciseId && !v.archived);
    onChange((it) => ({
      ...it,
      exerciseId,
      variantId: defaultVariantId(vs),
      sets: it.sets.map((s) => ({ ...s, weight: null })),
    }));
  };

  return (
    <div className={'ex-card' + (ss ? ' superset ' + ss.kind + (ss.pos < ss.size - 1 ? ' ss-open' : '') + (ss.pos > 0 ? ' ss-cont' : '') : '')}>
      {ss && (
        <div className="ss-badge">
          {ss.label} {ss.letter} · {ss.pos + 1}/{ss.size}
          {ss.pos < ss.size - 1 ? ' · 쉬지 않고 다음 운동으로' : ' · 한 바퀴 끝나면 휴식'}
        </div>
      )}
      <div className="ex-card-head">
        <div className="grow">
          <div className="ex-name">{exercise?.name}</div>
          <div className="variant-row">
            <button className="variant-btn" onClick={() => setPickVariant(true)}>
              <Icon name="swap" size={15} />
              <span>{variant ? variantName(variant, gyms) : '운동할 때 고르기'}</span>
            </button>
            <GripChip
              grip={item.grip}
              hint={`${exercise?.name ?? ''} 그립`}
              onChange={(g) =>
                onChange((it) => {
                  const { grip: _old, ...rest } = it;
                  return g ? { ...rest, grip: g } : rest;
                })
              }
            />
          </div>
        </div>
        <button className="icon-btn" onClick={() => setMenu(true)} aria-label="메뉴">
          <Icon name="more" />
        </button>
      </div>
      <table className="sets">
        <thead>
          <tr>
            <th style={{ width: 40 }}>세트</th>
            {track === 'weight' && <th>목표 {unitLabel(variant?.unit)}</th>}
            {track !== 'time' && <th>목표 회</th>}
            {track === 'time' && <th>목표 시간</th>}
            <th style={{ width: 42 }} />
          </tr>
        </thead>
        <tbody>
          {item.sets.map((s, i) => {
            const setAt = (patch: Partial<typeof s>) =>
              onChange((it) => ({ ...it, sets: it.sets.map((x, j) => (j === i ? { ...x, ...patch } : x)) }));
            return (
              <tr key={i} className={s.kind === 'drop' ? 'drop-row' : ''}>
                <td>
                  <SetNoButton s={s} label={labels[i]} onClick={() => setSetMenuAt(i)} />
                </td>
                {track === 'weight' && (
                  <td>
                    <NumInput
                      value={s.weight}
                      placeholder={
                        s.kind === 'drop' && variant
                          ? (() => {
                              const w = dropWeight(item.sets[i - 1]?.weight, variant.unit);
                              return w != null ? String(w) : '-';
                            })()
                          : variant
                            ? '-'
                            : '기구별'
                      }
                      onChange={(v) => setAt({ weight: v })}
                    />
                  </td>
                )}
                {track !== 'time' && (
                  <td>
                    <NumInput value={s.reps} decimal={false} placeholder="-" onChange={(v) => setAt({ reps: v })} />
                  </td>
                )}
                {track === 'time' && (
                  <td>
                    <TimeInput value={s.time} onChange={(v) => setAt({ time: v })} />
                  </td>
                )}
                <td>
                  <button
                    className="icon-btn"
                    style={{ width: 34, height: 34 }}
                    onClick={() => onChange((it) => ({ ...it, sets: it.sets.filter((_, j) => j !== i) }))}
                    aria-label="세트 삭제"
                  >
                    <Icon name="x" size={16} />
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {!variant && track === 'weight' && (
        <div className="tiny faint" style={{ padding: '0 6px' }}>
          기구를 정하지 않으면 목표 무게 대신 그날 고른 기구의 지난 무게가 힌트로 보여요.
        </div>
      )}
      <div className="ex-foot">
        <button
          className="btn sm"
          onClick={() =>
            onChange((it) => {
              // 드롭 세트 뒤에 추가하면 드롭 전 본 세트를 복사 (종류는 일반)
              const base = [...it.sets].reverse().find((x) => x.kind !== 'drop') ?? it.sets[it.sets.length - 1];
              const next: PlannedSet = base ? { weight: base.weight, reps: base.reps, time: base.time } : { weight: null, reps: null, time: null };
              if (base?.kind && base.kind !== 'drop') next.kind = base.kind;
              return { ...it, sets: [...it.sets, next] };
            })
          }
        >
          <Icon name="plus" size={16} /> 세트 추가
        </button>
        <button className="btn sm" onClick={() => setRestMenu(true)}>
          <Icon name="timer" size={16} /> {fmtRest(item.restSec)}
        </button>
      </div>

      {menu && (
        <ActionSheet
          title={exercise?.name ?? ''}
          onClose={() => setMenu(false)}
          actions={[
            { label: '운동 바꾸기', onClick: () => setReplacing(true) },
            ...groupMenuActions(ss, !last, { link: onLinkNext, setKind: onSetKind, unlink: onUnlink }),
            ...(!(first && last) ? [{ label: '순서 바꾸기…', onClick: onReorder }] : []),
            ...(!first ? [{ label: '위로 이동', onClick: () => onMove(-1) }] : []),
            ...(!last ? [{ label: '아래로 이동', onClick: () => onMove(1) }] : []),
            { label: '운동 삭제', danger: true, onClick: onRemove },
          ]}
        />
      )}
      {restMenu && (
        <RestPicker value={item.restSec} onPick={(sec) => onChange((it) => ({ ...it, restSec: sec }))} onClose={() => setRestMenu(false)} />
      )}
      {setMenuAt != null && item.sets[setMenuAt] && (
        <ActionSheet
          title={`세트 ${labels[setMenuAt]}`}
          onClose={() => setSetMenuAt(null)}
          actions={[
            ...setTypeActions(item.sets[setMenuAt], (n) => setSets((sets) => sets.map((x, j) => (j === setMenuAt ? n : x)))),
            ...(item.sets[setMenuAt].kind !== 'warmup'
              ? [
                  {
                    label: '이 세트 뒤에 드롭 세트 추가',
                    onClick: () =>
                      setSets((sets) => {
                        let j = setMenuAt;
                        while (sets[j + 1]?.kind === 'drop') j++;
                        const out = [...sets];
                        out.splice(j + 1, 0, { weight: null, reps: sets[j]?.reps ?? null, time: null, kind: 'drop' });
                        return out;
                      }),
                  },
                ]
              : []),
            { label: '세트 삭제', danger: true, onClick: () => setSets((sets) => sets.filter((_, j) => j !== setMenuAt)) },
          ]}
        />
      )}
      {replacing && (
        <ExercisePicker
          single
          title={`${exercise?.name ?? '운동'} 대신 할 운동`}
          excludeId={item.exerciseId}
          onPick={([id]) => id && replaceWith(id)}
          onClose={() => setReplacing(false)}
        />
      )}
      {pickVariant && (
        <VariantPicker
          exerciseId={item.exerciseId}
          currentId={item.variantId}
          gymId={null}
          allowNone
          onPick={(vid) =>
            onChange((it) => ({
              ...it,
              variantId: vid,
              // 기구가 바뀌면 목표 무게는 의미가 달라지므로 비웁니다.
              sets: vid !== it.variantId ? it.sets.map((x) => ({ ...x, weight: null })) : it.sets,
            }))
          }
          onClose={() => setPickVariant(false)}
        />
      )}
    </div>
  );
}
