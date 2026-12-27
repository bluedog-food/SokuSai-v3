import { sql } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { jobHeartbeats } from '../db/schema.ts';
import { CHANNEL_EXPIRE, CHANNEL_REFRESH, REQUEST_CLEANUP } from './queue.ts';

/** 1時間ごとの処理。どれか1つでも3時間成功していなければ、workerを異常とみなす */
export const HOURLY_JOBS = [CHANNEL_REFRESH, CHANNEL_EXPIRE, REQUEST_CLEANUP];

export async function recordSuccess(db: Db, job: string) {
  await db
    .insert(jobHeartbeats)
    .values({ job, lastSucceededAt: sql`now()` })
    .onConflictDoUpdate({ target: jobHeartbeats.job, set: { lastSucceededAt: sql`now()` } });
}

export async function isWorkerHealthy(db: Db): Promise<boolean> {
  const recent = await db
    .select({ job: jobHeartbeats.job })
    .from(jobHeartbeats)
    .where(sql`${jobHeartbeats.lastSucceededAt} > now() - interval '3 hours'`);
  return HOURLY_JOBS.every((job) => recent.some((row) => row.job === job));
}
