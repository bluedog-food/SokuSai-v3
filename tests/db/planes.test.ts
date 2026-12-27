import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { beforeEach, describe, expect, test } from 'vitest';
import { anniversaries, channels, planes, registrations } from '../../server/db/schema.ts';
import { fly, getPaper } from '../../server/services/planes.ts';
import { registerOshi } from '../../server/services/registrations.ts';
import { createUser, useDatabase, useFakeYoutube, youtubeId } from './helpers.ts';

const context = useDatabase();
const youtube = useFakeYoutube().state;
const at = (time: string) => sql`${time}::timestamptz`;

async function setup(n = 1, userId?: string) {
  const user = userId ?? (await createUser(context.db));
  const [sky] = await context.db
    .insert(channels)
    .values({ youtubeChannelId: youtubeId(n), handle: `h${n}` })
    .onConflictDoUpdate({ target: channels.handle, set: { handle: `h${n}` } })
    .returning();
  const channelId = sky?.id ?? '';
  const [row] = await context.db.insert(registrations).values({ userId: user, channelId, nickname: '推し' }).returning();
  return { userId: user, channelId, registrationId: row?.id ?? '' };
}
const counts = async (id: string) => {
  const [sky] = await context.db.select().from(channels).where(eq(channels.id, id));
  return [sky?.planeCount, sky?.specialCount, await context.db.$count(planes, eq(planes.channelId, id))];
};
const codes = (results: PromiseSettledResult<unknown>[]) =>
  results.map((r) => (r.status === 'fulfilled' ? 'ok' : (r.reason.code ?? r.reason.message))).sort();

beforeEach(() => context.db.execute(sql`TRUNCATE users, channels CASCADE`));

test('20並列でも、同じ推しへは1機だけ', async () => {
  const { channelId, ...who } = await setup();
  const results = await Promise.allSettled(
    Array.from({ length: 20 }, () => fly(context.db, { ...who, requestId: randomUUID() })),
  );
  expect(codes(results)).toEqual([...Array(19).fill('ALREADY_FLOWN'), 'ok']);
  expect(await counts(channelId)).toEqual([1, 0, 1]);
  expect((await getPaper(context.db, who.userId, who.registrationId)).paper).toBe('used');
});

test('ほかの推しの用紙には影響しない', async () => {
  const first = await setup(1);
  const second = await setup(2, first.userId);
  await fly(context.db, { ...first, requestId: randomUUID() });
  expect((await getPaper(context.db, second.userId, second.registrationId)).paper).toBe('normal');
  await fly(context.db, { ...second, requestId: randomUUID() });
});

test('同じ requestId の再送には、並列でも同じ結果を返す', async () => {
  const { channelId, ...who } = await setup();
  const input = { ...who, requestId: randomUUID() };
  const results = await Promise.all(Array.from({ length: 5 }, () => fly(context.db, input)));
  expect(new Set(results.map((r) => r.star)).size).toBe(1);
  expect(results.filter((r) => !r.replayed)).toHaveLength(1);
  // 夜空が止まったあとの再送でも、最初の結果を返す
  await context.db.update(channels).set({ status: 'hidden', hiddenBy: 'owner' });
  expect((await fly(context.db, input)).replayed).toBe(true);
  expect(await counts(channelId)).toEqual([1, 0, 1]);
});

test('午前3時をまたいで再送しても、2機目にならない', async () => {
  const { channelId, ...who } = await setup();
  const input = { ...who, requestId: randomUUID() };
  const [before, after] = [at('2026-12-26T02:59:59+09:00'), at('2026-12-26T03:00:00+09:00')];
  await fly(context.db, input, before);
  expect((await fly(context.db, input, after)).replayed).toBe(true);
  expect(await counts(channelId)).toEqual([1, 0, 1]);
  // 新しい用紙なら、午前3時から飛ばせる
  await expect(fly(context.db, { ...who, requestId: randomUUID() }, before)).rejects.toThrow('ALREADY_FLOWN');
  await fly(context.db, { ...who, requestId: randomUUID() }, after);
  const days = (await context.db.select().from(planes)).map((p) => p.flownOn).sort();
  expect(days).toEqual(['2026-12-25', '2026-12-26']);
});

test('同じ requestId を別の推しへ同時に使うと、片方を区別して断る', async () => {
  for (let round = 0; round < 10; round++) {
    await context.db.execute(sql`TRUNCATE users, channels CASCADE`);
    const first = await setup(1);
    const second = await setup(2, first.userId);
    const requestId = randomUUID();
    const results = await Promise.allSettled([
      fly(context.db, { ...first, requestId }),
      fly(context.db, { ...second, requestId }),
    ]);
    expect(codes(results)).toEqual(['REQUEST_ID_CONFLICT', 'ok']);
  }
});

