import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { eq, type SQL, sql } from 'drizzle-orm';
import { HttpResponse } from 'msw';
import { beforeEach, describe, expect, test } from 'vitest';
import { withRetry } from '../../server/db/retry.ts';
import { channels, registrations, visibilityRequests, youtubeQuotaUsage } from '../../server/db/schema.ts';
import { env } from '../../server/env.ts';
import { HOURLY_JOBS, isWorkerHealthy, recordSuccess } from '../../server/jobs/heartbeat.ts';
import { cleanUpRequests, expireChannels, refreshChannels, removeUnusedSkies, watchDeadlines } from '../../server/jobs/periodic.ts';
import { enqueueNotice, enqueuePurge } from '../../server/jobs/queue.ts';
import { notifyOperator } from '../../server/mail.ts';
import { applyCheckResult } from '../../server/services/check-result.ts';
import { registerOshi } from '../../server/services/registrations.ts';
import { expireSky } from '../../server/services/sky-state.ts';
import { DAILY_UNITS } from '../../server/youtube/quota.ts';
import { channelList, createUser, skyByYoutubeId, useDatabase, useFakeYoutube, youtubeId } from './helpers.ts';

const context = useDatabase();
const youtube = useFakeYoutube().state;
const ago = (days: number) => sql`now() - make_interval(days => ${days})`;
type Values = Partial<Omit<typeof channels.$inferInsert, 'nextCheckAt'>> & { nextCheckAt?: SQL };

async function add(n: number, days: number, values: Values = {}) {
  const [sky] = await context.db
    .insert(channels)
    .values({ youtubeChannelId: youtubeId(n), handle: `h${n}`, planeCount: 1, refreshedAt: ago(days), nextCheckAt: ago(0), ...values })
    .returning();
  if (!sky) throw new Error('unreachable');
  return sky;
}
const byId = async (id: string) => (await context.db.select().from(channels).where(eq(channels.id, id)))[0];
const notices = async () => {
  const { rows } = await context.db.execute<{ data: unknown }>(sql`SELECT data FROM pgboss.job WHERE name = 'operator-notice'`);
  return rows.map((row) => row.data);
};
const units = async () => (await context.db.select().from(youtubeQuotaUsage))[0]?.units;

beforeEach(async () => {
  youtube.override = undefined;
  youtube.channels.clear();
  youtube.calls = 0;
  await context.db.execute(sql`TRUNCATE channels, users, closure_pauses, youtube_quota_usage, job_heartbeats CASCADE`);
  await context.db.execute(sql`DELETE FROM pgboss.job`);
});

describe('定期更新', () => {
  test('50件ずつ照会し、見つからないIDだけを1件ずつ確認し直す', async () => {
    for (let n = 1; n <= 60; n++) {
      await add(n, 14);
      if (n > 2) youtube.channels.set(youtubeId(n), `New${n}`);
    }
    await add(99, 1, { nextCheckAt: sql`now() + interval '1 day'` });
    await refreshChannels(context.db);
    expect(youtube.calls).toBe(4);
    expect(await units()).toBe(4);
    expect(await skyByYoutubeId(context.db, youtubeId(60))).toMatchObject({ handle: 'new60', missingCount: 0 });
    expect(await skyByYoutubeId(context.db, youtubeId(1))).toMatchObject({ handle: 'h1', missingCount: 1 });
    expect((await skyByYoutubeId(context.db, youtubeId(99)))?.handle).toBe('h99');
    // もう一度動かしても、確認の時期が来るまで照会しない
    await refreshChannels(context.db);
    expect(youtube.calls).toBe(4);
  });

  test('まとめた照会で漏れても、確認し直して見つかれば数えない', async () => {
    await add(1, 14);
    let first = true;
    youtube.override = () => {
      const items = first ? [] : [{ id: youtubeId(1), customUrl: '@h1' }];
      first = false;
      return HttpResponse.json(channelList(items));
    };
    await refreshChannels(context.db);
    expect((await skyByYoutubeId(context.db, youtubeId(1)))?.missingCount).toBe(0);
  });

  test('障害と、照会していないIDを含む応答では数えない', async () => {
    for (const body of [() => new HttpResponse(null, { status: 500 }), () => HttpResponse.json(channelList([{ id: youtubeId(7) }]))]) {
      await context.db.execute(sql`TRUNCATE channels CASCADE`);
      const { id } = await add(1, 14);
      youtube.override = body;
      await refreshChannels(context.db);
      const sky = await byId(id);
      expect(sky).toMatchObject({ status: 'open', missingCount: 0 });
      expect(sky?.nextCheckAt.getTime()).toBeGreaterThan(Date.now() + 23 * 60 * 60 * 1000);
    }
  });

  test('枠が切れたら残りをそのままにし、運営者に1通だけ知らせる', async () => {
    const [found, missing] = [await add(1, 14), await add(2, 14)];
    youtube.channels.set(youtubeId(1), 'h1');
    const [{ day } = { day: '' }] = (
      await context.db.execute<{ day: string }>(sql`SELECT (now() AT TIME ZONE 'America/Los_Angeles')::date::text AS day`)
    ).rows;
    await context.db.insert(youtubeQuotaUsage).values({ quotaDate: day, bucket: 'worker', units: DAILY_UNITS.worker - 1 });
    await refreshChannels(context.db);
    await refreshChannels(context.db);
    expect(youtube.calls).toBe(1);
    expect((await byId(found.id))?.refreshedAt.getTime()).toBeGreaterThan(found.refreshedAt.getTime());
    expect(await byId(missing.id)).toMatchObject({ missingCount: 0, nextCheckAt: missing.nextCheckAt });
    expect(await notices()).toEqual([{ kind: 'quota-exhausted' }]);
  });

  test('2つの夜空が同じhandleを返し続けても終わる', async () => {
    await add(1, 14);
    await add(2, 14);
    youtube.override = () =>
      HttpResponse.json(channelList([1, 2].map((n) => ({ id: youtubeId(n), customUrl: '@same' }))));
    await refreshChannels(context.db);
    expect(youtube.calls).toBe(1);
  });
});

