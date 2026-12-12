import * as T from 'three';
import { PARTS, type Levels, type Look, type Part, type PoseKey, POSE_ORDER } from './types';

/**
 * 3D 캐릭터. 말랑한 풍선 몸에, 운동한 부위만 몸 표면이 근육 모양으로 부풂.
 * 끌어서 돌리고, 누르면 보디빌딩 포즈를 차례로 취함. (design/character.html 초안을 옮긴 것)
 */
export interface CharacterApi {
  setLevels: (lv: Levels) => void;
  setPump: (parts: Part[]) => void;
  /** 체지방이 빠진 정도 0~1 (배·엉덩이·팔다리가 날씬해지고 근육 경계가 선명해짐) */
  setLean: (l: number) => void;
  setLook: (look: Look) => void;
  setPose: (k: PoseKey) => void;
  nextPose: () => void;
  front: () => void;
  dispose: () => void;
}

type V3 = [number, number, number];
type Shape = (t: number, p: number, s: number) => Partial<Record<Part, number>>;
interface Seg {
  geo: T.SphereGeometry;
  base: Float32Array;
  ang: Float32Array;
  dup: [number, number][];
  side: number;
  shape: Shape;
  keys?: Part[];
  w?: Float32Array[];
}

// ── 근육 모양 (θ: 앞 0 → 오른쪽 +π/2, φ: 위 +) ─────────────────
const PI = Math.PI;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const sstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const g1 = (d: number, w: number) => Math.exp(-((d / w) ** 2));
const band = (x: number, a: number, b: number, k = 0.08) => sstep(a - k, a + k, x) * (1 - sstep(b - k, b + k, x));
const blob = (dt: number, dp: number, wt: number, wp: number, k = 3) => Math.exp(-(Math.hypot(dt / wt, dp / wp) ** k));
const both = (f: (s: number) => number) => f(1) + f(-1);
const latBand = (q: number, p: number, A: [number, number], B: [number, number], w: number) => {
  const dx = B[0] - A[0], dy = B[1] - A[1], L2 = dx * dx + dy * dy;
  const u = Math.max(0, Math.min(1, ((q - A[0]) * dx + (p - A[1]) * dy) / L2));
  const d = Math.hypot(q - (A[0] + u * dx), p - (A[1] + u * dy));
  const ww = w * (0.45 + 0.55 * Math.sin(PI * Math.min(1, u * 1.15)));
  return Math.exp(-((d / ww) ** 4)) * sstep(-0.05, 0.12, u) * (1 - sstep(0.92, 1.02, u));
};
const SHAPES: Record<string, Shape> = {
  chest: (t, p) => {
    const at = Math.abs(t), back = wrap(t - PI);
    const pec = both((s) => { const dp = p - 0.15; return blob(t - s * 0.47, dp, 0.52, dp < 0 ? 0.22 : 0.5, 5); }) * sstep(0.03, 0.15, at);
    const sternum = -g1(t, 0.05) * band(p, -0.3, 0.62);
    const pecDelt = -both((s) => g1(wrap(t - s * 1.0) + (p - 0.3) * 0.6, 0.06)) * band(p, -0.1, 0.75);
    const back3 = (s: number) => -s * back;
    const upTrap = blob(back, p - 0.84, 0.95, 0.2, 3) + both((s) => blob(back3(s) - 1.05, p - 0.7, 0.55, 0.2, 3));
    const midTrap = blob(back, p - 0.47, 0.5, 0.26, 3);
    const lowTrap = blob(back, p - 0.08, 0.24, 0.34, 3) * sstep(-0.35, 0.1, p);
    const scap = both((s) => blob(back3(s) - 0.78, p - 0.3, 0.4, 0.31, 4.5));
    const teres = both((s) => blob(back3(s) - 1.18, p - 0.02, 0.28, 0.15, 3));
    const lat = both((s) => latBand(back3(s), p, [1.5, 0.26], [0.33, -1.05], 0.4));
    const erector = both((s) => blob(back - s * 0.2, p + 0.72, 0.12, 0.5, 3));
    const spine = -g1(back, 0.055) * band(p, -1.4, 0.9);
    const scapG = -both((s) => g1(Math.hypot((back3(s) - 0.78) / 0.47, (p - 0.3) / 0.37) - 1, 0.12)) * sstep(-0.2, 0.1, p);
    const latEdge = -both((s) => g1(wrap(t - s * 1.4), 0.07)) * band(p, -0.7, 0.25);
    const latSide = both((s) => blob(wrap(t - s * 1.62), p + 0.08, 0.26, 0.55, 3));
    let ser = 0;
    for (const s of [1, -1]) for (let i = 0; i < 3; i++) ser += blob(wrap(t - s * (1.13 + i * 0.05)), p + i * 0.13, 0.09, 0.045, 3);
    return {
      chest: pec * 0.2 + sternum * 0.07 + pecDelt * 0.04,
      lats: upTrap * 0.15 + midTrap * 0.1 + lowTrap * 0.08 + scap * 0.12 + teres * 0.08 + lat * 0.23 + latSide * 0.2 + erector * 0.09 + spine * 0.1 + scapG * 0.05 + latEdge * 0.06 + ser * 0.04,
    };
  },
  belly: (t, p) => {
    const at = Math.abs(t), back = wrap(t - PI);
    let ab = 0;
    for (const tc of [-0.16, 0.16]) for (const pc of [0.36, 0.11, -0.15]) ab += Math.exp(-((Math.abs(t - tc) / 0.13) ** 6 + (Math.abs(p - pc) / 0.096) ** 6));
    const alba = -g1(t, 0.04) * band(p, -0.45, 0.58);
    const rows = -(g1(p - 0.235, 0.028) + g1(p + 0.02, 0.028)) * band(at, -1, 0.31);
    const obl = both((s) => blob(wrap(t - s * 1.12), p + 0.05, 0.3, 0.46, 3));
    const oblG = -both((s) => g1(wrap(t - s * 0.38), 0.05)) * band(p, -0.5, 0.55);
    const lat = both((s) => latBand(-s * back, p, [1.05, 0.95], [0.32, 0.05], 0.3)) + both((s) => blob(wrap(t - s * 1.85), p - 0.62, 0.5, 0.3, 3)) * 0.5;
    const erector = both((s) => blob(back - s * 0.21, p + 0.05, 0.13, 0.8, 3));
    const spine = -g1(back, 0.055);
    return { abs: ab * 0.09 + alba * 0.04 + rows * 0.03 + obl * 0.05 + oblG * 0.025, lats: lat * 0.14 + erector * 0.09 + spine * 0.08 };
  },
  hips: (t, p) => {
    const back = wrap(t - PI);
    const gl = both((s) => blob(wrap(t - s * 2.55), p + 0.02, 0.62, 0.72, 3.2));
    const crease = -g1(back, 0.06) * band(p, -1.2, 0.7);
    const fold = -both((s) => g1(p + 0.62, 0.09) * g1(wrap(t - s * 2.55), 0.55));
    return { glutes: gl * 0.28 + crease * 0.07 + fold * 0.05 };
  },
  upperArm: (t, p, s) => {
    const heads = blob(wrap(t - s * 0.55), p - 0.62, 0.62, 0.42) + blob(wrap(t - s * 1.57), p - 0.62, 0.62, 0.44) + 1.2 * blob(wrap(t - s * 2.6), p - 0.62, 0.62, 0.42);
    const deltEdge = -g1(p - 0.18, 0.08) * (0.6 + 0.4 * Math.cos(wrap(t - s * PI / 2)));
    const bi = blob(t, p + 0.08, 0.72, 0.42, 2.4) + 0.45 * g1(t, 0.33) * g1(p + 0.12, 0.2);
    const split = -(g1(wrap(t - s * PI / 2), 0.13) + g1(wrap(t + s * PI / 2), 0.13)) * band(p, -0.85, 0.25);
    const brach = blob(wrap(t - s * 1.2), p + 0.45, 0.3, 0.25, 3);
    const tri = blob(wrap(t - s * 2.15), p - 0.05, 0.42, 0.5) + blob(wrap(t - PI + s * 0.35), p - 0.15, 0.42, 0.55);
    const triG = -g1(wrap(t - s * 2.62), 0.07) * band(p, -0.5, 0.45);
    return { delts: heads * 0.3 + deltEdge * 0.05, biceps: bi * 0.42 + split * 0.06 + brach * 0.14, triceps: tri * 0.28 + triG * 0.05 };
  },
  foreArm: (t, p, s) => ({
    forearms: (blob(wrap(t - s * 0.75), p - 0.4, 0.5, 0.5) + 0.7 * blob(wrap(t + s * 0.6), p - 0.25, 0.6, 0.5)) * 0.26 - g1(wrap(t - s * 0.05), 0.07) * band(p, -0.3, 0.8) * 0.04,
  }),
  thigh: (t, p, s) => {
    const rect = blob(t, p - 0.05, 0.38, 0.85);
    const vl = blob(wrap(t - s * 1.2), p + 0.05, 0.55, 0.7);
    const vm = blob(wrap(t + s * 0.72), p + 0.6, 0.38, 0.3);
    const qg = -(g1(wrap(t - s * 0.45), 0.07) * band(p, -0.7, 0.8) + g1(wrap(t + s * 0.42), 0.07) * band(p, -0.35, 0.8));
    const ham = blob(wrap(t - PI - 0.38), p + 0.05, 0.36, 0.7) + blob(wrap(t - PI + 0.38), p + 0.05, 0.36, 0.7);
    const hg = -g1(wrap(t - PI), 0.06) * band(p, -0.8, 0.7);
    return { quads: (rect + vl * 0.9 + vm) * 0.2 + qg * 0.06, hamstrings: ham * 0.18 + hg * 0.05 };
  },
  shin: (t, p, s) => {
    const calf = blob(wrap(t - PI - s * 0.36), p - 0.36, 0.4, 0.42, 3.5) + 0.85 * blob(wrap(t - PI + s * 0.36), p - 0.3, 0.38, 0.38, 3.5);
    const cg = -g1(wrap(t - PI), 0.06) * band(p, -0.1, 0.9);
    const tib = blob(wrap(t + s * 0.25), p - 0.1, 0.25, 0.7);
    return { calves: calf * 0.34 + cg * 0.06 + tib * 0.08 };
  },
};
// 단계별 근육 크기(MASS)와 홈 깊이(DEF)
const MASS = [0, 0.3, 0.8, 1.5];
const DEF = [0, 0.08, 0.6, 1.8];
const at = (arr: number[], x: number) => { const i = Math.min(2, Math.floor(x)); return arr[i] + (arr[i + 1] - arr[i]) * (x - i); };
const PUMP = [1, 0.62, 0.66];

