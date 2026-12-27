import { sql } from 'drizzle-orm';
import type { Db } from '../db/client.ts';

/** 1日の枠（仕様書 7.1）。どれかが集中しても、ほかを止めないために分ける。合計は10,000 */
export const DAILY_UNITS = {
  search: 3_500,
  registration: 2_400,
  visibility: 2_000,
  operator: 100,
  worker: 2_000,
} as const;
export type Bucket = keyof typeof DAILY_UNITS;

/** 呼び出しの前に1ユニットを確保する。枠が残っていなければ false */
export async function reserveUnit(db: Db, bucket: Bucket): Promise<boolean> {
  const { rowCount } = await db.execute(sql`
    INSERT INTO youtube_quota_usage AS usage (quota_date, bucket, units)
    VALUES ((now() AT TIME ZONE 'America/Los_Angeles')::date, ${bucket}, 1)
    ON CONFLICT (quota_date, bucket) DO UPDATE SET units = usage.units + 1
    WHERE usage.units < ${DAILY_UNITS[bucket]}`);
  return rowCount === 1;
}
