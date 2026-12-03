import { uid } from './util';

/**
 * 슈퍼세트: 이어진 운동들을 같은 superset 값으로 묶습니다.
 * 묶인 운동은 한 세트씩 번갈아 하고, 한 바퀴(묶음의 마지막 운동)를 끝낸 뒤에 쉽니다.
 * 묶음은 항상 목록에서 붙어 있어야 하고 2개 이상이어야 해서, 순서를 바꾸거나 지운 뒤에는 normalize로 정리합니다.
 */
export interface Groupable {
  id: string;
  superset?: string;
}

export interface SupersetInfo {
  /** 화면에 보이는 이름 (A, B, C…) */
  letter: string;
  /** 묶음 안 순서 (0부터) */
  pos: number;
  size: number;
  /** 묶음 운동 id들 (순서대로) */
  members: string[];
}

/** 붙어 있는 같은 묶음끼리만 인정. 따로 떨어진 묶음은 새 id, 혼자 남으면 묶음 해제 */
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
      for (const x of run) {
        if (x.superset) {
          const { superset: _s, ...rest } = x;
          out.push(rest as T);
        } else out.push(x);
      }
    } else {
      const id = seen.has(g) ? 'ss-' + uid() : g;
      seen.add(id);
      for (const x of run) out.push(x.superset === id ? x : { ...x, superset: id });
    }
    i = j;
  }
  return out;
}

/** id번 운동을 바로 다음 운동과 묶음 (어느 한쪽이 이미 묶음이면 그 묶음에 합침) */
export function linkWithNext<T extends Groupable>(list: T[], id: string): T[] {
  const i = list.findIndex((x) => x.id === id);
  if (i < 0 || i >= list.length - 1) return list;
  const a = list[i];
  const b = list[i + 1];
  const g = a.superset ?? b.superset ?? 'ss-' + uid();
  const other = a.superset && b.superset && a.superset !== b.superset ? b.superset : null;
  return normalizeSupersets(
    list.map((x, j) => (j === i || j === i + 1 || (other && x.superset === other) ? { ...x, superset: g } : x)),
  );
}

/** id번 운동을 묶음에서 뺌. 가운데 운동을 빼면 앞뒤가 따로 남음 */
export function unlinkSuperset<T extends Groupable>(list: T[], id: string): T[] {
  const i = list.findIndex((x) => x.id === id);
  if (i < 0 || !list[i].superset) return list;
  const g = list[i].superset;
  // 뺀 운동 뒤쪽은 새 묶음으로 갈라야 앞쪽과 다시 붙지 않음
  const tail = 'ss-' + uid();
  return normalizeSupersets(
    list.map((x, j) => {
      if (j === i) {
        const { superset: _s, ...rest } = x;
        return rest as T;
      }
      return j > i && x.superset === g ? { ...x, superset: tail } : x;
    }),
  );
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
    const letter = String.fromCharCode(65 + (n++ % 26));
    members.forEach((id, pos) => out.set(id, { letter, pos, size: members.length, members }));
    i = j;
  }
  return out;
}