// ── 포즈 ──
interface ArmPose { sh: V3; el: V3 }
interface LegPose { hip: V3; kn: V3 }
interface Pose { arm: (s: number) => ArmPose; leg: (s: number) => LegPose; turn: number; lean: number; head: number; hy?: number; wide: number; vac?: number; boost: Partial<Record<Part, number>> }
const sym = (sh: V3, el: V3) => (s: number): ArmPose => ({ sh: [sh[0], sh[1] * s, sh[2] * s], el: [el[0], el[1] * s, el[2] * s] });
const legSym = (hip: V3, kn: V3) => (s: number): LegPose => ({ hip: [hip[0], hip[1] * s, hip[2] * s], kn: [kn[0], kn[1] * s, kn[2] * s] });
const ikArm = (s: number, target: V3, pole: V3, lean = 0): ArmPose => {
  const S = new T.Vector3(s * 0.6, 1.5 * Math.cos(lean), 1.5 * Math.sin(lean));
  const L1 = 0.68, L2 = 0.64;
  const D = new T.Vector3(...target).sub(S);
  const d = Math.min(D.length(), L1 + L2 - 0.01);
  D.normalize();
  const ang = Math.acos(Math.max(-1, Math.min(1, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d))));
  const P = new T.Vector3(...pole);
  P.sub(D.clone().multiplyScalar(P.dot(D))).normalize();
  const u = D.clone().multiplyScalar(Math.cos(ang)).add(P.clone().multiplyScalar(Math.sin(ang)));
  const E = S.clone().add(u.clone().multiplyScalar(L1));
  const d2 = S.clone().add(D.clone().multiplyScalar(d)).sub(E).normalize();
  const z = d2.clone().sub(u.clone().multiplyScalar(d2.dot(u)));
  if (z.lengthSq() < 1e-6) z.copy(P);
  z.normalize();
  const y = u.clone().negate(), x = new T.Vector3().crossVectors(y, z).normalize();
  const e = new T.Euler().setFromRotationMatrix(new T.Matrix4().makeBasis(x, y, z), 'XZY');
  return { sh: [e.x, e.y, e.z], el: [-Math.acos(Math.max(-1, Math.min(1, u.dot(d2)))), 0, 0] };
};
const SC_LEAN = -0.1;
const POSES: Record<PoseKey, () => Pose> = (() => {
  let sc: Record<number, ArmPose> | null = null;
  const scArms = () => (sc ??= { 1: ikArm(1, [0.1, 1.08, 0.66], [1, -0.4, -0.6], SC_LEAN), [-1]: ikArm(-1, [-0.03, 1.1, 0.68], [-1, -0.1, 0.5], SC_LEAN) });
  const P: Record<PoseKey, Pose> = {
    relax: { arm: sym([0, 0, 0.2], [0, 0, 0]), leg: legSym([0, 0, 0.03], [0, 0, 0]), turn: 0, lean: 0, head: 0, wide: 0, boost: {} },
    fdb: { arm: sym([0.05, PI / 2, 1.6], [-1.72, 0, 0]), leg: legSym([0, 0, 0.11], [0.05, 0, 0]), turn: 0, lean: -0.03, head: -0.06, wide: 0.03, boost: { biceps: 0.45, delts: 0.25, abs: 0.2, quads: 0.2, lats: 0.15 } },
    fls: { arm: sym([-0.42, 0, 1.0], [-0.1, 0, -2.1]), leg: legSym([0, 0, 0.11], [0.05, 0, 0]), turn: 0, lean: -0.03, head: -0.04, wide: 0.1, boost: { lats: 0.7, chest: 0.15, quads: 0.2 } },
    sc: {
      arm: (s) => scArms()[s],
      leg: (s) => (s > 0 ? { hip: [-0.3, 0, -0.14], kn: [0.6, 0, 0] } : { hip: [0.05, 0, -0.04], kn: [0, 0, 0] }),
      turn: -0.95, lean: SC_LEAN, head: -0.06, hy: 0.55, wide: 0.03,
      boost: { chest: 0.45, biceps: 0.3, delts: 0.25, triceps: 0.2, calves: 0.25 },
    },
    bdb: {
      arm: sym([0.1, PI / 2, 1.6], [-1.72, 0, 0]),
      leg: (s) => (s > 0 ? { hip: [0, 0, 0.1], kn: [0, 0, 0] } : { hip: [0.22, 0, -0.06], kn: [0.42, 0, 0] }),
      turn: PI, lean: -0.04, head: -0.08, wide: 0.05,
      boost: { lats: 0.5, biceps: 0.35, delts: 0.3, glutes: 0.25, hamstrings: 0.3, calves: 0.35 },
    },
    mm: { arm: sym([-0.85, 0, 0.5], [-0.75, 0, -1.5]), leg: legSym([0, 0, 0.13], [0.12, 0, 0]), turn: 0, lean: 0.16, head: 0.12, wide: 0.04, boost: { chest: 0.45, delts: 0.35, biceps: 0.2, forearms: 0.35, lats: 0.25, abs: 0.15 } },
    ant: {
      arm: sym([0.3, 0, 2.55], [0.25, 0, 2.25]),
      leg: (s) => (s > 0 ? { hip: [-0.32, 0, 0.04], kn: [0.06, 0, 0] } : { hip: [0.02, 0, -0.04], kn: [0, 0, 0] }),
      turn: 0, lean: 0.04, head: 0.05, wide: 0.02, vac: 1,
      boost: { abs: 0.55, quads: 0.45 },
    },
  };
  return Object.fromEntries(Object.entries(P).map(([k, v]) => [k, () => v])) as Record<PoseKey, () => Pose>;
})();

