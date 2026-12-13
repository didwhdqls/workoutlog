/** 캐릭터: 부위·꾸미기·포즈 (3D 코드 없이 쓰는 값들. three.js는 scene.ts에서만 불러옴) */

export const PARTS = [
  ['chest', '가슴'],
  ['upperBack', '등 상부'],
  ['lats', '광배'],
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
  upperBack: 8,
  lats: 8,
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

export type Eyes = 'happy' | 'dots' | 'sparkle' | 'sleepy' | 'wink' | 'fierce' | 'heart' | 'star' | 'surprised' | 'glare';
export type Mouth = 'smile' | 'grin' | 'grit' | 'o' | 'flat' | 'tongue';
export type HeadGear = 'none' | 'band' | 'cap' | 'beanie' | 'bandana' | 'headset' | 'crown';
export type Eyewear = 'none' | 'glasses' | 'sunglasses';
export type Beard = 'none' | 'mustache' | 'beard' | 'full';
export type Neck = 'none' | 'towel' | 'chain' | 'medal';
export type Top = 'none' | 'tank' | 'crop' | 'singlet';
export type Waist = 'none' | 'belt' | 'champ';
export type HandItem = 'none' | 'straps' | 'dumbbell' | 'shaker';
/** 예전 이름 호환: face = 눈 */
export type Face = Eyes;
export interface Look {
  color: string;
  /** 눈 */
  face: Eyes;
  mouth: Mouth;
  blush: boolean;
  sweat: boolean;
  head: HeadGear;
  /** 머리 소품 색 (빈 문자열 = 소품마다 기본색) */
  headColor: string;
  eyewear: Eyewear;
  /** 수염 (안경과 같이 쓸 수 있음) */
  beard: Beard;
  neck: Neck;
  top: Top;
  waist: Waist;
  wrist: boolean;
  hand: HandItem;
  /** 운동화 색 (빈 문자열 = 맨발) */
  shoes: string;
  /** 예전 버전 호환 (리프팅 벨트) */
  belt?: boolean;
}
export const DEFAULT_LOOK: Look = {
  color: '#f3f4f6', face: 'happy', mouth: 'smile', blush: true, sweat: false,
  head: 'band', headColor: '', eyewear: 'none', beard: 'none', neck: 'none', top: 'none', waist: 'none', wrist: true, hand: 'none', shoes: '',
};
export const COLORS: [string, string][] = [
  ['화이트', '#f3f4f6'],
  ['민트', '#bfe7da'],
  ['피치', '#ffd2c0'],
  ['라벤더', '#d8d2ff'],
  ['하늘', '#cde4ff'],
  ['차콜', '#5b606c'],
];
export const EYES: [Eyes, string][] = [
  ['happy', '웃는 눈'], ['dots', '동글 눈'], ['sparkle', '반짝 눈'], ['sleepy', '졸린 눈'], ['wink', '윙크'],
  ['fierce', '불타는 눈'], ['heart', '하트 눈'], ['star', '별 눈'], ['surprised', '놀란 눈'], ['glare', '째려보기'],
];
export const MOUTHS: [Mouth, string][] = [
  ['smile', '미소'], ['grin', '활짝'], ['grit', '꽉 깨문 이'], ['o', '놀란 입'], ['flat', '일자 입'], ['tongue', '혀 내밀기'],
];
export const HEADS: [HeadGear, string][] = [
  ['none', '없음'], ['band', '헤어밴드'], ['cap', '모자'], ['beanie', '비니'], ['bandana', '반다나'], ['headset', '헤드셋'], ['crown', '왕관'],
];
export const EYEWEARS: [Eyewear, string][] = [['none', '없음'], ['glasses', '안경'], ['sunglasses', '선글라스']];
export const HEAD_COLORS: [string, string][] = [['', '기본'], ['#ffffff', '흰색'], ['#1d2027', '검정'], ['#e5484d', '빨강'], ['#ff8a3d', '주황'], ['#ffb400', '노랑'], ['#30a46c', '초록'], ['#5b7cfa', '파랑'], ['#8e4ec6', '보라'], ['#f76b9b', '분홍']];
export const BEARDS: [Beard, string][] = [['none', '없음'], ['mustache', '콧수염'], ['beard', '턱수염'], ['full', '콧수염+턱수염']];
export const NECKS: [Neck, string][] = [['none', '없음'], ['towel', '수건'], ['chain', '금목걸이'], ['medal', '메달']];
export const TOPS: [Top, string][] = [['none', '맨몸'], ['tank', '나시'], ['crop', '크롭 티'], ['singlet', '싱글렛']];
export const WAISTS: [Waist, string][] = [['none', '없음'], ['belt', '리프팅 벨트'], ['champ', '챔피언 벨트']];
export const HANDS: [HandItem, string][] = [['none', '없음'], ['straps', '리프팅 스트랩'], ['dumbbell', '덤벨'], ['shaker', '쉐이커']];
export const SHOES: [string, string][] = [['', '맨발'], ['#ffffff', '흰색'], ['#1d2027', '검정'], ['#e5484d', '빨강'], ['#5b7cfa', '파랑'], ['#ffb400', '노랑']];
// 예전 이름 호환
export const FACES = EYES;

export type PoseKey = 'relax' | 'lu' | 'fdb' | 'fls' | 'sc' | 'bdb' | 'bls' | 'st' | 'ant' | 'mm';
// 규정 포즈 순서 (라인업 → 7가지) + 모스트 머스큘러
export const POSE_ORDER: Exclude<PoseKey, 'relax'>[] = ['lu', 'fdb', 'fls', 'sc', 'bdb', 'bls', 'st', 'ant', 'mm'];
export const POSE_NAME: Record<PoseKey, string> = {
  relax: '편하게',
  lu: '라인업',
  fdb: '프론트 더블 바이셉스',
  fls: '프론트 랫 스프레드',
  sc: '사이드 체스트',
  bdb: '백 더블 바이셉스',
  bls: '백 랫 스프레드',
  st: '사이드 트라이셉스',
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
  const l = (x ?? {}) as Omit<Partial<Look>, 'head' | 'eyewear'> & { head?: string; eyewear?: string };
  const pick = <K extends string>(list: [K, string][], v: unknown, d: K): K => (list.some(([k]) => k === v) ? (v as K) : d);
  const D = DEFAULT_LOOK;
  // 예전 버전: 머리 소품 '안경', 벨트 on/off
  const oldGlasses = l.head === 'glasses';
  // 예전 버전: 콧수염이 얼굴(안경) 칸에 있었음
  const oldMustache = l.eyewear === 'mustache';
  return {
    color: typeof l.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(l.color) ? l.color : D.color,
    face: pick(EYES, l.face, D.face),
    mouth: pick(MOUTHS, l.mouth, D.mouth),
    blush: typeof l.blush === 'boolean' ? l.blush : D.blush,
    sweat: typeof l.sweat === 'boolean' ? l.sweat : D.sweat,
    head: oldGlasses ? 'none' : pick(HEADS, l.head, D.head),
    headColor: HEAD_COLORS.some(([c]) => c === l.headColor) ? (l.headColor as string) : D.headColor,
    eyewear: oldGlasses ? 'glasses' : pick(EYEWEARS, l.eyewear, D.eyewear),
    beard: oldMustache ? 'mustache' : pick(BEARDS, l.beard, D.beard),
    neck: pick(NECKS, l.neck, D.neck),
    top: pick(TOPS, l.top, D.top),
    waist: l.waist ? pick(WAISTS, l.waist, D.waist) : l.belt ? 'belt' : D.waist,
    wrist: typeof l.wrist === 'boolean' ? l.wrist : D.wrist,
    hand: pick(HANDS, l.hand, D.hand),
    shoes: SHOES.some(([c]) => c === l.shoes) ? (l.shoes as string) : D.shoes,
  };
}
