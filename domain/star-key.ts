/**
 * 星のキー（仕様書 4.1）。planes.id の先頭48ビットを base64url にした8文字。
 * 位置・大きさ・またたきは、すべてこの値から決まる。
 */
export type StarTraits = {
  /** 画面の左上を (0,0)、右下を (1,1) とする位置 */
  x: number;
  y: number;
  /** 0（小さい）〜 1（大きい）。小さい星ほど多い */
  size: number;
  /** またたきの周期（秒） */
  period: number;
  /** またたきの開始位置（ラジアン） */
  phase: number;
};

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const KEY_PATTERN = /^[A-Za-z0-9_-]{8}$/;

export function starKeyFromUuid(uuid: string): string {
  const hex = uuid.replaceAll('-', '').slice(0, 12);
  if (!/^[0-9a-f]{12}$/i.test(hex)) throw new Error('UUIDの形式ではありません');
  // 48ビットは Number で正確に扱える
  let value = Number.parseInt(hex, 16);
  let key = '';
  for (let i = 0; i < 8; i++) {
    key = ALPHABET.charAt(value % 64) + key;
    value = Math.floor(value / 64);
  }
  return key;
}

export function isStarKey(key: string): boolean {
  return KEY_PATTERN.test(key);
}

export function starTraits(key: string): StarTraits {
  if (!isStarKey(key)) throw new Error('星のキーの形式ではありません');
  const bits = (from: number) =>
    ALPHABET.indexOf(key.charAt(from)) * 64 + ALPHABET.indexOf(key.charAt(from + 1));
  // 12ビットずつ4つ: x / y / 大きさ / またたき（周期6ビット・位相6ビット）
  const twinkle = bits(6);
  return {
    x: (bits(0) + 0.5) / 4096,
    y: (bits(2) + 0.5) / 4096,
    size: (bits(4) / 4095) ** 4,
    period: 5 + (Math.floor(twinkle / 64) / 63) * 5,
    phase: ((twinkle % 64) / 64) * Math.PI * 2,
  };
}