interface RigInit { look: Look; levels: Levels; pump: Part[]; lean?: number; low?: boolean }
interface Rig {
  root: T.Group;
  tick: (dt: number, now: number) => void;
  setLevels: (lv: Levels) => void;
  setPump: (parts: Part[]) => void;
  setLean: (l: number) => void;
  setLook: (l: Look) => void;
  /** delay초 뒤에 그 포즈로 */
  setPose: (k: PoseKey, delay?: number) => void;
  pose: () => PoseKey;
  /** 머리 위 한 점 (월드 좌표) */
  headTop: () => T.Vector3;
  dispose: () => void;
}

const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** 캐릭터 하나 (장면에 넣을 수 있는 묶음). low = 그룹 무대용으로 덜 세밀하게 */
function makeRig(init: RigInit): Rig {
  let look = init.look;
  let target: Levels = { ...init.levels };
  let pump = new Set<Part>(init.pump);
  let leanTarget = init.lean ?? 0;
  let lean = leanTarget;
  const lo = !!init.low;

  const body = new T.MeshPhysicalMaterial({ color: look.color, roughness: 0.42, metalness: 0, clearcoat: 0.55, clearcoatRoughness: 0.35 });
  const bodyV = new T.MeshPhysicalMaterial({ color: look.color, roughness: 0.36, metalness: 0, clearcoat: 0.55, clearcoatRoughness: 0.35, vertexColors: true });
  const dark = new T.MeshStandardMaterial({ color: 0x1d2027, roughness: 0.35 });
  const white = new T.MeshBasicMaterial({ color: 0xffffff });
  const blush = new T.MeshStandardMaterial({ color: 0xff9aa8, roughness: 0.8, transparent: true, opacity: 0.55 });
  const acc = new T.MeshStandardMaterial({ color: 0x5b7cfa, roughness: 0.5 });
  const acc2 = new T.MeshStandardMaterial({ color: 0x2b2f3a, roughness: 0.6 });
  const SPH = new T.SphereGeometry(1, lo ? 28 : 40, lo ? 20 : 28);
  const shade = <M extends T.Mesh>(m: M) => { m.castShadow = true; m.receiveShadow = true; return m; };
  const ell = (rx: number, ry: number, rz: number, mat: T.Material = body, x = 0, y = 0, z = 0) => {
    const m = shade(new T.Mesh(SPH, mat));
    m.scale.set(rx, ry, rz);
    m.position.set(x, y, z);
    return m;
  };
  const grp = (parent: T.Object3D, x = 0, y = 0, z = 0) => { const g = new T.Group(); g.position.set(x, y, z); parent.add(g); return g; };

  const segs: Seg[] = [];
  const seg = (parent: T.Object3D, r: V3, pos: V3, side: number, shape: string, hi = false) => {
    const geo = lo ? new T.SphereGeometry(1, hi ? 72 : 48, hi ? 54 : 36) : new T.SphereGeometry(1, hi ? 120 : 84, hi ? 90 : 64);
    geo.rotateY(-PI / 2);
    const p = geo.attributes.position as T.BufferAttribute;
    const base = Float32Array.from(p.array as Float32Array);
    geo.setAttribute('color', new T.BufferAttribute(new Float32Array(p.count * 3).fill(1), 3));
    const map = new Map<string, number>(), dup: [number, number][] = [];
    for (let i = 0; i < p.count; i++) {
      const k = `${Math.round(base[i * 3] * 1e4)},${Math.round(base[i * 3 + 1] * 1e4)},${Math.round(base[i * 3 + 2] * 1e4)}`;
      const had = map.get(k);
      if (had != null) dup.push([had, i]); else map.set(k, i);
    }
    const ang = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) { ang[i * 2] = Math.atan2(base[i * 3], base[i * 3 + 2]); ang[i * 2 + 1] = Math.asin(Math.max(-1, Math.min(1, base[i * 3 + 1]))); }
    const m = shade(new T.Mesh(geo, bodyV));
    m.scale.set(...r);
    m.position.set(...pos);
    parent.add(m);
    segs.push({ geo, base, ang, dup, side, shape: SHAPES[shape] });
    return m;
  };

  // root(위치) > turnG(포즈로 몸 돌리기) > 몸
  const root = new T.Group();
  const turnG = grp(root);
  const torso = grp(turnG);
  const headG = grp(turnG, 0, 2.06, 0);
  const HEAD: V3 = [0.4, 0.37, 0.39];
  headG.add(ell(...HEAD));
  const onHead = (x: number, y: number, lift = 0.005): V3 => [x, y, HEAD[2] * Math.sqrt(Math.max(0, 1 - (x / HEAD[0]) ** 2 - (y / HEAD[1]) ** 2)) + lift];
  const chestM = seg(torso, [0.6, 0.6, 0.47], [0, 1.34, 0], 0, 'chest', true);
  const bellyM = seg(torso, [0.66, 0.56, 0.53], [0, 0.95, 0], 0, 'belly', true);
  const hipsM = seg(torso, [0.5, 0.32, 0.41], [0, 0.64, 0], 0, 'hips', true);
  const limbs: { m: T.Mesh; r: V3 }[] = [];
  const limb = (m: T.Mesh, r: V3) => { limbs.push({ m, r }); return m; };
  const arms: { s: number; sh: T.Group; el: T.Group }[] = [];
  const legs: { s: number; hip: T.Group; kn: T.Group }[] = [];
  for (const s of [1, -1]) {
    const sh = grp(turnG, s * 0.6, 1.5, 0);
    sh.rotation.order = 'XZY';
    limb(seg(sh, [0.17, 0.37, 0.17], [0, -0.35, 0], s, 'upperArm'), [0.17, 0.37, 0.17]);
    const el = grp(sh, 0, -0.68, 0);
    limb(seg(el, [0.15, 0.31, 0.15], [0, -0.29, 0], s, 'foreArm'), [0.15, 0.31, 0.15]);
    el.add(ell(0.17, 0.15, 0.16, body, 0, -0.64, 0.01));
    arms.push({ s, sh, el });
    const hip = grp(turnG, s * 0.27, 0.6, 0);
    limb(seg(hip, [0.22, 0.33, 0.22], [0, -0.25, 0], s, 'thigh'), [0.22, 0.33, 0.22]);
    const kn = grp(hip, 0, -0.55, 0);
    limb(seg(kn, [0.17, 0.29, 0.17], [0, -0.22, 0], s, 'shin'), [0.17, 0.29, 0.17]);
    kn.add(ell(0.2, 0.1, 0.28, body, 0, -0.53, 0.07));
    legs.push({ s, hip, kn });
  }

  // ── 근육 ──
  const cur = Object.fromEntries(PARTS.map(([k]) => [k, target[k] ?? 0])) as Record<Part, number>;
  const flexB = Object.fromEntries(PARTS.map(([k]) => [k, 0])) as Record<Part, number>;
  const effM = {} as Record<Part, number>, effD = {} as Record<Part, number>;
  const applyMus = () => {
    const defMul = 0.7 + 0.5 * lean;
    for (const [k] of PARTS) {
      effM[k] = at(MASS, cur[k]) * (1 + flexB[k]);
      effD[k] = at(DEF, cur[k]) * (1 + flexB[k]) * defMul;
    }
    effM.abs *= 0.45 + 0.55 * lean;
    effD.abs *= 0.3 + 0.8 * lean;
    for (const sg of segs) {
      const pos = sg.geo.attributes.position as T.BufferAttribute, col = sg.geo.attributes.color as T.BufferAttribute;
      const n = pos.count, pa = pos.array as Float32Array, ca = col.array as Float32Array;
      if (!sg.w) {
        sg.keys = Object.keys(sg.shape(0, 0, sg.side)) as Part[];
        sg.w = sg.keys.map(() => new Float32Array(n));
        for (let i = 0; i < n; i++) { const parts = sg.shape(sg.ang[i * 2], sg.ang[i * 2 + 1], sg.side); sg.keys.forEach((k, j) => { sg.w![j][i] = parts[k] ?? 0; }); }
      }
      const keys = sg.keys!, W = sg.w;
      for (let i = 0; i < n; i++) {
        let d = 0, pm = 0, groove = 0;
        for (let j = 0; j < keys.length; j++) {
          const k = keys[j], w = W[j][i];
          const v = w * (w < 0 ? effD[k] : effM[k]);
          d += v;
          if (v < 0) groove -= v;
          else if (pump.has(k)) pm += v;
        }
        const f = 1 + d;
        pa[i * 3] = sg.base[i * 3] * f; pa[i * 3 + 1] = sg.base[i * 3 + 1] * f; pa[i * 3 + 2] = sg.base[i * 3 + 2] * f;
        const ao = 1 - Math.min(0.45, groove * 8);
        const pw = Math.min(1, pm * 7);
        ca[i * 3] = ao * (1 + (PUMP[0] - 1) * pw); ca[i * 3 + 1] = ao * (1 + (PUMP[1] - 1) * pw); ca[i * 3 + 2] = ao * (1 + (PUMP[2] - 1) * pw);
      }
      pos.needsUpdate = true; col.needsUpdate = true;
      sg.geo.computeVertexNormals();
      const nr = (sg.geo.attributes.normal as T.BufferAttribute).array as Float32Array;
      for (const [a, b] of sg.dup) for (let j = 0; j < 3; j++) { const v = (nr[a * 3 + j] + nr[b * 3 + j]) / 2; nr[a * 3 + j] = v; nr[b * 3 + j] = v; }
      sg.geo.attributes.normal.needsUpdate = true;
    }
  };

  // ── 얼굴 ──
  const face = grp(headG);
  const place = (m: T.Mesh, p: V3, dy = 0) => { m.position.set(p[0], p[1] + dy, p[2]); m.lookAt(p[0] * 3, (p[1] + dy) * 3, p[2] * 3); return m; };
  const buildFace = () => {
    face.clear();
    for (const s of [1, -1]) {
      const b = new T.Mesh(SPH, blush); b.scale.set(0.07, 0.04, 0.02); face.add(place(b, onHead(s * 0.24, -0.08, -0.01)));
      const e = onHead(s * 0.13, 0.04);
      if (look.face === 'dots') { const m = new T.Mesh(SPH, dark); m.scale.set(0.045, 0.055, 0.025); face.add(place(m, e)); }
      if (look.face === 'sparkle') {
        const m = new T.Mesh(SPH, dark); m.scale.set(0.065, 0.08, 0.03); face.add(place(m, e));
        const h = new T.Mesh(SPH, white); h.scale.set(0.02, 0.022, 0.01); h.position.set(e[0] + 0.022, e[1] + 0.03, e[2] + 0.022); face.add(h);
      }
      if (look.face === 'happy' || look.face === 'sleepy') {
        const arc = place(new T.Mesh(new T.TorusGeometry(0.05, 0.013, 8, 24, PI), dark), e, -0.01);
        if (look.face === 'sleepy') arc.rotateZ(PI);
        face.add(arc);
      }
    }
    if (look.face !== 'sleepy') { const m = place(new T.Mesh(new T.TorusGeometry(0.04, 0.011, 8, 20, PI), dark), onHead(0, -0.1)); m.rotateZ(PI); face.add(m); }
    else { const o = new T.Mesh(SPH, dark); o.scale.set(0.022, 0.018, 0.01); face.add(place(o, onHead(0, -0.12))); }
  };

  // ── 소품 ──
  const gear = grp(turnG);
  let gearParts: T.Object3D[] = [];
  const buildGear = () => {
    for (const p of gearParts) p.parent?.remove(p);
    gearParts = [];
    gear.clear();
    const H = new T.Group(); H.position.copy(headG.position); gear.add(H);
    if (look.head === 'band') { const b = shade(new T.Mesh(new T.TorusGeometry(1, 0.085, 14, 60), acc)); b.scale.set(0.402, 0.392, 0.42); b.rotation.x = PI / 2; b.position.y = 0.15; H.add(b); }
    if (look.head === 'cap') {
      const c = shade(new T.Mesh(new T.SphereGeometry(1, 40, 20, 0, PI * 2, 0, PI / 2), acc)); c.scale.set(0.415, 0.36, 0.405); c.position.y = 0.07; H.add(c);
      const br = shade(new T.Mesh(new T.CylinderGeometry(0.24, 0.24, 0.03, 32, 1, false, -PI / 2, PI), acc)); br.scale.set(1.2, 1, 1.15); br.position.set(0, 0.09, 0.3); br.rotation.x = 0.12; H.add(br);
    }
    if (look.head === 'glasses') {
      for (const s of [1, -1]) H.add(place(new T.Mesh(new T.TorusGeometry(0.075, 0.012, 8, 32), acc2), onHead(s * 0.13, 0.04, 0.035)));
      const p = onHead(0, 0.06, 0.04); const br = new T.Mesh(new T.CylinderGeometry(0.008, 0.008, 0.11, 8), acc2); br.rotation.z = PI / 2; br.position.set(...p); H.add(br);
    }
    if (look.wrist) for (const a of arms) { const w = shade(new T.Mesh(new T.CylinderGeometry(0.158, 0.158, 0.09, 28), acc)); w.position.set(0, -0.5, 0); a.el.add(w); gearParts.push(w); }
    if (look.belt) {
      const b = shade(new T.Mesh(new T.CylinderGeometry(1, 1, 0.16, 48, 1, true), acc2)); b.scale.set(0.585, 1, 0.47); b.position.y = 0.74; gear.add(b);
      const k = shade(new T.Mesh(new T.BoxGeometry(0.16, 0.13, 0.04), acc)); k.position.set(0, 0.74, 0.475); gear.add(k);
    }
  };

  // ── 포즈 ──
  let pose: PoseKey = 'relax';
  let pending: { k: PoseKey; at: number } | null = null;
  const pc = { turn: 0, lean: 0, head: 0, hy: 0, wide: 0, vac: 0 };
  const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
  const toward = (o: T.Euler, t: V3, k: number) => { o.x = lerp(o.x, t[0], k); o.y = lerp(o.y, t[1], k); o.z = lerp(o.z, t[2], k); };
  const reduce = reduceMotion();
  let dirty = false;
  const tick = (dt: number, now: number) => {
    if (pending && now >= pending.at) { pose = pending.k; pending = null; }
    const P = POSES[pose]();
    const k = reduce ? 1 : Math.min(1, dt * 6);
    for (const key of ['turn', 'lean', 'head', 'hy', 'wide', 'vac'] as const) pc[key] = lerp(pc[key], (P[key] as number | undefined) ?? 0, k);
    turnG.rotation.y = pc.turn;
    for (const a of arms) { const t = P.arm(a.s); toward(a.sh.rotation, t.sh, k); toward(a.el.rotation, t.el, k); }
    for (const l of legs) { const t = P.leg(l.s); toward(l.hip.rotation, t.hip, k); toward(l.kn.rotation, t.kn, k); }
    let changed = dirty;
    dirty = false;
    if (Math.abs(leanTarget - lean) > 0.002) { lean += (leanTarget - lean) * Math.min(1, dt * 4); changed = true; }
    for (const [p] of PARTS) {
      const d = (target[p] ?? 0) - cur[p];
      if (Math.abs(d) > 0.002) { cur[p] += d * Math.min(1, dt * 6); changed = true; }
      const bd = (P.boost[p] ?? 0) - flexB[p];
      if (Math.abs(bd) > 0.002) { flexB[p] += bd * k; changed = true; }
    }
    if (changed) applyMus();
    const breathe = reduce ? 0 : Math.sin(now / 900) * 0.012;
    torso.rotation.x = pc.lean;
    torso.scale.set(1 + pc.wide, 1 + breathe, 1 + pc.wide * 0.5);
    headG.rotation.x = pc.head + pc.lean;
    headG.rotation.y = pc.hy;
    bellyM.scale.set(0.66 * (1 - 0.09 * pc.vac) * (1 - 0.15 * lean), 0.56 * (1 - 0.03 * lean), 0.53 * (1 - 0.24 * pc.vac) * (1 - 0.2 * lean));
    chestM.scale.set(0.6 * (1 + 0.04 * pc.vac) * (1 - 0.03 * lean), 0.6, 0.47 * (1 + 0.05 * pc.vac) * (1 - 0.06 * lean));
    hipsM.scale.set(0.5 * (1 - 0.1 * lean), 0.32, 0.41 * (1 - 0.12 * lean));
    for (const { m, r } of limbs) m.scale.set(r[0] * (1 - 0.1 * lean), r[1], r[2] * (1 - 0.1 * lean));
    const cl = Math.cos(pc.lean), sl = Math.sin(pc.lean);
    headG.position.set(0, (2.06 + breathe * 0.6) * cl, 2.06 * sl);
    for (const a of arms) a.sh.position.set(a.s * 0.6, 1.5 * cl, 1.5 * sl);
    const H = gear.children[0];
    if (H) { H.position.copy(headG.position); H.rotation.x = headG.rotation.x; H.rotation.y = pc.hy; }
  };

  buildFace();
  buildGear();
  applyMus();
  const tmp = new T.Vector3();
  return {
    root,
    tick,
    setLevels: (lv) => { target = { ...lv }; },
    setPump: (parts) => { pump = new Set(parts); dirty = true; },
    setLean: (l) => { leanTarget = Math.max(0, Math.min(1, l)); },
    setLook: (l) => {
      const faceChanged = l.face !== look.face;
      const gearChanged = l.head !== look.head || l.wrist !== look.wrist || l.belt !== look.belt;
      look = l;
      body.color.set(l.color);
      bodyV.color.set(l.color);
      if (faceChanged) buildFace();
      if (gearChanged) buildGear();
    },
    setPose: (k, delay = 0) => { if (delay > 0) pending = { k, at: performance.now() + delay * 1000 }; else { pose = k; pending = null; } },
    pose: () => pending?.k ?? pose,
    headTop: () => headG.getWorldPosition(tmp).add(new T.Vector3(0, 0.55, 0)),
    dispose: () => {
      root.traverse((o) => { if ((o as T.Mesh).geometry) (o as T.Mesh).geometry.dispose(); });
      for (const m of [body, bodyV, dark, white, blush, acc, acc2]) m.dispose();
    },
  };
}

