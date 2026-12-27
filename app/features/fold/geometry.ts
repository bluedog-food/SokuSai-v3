import { LEFT_CORNER, LEFT_KEEL, LEFT_WING, mix, type Part } from './plane.ts';

/** 紙飛行機の形（C-2）。紙は幅200・高さ280で、上辺の中央を原点とする。 */
export type Point = readonly [x: number, y: number];
export type Tone = 'inner' | 'outer' | 'keel';
/** shade は折っている面の暗さ（0〜1）、shadow はその面が下に落とす影 */
export type Face = { points: Point[]; tone: Tone; shade?: number; shadow?: Point[] };

export const STEPS = [
  { action: '縦半分に折る', text: '縦半分に折って、まんなかに折り目をつけます。' },
  { action: '左の角を折る', text: '左の角を、まんなかの折り目に合わせます。' },
  { action: '右の角を折る', text: '右の角も、同じように合わせます。' },
  { action: '左の翼を折る', text: '左の翼を、まんなかの折り目に合わせて折ります。' },
  { action: '右の翼を折る', text: '右の翼も、同じように折ります。' },
  { action: '翼を広げる', text: '翼をふわりと広げて、できあがりです。' },
] as const;

const W = 100;
const H = 280;
const NOSE: Point = [0, 0];
// 角を折ると、上辺の角 (-W, 0) が中心線の (0, W) に重なる
const CORNER_EDGE: Point = [-W, W];
// 翼は、斜めの辺を中心線に重ねるように折る。折り線と紙の左端が交わる点
const WING_EDGE: Point = [-W, W / Math.tan(Math.PI / 8)];
const WING_ON_FLAP: Point = [-W * Math.tan(Math.PI / 8), W];

const flip = (points: Point[]) => points.map(([x, y]) => [-x, y] as const);
const mirror = (f: Face): Face => ({ ...f, points: flip(f.points), ...(f.shadow && { shadow: flip(f.shadow) }) });
const face = (tone: Tone, ...points: Point[]): Face => ({ tone, points });

// 持ち上がった点を、高さに応じて画面の上へずらす割合
const LIFT = 0.22;

/** 直線 a-b を軸に点を回す。t=0 で元の位置、t=1 で反対側に重なる。lift=0 なら真上から見た位置 */
export function foldPoint([x, y]: Point, a: Point, b: Point, t: number, lift = LIFT): Point {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const k = ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy);
  const foot: Point = [a[0] + k * dx, a[1] + k * dy];
  const c = Math.cos(Math.PI * t);
  const height = Math.hypot(x - foot[0], y - foot[1]) * Math.sin(Math.PI * t);
  return [foot[0] + (x - foot[0]) * c, foot[1] + (y - foot[1]) * c - height * lift];
}

const signedArea = (points: Point[]) =>
  points.reduce((sum, [x, y], i) => {
    const [nx, ny] = points[(i + 1) % points.length] ?? [0, 0];
    return sum + x * ny - nx * y;
  }, 0);

function turn(f: Face, a: Point, b: Point, t: number): Face {
  if (t === 0) return f;
  const points = f.points.map((p) => foldPoint(p, a, b, t));
  // 向きが逆に見えたら、裏側が見えている
  const turned = signedArea(points) * signedArea(f.points) < 0;
  const tone = turned ? (f.tone === 'inner' ? 'outer' : 'inner') : f.tone;
  if (t === 1) return { tone, points };
  return { tone, points, shade: Math.sin(Math.PI * t), shadow: f.points.map((p) => foldPoint(p, a, b, t, 0)) };
}

const SHEET = face('inner', [-W, 0], NOSE, [0, H], [-W, H]);

/** 左半分の形。corner と wing は、それぞれの折りの進み具合（0〜1） */
function leftHalf(corner: number, wing: number): Face[] {
  if (corner === 0) return [SHEET];
  const cornerFlap = turn(face('inner', [-W, 0], NOSE, CORNER_EDGE), NOSE, CORNER_EDGE, corner);
  if (wing === 0) return [face('inner', NOSE, [0, H], [-W, H], CORNER_EDGE), cornerFlap];
  const wingFlap = turn(face('inner', NOSE, CORNER_EDGE, WING_EDGE), NOSE, WING_EDGE, wing);
  const folding = [wingFlap];
  // 折った角のうち、翼と一緒に回る部分。裏返ると翼の下に隠れる
  if (wingFlap.tone === 'inner') {
    const { points, tone, shade } = turn(face('outer', NOSE, CORNER_EDGE, WING_ON_FLAP), NOSE, WING_EDGE, wing);
    folding.push({ points, tone, shade });
  }
  return [face('inner', NOSE, WING_EDGE, [-W, H], [0, H]), face('outer', NOSE, WING_ON_FLAP, [0, W]), ...folding];
}

const FLAT_WING = foldPoint(CORNER_EDGE, NOSE, WING_EDGE, 1);
/** 広げる前の平らな形。各点が、立体を真上から見た位置へ動く */
const OPENING: { from: Point[]; part: Part }[] = [
  { from: [NOSE, [0, H], [0, H]], part: LEFT_KEEL },
  { from: [NOSE, WING_EDGE, [-W, H], [0, H]], part: LEFT_WING },
  { from: [NOSE, FLAT_WING, WING_EDGE], part: LEFT_CORNER },
];

function opened(t: number): Face[] {
  return OPENING.flatMap(({ from, part }) => {
    const points = part.points.map(([x, y], i): Point => {
      const [fx, fy] = from[i] ?? [x, y];
      return [mix(fx, x, t), mix(fy, y, t)];
    });
    const f = { tone: part.tone, points };
    return [f, mirror(f)];
  });
}

/** step 番目（0〜5）の工程を t（0〜1）まで進めた形。奥の面から順に並ぶ */
export function foldFrame(step: number, t: number): Face[] {
  if (step >= 5) return opened(t);
  // 折り目は、一度折ってから見せる
  if (step === 0 && t === 0) return [face('inner', [-W, 0], [W, 0], [W, H], [-W, H])];
  const progress = (n: number) => (step > n ? 1 : step === n ? t : 0);
  const left = leftHalf(progress(1), progress(3));
  if (step === 0) {
    // 半分に折ってから開き、折り目だけを残す
    const right = turn(mirror(SHEET), NOSE, [0, H], Math.sin(Math.PI * t));
    return [...left, right];
  }
  return [...left, ...leftHalf(progress(2), progress(4)).map(mirror)];
}
