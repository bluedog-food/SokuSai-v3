/** 天の川の濃さ（仕様書 6.6）。数値は初期値で、段階1の試作で調整する。 */
export const NORMAL_LIMIT = 2_700;
export const SPECIAL_LIMIT = 300;
const SATURATION = 1_000_000;
const STEPS = 20;

export function overflowCount(normal: number, special: number): number {
  return Math.max(0, normal - NORMAL_LIMIT) + Math.max(0, special - SPECIAL_LIMIT);
}

/** 総数を逆算できないよう、0.05刻みに切り上げる */
export function milkyWayDensity(normal: number, special: number): number {
  const overflow = overflowCount(normal, special);
  if (overflow === 0) return 0;
  const raw = Math.min(1, Math.log10(1 + overflow / 300) / Math.log10(1 + SATURATION / 300));
  // 整数の段に直してから割り、0.15000000000000002 のような値を避ける
  return Math.ceil(raw * STEPS - 1e-9) / STEPS;
}
