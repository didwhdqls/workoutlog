import { uid } from './util';

/**
 * 묶음 세트: 이어진 운동들을 같은 superset 값으로 묶습니다.
 * - 슈퍼세트: 서로 다른 부위(예: 이두 + 삼두)
 * - 컴파운드 세트: 같은 부위(예: 오버헤드 익스텐션 + 푸시다운)
 * 둘 다 한 세트씩 번갈아 하고, 한 바퀴(묶음의 마지막 운동)를 끝낸 뒤에 쉽니다. 차이는 이름뿐입니다.
 * 묶음은 항상 목록에서 붙어 있어야 하고 2개 이상이어야 해서, 순서를 바꾸거나 지운 뒤에는 normalize로 정리합니다.
 */
export type GroupKind = 'superset' | 'compound';
export const GROUP_LABEL: Record<GroupKind, string> = { superset: '슈퍼세트', compound: '컴파운드 세트' };

export interface Groupable {
  id: string;
  superset?: string;
  /** 없으면 슈퍼세트 */
  supersetKind?: 'compound';
}

export interface SupersetInfo {
  kind: GroupKind;
  /** "슈퍼세트" / "컴파운드 세트" */
  label: string;
  /** 화면에 보이는 이름 (A, B, C…) */
  letter: string;
  /** 묶음 안 순서 (0부터) */
  pos: number;
  size: number;
  /** 묶음 운동 id들 (순서대로) */
  members: string[];
}

function strip<T extends Groupable>(x: T): T {
  if (!x.superset && !x.supersetKind) return x;
  const { superset: _s, supersetKind: _k, ...rest } = x;
  return rest as T;
}
function withGroup<T extends Groupable>(x: T, id: string, kind: GroupKind): T {
  const base = strip(x);
  return (kind === 'compound' ? { ...base, superset: id, supersetKind: 'compound' } : { ...base, superset: id }) as T;
}
const kindOf = (x: Groupable): GroupKind => (x.supersetKind === 'compound' ? 'compound' : 'superset');

/** 붙어 있는 같은 묶음끼리만 인정. 따로 떨어진 묶음은 새 id, 혼자 남으면 묶음 해제. 종류는 묶음 첫 운동을 따름 */
export function normalizeSupersets<T extends Groupable>(list: T[]): T[] {
  const out: T[] = [];
  const seen = new Set<string>();
  let i = 0;
  while (i < list.length) {
    const g = list[i].superset;
    let j = i + 1;
    if (g) while (j < list.length && list[j].superset === g) j++;
    const run = list.slice(i, j);
    if (!g || run.length < 2) {
      for (const x of run) out.push(strip(x));
    } else {
      const id = seen.has(g) ? 'ss-' + uid() : g;
      seen.add(id);
      const kind = kindOf(run[0]);
      for (const x of run) out.push(x.superset === id && kindOf(x) === kind ? x : withGroup(x, id, kind));
    }
    i = j;
  }
  return out;
}

/** id번 운동을 바로 다음 운동과 묶음 (어느 한쪽이 이미 묶음이면 그 묶음에 합침). kind를 주면 묶음 전체를 그 종류로 */
export function linkWithNext<T extends Groupable>(list: T[], id: string, kind?: GroupKind): T[] {
  const i = list.findIndex((x) => x.id === id);
  if (i < 0 || i >= list.length - 1) return list;
  const a = list[i];
  const b = list[i + 1];
  const g = a.superset ?? b.superset ?? 'ss-' + uid();
  const k = kind ?? (a.superset ? kindOf(a) : b.superset ? kindOf(b) : 'superset');
  const other = a.superset && b.superset && a.superset !== b.superset ? b.superset : null;
  return normalizeSupersets(
    list.map((x, j) => (j === i || j === i + 1 || x.superset === g || (other && x.superset === other) ? withGroup(x, g, k) : x)),
  );
}

/** id번 운동이 든 묶음의 종류 바꾸기 */
export function setGroupKind<T extends Groupable>(list: T[], id: string, kind: GroupKind): T[] {
  const g = list.find((x) => x.id === id)?.superset;
  if (!g) return list;
  return list.map((x) => (x.superset === g ? withGroup(x, g, kind) : x));
}

/** id번 운동을 묶음에서 뺌. 가운데 운동을 빼면 앞뒤가 따로 남음 */
export function unlinkSuperset<T extends Groupable>(list: T[], id: string): T[] {
  const i = list.findIndex((x) => x.id === id);
  if (i < 0 || !list[i].superset) return list;
  const g = list[i].superset;
  const kind = kindOf(list[i]);
  // 뺀 운동 뒤쪽은 새 묶음으로 갈라야 앞쪽과 다시 붙지 않음
  const tail = 'ss-' + uid();
  return normalizeSupersets(list.map((x, j) => (j === i ? strip(x) : j > i && x.superset === g ? withGroup(x, tail, kind) : x)));
}

/** 운동 id → 묶음 정보 (붙어 있는 2개 이상만) */
export function supersetInfo<T extends Groupable>(list: T[]): Map<string, SupersetInfo> {
  const out = new Map<string, SupersetInfo>();
  const norm = normalizeSupersets(list);
  let n = 0;
  let i = 0;
  while (i < norm.length) {
    const g = norm[i].superset;
    if (!g) {
      i++;
      continue;
    }
    let j = i;
    while (j < norm.length && norm[j].superset === g) j++;
    const members = norm.slice(i, j).map((x) => x.id);
    const kind = kindOf(norm[i]);
    const letter = String.fromCharCode(65 + (n++ % 26));
    members.forEach((id, pos) => out.set(id, { kind, label: GROUP_LABEL[kind], letter, pos, size: members.length, members }));
    i = j;
  }
  return out;
}

/** 묶음 메뉴 항목 (운동 중·루틴 편집 공통) */
export function groupMenuActions(
  ss: SupersetInfo | undefined,
  canLinkNext: boolean,
  on: { link: (kind: GroupKind) => void; setKind: (kind: GroupKind) => void; unlink: () => void },
) {
  const linkedToNext = !!ss && ss.pos < ss.size - 1;
  const other: GroupKind | null = ss ? (ss.kind === 'compound' ? 'superset' : 'compound') : null;
  return [
    ...(canLinkNext && !linkedToNext
      ? [
          { label: '다음 운동과 슈퍼세트로 묶기 (다른 부위)', onClick: () => on.link('superset') },
          { label: '다음 운동과 컴파운드 세트로 묶기 (같은 부위)', onClick: () => on.link('compound') },
        ]
      : []),
    ...(ss && other ? [{ label: `${ss.label} ${ss.letter} → ${GROUP_LABEL[other]}로 바꾸기`, onClick: () => on.setKind(other) }] : []),
    ...(ss ? [{ label: `${ss.label} ${ss.letter}에서 빼기`, onClick: on.unlink }] : []),
  ];
}
