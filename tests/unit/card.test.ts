import sharp from 'sharp';
import { expect, test } from 'vitest';
import { starKeyFromUuid } from '../../domain/star-key.ts';
import { createLimiter, getCard, renderCard } from '../../server/card.ts';

const SKY_ID = '3f0c8a52-6c1e-4b7d-9a55-0d6b1f2e7c11';
const keys = (count: number) => Array.from({ length: count }, () => starKeyFromUuid(crypto.randomUUID()));

test('星がなくても最大でも、1200×630のPNGになる', async () => {
  for (const sky of [
    { v: 1 as const, normal: [], special: [], density: 0 },
    { v: 1 as const, normal: keys(2_700), special: keys(300), density: 1 },
  ]) {
    const meta = await sharp(await renderCard(SKY_ID, sky)).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(['png', 1200, 630]);
  }
});

test('同じ夜空への同時の要求は、1回の生成にまとめる', () => {
  const sky = { v: 1 as const, normal: [], special: [], density: 0 };
  expect(getCard(SKY_ID, sky)).toBe(getCard(SKY_ID, sky));
});

test('同時に動く数を守り、待ちきれなければ断る。空けば、また受け付ける', async () => {
  const run = createLimiter(2, 50);
  let active = 0;
  let peak = 0;
  const work = (ms: number) => async () => {
    peak = Math.max(peak, ++active);
    await new Promise((resolve) => setTimeout(resolve, ms));
    active--;
    return 'ok';
  };
  expect(await Promise.all([run(work(10)), run(work(10)), run(work(10)), run(work(10))])).toEqual(['ok', 'ok', 'ok', 'ok']);
  expect(await Promise.all([run(work(150)), run(work(150)), run(work(1))])).toEqual(['ok', 'ok', null]);
  expect(await run(work(1))).toBe('ok');
  expect(peak).toBe(2);
  await expect(run(() => Promise.reject(new Error('失敗')))).rejects.toThrow('失敗');
  expect(await Promise.all([run(work(1)), run(work(1))])).toEqual(['ok', 'ok']);
});
