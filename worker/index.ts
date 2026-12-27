import { PgBoss } from 'pg-boss';
import { purge } from '../server/cdn.ts';
import { type Db, db, pool } from '../server/db/client.ts';
import { env } from '../server/env.ts';
import { HOURLY_JOBS, recordSuccess } from '../server/jobs/heartbeat.ts';
import { cleanUpRequests, expireChannels, refreshChannels, watchDeadlines } from '../server/jobs/periodic.ts';
import {
  CACHE_PURGE,
  type CachePurgeData,
  CHANNEL_EXPIRE,
  CHANNEL_REFRESH,
  DEADLINE_WATCH,
  type Notice,
  OPERATOR_NOTICE,
  REQUEST_CLEANUP,
  stopSender,
} from '../server/jobs/queue.ts';
import { describeError, logger } from '../server/log.ts';
import { notifyOperator } from '../server/mail.ts';

const boss = new PgBoss({ connectionString: env().DATABASE_URL, migrate: false });
boss.on('error', (error) => logger.error(describeError(error), 'workerでエラーが起きました'));
await boss.start();

/** 例外の内容はジョブの履歴に残る。URLやメールアドレスを含みうる元の例外は渡さない */
async function run(job: string, action: () => Promise<void>) {
  try {
    await action();
  } catch (error) {
    logger.error({ job, ...describeError(error) }, 'ジョブに失敗しました');
    throw new Error(`${job} に失敗`);
  }
}

await boss.work<CachePurgeData>(CACHE_PURGE, async (jobs) => {
  for (const job of jobs) await run(CACHE_PURGE, () => purge(job.data.paths));
});
await boss.work<Notice>(OPERATOR_NOTICE, async (jobs) => {
  for (const job of jobs) await run(OPERATOR_NOTICE, () => notifyOperator(job.data));
});

const PERIODIC: { name: string; cron: string; action: (db: Db) => Promise<void> }[] = [
  { name: CHANNEL_REFRESH, cron: '5 * * * *', action: refreshChannels },
  { name: CHANNEL_EXPIRE, cron: '35 * * * *', action: expireChannels },
  { name: REQUEST_CLEANUP, cron: '50 * * * *', action: cleanUpRequests },
  { name: DEADLINE_WATCH, cron: '0 9 * * *', action: watchDeadlines },
];
for (const { name, cron, action } of PERIODIC) {
  await boss.work(name, () =>
    run(name, async () => {
      await action(db());
      await recordSuccess(db(), name);
    }),
  );
  await boss.schedule(name, cron, null, { tz: 'Asia/Tokyo' });
  // 止まっていた間の遅れを取り戻すため、起動したらすぐに1回動かす
  if (HOURLY_JOBS.includes(name)) await boss.send(name);
}
if (env().NODE_ENV === 'production' && !env().CDN_PURGE_ENDPOINT) {
  logger.warn('CDN_PURGE_ENDPOINT が未設定です。CDNを置いている場合、非公開にした夜空のキャッシュを消せません');
}
logger.info('workerを起動しました');

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, async () => {
    await boss.stop();
    await stopSender();
    await pool().end();
    process.exit(0);
  });
}
