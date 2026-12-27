import { mix, mixPose, type Pose, READY } from '../fold/plane.ts';

/** 星がともる場所。画面の幅と高さに対する割合（%） */
export const STAR = { x: 72, y: 20 } as const;
const START = { x: 38, y: 70 } as const;
// 少し沈んでから、右上の空へ滑空する
const DIP = { x: 46, y: 84 } as const;
const RISE = { x: 58, y: 48 } as const;

const AWAY: Pose = { bank: 0, climb: 20, turn: 38, tilt: 68 };
const FADE_FROM = 0.88;

const bezier = (a: number, b: number, c: number, d: number, t: number) =>
  (1 - t) ** 3 * a + 3 * (1 - t) ** 2 * t * b + 3 * (1 - t) * t ** 2 * c + t ** 3 * d;

/** 飛行の進み具合（0〜1）から、機体の位置、大きさ、向きを求める（C-3） */
export function flightAt(t: number) {
  const pose = mixPose(READY, AWAY, t);
  return {
    x: bezier(START.x, DIP.x, RISE.x, STAR.x, t),
    y: bezier(START.y, DIP.y, RISE.y, STAR.y, t),
    scale: mix(1, 0.04, 1 - (1 - t) ** 1.6),
    opacity: t < FADE_FROM ? 1 : (1 - t) / (1 - FADE_FROM),
    // 左右に揺れながら遠ざかる。両端では揺れない
    pose: { ...pose, bank: pose.bank + 16 * Math.sin(2 * Math.PI * t) },
  };
}
