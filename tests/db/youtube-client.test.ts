import { eq } from 'drizzle-orm';
import { delay, HttpResponse } from 'msw';
import { beforeEach, expect, test } from 'vitest';
import { youtubeQuotaUsage } from '../../server/db/schema.ts';
import { lookupChannel } from '../../server/youtube/client.ts';
import { DAILY_UNITS, reserveUnit } from '../../server/youtube/quota.ts';
import { channelList, useDatabase, useFakeYoutube, youtubeId } from './helpers.ts';

const context = useDatabase();
const youtube = useFakeYoutube().state;
const byId = { by: 'id', value: youtubeId(1) } as const;
const lookup = (body: () => Response | Promise<Response>) => {
  youtube.override = body;
  return lookupChannel(context.db, 'registration', byId);
};

beforeEach(async () => {
  youtube.override = undefined;
  youtube.channels.clear();
  await context.db.delete(youtubeQuotaUsage);
});

test('見つかったら、IDと正規化したhandleを返す', async () => {
  youtube.channels.set(youtubeId(1), 'SokuSai');
  const found = { status: 'found', youtubeId: youtubeId(1), handle: 'sokusai' };
  expect(await lookupChannel(context.db, 'registration', byId)).toEqual(found);
  expect(await lookupChannel(context.db, 'registration', { by: 'handle', value: 'sokusai' })).toEqual(found);
});

test('旧カスタムURLはhandleとして扱わない', async () => {
  const result = await lookup(() => HttpResponse.json(channelList([{ id: youtubeId(1), customUrl: 'legacyname' }])));
  expect(result).toEqual({ status: 'found', youtubeId: youtubeId(1), handle: null });
});

test('正常に応答して0件のときだけ「なし」とする', async () => {
  expect(await lookup(() => HttpResponse.json(channelList([])))).toEqual({ status: 'not_found' });
});

test.each<[string, () => Response | Promise<Response>]>([
  ['上限超過', () => HttpResponse.json({ error: { code: 403, errors: [{ reason: 'quotaExceeded' }] } }, { status: 403 })],
  ['認証エラー', () => HttpResponse.json({ error: { code: 400 } }, { status: 400 })],
  ['404', () => HttpResponse.json({ error: { code: 404 } }, { status: 404 })],
  ['サーバーエラー', () => new HttpResponse(null, { status: 500 })],
  ['通信の切断', () => HttpResponse.error()],
  ['空の応答', () => HttpResponse.json({})],
  ['HTMLの応答', () => HttpResponse.html('<html></html>')],
  ['件数と中身の不一致', () => HttpResponse.json({ ...channelList([]), pageInfo: { totalResults: 1 } })],
  ['別のチャンネル', () => HttpResponse.json(channelList([{ id: youtubeId(2) }]))],
])('%sは「利用できない」とする', async (_name, body) => {
  expect(await lookup(body)).toEqual({ status: 'unavailable' });
  // 自動で再試行すると、確保した枠より多く消費する
  const [usage] = await context.db.select().from(youtubeQuotaUsage);
  expect(usage?.units).toBe(1);
});

test('応答が遅ければ「利用できない」とする', async () => {
  const result = await lookup(async () => {
    await delay(6_000);
    return HttpResponse.json(channelList([]));
  });
  expect(result).toEqual({ status: 'unavailable' });
}, 10_000);

test('枠を使い切ったら呼び出さず、ほかの用途には影響しない', async () => {
  await reserveUnit(context.db, 'search');
  await context.db
    .update(youtubeQuotaUsage)
    .set({ units: DAILY_UNITS.search - 5 })
    .where(eq(youtubeQuotaUsage.bucket, 'search'));
  // 残り5を20並列で取り合っても、超えない
  const reserved = await Promise.all(Array.from({ length: 20 }, () => reserveUnit(context.db, 'search')));
  expect(reserved.filter(Boolean)).toHaveLength(5);

  youtube.channels.set(youtubeId(1), 'a');
  const before = youtube.calls;
  expect(await lookupChannel(context.db, 'search', byId)).toEqual({ status: 'unavailable' });
  expect(youtube.calls).toBe(before);
  expect((await lookupChannel(context.db, 'registration', byId)).status).toBe('found');
});
