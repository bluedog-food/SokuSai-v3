import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { HttpResponse, http } from 'msw';
import { beforeEach, describe, expect, test } from 'vitest';
import { starKeyFromUuid } from '../../domain/star-key.ts';
import { purge } from '../../server/cdn.ts';
import { withRetry } from '../../server/db/retry.ts';
import { channels, planes } from '../../server/db/schema.ts';
import { applyCheckResult } from '../../server/services/check-result.ts';
import { searchSky } from '../../server/services/search.ts';
import { getMyStars, getSky } from '../../server/services/skies.ts';
import { createUser, useDatabase, useFakeYoutube, youtubeId } from './helpers.ts';

const context = useDatabase();
const { state: youtube, server } = useFakeYoutube();

async function addSky(values: Partial<typeof channels.$inferInsert> = {}) {
  const [sky] = await context.db
    .insert(channels)
    .values({ youtubeChannelId: youtubeId(1), handle: 'h1', ...values })
    .returning();
  if (!sky) throw new Error('unreachable');
  return sky;
}
async function addPlanes(channelId: string, normal: number, special: number) {
  await context.db.execute(sql`
    INSERT INTO planes (channel_id, request_id, flown_on, is_special)
    SELECT ${channelId}, gen_random_uuid(), '2026-01-01', n > ${normal} FROM generate_series(1, ${normal + special}::int) n`);
  await context.db.update(channels).set({ planeCount: normal + special, specialCount: special }).where(eq(channels.id, channelId));
}
const purges = async () => {
  const { rows } = await context.db.execute<{ paths: string[]; delayed: boolean }>(sql`
    SELECT data->'paths' AS paths, start_after > now() + interval '30 seconds' AS delayed
    FROM pgboss.job WHERE name = 'cache-purge' ORDER BY start_after`);
  return rows;
};

beforeEach(async () => {
  await context.db.execute(sql`TRUNCATE users, channels, closure_pauses CASCADE`);
  await context.db.execute(sql`DELETE FROM pgboss.job`);
  youtube.channels = new Map([[youtubeId(1), 'h1']]);
  youtube.override = undefined;
});

describe('共通の夜空', () => {
  test('枠を超えたら sort_key の小さい順に選び、残りを濃さで表す', async () => {
    const { id } = await addSky();
    await addPlanes(id, 12_700, 400);
    const sky = await getSky(context.db, id);
    expect([sky?.normal.length, sky?.special.length, sky?.density]).toEqual([2_700, 300, 0.45]);
    const first = await context.db.select().from(planes).where(eq(planes.isSpecial, true)).orderBy(planes.sortKey).limit(300);
    expect(sky?.special).toEqual(first.map((p) => starKeyFromUuid(p.id)));
    expect(Object.keys(sky ?? {}).sort()).toEqual(['density', 'normal', 'special', 'v']);
  });

  test('hidden、closed、存在しない夜空は返さず、detached は返す', async () => {
    const { id } = await addSky();
    const set = (values: object) => context.db.update(channels).set(values).where(eq(channels.id, id));
    const user = await createUser(context.db);
    const both = async () => [await getSky(context.db, id), await getMyStars(context.db, user, id)].map(Boolean);
    expect(await both()).toEqual([true, true]);
    await set({ status: 'hidden', hiddenBy: 'owner' });
    expect(await both()).toEqual([false, false]);
    await set({ status: 'detached', hiddenBy: null, youtubeChannelId: null, handle: null, detachedAt: new Date() });
    expect(await both()).toEqual([true, true]);
    await set({ status: 'closed', closedAt: new Date(), closeReason: 'operator' });
    expect(await both()).toEqual([false, false]);
    expect(await getSky(context.db, randomUUID())).toBeNull();
  });

  test('自分の星は、本人の分だけを新しい順に500個まで返す', async () => {
    const { id } = await addSky();
    const [me, other] = [await createUser(context.db), await createUser(context.db)];
    for (const user of [me, other]) {
      await context.db.execute(sql`
        INSERT INTO planes (user_id, channel_id, request_id, flown_on, is_special)
        SELECT ${user}, ${id}, gen_random_uuid(), '2020-01-01'::date + n, n = 510 FROM generate_series(1, 510) n`);
    }
    const mine = await getMyStars(context.db, me, id);
    expect([mine?.normal.length, mine?.special.length]).toEqual([499, 1]);
    const [oldest] = await context.db.select().from(planes).where(eq(planes.userId, me)).orderBy(planes.flownOn).limit(1);
    expect(mine?.normal).not.toContain(starKeyFromUuid(oldest?.id ?? ''));
  });
});