describe('期限', () => {
  test('API障害が続いて29日を過ぎると、公開中は切り離し、非公開は閉じる', async () => {
    const open = await add(1, 29);
    const hidden = await add(2, 29, { status: 'hidden', hiddenBy: 'owner' });
    const safe = await add(3, 28);
    await context.db.insert(visibilityRequests).values({ kind: 'hide', code: 'c', youtubeChannelId: youtubeId(1) });
    await expireChannels(context.db);
    expect(await byId(open.id)).toMatchObject({ status: 'detached', youtubeChannelId: null, handle: null, closeReason: null });
    expect(await byId(hidden.id)).toMatchObject({ status: 'closed', closeReason: 'expired', youtubeChannelId: null, handle: null, hiddenBy: null });
    expect((await byId(safe.id))?.status).toBe('open');
    expect((await context.db.select().from(visibilityRequests))[0]).toMatchObject({ status: 'expired', youtubeChannelId: null });
    const { rows } = await context.db.execute<{ data: { paths: string[] } }>(sql`SELECT data FROM pgboss.job WHERE name = 'cache-purge'`);
    expect(rows).toHaveLength(4);
    expect(rows.some((row) => row.data.paths.includes('/@h1'))).toBe(true);
  });

  test('更新と同時に処理しても、更新された夜空を切り離さない', async () => {
    for (let n = 1; n <= 20; n++) {
      const { id } = await add(n, 29);
      const [checked] = await Promise.all([
        withRetry(context.db, (tx) => applyCheckResult(tx, youtubeId(n), { status: 'found', youtubeId: youtubeId(n), handle: null })),
        expireSky(context.db, id),
      ]);
      // 先に更新できたら公開中のまま、先に切り離されたら更新の結果は無視される
      expect((await byId(id))?.status).toBe(checked ? 'open' : 'detached');
    }
  });

  test('20日を過ぎた夜空があるときだけ知らせる', async () => {
    await add(1, 19);
    await watchDeadlines(context.db);
    expect(await notices()).toEqual([]);
    await add(2, 20);
    await add(3, 25, { status: 'hidden', hiddenBy: 'owner' });
    await watchDeadlines(context.db);
    expect(await notices()).toEqual([{ kind: 'deadline', count: 2 }]);
  });
});

describe('使われていない夜空', () => {
  const old = { planeCount: 0, createdAt: new Date('2026-01-01') };

  test('14日以上たち、どこからも参照されていないものだけを消す', async () => {
    const unused = await add(1, 1, old);
    const kept = [
      await add(2, 1, { planeCount: 0 }),
      await add(3, 1, { ...old, planeCount: 1 }),
      await add(4, 1, { ...old, status: 'hidden', hiddenBy: 'owner' }),
      await add(5, 1, old),
    ];
    const userId = await createUser(context.db);
    await context.db.insert(registrations).values({ userId, channelId: kept[3]?.id ?? '', nickname: 'x' });
    expect(await removeUnusedSkies(context.db)).toBe(1);
    expect(await byId(unused.id)).toBeUndefined();
    for (const { id } of kept) expect(await byId(id)).toBeDefined();
  });

  test('削除と登録が重なっても、登録は必ず成功する', async () => {
    const userId = await createUser(context.db);
    for (let n = 1; n <= 10; n++) {
      await add(n, 1, old);
      youtube.channels.set(youtubeId(n), `h${n}`);
      const [id] = await Promise.all([
        registerOshi(context.db, userId, { nickname: 'x', url: `@h${n}` }),
        removeUnusedSkies(context.db),
      ]);
      const [row] = await context.db.select().from(registrations).where(eq(registrations.id, id));
      expect((await byId(row?.channelId ?? ''))?.youtubeChannelId).toBe(youtubeId(n));
    }
  });
});

