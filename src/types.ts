// ─── 운동(동작) ──────────────────────────────────────────────
// "시티드 로우" 같은 동작 자체. 실제 기록은 아래 Variant(기구) 단위로 쌓입니다.
export type MuscleGroup = 'chest' | 'back' | 'shoulders' | 'legs' | 'arms' | 'core' | 'cardio' | 'other';

export const MUSCLE_LABEL: Record<MuscleGroup, string> = {
  chest: '가슴',
  back: '등',
  shoulders: '어깨',
  legs: '하체',
  arms: '팔',
  core: '복근',
  cardio: '유산소',
  other: '기타',
};
export const MUSCLE_ORDER: MuscleGroup[] = ['chest', 'back', 'shoulders', 'legs', 'arms', 'core', 'cardio', 'other'];

/** weight: 무게×횟수, reps: 횟수만(맨몸), time: 시간(초) */
export type TrackType = 'weight' | 'reps' | 'time';

export interface Exercise {
  id: string;
  name: string;
  muscle: MuscleGroup;
  track: TrackType;
  /** 사용자가 추가한 검색용 다른 이름 (쉼표로 구분, 예: "Low Row, 로우머신") */
  aliases?: string;
  /** 세부 부위 (예: 'biceps'). 비우면 기본 운동은 내장 값, 직접 만든 운동은 부위 그룹만 집계 */
  sub?: string;
  /** 함께 쓰이는 보조 부위 (세부 부위 id 목록). 비우면 기본 운동은 내장 값. 근육 피로도에 절반만큼 반영 */
  secondary?: string[];
  /** 한 팔·한 다리씩 하는 운동(원암·원레그). 무게는 한쪽 기준, 볼륨 ×2. 비우면 기본 운동은 내장 값 */
  unilateral?: boolean;
  custom?: boolean;
  archived?: boolean;
}

// ─── 기구(변형) ──────────────────────────────────────────────
// 같은 "시티드 로우"라도 해머스트렝스 플레이트 / 라이프피트니스 핀 머신 / 케이블은
// 무게감이 다르므로 각각 별도의 Variant 로 기록합니다.
export type Equipment =
  | 'machine'
  | 'cable'
  | 'barbell'
  | 'dumbbell'
  | 'smith'
  | 'bodyweight'
  | 'kettlebell'
  | 'band'
  | 'other';

export const EQUIPMENT_LABEL: Record<Equipment, string> = {
  machine: '머신',
  cable: '케이블',
  barbell: '바벨',
  dumbbell: '덤벨',
  smith: '스미스 머신',
  bodyweight: '맨몸',
  kettlebell: '케틀벨',
  band: '밴드',
  other: '기타',
};
export const EQUIPMENT_ORDER: Equipment[] = [
  'machine',
  'cable',
  'barbell',
  'dumbbell',
  'smith',
  'bodyweight',
  'kettlebell',
  'band',
  'other',
];

/** plate: 원판을 끼우는 머신, stack: 핀을 꽂는 웨이트 스택 머신 */
export type Loading = 'plate' | 'stack';
export const LOADING_LABEL: Record<Loading, string> = { plate: '플레이트', stack: '핀' };

/** level: 무게 표기가 없거나 믿기 어려운 핀 머신을 "몇 번째 칸"으로 기록 */
export type WeightUnit = 'kg' | 'lb' | 'level';
export const UNIT_LABEL: Record<WeightUnit, string> = { kg: 'kg', lb: 'lb', level: '칸' };

export interface Variant {
  id: string;
  exerciseId: string;
  equipment: Equipment;
  brand?: string;
  loading?: Loading;
  /** 모델/라인명 (예: ISO-래터럴 로우, Insignia) */
  model?: string;
  /** 이름을 직접 정하고 싶을 때 */
  label?: string;
  /** 특정 헬스장에만 있는 기구라면 지정 */
  gymId?: string | null;
  unit: WeightUnit;
  /** 세팅 메모: 시트 높이, 패드 위치 등 */
  memo?: string;
  /**
   * 입력하는 무게가 한쪽 무게인지 (true면 볼륨 ×2).
   * 비워 두면 기본값: 덤벨은 한쪽(덤벨 1개) 무게, 원암 운동은 한쪽씩 양쪽 다 하므로 한쪽 무게.
   */
  perSide?: boolean;
  custom?: boolean;
  archived?: boolean;
}

export interface Gym {
  id: string;
  name: string;
}

