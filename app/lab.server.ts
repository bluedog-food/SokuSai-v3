import { milkyWayDensity, NORMAL_LIMIT, SPECIAL_LIMIT } from '../domain/density.ts';
import type { MyStars, SkyData } from '../domain/sky.ts';
import { starKeyFromUuid } from '../domain/star-key.ts';

const SPECIAL_RATIO = 0.03;
const SWAPPED_PER_STEP = 30;

export const labEnabled = () => import.meta.env.DEV || process.env.SOKUSAI_LAB === '1';

/** 番号から決まる擬似的なUUID（splitmix32）。何度開いても同じ夜空になる。 */
function fakeUuid(index: number, seed: number): string {
  let state = (Math.imul(index, 0x9e3779b1) ^ seed) | 0;
  const next = () => {
    state = (state + 0x9e3779b9) | 0;
    let t = state ^ (state >>> 16);
    t = Math.imul(t, 0x21f0aaad);
    t ^= t >>> 15;
    t = Math.imul(t, 0x735a2d97);
    return ((t ^ (t >>> 15)) >>> 0).toString(16).padStart(8, '0');
  };
  return next() + next() + next() + next();
}

function representatives(total: number, limit: number, step: number, seed: number): string[] {
  // 枠を超えたら、更新のたびに古い代表が外れて新しい代表が入る
  const start = total >= limit ? step * SWAPPED_PER_STEP : 0;
  const count = Math.min(limit, total);
  return Array.from({ length: count }, (_, i) => starKeyFromUuid(fakeUuid(start + i, seed)));
}

/** planes 機が届いた夜空を模したデータ。step は10分ごとの再取得の回数。 */
export function fakeSky(planes: number, step: number): { sky: SkyData; mine: MyStars } {
  const specialTotal = Math.floor(planes * SPECIAL_RATIO);
  const normalTotal = planes - specialTotal;
  const grown = normalTotal < NORMAL_LIMIT ? normalTotal + step * SWAPPED_PER_STEP : normalTotal;
  const normal = representatives(grown, NORMAL_LIMIT, step, 0x51a7);
  const special = representatives(specialTotal, SPECIAL_LIMIT, 0, 0x7e11);
  return {
    sky: { v: 1, normal, special, density: milkyWayDensity(grown, specialTotal) },
    // 枠を超えた夜空では、代表に入っていない自分の星もある
    mine: {
      normal: [
        ...normal.slice(-3),
        ...(normalTotal > NORMAL_LIMIT ? representatives(4, 4, 0, 0x33c5) : []),
      ],
      special: special.slice(-1),
    },
  };
}
