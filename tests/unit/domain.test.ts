import { randomUUID } from 'node:crypto';
import { describe, expect, test } from 'vitest';
import { milkyWayDensity } from '../../domain/density.ts';
import { diffStars, withoutMine } from '../../domain/sky.ts';
import { starKeyFromUuid, starTraits } from '../../domain/star-key.ts';

describe('星のキー', () => {
  test('UUIDの先頭48ビットのbase64urlと一致する', () => {
    for (let i = 0; i < 200; i++) {
      const uuid = randomUUID();
      const expected = Buffer.from(uuid.replaceAll('-', '').slice(0, 12), 'hex').toString('base64url');
      expect(starKeyFromUuid(uuid)).toBe(expected);
    }
  });

  test('同じキーからは同じ値、範囲内の値になる', () => {
    for (const key of ['AAAAAAAA', '________', 'q7Zk1xYp']) {
      const star = starTraits(key);
      expect(starTraits(key)).toEqual(star);
      expect(star.x).toBeGreaterThan(0);
      expect(star.x).toBeLessThan(1);
      expect(star.y).toBeGreaterThan(0);
      expect(star.y).toBeLessThan(1);
      expect(star.size).toBeGreaterThanOrEqual(0);
      expect(star.size).toBeLessThanOrEqual(1);
      expect(star.period).toBeGreaterThanOrEqual(5);
      expect(star.period).toBeLessThanOrEqual(10);
    }
  });

  test('不正なキーは拒否する', () => {
    expect(() => starTraits('short')).toThrow();
    expect(() => starTraits('<script>')).toThrow();
    expect(() => starKeyFromUuid('zzz')).toThrow();
  });
});

describe('天の川の濃さ', () => {
  // 仕様書 6.6 の表
  test.each([
    [0, 0],
    [1, 0.05],
    [300, 0.1],
    [3_000, 0.3],
    [10_000, 0.45],
    [100_000, 0.75],
    [1_000_000, 1],
    [50_000_000, 1],
  ])('枠を %i 超えたら %d', (overflow, expected) => {
    expect(milkyWayDensity(2_700 + overflow, 300)).toBe(expected);
  });

  test('通常と特別の枠は別々に数える', () => {
    expect(milkyWayDensity(2_700, 0)).toBe(0);
    expect(milkyWayDensity(0, 600)).toBe(0.1);
  });
});

describe('夜空の差分', () => {
  test('増えた星と外れた星を返す', () => {
    expect(diffStars(['a', 'b'], ['b', 'c'])).toEqual({ added: ['c'], removed: ['a'] });
  });

  test('自分の星と不正なキーを共通側から除く', () => {
    expect(withoutMine(['AAAAAAAA', 'BBBBBBBB', '??'], ['AAAAAAAA'])).toEqual(['BBBBBBBB']);
  });
});
