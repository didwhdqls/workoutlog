import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { ask, askText, notify } from '../components/Dialog';
import { ExercisePicker } from '../components/ExercisePicker';
import { GripChip, gripText, withRo } from '../components/GripPicker';
import { Icon } from '../components/Icon';
import { NumInput, TimeInput } from '../components/NumInput';
import { ReorderSheet } from '../components/ReorderSheet';
import { RirChip, RirSheet } from '../components/RirSheet';
import { rirBase, rirOf } from '../lib/rir';
import { RestPicker } from '../components/RestPicker';
import { ActionSheet } from '../components/Sheet';
import { VariantForm } from '../components/VariantForm';
import { VariantPicker } from '../components/VariantPicker';
import { UnitSwitch } from '../components/UnitSwitch';
import { WhenSheet, whenText } from '../components/WhenSheet';
import { dropWeight, findPrevious, isPerSide, loadMode } from '../lib/stats';
import { unlockAudio } from '../lib/sound';
import { groupMenuActions, supersetInfo, type SupersetInfo } from '../lib/superset';
import { fmtDuration, fmtNum, fmtRest, fmtShortDate, variantName } from '../lib/util';
import { useMaps, useStore } from '../store';
import type { SetEntry, Workout, WorkoutExercise } from '../types';
import { SetNoButton, setTypeActions } from '../components/SetType';


export function Elapsed({ since }: { since: number }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return <span className="tnum">{fmtDuration((now - since) / 1000)}</span>;
}

/** 진행 중 운동의 시간: 지금 하는 중이면 경과 시간, 지난 날짜로 기록 중이면 그 날짜 */
export function ActiveTime({ w }: { w: Pick<Workout, 'startedAt' | 'endedAt'> }) {
  return w.endedAt != null ? <span>{whenText(w.startedAt, w.endedAt)}</span> : <Elapsed since={w.startedAt} />;
}