test('非公開と競合しても、非公開が確定したあとに星は増えない', async () => {
  const fans = [await setup(1), ...(await Promise.all(Array.from({ length: 11 }, () => setup(1))))];
  const channelId = fans[0]?.channelId ?? '';
  const flights = fans.map((who) => fly(context.db, { ...who, requestId: randomUUID() }));
  const atHide = await context.db.transaction(async (tx) => {
    await tx.update(channels).set({ status: 'hidden', hiddenBy: 'owner' }).where(eq(channels.id, channelId));
    return tx.$count(planes);
  });
  const results = codes(await Promise.allSettled(flights));
  expect(results.filter((code) => code !== 'ok' && code !== 'SKY_UNAVAILABLE')).toEqual([]);
  expect(await counts(channelId)).toEqual([atHide, 0, atHide]);
});

test('登録と飛行を同時に行ってもデッドロックしない', async () => {
  youtube.channels = new Map([[youtubeId(1), 'h1'], [youtubeId(2), 'h2']]);
  for (let round = 0; round < 10; round++) {
    await context.db.execute(sql`TRUNCATE users, channels CASCADE`);
    const who = await setup(1);
    const other = await setup(1);
    const results = await Promise.allSettled([
      fly(context.db, { ...who, requestId: randomUUID() }),
      registerOshi(context.db, who.userId, { nickname: 'a', url: '@h2' }),
      registerOshi(context.db, who.userId, { nickname: 'a', url: '@h1' }),
      fly(context.db, { ...other, requestId: randomUUID() }),
    ]);
    expect(codes(results)).toEqual(['ALREADY_REGISTERED', 'ok', 'ok', 'ok']);
  }
});

test('他人の登録では飛ばせず、用紙も見えない', async () => {
  const { registrationId } = await setup();
  const userId = await createUser(context.db);
  await expect(fly(context.db, { userId, registrationId, requestId: randomUUID() })).rejects.toThrow('NOT_FOUND');
  await expect(getPaper(context.db, userId, registrationId)).rejects.toThrow('NOT_FOUND');
});

test.each(['hidden', 'detached', 'closed'] as const)('%s の夜空には用紙を用意しない', async (status) => {
  const { channelId, ...who } = await setup();
  const cleared = { youtubeChannelId: null, handle: null };
  await context.db.update(channels).set({
    status,
    ...(status === 'hidden' && { hiddenBy: 'owner' as const }),
    ...(status === 'detached' && { ...cleared, detachedAt: new Date() }),
    ...(status === 'closed' && { ...cleared, closedAt: new Date(), closeReason: 'missing' as const }),
  });
  expect((await getPaper(context.db, who.userId, who.registrationId)).paper).toBe('unavailable');
  await expect(fly(context.db, { ...who, requestId: randomUUID() })).rejects.toThrow('SKY_UNAVAILABLE');
});

describe('特別な用紙', () => {
  test('記念日には自動で特別になり、有効になる前は通常のまま', async () => {
    const { channelId, ...who } = await setup();
    await context.db.insert(anniversaries).values({ userId: who.userId, channelId, slot: 1, month: 12, day: 26, effectiveFrom: '2026-12-27' });
    const paper = async (time: string) => (await getPaper(context.db, who.userId, who.registrationId, at(time))).paper;
    expect(await paper('2026-12-26T12:00:00+09:00')).toBe('normal');
    expect(await paper('2027-12-26T02:59:00+09:00')).toBe('normal');
    expect(await paper('2027-12-26T03:00:00+09:00')).toBe('special');
    const flight = await fly(context.db, { ...who, requestId: randomUUID() }, at('2027-12-27T02:59:00+09:00'));
    expect(flight.isSpecial).toBe(true);
    expect(await counts(channelId)).toEqual([1, 1, 1]);
  });

  test('ほかの利用者や、ほかの推しの記念日には影響されない', async () => {
    const mine = await setup(1);
    const other = await setup(1);
    const myOther = await setup(2, mine.userId);
    for (const { userId, channelId } of [other, myOther]) {
      await context.db.insert(anniversaries).values({ userId, channelId, slot: 1, month: 12, day: 26, effectiveFrom: '2026-01-01' });
    }
    const now = at('2026-12-26T12:00:00+09:00');
    expect((await getPaper(context.db, mine.userId, mine.registrationId, now)).paper).toBe('normal');
    expect((await fly(context.db, { ...mine, requestId: randomUUID() }, now)).isSpecial).toBe(false);
    expect((await fly(context.db, { ...other, requestId: randomUUID() }, now)).isSpecial).toBe(true);
  });

  test.each([
    ['2027-02-28', true], ['2027-03-01', false], ['2028-02-28', false], ['2028-02-29', true], ['2100-02-28', true],
  ])('2月29日の記念日は %s に使えるか: %s', async (date, expected) => {
    const { rows } = await context.db.execute(sql`SELECT is_anniversary(2::smallint, 29::smallint, ${date}::date) AS yes`);
    expect(rows[0]?.yes).toBe(expected);
  });
});