/** 장면·조명·바닥·끌어서 돌리기 (한 명 무대와 그룹 무대가 같이 씀) */
function makeStage(canvas: HTMLCanvasElement, opts: { width: number; depth?: number; onTap?: () => void; interactive?: boolean }) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(30, 1, 0.1, 80);
  scene.add(new T.HemisphereLight(0xffffff, 0x7d869c, 0.58 * PI));
  const key = new T.DirectionalLight(0xffffff, 1.3 * PI);
  key.position.set(2.2, 5.5, 3.6);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  const hw = opts.width / 2 + 1.2;
  Object.assign(key.shadow.camera, { left: -hw, right: hw, top: 3.4, bottom: -1.2 - (opts.depth ?? 0) });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.radius = 6;
  key.shadow.bias = -0.0008;
  scene.add(key);
  const rim = new T.DirectionalLight(0xbfd0ff, 0.6 * PI);
  rim.position.set(-3, 2.5, -3);
  scene.add(rim);
  const ground = new T.Mesh(new T.CircleGeometry(hw + 1, 64), new T.ShadowMaterial({ opacity: 0.18 }));
  ground.rotation.x = -PI / 2;
  ground.position.y = -0.62;
  ground.receiveShadow = true;
  scene.add(ground);
  const spin = new T.Group();
  scene.add(spin);

  // 카메라: 무대 폭이 화면에 다 들어오게
  const fit = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const t = Math.tan((camera.fov * PI) / 360);
    const needH = 3.35 / 2 / t;
    const needW = (opts.width / 2 + (opts.width > 0.1 ? 1.45 : 0.95)) / (t * camera.aspect);
    const dist = Math.max(7.4, needH, needW) + (opts.depth ?? 0) * 0.6;
    camera.position.set(0, 1.25 + (opts.depth ?? 0) * 0.35, dist);
    camera.lookAt(0, 0.95, -(opts.depth ?? 0) * 0.3);
    camera.updateProjectionMatrix();
  };
  const ro = new ResizeObserver(fit);
  ro.observe(canvas);

  let rotY = opts.width > 0.1 ? 0 : -0.35, rotX = 0, vel = 0;
  let drag: { t: number; moved: number; lx: number; ly: number } | null = null;
  const down = (e: PointerEvent) => { canvas.setPointerCapture(e.pointerId); drag = { t: performance.now(), moved: 0, lx: e.clientX, ly: e.clientY }; vel = 0; };
  const move = (e: PointerEvent) => {
    if (!drag) return;
    const dx = e.clientX - drag.lx, dy = e.clientY - drag.ly;
    drag.lx = e.clientX; drag.ly = e.clientY; drag.moved += Math.abs(dx) + Math.abs(dy);
    rotY += dx * 0.012; vel = dx * 0.012;
    rotX = Math.max(-0.35, Math.min(0.35, rotX + dy * 0.006));
  };
  const up = () => { if (drag && drag.moved < 8 && performance.now() - drag.t < 350) opts.onTap?.(); drag = null; };
  const cancel = () => { drag = null; };
  if (opts.interactive !== false) {
    canvas.addEventListener('pointerdown', down);
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', cancel);
  }
  const step = () => {
    if (!drag) { rotY += vel; vel *= 0.92; if (Math.abs(vel) < 0.0005) vel = 0; rotX *= 0.95; }
    spin.rotation.y = rotY;
    spin.rotation.x = rotX;
  };
  return {
    renderer, scene, camera, spin, step, fit,
    front: () => { rotY = 0; rotX = 0; vel = 0; },
    dispose: () => {
      ro.disconnect();
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', up);
      canvas.removeEventListener('pointercancel', cancel);
      ground.geometry.dispose();
      renderer.dispose();
    },
  };
}

