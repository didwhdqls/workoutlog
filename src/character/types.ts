/** 캐릭터: 부위·꾸미기·포즈 (3D 코드 없이 쓰는 값들. three.js는 scene.ts에서만 불러옴) */

export const PARTS = [
  ['chest', '가슴'],
  ['lats', '등'],
  ['delts', '어깨'],
  ['biceps', '이두'],
  ['triceps', '삼두'],
  ['forearms', '전완'],
  ['abs', '복근'],
  ['glutes', '둔근'],
  ['quads', '대퇴사두'],
  ['hamstrings', '햄스트링'],
  ['calves', '종아리'],
] as const;
export type Part = (typeof PARTS)[number][0];
export const PART_LABEL = Object.fromEntries(PARTS) as Record<Part, string>;

/** 부위별 단계 0~3 (소수 가능: 근육이 조금씩 커짐) */
export type Levels = Partial<Record<Part, number>>;

/** 최대가 되기까지 쌓아야 하는 주 수 (약 3개월) */
export const MAX_WEEKS = 13;
/** 체지방이 가장 많이 빠지려면 꾸준히 운동한 주 수 (약 3개월). 한 주 전체 세트가 이만큼이면 그 주는 꽉 채운 것 */
export const LEAN_WEEKS = 13;
export const LEAN_WEEKLY_SETS = 20;
/** 부위별 한 주 목표 세트 (보조로 쓴 부위는 0.5세트로 셈). 채우면 그 주 성장 +1주 */
export const WEEKLY_TARGET: Record<Part, number> = {
  chest: 8,
  lats: 10,
  delts: 8,
  biceps: 6,
  triceps: 6,
  forearms: 4,
  abs: 6,
  glutes: 6,
  quads: 8,
  hamstrings: 6,
  calves: 6,
};
/** 성장 주 수(0~13) → 이름 */
export const growthLabel = (g: number) => {
  const f = g / MAX_WEEKS;
  return f < 0.04 ? '기본' : f < 0.25 ? '조금' : f < 0.5 ? '보통' : f < 0.75 ? '큼' : f < 0.97 ? '거의 최대' : '최대';
};
/** 체지방 빠진 정도(0~1) → 이름 */
export const leanLabel = (l: number) => (l < 0.15 ? '말랑' : l < 0.4 ? '보통' : l < 0.7 ? '탄탄' : l < 0.95 ? '슬림' : '선명');

export type Face = 'happy' | 'dots' | 'sparkle' | 'sleepy';
export type HeadGear = 'none' | 'band' | 'cap' | 'glasses';
export interface Look {
  color: string;
  face: Face;
  head: HeadGear;
  wrist: boolean;
  belt: boolean;
}
export const DEFAULT_LOOK: Look = { color: '#f3f4f6', face: 'happy', head: 'band', wrist: true, belt: false };
export const COLORS: [string, string][] = [
  ['화이트', '#f3f4f6'],
  ['민트', '#bfe7da'],
  ['피치', '#ffd2c0'],
  ['라벤더', '#d8d2ff'],
  ['하늘', '#cde4ff'],
  ['차콜', '#5b606c'],
];
export const FACES: [Face, string][] = [
  ['happy', '웃는 눈'],
  ['dots', '동글 눈'],
  ['sparkle', '반짝 눈'],
  ['sleepy', '졸린 눈'],
];
export const HEADS: [HeadGear, string][] = [
  ['none', '없음'],
  ['band', '헤어밴드'],
  ['cap', '모자'],
  ['glasses', '안경'],
];

export type PoseKey = 'relax' | 'fdb' | 'fls' | 'sc' | 'bdb' | 'mm' | 'ant';
export const POSE_ORDER: Exclude<PoseKey, 'relax'>[] = ['fdb', 'fls', 'sc', 'bdb', 'mm', 'ant'];
export const POSE_NAME: Record<PoseKey, string> = {
  relax: '편하게',
  fdb: '프론트 더블 바이셉스',
  fls: '프론트 랫 스프레드',
  sc: '사이드 체스트',
  bdb: '백 더블 바이셉스',
  mm: '모스트 머스큘러',
  ant: '앱도미널 앤 싸이',
};

/** 친구에게 보내는 캐릭터 (서버에 저장) */
export interface CharacterShare {
  look: Look;
  lv: Levels;
  /** 오늘 운동한 부위 (펌핑) */
  pump: Part[];
  /** 체지방이 빠진 정도 0~1 */
  lean?: number;
  /** 계산한 날 'YYYY-MM-DD' (오래된 펌핑은 안 보여 줌) */
  day: string;
}

export function sanitizeLook(x: unknown): Look {
  const l = (x ?? {}) as Partial<Look>;
  return {
    color: typeof l.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(l.color) ? l.color : DEFAULT_LOOK.color,
    face: FACES.some(([k]) => k === l.face) ? (l.face as Face) : DEFAULT_LOOK.face,
    head: HEADS.some(([k]) => k === l.head) ? (l.head as HeadGear) : DEFAULT_LOOK.head,
    wrist: typeof l.wrist === 'boolean' ? l.wrist : DEFAULT_LOOK.wrist,
    belt: typeof l.belt === 'boolean' ? l.belt : DEFAULT_LOOK.belt,
  };
}