export function ActiveWorkout() {
  const active = useStore((s) => s.active);
  const gyms = useStore((s) => s.gyms);
  const renameActive = useStore((s) => s.renameActive);
  const addExercises = useStore((s) => s.addExercises);
  const setActiveGym = useStore((s) => s.setActiveGym);
  const addGym = useStore((s) => s.addGym);
  const finishWorkout = useStore((s) => s.finishWorkout);
  const setActiveBodyweight = useStore((s) => s.setActiveBodyweight);
  const discardWorkout = useStore((s) => s.discardWorkout);
  const navigate = useNavigate();
  const [picking, setPicking] = useState(false);
  const [gymMenu, setGymMenu] = useState(false);
  const [whenOpen, setWhenOpen] = useState(false);
  const setActiveTime = useStore((s) => s.setActiveTime);
  const [reordering, setReordering] = useState(false);
  const reorderEntries = useStore((s) => s.reorderEntries);
  const maps = useMaps();
  const ssInfo = useMemo(() => supersetInfo(active?.exercises ?? []), [active?.exercises]);
  // 완료 직후 기록 화면으로 가는 중이면 홈으로 튕기지 않게
  const finishing = useRef(false);

  if (!active) return finishing.current ? null : <Navigate to="/" replace />;
  const past = active.endedAt != null;
  const gym = gyms.find((g) => g.id === active.gymId);
  // 맨몸·어시스트 운동이 있으면 체중이 볼륨에 필요
  const needsBw = active.exercises.some(
    (e) => loadMode(e, maps.ex.get(e.exerciseId), e.variantId ? maps.v.get(e.variantId) : undefined) !== 'external',
  );

  const askBodyweight = async () => {
    const v = await askText({
      title: past ? '그날 체중' : '오늘 체중',
      message: '풀업·딥스 같은 맨몸 운동 볼륨(체중 × 횟수)에 써요. 다음 운동엔 이 값이 미리 채워져요.',
      value: active.bodyweightKg ? String(active.bodyweightKg) : '',
      placeholder: '예: 72.5',
      ok: '저장',
      allowEmpty: true,
      decimal: true,
    });
    if (v === null) return;
    const n = Number(v.replace(',', '.').replace(/[^0-9.]/g, ''));
    setActiveBodyweight(v.trim() && Number.isFinite(n) && n > 20 && n < 300 ? Math.round(n * 10) / 10 : null);
  };

  const finish = async () => {
    const pending = active.exercises.reduce((n, e) => n + e.sets.filter((s) => !s.done).length, 0);
    const doneCount = active.exercises.reduce((n, e) => n + e.sets.filter((s) => s.done).length, 0);
    if (doneCount === 0) {
      const ok = await ask({
        title: '완료한 세트가 없어요',
        message: '이 운동을 기록하지 않고 닫을까요?',
        ok: '기록 없이 닫기',
        cancel: '계속하기',
        danger: true,
      });
      if (ok) {
        discardWorkout();
        navigate('/', { replace: true });
      }
      return;
    }
    if (
      pending > 0 &&
      !(await ask({
        title: '운동을 끝낼까요?',
        message: `체크하지 않은 세트 ${pending}개는 저장되지 않아요.`,
        ok: '운동 끝내기',
        cancel: '계속하기',
      }))
    )
      return;
    finishing.current = true;
    const id = finishWorkout();
    if (id) navigate(`/history/${id}?done=1`, { replace: true });
    else finishing.current = false;
  };

  // 남은 세트를 한 번에 완료로 (빈 칸은 지난 기록·위 세트 값으로 채움, 채울 값이 없는 세트는 그대로)
  const pendingCount = active.exercises.reduce((n, e) => n + e.sets.filter((s) => !s.done).length, 0);
  const completeAll = async () => {
    const ok = await ask({
      title: '모든 세트를 완료할까요?',
      message: `체크하지 않은 세트 ${pendingCount}개를 완료로 표시해요. 빈 칸은 지난 기록 값으로 채워져요.`,
      ok: '전체 완료',
      cancel: '취소',
    });
    if (!ok) return;
    const st = useStore.getState;
    let skipped = 0;
    for (const e of st().active?.exercises ?? []) {
      for (const s of e.sets) {
        if (s.done) continue;
        st().toggleSet(e.id, s.id);
        const now = st().active?.exercises.find((x) => x.id === e.id)?.sets.find((x) => x.id === s.id);
        if (now?.done && now.weight == null && now.reps == null && now.time == null) {
          st().toggleSet(e.id, s.id);
          skipped++;
        }
      }
    }
    if (skipped) await notify('일부 세트는 비워 뒀어요', `값을 채울 수 없는 세트 ${skipped}개는 완료하지 않았어요. 무게·횟수를 적고 체크해 주세요.`);
  };

  const cancelWorkout = async () => {
    const ok = await ask({
      title: '운동을 취소할까요?',
      message: '입력한 내용이 모두 사라지고 기록에 남지 않아요.',
      ok: '운동 취소',
      cancel: '계속하기',
      danger: true,
    });
    if (ok) {
      discardWorkout();
      navigate('/', { replace: true });
    }
  };

  return (
    <div className="page">
      <div className="page-head">
        <button className="icon-btn" onClick={() => navigate(-1)} aria-label="최소화">
          <Icon name="down" />
        </button>
        <div className="grow">
          <input
            value={active.name}
            onChange={(e) => renameActive(e.target.value)}
            style={{ background: 'transparent', padding: '2px 0', fontSize: 17, fontWeight: 700 }}
            aria-label="운동 이름"
          />
          <button className="tiny muted when-btn" onClick={() => setWhenOpen(true)} aria-label="운동 날짜·시간 바꾸기">
            {active.endedAt == null && <span>오늘 · </span>}
            <ActiveTime w={active} />
            <Icon name="down" size={12} />
          </button>
        </div>
        <button className="btn ok sm" onClick={finish}>
          완료
        </button>
      </div>

      <div className="chips" style={{ marginBottom: 12 }}>
        <button className="chip" onClick={() => setGymMenu(true)}>
          <Icon name="pin" size={15} />
          {gym ? gym.name : '헬스장 선택'}
          <Icon name="down" size={14} />
        </button>
        <button
          className="chip"
          onClick={askBodyweight}
          style={needsBw && !active.bodyweightKg ? { color: 'var(--warn)', borderColor: 'var(--warn)' } : undefined}
        >
          <Icon name="scale" size={15} />
          {active.bodyweightKg ? `체중 ${active.bodyweightKg}kg` : past ? '그날 체중' : '오늘 체중'}
        </button>
      </div>
      {!gym && gyms.length === 0 && (
        <p className="tiny faint" style={{ margin: '-6px 2px 12px' }}>
          헬스장을 정해 두면 그곳에서 쓰던 기구를 자동으로 골라 줘요.
        </p>
      )}

      {active.exercises.length > 1 && (
        <div className="section-title" style={{ marginTop: 0 }}>
          운동 {active.exercises.length}개
          <button className="btn ghost sm" onClick={() => setReordering(true)}>
            <Icon name="sort" size={16} /> 순서 변경
          </button>
        </div>
      )}
      {active.exercises.map((e, i) => (
        <ExerciseCard
          key={e.id}
          entry={e}
          ss={ssInfo.get(e.id)}
          index={i}
          total={active.exercises.length}
          gymId={active.gymId}
          bw={active.bodyweightKg ?? null}
          onAskBw={askBodyweight}
          onReorder={() => setReordering(true)}
        />
      ))}
      {reordering && (
        <ReorderSheet
          items={active.exercises.map((e) => {
            const v = e.variantId ? maps.v.get(e.variantId) : undefined;
            const done = e.sets.filter((s) => s.done).length;
            return {
              id: e.id,
              title: maps.ex.get(e.exerciseId)?.name ?? '운동',
              sub: `${done}/${e.sets.length}세트 완료 · ${v ? variantName(v, gyms) : '기구 미지정'}`,
            };
          })}
          onSave={reorderEntries}
          onClose={() => setReordering(false)}
        />
      )}

      {active.exercises.length === 0 && (
        <div className="empty">
          아직 운동이 없어요.
          <br />
          아래 버튼으로 {past ? '그날 한' : '오늘 할'} 운동을 추가하세요.
        </div>
      )}

      <button className="btn soft block" style={{ marginTop: 4 }} onClick={() => setPicking(true)}>
        <Icon name="plus" size={18} /> 운동 추가
      </button>
      {pendingCount > 0 && (
        <button className="btn soft block" style={{ marginTop: 10 }} onClick={() => void completeAll()}>
          <Icon name="check" size={18} /> 모든 세트 완료 ({pendingCount})
        </button>
      )}
      <button className="btn danger block" style={{ marginTop: 10 }} onClick={cancelWorkout}>
        운동 취소
      </button>

      {picking && <ExercisePicker onPick={addExercises} onClose={() => setPicking(false)} />}
      {whenOpen && (
        <WhenSheet
          title="언제 한 운동인가요?"
          initial={{ startedAt: active.startedAt, endedAt: active.endedAt ?? null }}
          onConfirm={(s, e) => {
            setActiveTime(s, e);
            setWhenOpen(false);
          }}
          onClose={() => setWhenOpen(false)}
        />
      )}
      {gymMenu && (
        <ActionSheet
          title="오늘 운동하는 헬스장"
          onClose={() => setGymMenu(false)}
          actions={[
            ...gyms.map((g) => ({ label: g.name, active: g.id === active.gymId, onClick: () => setActiveGym(g.id) })),
            { label: '선택 안 함', active: active.gymId == null, onClick: () => setActiveGym(null) },
            {
              label: '+ 새 헬스장 추가',
              onClick: async () => {
                const name = await askText({ title: '새 헬스장', placeholder: '예: 회사 앞 OO짐', ok: '추가' });
                if (name) setActiveGym(addGym(name));
              },
            },
          ]}
        />
      )}
    </div>
  );
}