export function createCharacter(
  canvas: HTMLCanvasElement,
  init: { look: Look; levels: Levels; pump: Part[]; lean?: number; interactive?: boolean; onPose?: (k: PoseKey) => void },
): CharacterApi {
  const rig = makeRig(init);
  const nextPose = () => {
    const p = rig.pose();
    const k = POSE_ORDER[(POSE_ORDER.indexOf(p as (typeof POSE_ORDER)[number]) + 1) % POSE_ORDER.length];
    rig.setPose(k);
    init.onPose?.(k);
  };
  const st = makeStage(canvas, { width: 0, onTap: nextPose, interactive: init.interactive });
  st.spin.add(rig.root);
  st.fit();
  let last = performance.now(), raf = 0;
  const loop = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    st.step();
    rig.tick(dt, now);
    st.renderer.render(st.scene, st.camera);
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);
  return {
    setLevels: rig.setLevels,
    setPump: rig.setPump,
    setLean: rig.setLean,
    setLook: rig.setLook,
    setPose: (k) => { rig.setPose(k); init.onPose?.(k); },
    nextPose,
    front: st.front,
    dispose: () => { cancelAnimationFrame(raf); rig.dispose(); st.dispose(); },
  };
}

export interface GroupMember { look: Look; levels: Levels; pump: Part[]; lean?: number }
export interface GroupStageApi {
  /** 모두 같은 포즈 (조금씩 시간차) */
  setPose: (k: PoseKey) => void;
  front: () => void;
  dispose: () => void;
}

