import { eq, sql } from 'drizzle-orm';
import { beforeEach, describe, expect, test } from 'vitest';
import { withRetry } from '../../server/db/retry.ts';
import { channels, closurePauses, visibilityRequests } from '../../server/db/schema.ts';
import { applyCheckResult } from '../../server/services/check-result.ts';
import type { LookupResult } from '../../server/youtube/client.ts';
import { skyByYoutubeId, useDatabase, youtubeId } from './helpers.ts';

const context = useDatabase();
const NOT_FOUND: LookupResult = { status: 'not_found' };
const found = (n: number, handle: string | null): LookupResult => ({ status: 'found', youtubeId: youtubeId(n), handle });
const apply = (n: number, result: LookupResult) =>
  withRetry(context.db, (tx) => applyCheckResult(tx, youtubeId(n), result));
const add = (n: number, values: Partial<typeof channels.$inferInsert> = {}) =>
  context.db.insert(channels).values({ youtubeChannelId: youtubeId(n), handle: `h${n}`, ...values });
/** 「きのう確認して見つからなかった」ことにする */
const nextDay = () =>
  context.db.update(channels).set({ lastMissedOn: sql`last_missed_on - 1` }).where(sql`last_missed_on IS NOT NULL`);

beforeEach(async () => {
  await context.db.execute(sql`TRUNCATE channels, closure_pauses CASCADE`);
});

test('同じ日に何度見つからなくても1回と数え、3日続いたら閉じる', async () => {
  await add(1, { status: 'hidden', hiddenBy: 'owner' });
  await context.db.insert(visibilityRequests).values({ kind: 'reopen', code: 'c', youtubeChannelId: youtubeId(1) });
  for (let i = 0; i < 4; i++) expect((await apply(1, NOT_FOUND))?.missingCount).toBe(1);
  await nextDay();
  expect((await apply(1, NOT_FOUND))?.missingCount).toBe(2);
  await nextDay();
  expect(await apply(1, NOT_FOUND)).toMatchObject({
    status: 'closed', closeReason: 'missing', youtubeChannelId: null, handle: null, hiddenBy: null,
  });
  const [request] = await context.db.select().from(visibilityRequests);
  expect(request).toMatchObject({ status: 'expired', youtubeChannelId: null });
});

test('見つかれば回数を0に戻し、障害は回数を変えない', async () => {
  await add(1);
  await apply(1, NOT_FOUND);
  expect((await apply(1, { status: 'unavailable' }))?.missingCount).toBe(1);
  expect(await apply(1, found(1, 'new'))).toMatchObject({ missingCount: 0, lastMissedOn: null, handle: 'new' });
});

test('利用者の操作では、確認できなくても次の確認を先送りしない', async () => {
  await add(1, { nextCheckAt: new Date(0) });
  const unavailable: LookupResult = { status: 'unavailable' };
  expect((await apply(1, unavailable))?.nextCheckAt.getTime()).toBe(0);
  const scheduled = await withRetry(context.db, (tx) => applyCheckResult(tx, youtubeId(1), unavailable, { scheduled: true }));
  expect(scheduled?.nextCheckAt.getTime()).toBeGreaterThan(Date.now());
});

test('閉じたあとに届いた結果は無視する', async () => {
  await add(1, { status: 'closed', youtubeChannelId: null, handle: null, closedAt: new Date(), closeReason: 'missing' });
  expect(await apply(1, found(1, 'h1'))).toBeUndefined();
  expect((await context.db.select().from(channels))[0]?.status).toBe('closed');
});

describe('handleの付け替わり', () => {
  test('別の夜空が持つhandleを譲り受け、相手をすぐに再確認する', async () => {
    await add(1);
    await add(2);
    await apply(1, found(1, 'h2'));
    expect((await skyByYoutubeId(context.db, youtubeId(1)))?.handle).toBe('h2');
    const other = await skyByYoutubeId(context.db, youtubeId(2));
    expect(other?.handle).toBeNull();
    expect(other?.nextCheckAt.getTime()).toBeLessThanOrEqual(Date.now() + 1_000);
  });

  test('同時に入れ替わっても、デッドロックせず重複もしない', async () => {
    for (let round = 0; round < 15; round++) {
      await context.db.execute(sql`TRUNCATE channels CASCADE`);
      await add(1);
      await add(2);
      await Promise.all([apply(1, found(1, 'h2')), apply(2, found(2, 'h1'))]);
      // 後から反映された側が相手を空けるので、もう一度確認すれば必ず正しくなる
      await apply(1, found(1, 'h2'));
      await apply(2, found(2, 'h1'));
      expect((await skyByYoutubeId(context.db, youtubeId(1)))?.handle).toBe('h2');
      expect((await skyByYoutubeId(context.db, youtubeId(2)))?.handle).toBe('h1');
    }
  });
});

describe('大量閉鎖の防止', () => {
  const aboutToClose = { missingCount: 2, lastMissedOn: '2000-01-01' };
  const statusOf = async (n: number) => (await apply(n, NOT_FOUND))?.status;

  test('並列でも5件で止まり、再開すると残りを閉じる', async () => {
    for (let n = 1; n <= 9; n++) await add(n, aboutToClose);
    await Promise.all(Array.from({ length: 9 }, (_, i) => apply(i + 1, NOT_FOUND)));
    const count = async () =>
      context.db.$count(channels, eq(channels.status, 'closed'));
    expect(await count()).toBe(5);
    expect(await context.db.$count(closurePauses)).toBe(1);

    const [left] = await context.db.select().from(channels).where(eq(channels.status, 'open')).limit(1);
    const n = Number(left?.youtubeChannelId?.slice(2));
    expect(await statusOf(n)).toBe('open');
    // 停止中でも、見つかれば回数は戻る
    expect((await apply(n, found(n, null)))?.missingCount).toBe(0);
    await context.db.update(channels).set(aboutToClose).where(eq(channels.status, 'open'));

    await context.db.update(closurePauses).set({ resumedAt: new Date(), reason: '確認済み' });
    for (const sky of await context.db.select().from(channels).where(eq(channels.status, 'open'))) {
      await apply(Number(sky.youtubeChannelId?.slice(2)), NOT_FOUND);
    }
    expect(await count()).toBe(9);
  });
});