// ─── 그립 ────────────────────────────────────────────────────
/** 같은 기구라도 그립에 따라 무게가 달라서 기록(이전 기록·신기록)을 그립별로 나눕니다. 없으면 기본 그립 */
export type Grip = 'neutral' | 'pronated' | 'supinated' | 'wide' | 'close' | 'rope' | 'vbar';
export const GRIP_ORDER: Grip[] = ['neutral', 'pronated', 'supinated', 'wide', 'close', 'rope', 'vbar'];
export const GRIP_LABEL: Record<Grip, string> = {
  neutral: '뉴트럴 그립',
  pronated: '오버핸드 그립',
  supinated: '언더핸드 그립',
  wide: '와이드 그립',
  close: '클로즈 그립',
  rope: '로프',
  vbar: 'V바',
};

// ─── 기록 ────────────────────────────────────────────────────
/** 세트 종류 (하나만): 일반 · 워밍업 · 드롭 */
export type SetKind = 'normal' | 'warmup' | 'drop';
export const SET_KINDS: SetKind[] = ['normal', 'warmup', 'drop'];
export const SET_KIND_LABEL: Record<SetKind, string> = { normal: '일반 세트', warmup: '워밍업', drop: '드롭 세트' };
/**
 * 세트 표시 (여러 개 가능, 집계에는 영향 없음): 레스트-포즈(짧게 쉬고 같은 무게로 이어서) · 실패 지점까지.
 * 예: 드롭 세트 + 레스트-포즈 + 실패
 */
export type SetTag = 'restpause' | 'failure';
export const SET_TAGS: SetTag[] = ['restpause', 'failure'];
export const SET_TAG_LABEL: Record<SetTag, string> = { restpause: '레스트-포즈', failure: '실패 지점까지' };
export const SET_TAG_SHORT: Record<SetTag, string> = { restpause: 'R', failure: 'F' };
/** 기록 화면 태그 */
export const SET_TAG_TAG: Record<SetTag, string> = { restpause: '레스트-포즈', failure: '실패' };

export interface SetEntry {
  id: string;
  weight: number | null;
  reps: number | null;
  /** 초 단위 (track === 'time') */
  time: number | null;
  done: boolean;
  kind: SetKind;
  /** 표시 (레스트-포즈·실패). 여러 개 가능 */
  tags?: SetTag[];
  /** 체감 RPE (6~10, 0.5 단위). 있으면 RIR = 10 − RPE 로 씀 */
  rpe?: number;
  /** (예전 방식) 직접 고친 RIR. rpe가 있으면 무시 */
  rir?: number;
}

export interface WorkoutExercise {
  id: string;
  exerciseId: string;
  variantId: string | null;
  /** 없으면 기본 그립 */
  grip?: Grip;
  sets: SetEntry[];
  restSec: number;
  note?: string;
  /** 슈퍼세트 묶음 id. 붙어 있는 운동끼리 같은 값이면 한 세트씩 번갈아 하고 한 바퀴 뒤에 쉼 */
  superset?: string;
  /** 묶음 종류: compound = 컴파운드 세트(같은 부위). 없으면 슈퍼세트 */
  supersetKind?: 'compound';
}

export interface Workout {
  id: string;
  name: string;
  startedAt: number;
  endedAt?: number;
  gymId: string | null;
  routineId: string | null;
  exercises: WorkoutExercise[];
  /** 운동 전체 메모 */
  note?: string;
  /** 그날 체중(kg). 운동 중에 입력 (시작할 때 지난번 체중이 미리 채워짐). 맨몸 운동 볼륨 계산용 */
  bodyweightKg?: number;
  /** 운동 후 돌아보기 (모두 선택 입력) */
  review?: WorkoutReview;
  /** 진행 중인 프로그램의 오늘 차례로 한 운동 (계획대로 완료) */
  programSlot?: { programId: string; idx: number };
  /** 친구에게 공유할지 (없으면 설정의 기본값) */
  share?: boolean;
  /** 예약해 둔 운동으로 시작했으면 그 예약 id (끝내면 예약이 지워짐) */
  planId?: string;
}

/** 운동 예약: 그날 할 루틴 (프로그램과 별도) */
export interface WorkoutPlan {
  id: string;
  /** 'YYYY-MM-DD' */
  date: string;
  routineId: string;
  /** 'HH:MM' (없으면 시간 미정) */
  time?: string;
  /** 시간에 폰 알림 (안드로이드 앱) */
  notify?: boolean;
  note?: string;
  createdAt: number;
}

/** 1–5 점. 없으면 체크 안 함 */
export type Score = 1 | 2 | 3 | 4 | 5;
export interface WorkoutReview {
  condition?: Score;
  focus?: Score;
  fatigue?: Score;
  pump?: Score;
  satisfaction?: Score;
  tags?: string[];
}

// ─── 루틴(계획) ──────────────────────────────────────────────
export interface PlannedSet {
  weight: number | null;
  reps: number | null;
  time: number | null;
  /** 세트 종류 (없으면 일반) */
  kind?: SetKind;
  /** 표시 (레스트-포즈·실패) */
  tags?: SetTag[];
}

