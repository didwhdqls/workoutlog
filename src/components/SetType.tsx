import { SET_KINDS, SET_KIND_LABEL, SET_TAGS, SET_TAG_LABEL, SET_TAG_SHORT, type SetKind, type SetTag } from '../types';

/** 세트 종류(하나) + 표시(여러 개) */
export interface SetTypeLike {
  kind?: SetKind;
  tags?: SetTag[];
}

/**
 * 세트 번호 버튼. 일반·워밍업은 번호(W), 드롭은 D. 표시(레스트-포즈 R, 실패 F)는 오른쪽 위 작은 글자로.
 */
export function SetNoButton({ s, label, onClick }: { s: SetTypeLike; label: string; onClick: () => void }) {
  const kind = s.kind ?? 'normal';
  const main = kind === 'drop' ? 'D' : label;
  const tags = (s.tags ?? []).map((t) => SET_TAG_SHORT[t]).join('');
  return (
    <button className={'set-no ' + kind + (s.tags?.includes('failure') ? ' failure' : '')} onClick={onClick} aria-label={`세트 ${label} 메뉴`}>
      {main}
      {tags && <sup className="set-tags">{tags}</sup>}
    </button>
  );
}

/** 바꾼 결과 (kind는 normal이면 지우고, tags는 비면 지움) */
export function withKind<T extends SetTypeLike>(s: T, kind: SetKind): T {
  const { kind: _k, ...rest } = s;
  // 워밍업에는 표시를 붙이지 않음
  const out = { ...rest } as T;
  if (kind === 'warmup') delete out.tags;
  return { ...out, kind } as T;
}
export function withTagToggled<T extends SetTypeLike>(s: T, tag: SetTag): T {
  const has = s.tags?.includes(tag);
  const tags = has ? (s.tags ?? []).filter((t) => t !== tag) : [...(s.tags ?? []), tag].sort((a, b) => SET_TAGS.indexOf(a) - SET_TAGS.indexOf(b));
  const { tags: _t, ...rest } = s;
  return (tags.length ? { ...rest, tags } : rest) as T;
}

/** 세트 메뉴의 종류·표시 항목 */
export function setTypeActions<T extends SetTypeLike>(s: T, apply: (next: T) => void) {
  const kind = s.kind ?? 'normal';
  return [
    ...SET_KINDS.map((k) => ({ label: SET_KIND_LABEL[k], active: kind === k, onClick: () => apply(withKind(s, k)) })),
    ...(kind === 'warmup'
      ? []
      : SET_TAGS.map((t) => ({
          label: `표시 · ${SET_TAG_LABEL[t]}`,
          active: !!s.tags?.includes(t),
          onClick: () => apply(withTagToggled(s, t)),
        }))),
  ];
}
