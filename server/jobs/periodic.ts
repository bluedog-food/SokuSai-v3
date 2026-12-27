import { and, asc, inArray, notInArray, sql } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { sqlState, withRetry } from '../db/retry.ts';
import { channels } from '../db/schema.ts';
import { describeError, logger } from '../log.ts';
import { applyCheckResult } from '../services/check-result.ts';
import { expireSky, isExpired } from '../services/sky-state.ts';
import { lookupChannels, MAX_IDS } from '../youtube/client.ts';
import { CACHE_PURGE, enqueueNotice } from './queue.ts';

// 定期処理の中身（仕様書 7）。起動の間隔は worker/index.ts で決める。

/** この日数を過ぎても更新できていない夜空を、運営者に知らせる */
const WATCH_AFTER_DAYS = 20;
const FOREIGN_KEY_VIOLATION = '23503';

/** 使われていない夜空を消す（仕様書 6.10）。1件の失敗でほかを巻き戻さないよう、1件ずつ消す */
export async function removeUnusedSkies(db: Db): Promise<number> {
  const unused = sql`c.status = 'open' AND c.plane_count = 0 AND c.created_at <= now() - interval '14 days'
    AND NOT EXISTS (SELECT 1 FROM registrations x WHERE x.channel_id = c.id)
    AND NOT EXISTS (SELECT 1 FROM anniversaries x WHERE x.channel_id = c.id)
    AND NOT EXISTS (SELECT 1 FROM anniversary_changes x WHERE x.channel_id = c.id)
    AND NOT EXISTS (SELECT 1 FROM visibility_requests x WHERE x.channel_id = c.id)
    AND NOT EXISTS (SELECT 1 FROM operator_actions x WHERE x.channel_id = c.id)`;
  const { rows } = await db.execute<{ id: string }>(sql`SELECT c.id FROM channels c WHERE ${unused}`);
  let removed = 0;
  for (const { id } of rows) {
    try {
      const { rowCount } = await db.execute(sql`DELETE FROM channels c WHERE c.id = ${id} AND ${unused}`);
      removed += rowCount ?? 0;
    } catch (error) {
      // 消す直前に登録された夜空は、残して通常どおり更新する
      if (sqlState(error) !== FOREIGN_KEY_VIOLATION) throw error;
    }
  }
  return removed;
}

/** 確認の時期が来た夜空を照会し、結果を反映する（F-1） */
export async function refreshChannels(db: Db): Promise<void> {
  await removeUnusedSkies(db);
  // 開始後に「今すぐ確認」となった夜空は次の回に回す。互いにhandleを譲り合い続けても、必ず終わる
  const { rows } = await db.execute<{ started: string }>(sql`SELECT now()::text AS started`);
  const started = rows[0]?.started;
  const failed: string[] = [];
  for (;;) {
    const due = await db
      .select({ id: channels.id, youtubeId: channels.youtubeChannelId })
      .from(channels)
      .where(
        and(
          inArray(channels.status, ['open', 'hidden']),
          sql`${channels.nextCheckAt} <= ${started}::timestamptz`,
          failed.length > 0 ? notInArray(channels.id, failed) : undefined,
        ),
      )
      // 期限に近い夜空から確認する
      .orderBy(asc(channels.refreshedAt))
      .limit(MAX_IDS);
    if (due.length === 0) break;
    const results = await lookupChannels(db, due.flatMap((sky) => sky.youtubeId ?? []));
    for (const { id, youtubeId } of due) {
      const result = youtubeId && results.get(youtubeId);
      if (!youtubeId || !result) continue;
      try {
        await withRetry(db, (tx) => applyCheckResult(tx, youtubeId, result, { scheduled: true }));
      } catch (error) {
        logger.error({ skyId: id, ...describeError(error) }, '確認結果を反映できませんでした');
        failed.push(id);
      }
    }
    if (results.size < due.length) {
      // 残りは next_check_at を変えず、枠が戻ってから確認する
      await db.transaction((tx) => enqueueNotice(tx, { kind: 'quota-exhausted' }));
      break;
    }
  }
  if (failed.length > 0) throw new Error(`${failed.length}件の夜空を更新できませんでした`);
}

/** 期限に達した夜空を切り離すか閉じる（F-2）。APIの状態には左右されない */
export async function expireChannels(db: Db): Promise<void> {
  let failed = 0;
  for (const { id } of await db.select({ id: channels.id }).from(channels).where(isExpired)) {
    try {
      const sky = await expireSky(db, id);
      if (sky) logger.warn({ skyId: id, status: sky.status }, '期限に達したため、YouTube由来のデータを消しました');
    } catch (error) {
      logger.error({ skyId: id, ...describeError(error) }, '期限に達した夜空を処理できませんでした');
      failed++;
    }
  }
  if (failed > 0) throw new Error(`${failed}件の夜空を処理できませんでした`);
}

/** 期限が近い夜空を運営者に知らせる（F-3） */
export async function watchDeadlines(db: Db): Promise<void> {
  const count = await db.$count(
    channels,
    and(
      inArray(channels.status, ['open', 'hidden']),
      sql`${channels.refreshedAt} <= now() - make_interval(days => ${WATCH_AFTER_DAYS})`,
    ),
  );
  if (count > 0) await db.transaction((tx) => enqueueNotice(tx, { kind: 'deadline', count }));
}

/** 期限切れの申請からチャンネルIDを消し、handleを含む古いジョブも消す（仕様書 5.1） */
export async function cleanUpRequests(db: Db): Promise<void> {
  await db.execute(sql`
    UPDATE visibility_requests SET status = 'expired', youtube_channel_id = NULL
    WHERE status = 'pending' AND expires_at <= now()`);
  await db.execute(sql`
    DELETE FROM pgboss.job WHERE name = ${CACHE_PURGE} AND created_on <= now() - interval '12 hours'`);
}
