import type { StarTraits } from './star-key.ts';

// 夜空の見え方の計算。画面と共有カードで同じ絵になるよう、両方がここを使う。

/** 天の川の中心線。画面の左下から右上へ流れる（座標は 0〜1）。 */
export const bandCenterY = (x: number) => 0.85 - 0.7 * x;

/** 天の川の画像の一辺（ピクセル） */
export const MILKY_WAY_SIZE = 384;
/** 濃さが最大のときの不透明度 */
export const MILKY_WAY_ALPHA = 0.85;

function hash(x: number, y: number): number {
  let h = Math.imul(x, 374_761_393) + Math.imul(y, 668_265_263);
  h = Math.imul(h ^ (h >>> 13), 1_274_126_177);
  return ((h ^ (h >>> 16)) >>> 0) / 4_294_967_296;
}

function noise(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const top = hash(ix, iy) * (1 - u) + hash(ix + 1, iy) * u;
  const bottom = hash(ix, iy + 1) * (1 - u) + hash(ix + 1, iy + 1) * u;
  return top * (1 - v) + bottom * v;
}

function fbm(x: number, y: number): number {
  let sum = 0;
  let amplitude = 0.5;
  let frequency = 1;
  for (let octave = 0; octave < 5; octave++) {
    sum += noise(x * frequency, y * frequency) * amplitude;
    amplitude *= 0.5;
    frequency *= 2.03;
  }
  return sum;
}

/** 天の川の画像（RGBA）。濃さは使う側の不透明度で変える。 */
export function milkyWayPixels(): Uint8ClampedArray<ArrayBuffer> {
  const SIZE = MILKY_WAY_SIZE;
  const pixels = new Uint8ClampedArray(SIZE * SIZE * 4);
  for (let py = 0; py < SIZE; py++) {
    for (let px = 0; px < SIZE; px++) {
      const x = px / SIZE;
      const y = py / SIZE;
      const cloud = fbm(x * 5 + 11, y * 5 + 3);
      const distance = y - bandCenterY(x) + (cloud - 0.5) * 0.16;
      const glow = Math.exp(-(distance ** 2) / 0.035);
      const core = Math.exp(-(distance ** 2) / 0.006);
      // 中央を走る暗い帯。白いもやに見せないための陰影
      const dust = Math.exp(-((distance + 0.02) ** 2) / 0.0012) * fbm(x * 9 + 40, y * 9 + 7);
      const grain = 0.94 + hash(px, py) * 0.12;
      const light = Math.max(0, (glow * 0.3 + core * 0.5) * (0.35 + cloud * 1.15) - dust * 0.55) * grain;
      const at = (py * SIZE + px) * 4;
      pixels[at] = 176 + core * 58;
      pixels[at + 1] = 196 + core * 30;
      pixels[at + 2] = 255 - core * 18;
      pixels[at + 3] = Math.min(255, light * 255);
    }
  }
  return pixels;
}

/** 一部の星を天の川へ寄せる。どの星を寄せるかもキーだけで決まる。 */
export function place({ x, y }: StarTraits): { x: number; y: number } {
  const pulled = (Math.floor(x * 4096) * 7 + Math.floor(y * 4096) * 13) % 100 < 38;
  if (!pulled) return { x, y };
  const center = bandCenterY(x);
  return { x, y: center + (y - center) * 0.35 };
}

/** 夜空のUUIDから決まる乱数（背景の星用） */
export function seededRandom(seed: string): () => number {
  let state = 2_166_136_261;
  for (const char of seed) state = Math.imul(state ^ char.charCodeAt(0), 16_777_619);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}