function ExerciseCard({
  entry,
  ss,
  index,
  total,
  gymId,
  bw,
  onAskBw,
  onReorder,
}: {
  entry: WorkoutExercise;
  /** 슈퍼세트로 묶여 있으면 그 정보 */
  ss?: SupersetInfo;
  index: number;
  total: number;
  gymId: string | null;
  bw: number | null;
  onAskBw: () => void;
  onReorder: () => void;
}) {
  const maps = useMaps();
  const allWorkouts = useStore((s) => s.workouts);
  // 지난 날짜로 기록 중이면 그날 이전 기록만 '이전 기록'으로 봄
  const before = useStore((s) => (s.active?.endedAt != null ? s.active.startedAt : null));
  const workouts = useMemo(
    () => (before == null ? allWorkouts : allWorkouts.filter((w) => w.startedAt < before)),
    [allWorkouts, before],
  );
  const gyms = useStore((s) => s.gyms);
  const a = useStore.getState;
  const exercise = maps.ex.get(entry.exerciseId);
  const variant = entry.variantId ? maps.v.get(entry.variantId) : undefined;
  const track = exercise?.track ?? 'weight';
  const unit = variant?.unit ?? 'kg';
  const perSide = isPerSide(exercise ?? entry.exerciseId, variant);
  const mode = loadMode(entry, exercise, variant);

  const [menu, setMenu] = useState(false);
  const [restMenu, setRestMenu] = useState(false);
  const [pickVariant, setPickVariant] = useState(false);
  const [editVariant, setEditVariant] = useState(false);
  const [setMenuFor, setSetMenuFor] = useState<SetEntry | null>(null);
  const [rirFor, setRirFor] = useState<string | null>(null);
  // 추정 RIR 기준 (이 운동을 시작한 시각 이전 기록으로)
  const startedAt = useStore((s) => s.active?.startedAt ?? null);
  const rirB = useMemo(
    () => (track === 'weight' ? rirBase(allWorkouts, entry.exerciseId, entry.variantId, entry.grip, startedAt ?? Date.now()) : null),
    [track, allWorkouts, entry.exerciseId, entry.variantId, entry.grip, startedAt],
  );
  const colCount = 3 + (track === 'weight' ? 1 : 0) + 1;
  const [replacing, setReplacing] = useState(false);

  const replaceWith = async (exerciseId: string) => {
    const done = entry.sets.filter((s) => s.done).length;
    if (
      done > 0 &&
      !(await ask({
        title: '운동 바꾸기',
        message: `완료한 ${done}세트는 ${exercise?.name ?? '지금 운동'} 기록으로 남기고, 바로 아래에 새 운동을 추가할게요.`,
        ok: '바꾸기',
      }))
    )
      return;
    a().replaceEntry(entry.id, exerciseId);
  };
  const [showNote, setShowNote] = useState(!!entry.note);

  // 루틴으로 하는 중이면 그 루틴으로 했던 기록을 먼저
  const routineId = useStore((s) => s.active?.routineId ?? null);
  const routineName = useStore((s) => (routineId ? s.routines.find((r) => r.id === routineId)?.name : undefined));
  const prev = useMemo(
    () => findPrevious(workouts, entry.exerciseId, entry.variantId, entry.grip, routineId),
    [workouts, entry.exerciseId, entry.variantId, entry.grip, routineId],
  );
  const prevSets = prev?.entry.sets.filter((s) => s.done) ?? [];

  // 세트 번호: 워밍업은 W, 드롭 세트는 앞 세트 번호에 붙임(2D), 나머지는 1부터
  let n = 0;
  const labels = entry.sets.map((s) => (s.kind === 'warmup' ? 'W' : s.kind === 'drop' ? `${Math.max(n, 1)}D` : String(++n)));

  // 무게 힌트 (회색 글씨): 지난번 같은 세트 → 바로 위 세트 → 지난번 마지막 세트.
  // 드롭 세트는 지난번에도 그 자리가 드롭이었으면 그 값, 아니면 바로 앞 세트(입력값 또는 힌트)의 약 80%
  const lastPrev = prevSets[prevSets.length - 1];
  const hintW: (number | null)[] = [];
  const hintR: (number | null)[] = [];
  entry.sets.forEach((s, i) => {
    const p = prevSets[i];
    const above = entry.sets[i - 1];
    const aboveW = above ? (above.weight ?? hintW[i - 1]) : null;
    const aboveR = above ? (above.reps ?? hintR[i - 1]) : null;
    if (s.kind === 'drop') {
      const same = p?.kind === 'drop' ? p : undefined;
      hintW.push(same?.weight ?? dropWeight(aboveW, unit) ?? null);
      hintR.push(same?.reps ?? aboveR ?? null);
    } else {
      hintW.push(p?.weight ?? above?.weight ?? lastPrev?.weight ?? null);
      hintR.push(p?.reps ?? above?.reps ?? lastPrev?.reps ?? null);
    }
  });

  const check = (s: SetEntry) => {
    unlockAudio();
    const nowDone = a().toggleSet(entry.id, s.id);
    // 바로 다음이 아직 안 한 드롭 세트면 쉬지 않고 이어서 하므로 휴식 타이머를 띄우지 않음
    const next = entry.sets[entry.sets.indexOf(s) + 1];
    if (nowDone && next?.kind === 'drop' && !next.done) {
      a().stopRest();
      return;
    }
    let restSec = entry.restSec;
    let restLabel = exercise?.name ?? '';
    if (nowDone && ss) {
      // 슈퍼세트: 같은 바퀴(같은 세트 번호)에 아직 안 한 다음 운동이 있으면 쉬지 않고 그 운동으로
      const list = a().active?.exercises ?? [];
      const k = entry.sets.indexOf(s);
      const nextEx = ss.members
        .slice(ss.pos + 1)
        .map((id) => list.find((x) => x.id === id))
        .find((x) => x && x.sets[k] && !x.sets[k].done);
      if (nextEx) {
        a().stopRest();
        document.getElementById('ex-' + nextEx.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
      // 한 바퀴 끝: 묶음 마지막 운동의 휴식 시간으로 쉼
      const lastEx = list.find((x) => x.id === ss.members[ss.size - 1]);
      if (lastEx) restSec = lastEx.restSec;
      restLabel = `${ss.label} ${ss.letter}`;
    }
    // 지난 날짜 기록은 몰아서 적는 중이라 휴식 타이머를 띄우지 않음
    if (nowDone && restSec > 0 && a().active?.endedAt == null) a().startRest(restSec, restLabel);
  };

  /** 마지막 세트 빼기. 완료한 세트면 한 번 물어봄 */
  const removeLastSet = async () => {
    const last = entry.sets[entry.sets.length - 1];
    if (!last || entry.sets.length <= 1) return;
    if (last.done && !(await ask({ title: '완료한 세트예요', message: '마지막 세트를 지울까요?', ok: '지우기', danger: true }))) return;
    a().removeSet(entry.id, last.id);
  };

  const fillFromPrev = (s: SetEntry, p: SetEntry) => a().updateSet(entry.id, s.id, { weight: p.weight, reps: p.reps, time: p.time });

  return (
    <div
      id={'ex-' + entry.id}
      className={'ex-card' + (ss ? ' superset ' + ss.kind + (ss.pos < ss.size - 1 ? ' ss-open' : '') + (ss.pos > 0 ? ' ss-cont' : '') : '')}
    >
      {ss && (
        <div className="ss-badge">
          {ss.label} {ss.letter} · {ss.pos + 1}/{ss.size}
          {ss.pos < ss.size - 1 ? ' · 쉬지 않고 다음 운동으로' : ' · 한 바퀴 끝나면 휴식'}
        </div>
      )}
      <div className="ex-card-head">
        <div className="grow">
          <div className="ex-name">{exercise?.name ?? '삭제된 운동'}</div>
          <div className="variant-row">
            <button className={'variant-btn' + (variant ? '' : ' unset')} onClick={() => setPickVariant(true)}>
              <Icon name="swap" size={15} />
              <span>{variant ? variantName(variant, gyms) : '어떤 기구인가요? 선택'}</span>
            </button>
            <GripChip grip={entry.grip} onChange={(g) => a().setEntryGrip(entry.id, g)} hint={`${exercise?.name ?? ''} 그립`} />
          </div>
        </div>
        <button className="icon-btn" onClick={() => setMenu(true)} aria-label="운동 메뉴">
          <Icon name="more" />
        </button>
      </div>

      {variant?.memo && (
        <button className="memo-line" onClick={() => setEditVariant(true)}>
          <Icon name="settings" size={14} />
          <span className="grow">{variant.memo}</span>
        </button>
      )}
      {prev && (
        <div className="tiny faint" style={{ padding: '4px 6px 0' }}>
          {prev.sameRoutine ? `${routineName ?? '이 루틴'} 루틴 · ` : ''}이 기구{entry.grip ? ` · ${gripText(entry.grip)}` : ''} 지난 기록 ·{' '}
          {fmtShortDate(prev.workout.startedAt)}
        </div>
      )}
      {!bw && loadMode(entry, exercise, variant) !== 'external' && (
        <button className="tiny" style={{ display: 'block', padding: '4px 6px 0', color: 'var(--warn)', textAlign: 'left' }} onClick={onAskBw}>
          오늘 체중을 입력하면 이 운동도 볼륨에 들어가요 ›
        </button>
      )}
      {!prev && variant && (
        <div className="tiny faint" style={{ padding: '4px 6px 0' }}>
          {entry.grip ? `이 기구 · ${withRo(gripText(entry.grip))}는 첫 기록이에요` : '이 기구로는 첫 기록이에요'}
        </div>
      )}

      <table className="sets">
        <thead>
          <tr>
            <th style={{ width: 40 }}>세트</th>
            <th>이전</th>
            {track === 'weight' && (
              <th style={{ width: 76 }} title={perSide ? '한쪽 무게로 적어요. 볼륨은 ×2로 계산돼요.' : undefined}>
                <UnitSwitch variant={variant} prefix={mode === 'assisted' ? '보조 ' : perSide && mode === 'external' ? '한쪽 ' : ''} />
              </th>
            )}
            {track !== 'time' && <th style={{ width: 76 }}>회</th>}
            {track === 'time' && <th style={{ width: 90 }}>시간</th>}
            <th style={{ width: 42 }}>
              <Icon name="check" size={14} />
            </th>
          </tr>
        </thead>
        <tbody>
          {entry.sets.map((s, i) => {
            const p = prevSets[i];
            const phW = hintW[i];
            const phR = hintR[i];
            const rir = track === 'weight' ? rirOf(rirB, s, entry.sets, entry.restSec) : null;
            return (
              <Fragment key={s.id}>
              <tr className={(s.done ? 'done' : '') + (s.kind === 'drop' ? ' drop-row' : '')}>
                <td>
                  <SetNoButton s={s} label={labels[i]} onClick={() => setSetMenuFor(s)} />
                </td>
                <td>
                  {s.kind === 'drop' && !(p?.kind === 'drop') ? (
                    <span className="prev-cell drop-hint">바로 이어서</span>
                  ) : p ? (
                    <button className="prev-cell" onClick={() => fillFromPrev(s, p)} title="이전 값 채우기">
                      {track === 'time'
                        ? fmtDuration(p.time ?? 0)
                        : track === 'reps'
                          ? `${p.reps ?? '-'}회`
                          : `${fmtNum(p.weight) || 0}×${p.reps ?? '-'}`}
                    </button>
                  ) : (
                    <span className="prev-cell">–</span>
                  )}
                </td>
                {track === 'weight' && (
                  <td>
                    <NumInput
                      value={s.weight}
                      placeholder={phW != null ? fmtNum(phW) : unit === 'level' ? '칸' : '0'}
                      onChange={(v) => a().updateSet(entry.id, s.id, { weight: v })}
                      ariaLabel={`${labels[i]}세트 무게`}
                    />
                  </td>
                )}
                {track !== 'time' && (
                  <td>
                    <NumInput
                      value={s.reps}
                      decimal={false}
                      placeholder={phR != null ? String(phR) : '0'}
                      onChange={(v) => a().updateSet(entry.id, s.id, { reps: v })}
                      ariaLabel={`${labels[i]}세트 횟수`}
                    />
                  </td>
                )}
                {track === 'time' && (
                  <td>
                    <TimeInput
                      value={s.time}
                      placeholder={p?.time != null ? fmtDuration(p.time) : '0:00'}
                      onChange={(v) => a().updateSet(entry.id, s.id, { time: v })}
                    />
                  </td>
                )}
                <td>
                  <button className={'check' + (s.done ? ' on' : '')} onClick={() => check(s)} aria-label="세트 완료">
                    <Icon name="check" size={18} stroke={2.6} />
                  </button>
                </td>
              </tr>
              {rir && (
                <tr className="rir-row">
                  <td colSpan={colCount}>
                    <RirChip r={rir} onClick={() => setRirFor(s.id)} />
                  </td>
                </tr>
              )}
              </Fragment>
            );
          })}
        </tbody>
      </table>

      {showNote && (
        <textarea
          style={{ marginTop: 6, minHeight: 50 }}
          placeholder="이 운동 메모 (예: 그립 넓게, 왼쪽 어깨 조심)"
          value={entry.note ?? ''}
          onChange={(e) => a().setEntryNote(entry.id, e.target.value)}
        />
      )}

      <div className="ex-foot">
        <button className="btn sm minus" onClick={removeLastSet} disabled={entry.sets.length <= 1} aria-label="마지막 세트 빼기">
          <Icon name="minus" size={16} />
        </button>
        <button className="btn sm" onClick={() => a().addSet(entry.id)}>
          <Icon name="plus" size={16} /> 세트 추가
        </button>
        <button className="btn sm" onClick={() => setRestMenu(true)}>
          <Icon name="timer" size={16} /> {fmtRest(entry.restSec)}
        </button>
      </div>

      {menu && (
        <ActionSheet
          title={exercise?.name ?? ''}
          onClose={() => setMenu(false)}
          actions={[
            { label: '운동 바꾸기', onClick: () => setReplacing(true) },
            { label: '기구 바꾸기', onClick: () => setPickVariant(true) },
            ...(variant ? [{ label: '기구 세팅 메모 수정', onClick: () => setEditVariant(true) }] : []),
            { label: showNote ? '메모 숨기기' : '메모 추가', onClick: () => setShowNote((v) => !v) },
            { label: `휴식 시간 (${fmtRest(entry.restSec)})`, onClick: () => setRestMenu(true) },
            ...groupMenuActions(ss, index < total - 1, {
              link: (k) => a().linkSuperset(entry.id, k),
              setKind: (k) => a().setSupersetKind(entry.id, k),
              unlink: () => a().unlinkSuperset(entry.id),
            }),
            ...(total > 1 ? [{ label: '순서 바꾸기…', onClick: onReorder }] : []),
            ...(index > 0 ? [{ label: '위로 이동', onClick: () => a().moveEntry(entry.id, -1) }] : []),
            ...(index < total - 1 ? [{ label: '아래로 이동', onClick: () => a().moveEntry(entry.id, 1) }] : []),
            {
              label: '운동 삭제',
              danger: true,
              onClick: async () => {
                if (
                  !entry.sets.some((s) => s.done) ||
                  (await ask({
                    title: `${exercise?.name ?? '운동'} 삭제`,
                    message: '완료한 세트가 있어요. 이 운동을 오늘 기록에서 뺄까요?',
                    ok: '삭제',
                    danger: true,
                  }))
                )
                  a().removeEntry(entry.id);
              },
            },
          ]}
        />
      )}
      {restMenu && (
        <RestPicker value={entry.restSec} onPick={(sec) => a().setEntryRest(entry.id, sec)} onClose={() => setRestMenu(false)} />
      )}
      {rirFor &&
        (() => {
          const s = entry.sets.find((x) => x.id === rirFor);
          const r = s && rirOf(rirB, s, entry.sets, entry.restSec);
          if (!s || !r) return null;
          return (
            <RirSheet
              set={s}
              r={r}
              base={rirB}
              unit={unit}
              onPick={(v) => {
                a().updateSet(entry.id, s.id, { rpe: v, rir: undefined });
                setRirFor(null);
              }}
              onClose={() => setRirFor(null)}
            />
          );
        })()}
      {setMenuFor && (
        <ActionSheet
          title={`세트 ${labels[entry.sets.indexOf(setMenuFor)] ?? ''}`}
          onClose={() => setSetMenuFor(null)}
          actions={[
            ...setTypeActions(setMenuFor, (n) => a().updateSet(entry.id, setMenuFor.id, { kind: n.kind, tags: n.tags })),
            ...(setMenuFor.kind !== 'warmup'
              ? [{ label: '이 세트 뒤에 드롭 세트 추가', onClick: () => a().addDropSet(entry.id, setMenuFor.id) }]
              : []),
            { label: '세트 삭제', danger: true, onClick: () => a().removeSet(entry.id, setMenuFor.id) },
          ]}
        />
      )}
      {replacing && (
        <ExercisePicker
          single
          title={`${exercise?.name ?? '운동'} 대신 할 운동`}
          excludeId={entry.exerciseId}
          onPick={([id]) => id && void replaceWith(id)}
          onClose={() => setReplacing(false)}
        />
      )}
      {pickVariant && (
        <VariantPicker
          exerciseId={entry.exerciseId}
          currentId={entry.variantId}
          gymId={gymId}
          onPick={(id) => a().setEntryVariant(entry.id, id)}
          onClose={() => setPickVariant(false)}
        />
      )}
      {editVariant && variant && (
        <VariantForm exerciseId={entry.exerciseId} variant={variant} onClose={() => setEditVariant(false)} />
      )}
    </div>
  );
}
