import { isStarKey } from './star-key.ts';

/** 共通の夜空（仕様書 4.1）。総数は含めない。 */
export type SkyData = { v: 1; normal: string[]; special: string[]; density: number };
export type MyStars = { normal: string[]; special: string[] };

export type SkyDiff = { added: string[]; removed: string[] };

export function diffStars(prev: Iterable<string>, next: Iterable<string>): SkyDiff {
  const before = new Set(prev);
  const after = new Set(next);
  return {
    added: [...after].filter((key) => !before.has(key)),
    removed: [...before].filter((key) => !after.has(key)),
  };
}

/** 自分の星を共通側から除く。同じ星を二重に描かないため。 */
export function withoutMine(common: string[], mine: string[]): string[] {
  const own = new Set(mine);
  return common.filter((key) => isStarKey(key) && !own.has(key));
}