describe('検索', () => {
  const search = (url = '@H1') => searchSky(context.db, url);

  test('1機以上届いていれば夜空へ、なければ「一番乗り」へ案内する', async () => {
    expect(await search()).toEqual({ result: 'empty' });
    expect(await context.db.$count(channels)).toBe(0);
    const { id } = await addSky();
    expect(await search()).toEqual({ result: 'empty' });
    await addPlanes(id, 1, 0);
    expect(await search()).toEqual({ result: 'found', path: '/@h1' });
  });

  test.each([[null, null], ['foo.data', 'foo.data']])('handleが %s なら固定URLへ移す', async (_name, handle) => {
    const { id } = await addSky();
    await addPlanes(id, 1, 0);
    youtube.override = () =>
      HttpResponse.json({
        kind: 'youtube#channelListResponse', pageInfo: { totalResults: 1 },
        items: [{ id: youtubeId(1), snippet: { customUrl: handle ? `@${handle}` : 'legacy' } }],
      });
    expect(await search()).toEqual({ result: 'found', path: `/sky/${id}` });
  });

  test('非公開、見つからない、障害、不正なURLを区別する', async () => {
    await addSky({ status: 'hidden', hiddenBy: 'owner', planeCount: 5 });
    expect(await search()).toEqual({ result: 'unavailable' });
    await expect(search('@nobody')).rejects.toThrow('CHANNEL_NOT_FOUND');
    await expect(search('https://example.com')).rejects.toThrow('INVALID_URL');
    youtube.override = () => new HttpResponse(null, { status: 500 });
    await expect(search()).rejects.toThrow('YOUTUBE_UNAVAILABLE');
  });
});

describe('キャッシュの消去', () => {
  const found = (handle: string | null) =>
    withRetry(context.db, (tx) => applyCheckResult(tx, youtubeId(1), { status: 'found', youtubeId: youtubeId(1), handle }));

  test('handleが変わったら、新旧のURLを「すぐ」と「60秒後」に消す', async () => {
    await addSky();
    await found('h1');
    expect(await purges()).toEqual([]);
    await found('推し');
    const paths = ['/@h1', '/@h1.data', '/@%E6%8E%A8%E3%81%97', '/@%E6%8E%A8%E3%81%97.data'];
    expect(await purges()).toEqual([{ paths, delayed: false }, { paths, delayed: true }]);
  });

  test('登録で別の夜空からhandleが移ったときも消す', async () => {
    await addSky({ youtubeChannelId: youtubeId(2) });
    await found('h1');
    expect((await purges()).map((p) => p.paths)).toEqual(Array(2).fill(['/@h1', '/@h1.data']));
  });

  test('夜空を閉じたら、すべてのURLを消す', async () => {
    const { id } = await addSky({ missingCount: 2, lastMissedOn: '2000-01-01' });
    await withRetry(context.db, (tx) => applyCheckResult(tx, youtubeId(1), { status: 'not_found' }));
    expect((await purges())[0]?.paths).toEqual([
      '/@h1', '/@h1.data', `/sky/${id}`, `/sky/${id}.data`, `/api/skies/${id}`, `/sky/${id}/card.png`,
    ]);
  });

  test('取り消されたトランザクションでは登録しない', async () => {
    await addSky();
    await expect(
      context.db.transaction(async (tx) => {
        await applyCheckResult(tx, youtubeId(1), { status: 'found', youtubeId: youtubeId(1), handle: 'x' });
        throw new Error('取り消し');
      }),
    ).rejects.toThrow('取り消し');
    expect(await purges()).toEqual([]);
  });

  test('ジョブは、再試行を続けても12時間以内に消える設定になっている', async () => {
    const { rows } = await context.db.execute<Record<string, number>>(sql`
      SELECT retry_limit, retry_delay, retention_seconds, deletion_seconds, expire_seconds FROM pgboss.queue WHERE name = 'cache-purge'`);
    const q = rows[0] ?? {};
    const n = (key: string) => q[key] ?? Number.NaN;
    const longest = 60 + (n('retry_limit') + 1) * (n('retry_delay') + n('retention_seconds') + n('expire_seconds')) + n('deletion_seconds');
    expect(longest).toBeLessThan(12 * 60 * 60);
  });

  test('CDNへ絶対URLを送り、失敗したら例外にする。例外にURLを含めない', async () => {
    const { env } = await import('../../server/env.ts');
    Object.assign(env(), { CDN_PURGE_ENDPOINT: 'https://cdn.test/purge', CDN_PURGE_TOKEN: 'token' });
    let sent: unknown;
    server.use(http.post('https://cdn.test/purge', async ({ request }) => {
      sent = [request.headers.get('authorization'), await request.json()];
      return HttpResponse.json({});
    }));
    await purge(['/@h1']);
    expect(sent).toEqual(['Bearer token', { files: ['http://sokusai.test/@h1'] }]);
    server.use(http.post('https://cdn.test/purge', () => HttpResponse.json({ url: '/@h1' }, { status: 500 })));
    await expect(purge(['/@h1'])).rejects.toThrow(/^キャッシュを消去できませんでした（HTTP 500）$/);
  });
});