/**
 * 그룹 무대: 멤버 캐릭터들이 나란히 섬 (4명 이상이면 앞뒤 두 줄).
 * labels: 각 멤버 머리 위에 따라다닐 HTML 요소 (닉네임·🏆), 순서는 members와 같음.
 */
export function createGroupStage(
  canvas: HTMLCanvasElement,
  members: GroupMember[],
  opts: { labels: () => (HTMLElement | null)[]; onTap?: () => void },
): GroupStageApi {
  const n = members.length;
  // 가장 넓은 포즈(더블 바이셉스)에서도 팔이 안 겹치게
  const GAP = 2.75;
  const front = n <= 3 ? n : Math.ceil(n / 2);
  const back = n - front;
  const width = (Math.max(front, back) - 1) * GAP;
  const depth = back > 0 ? 1.8 : 0;
  const st = makeStage(canvas, { width, depth, onTap: opts.onTap });
  const rigs = members.map((m, i) => {
    const r = makeRig({ ...m, low: true });
    const row = i < front ? 0 : 1;
    const idx = row === 0 ? i : i - front;
    const cnt = row === 0 ? front : back;
    r.root.position.set((idx - (cnt - 1) / 2) * GAP, 0, row === 0 ? 0 : -depth);
    st.spin.add(r.root);
    return r;
  });
  st.fit();
  const v = new T.Vector3();
  let last = performance.now(), raf = 0;
  const loop = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    st.step();
    for (const r of rigs) r.tick(dt, now);
    st.renderer.render(st.scene, st.camera);
    // 머리 위 이름표
    const els = opts.labels();
    const w = canvas.clientWidth, h = canvas.clientHeight;
    rigs.forEach((r, i) => {
      const el = els[i];
      if (!el) return;
      v.copy(r.headTop()).project(st.camera);
      el.style.transform = `translate(${((v.x + 1) / 2) * w}px, ${((1 - v.y) / 2) * h}px) translate(-50%, -100%)`;
      el.style.zIndex = String(i < front ? 2 : 1);
    });
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);
  return {
    setPose: (k) => rigs.forEach((r, i) => r.setPose(k, i * 0.12)),
    front: st.front,
    dispose: () => { cancelAnimationFrame(raf); for (const r of rigs) r.dispose(); st.dispose(); },
  };
}