test('期限切れの申請からIDを消し、12時間を過ぎた消去ジョブも消す', async () => {
  const values = { kind: 'hide', youtubeChannelId: youtubeId(1) } as const;
  await context.db.insert(visibilityRequests).values([
    { ...values, code: 'old', expiresAt: new Date(Date.now() - 1000) },
    { ...values, code: 'new' },
  ]);
  await context.db.transaction((tx) => enqueuePurge(tx, ['/@x']));
  await context.db.execute(sql`UPDATE pgboss.job SET created_on = now() - interval '13 hours' WHERE start_after > now()`);
  await cleanUpRequests(context.db);
  const rows = await context.db.select().from(visibilityRequests).orderBy(visibilityRequests.code);
  expect(rows.map((row) => [row.code, row.status, row.youtubeChannelId])).toEqual([
    ['new', 'pending', youtubeId(1)],
    ['old', 'expired', null],
  ]);
  expect((await context.db.execute(sql`SELECT 1 FROM pgboss.job WHERE name = 'cache-purge'`)).rowCount).toBe(1);
});

describe('監視と通知', () => {
  test('1時間ごとの処理が1つでも3時間止まれば、異常とみなす', async () => {
    expect(await isWorkerHealthy(context.db)).toBe(false);
    for (const job of HOURLY_JOBS) await recordSuccess(context.db, job);
    expect(await isWorkerHealthy(context.db)).toBe(true);
    await context.db.execute(sql`UPDATE job_heartbeats SET last_succeeded_at = now() - interval '181 minutes' WHERE job = 'channel-expire'`);
    expect(await isWorkerHealthy(context.db)).toBe(false);
  });

  test('取り消された処理では通知しない', async () => {
    await expect(
      context.db.transaction(async (tx) => {
        await enqueueNotice(tx, { kind: 'closure-paused' });
        throw new Error('取り消し');
      }),
    ).rejects.toThrow('取り消し');
    expect(await notices()).toEqual([]);
  });

  test('SMTPで運営者に送る', async () => {
    let received = '';
    const server = createServer((socket) => {
      socket.write('220 test\r\n');
      let body = false;
      socket.on('data', (chunk) => {
        const text = chunk.toString();
        received += text;
        if (body) {
          if (!text.endsWith('\r\n.\r\n')) return;
          body = false;
          socket.write('250 ok\r\n');
        } else if (text.startsWith('DATA')) {
          body = true;
          socket.write('354 go\r\n');
        } else socket.write(text.startsWith('QUIT') ? '221 bye\r\n' : '250 ok\r\n');
      });
      socket.on('error', () => {});
    }).listen(0, '127.0.0.1');
    await once(server, 'listening');
    const address = server.address();
    const port = typeof address === 'object' ? address?.port : 0;
    Object.assign(env(), { SMTP_URL: `smtp://127.0.0.1:${port}`, MAIL_FROM: 'from@example.com', OPERATOR_EMAIL: 'operator@example.com' });
    await notifyOperator({ kind: 'deadline', count: 3 });
    server.close();
    expect(received).toContain('RCPT TO:<operator@example.com>');
    expect(received).toContain('MAIL FROM:<from@example.com>');
  });
});

test('workerを起動すると、定期処理がすぐに動き、成功を記録する', async () => {
  const { id } = await add(1, 29);
  const worker = spawn(process.execPath, ['worker/index.ts'], {
    // 実際のYouTubeには接続させない
    env: { ...process.env, YOUTUBE_API_ROOT: 'http://127.0.0.1:9/' },
    stdio: 'ignore',
  });
  try {
    await expect.poll(() => isWorkerHealthy(context.db), { timeout: 25_000, interval: 250 }).toBe(true);
    expect((await byId(id))?.status).toBe('detached');
  } finally {
    worker.kill('SIGTERM');
    await once(worker, 'exit');
  }
}, 40_000);
