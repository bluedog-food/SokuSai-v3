import type { Face, Point, Tone } from './geometry.ts';

/** 完成した機体の立体。x は右、y は尾の向き、z は上で、真上から見ると折り終えた形に重なる */
type Point3 = readonly [x: number, y: number, z: number];
export type Part = { tone: Tone; points: Point3[] };

const NOSE: Point3 = [0, 0, 0];
const BODY_EDGE: Point3 = [-13, 258, 0];
const WING_TIP: Point3 = [-124, 246, 16];

export const LEFT_KEEL: Part = { tone: 'keel', points: [NOSE, BODY_EDGE, [0, 292, -52]] };
export const LEFT_WING: Part = { tone: 'inner', points: [NOSE, WING_TIP, [-112, 274, 14], BODY_EDGE] };
export const LEFT_CORNER: Part = { tone: 'outer', points: [NOSE, [-9, 178, 0], WING_TIP] };

const mirror = ({ tone, points }: Part): Part => ({ tone, points: points.map(([x, y, z]) => [-x, y, z] as const) });
// 折った角は翼の上に重なるため、翼と組にして必ずあとに描く
const LEFT = [[LEFT_KEEL], [LEFT_WING, LEFT_CORNER]];
const GROUPS: Part[][] = [...LEFT, ...LEFT.map((parts) => parts.map(mirror))];

/** 機体の向き（度）。bank は左右の傾き、climb は機首の上げ、turn は右への向き、tilt は視点を真上から水平へ下げる角度 */
export type Pose = { bank: number; climb: number; turn: number; tilt: number };

export const TOP_VIEW: Pose = { bank: 0, climb: 0, turn: 0, tilt: 0 };
/** 折り終えて、飛ばすのを待つ姿勢 */
export const READY: Pose = { bank: -8, climb: 12, turn: 52, tilt: 52 };

export const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export const mixPose = (a: Pose, b: Pose, t: number): Pose => ({
  bank: mix(a.bank, b.bank, t),
  climb: mix(a.climb, b.climb, t),
  turn: mix(a.turn, b.turn, t),
  tilt: mix(a.tilt, b.tilt, t),
});

const CENTER_Y = 150;

function rotate(a: number, b: number, degrees: number): [number, number] {
  const r = (degrees * Math.PI) / 180;
  return [a * Math.cos(r) - b * Math.sin(r), a * Math.sin(r) + b * Math.cos(r)];
}

/** 画面上の位置と、手前ほど大きい奥行き */
function project([px, py, pz]: Point3, { bank, climb, turn, tilt }: Pose) {
  const [z1, x1] = rotate(pz, px, bank);
  const [y2, z2] = rotate(py - CENTER_Y, z1, -climb);
  const [x3, y3] = rotate(x1, y2, turn);
  const [y4, depth] = rotate(y3, z2, tilt);
  return { point: [x3, y4 + CENTER_Y] as Point, depth };
}

/** 向きを変えた機体。奥の面から順に並ぶ */
export function planeFaces(pose: Pose): Face[] {
  return GROUPS.map((parts) => {
    const faces = parts.map(({ tone, points }) => ({ tone, projected: points.map((p) => project(p, pose)) }));
    const depths = faces.flatMap(({ projected }) => projected.map(({ depth }) => depth));
    return {
      depth: depths.reduce((sum, d) => sum + d, 0) / depths.length,
      faces: faces.map(({ tone, projected }): Face => ({ tone, points: projected.map(({ point }) => point) })),
    };
  })
    .sort((a, b) => a.depth - b.depth)
    .flatMap(({ faces }) => faces);
}