export interface RoutineItem {
  id: string;
  exerciseId: string;
  /** 기본 기구. 운동 시작 시 헬스장별 마지막 사용 기구가 있으면 그쪽을 우선합니다. */
  variantId: string | null;
  /** 없으면 지난번 그립을 그대로 */
  grip?: Grip;
  sets: PlannedSet[];
  restSec: number;
  /** 슈퍼세트 묶음 id (운동 기록과 같은 방식) */
  superset?: string;
  supersetKind?: 'compound';
}

export interface Routine {
  id: string;
  name: string;
  items: RoutineItem[];
  createdAt: number;
  lastUsedAt?: number;
  /** 프로그램 안에서 바로 만든 하루 운동. 루틴 목록에는 안 보이고, 쓰는 프로그램이 없어지면 함께 지워짐 */
  programOnly?: boolean;
  /** 친구에게 공유 (없으면 비공개) */
  shared?: boolean;
}

/** 순환 프로그램: 날짜 칸마다 루틴 하나 또는 휴식(null). 칸 수 = 사이클 일수 (7이면 주간) */
export interface Program {
  id: string;
  name: string;
  days: (string | null)[];
  createdAt: number;
  /** 여러 주 프로그램 (2주 이상): 요일 기준, days = 주 수 × 7칸 (1주차 월~일, 2주차 월~일…) */
  weeks?: number;
  /** 친구에게 공유 (없으면 비공개) */
  shared?: boolean;
}

/** 체성분(인바디) 기록. 측정한 항목만 입력 */
export interface BodyLog {
  id: string;
  /** 측정 날짜 (그날 정오, 로컬) */
  at: number;
  /** 체중 kg */
  weightKg?: number;
  /** 골격근량 kg */
  smmKg?: number;
  /** 체지방량 kg */
  fatKg?: number;
  /** 체지방률 % */
  fatPct?: number;
  /** 내장지방 레벨 */
  visceral?: number;
  /** 기초대사량 kcal */
  bmr?: number;
  /** 인바디 점수 */
  score?: number;
  note?: string;
}

/** 진행 중인 프로그램. next·at은 7일이 아닌 사이클에서만 씀 (다음에 할 칸, 마지막으로 칸을 넘긴 때) */
export interface ProgramProgress {
  id: string;
  next: number;
  at: number;
  /** 지금 사이클의 칸별 완료 표시 (없으면 다음에 새로 시작) */
  cycle?: ProgramCycle;
  /** 여러 주 프로그램: 1주차가 시작한 주의 첫날 0시 */
  anchor?: number;
}

/** 진행 중인 사이클. marks: 칸 번호 → 완료/건너뜀 */
export interface ProgramCycle {
  start: number;
  /** 이 칸부터 셈 (주 중간에 시작하거나 위치를 바꿨을 때) */
  from: number;
  marks: Record<number, 'done' | 'skip'>;
  /** 7일 사이클: 이번 주 마지막 운동 칸까지 끝나서 이미 기록함 */
  closed?: boolean;
}

/** 끝난 사이클 기록 */
export interface ProgramCycleResult {
  id: string;
  programId: string;
  start: number;
  end: number;
  /** 기록한 때 (홈 축하 표시는 이날만) */
  recordedAt: number;
  /** 운동하는 칸 수 / 계획대로 완료한 칸 수 */
  total: number;
  done: number;
  /** 모든 운동 칸을 완료 (건너뛰거나 지나친 칸 없음) */
  complete: boolean;
  /** 사이클을 끝낸 운동 */
  workoutId?: string;
}

export interface Settings {
  defaultRestSec: number;
  sound: boolean;
  /** 알림음 종류·크기·반복·카운트다운 (없으면 기본값) */
  soundOpts?: import('./lib/sound').SoundOptions;
  vibrate: boolean;
  lastGymId: string | null;
  /** 진행 중인 프로그램 (홈에 오늘 루틴 추천) */
  program?: ProgramProgress | null;
  /** 주 시작 요일: 1 = 월요일, 0 = 일요일 */
  weekStart: 0 | 1;
  /** 친구에게 내 운동 공유 기본값 (없으면 켬). 운동마다 따로 바꿀 수 있음 */
  shareWorkouts?: boolean;
  /** 프로필 캐릭터 꾸미기 (없으면 기본) */
  character?: import('./character/types').Look;
  /** 마지막으로 읽은 공지 id (새 공지가 있으면 홈 아이콘에 빨간 점) */
  noticeSeen?: string;
}

export interface RestTimer {
  endAt: number;
  total: number;
  label: string;
}
