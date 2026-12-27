import { eq, or, sql } from 'drizzle-orm';
import { handleCachePaths } from '../../domain/sky-path.ts';
import type { Tx } from '../db/client.ts';
import { channels, closurePauses } from '../db/schema.ts';
import { enqueueNotice, enqueuePurge } from '../jobs/queue.ts';
import { logger } from '../log.ts';
import type { LookupResult } from '../youtube/client.ts';
import { close, lockClosures, type Sky, updateSky } from './sky-state.ts';

export const MISSES_TO_CLOSE = 3;

/**
 * チャンネルIDで特定した夜空へ、確認結果を反映する（仕様書 6.2）。
 * 登録、検索、申請、定期更新のすべてがこの関数を通る。夜空がなければ undefined を返す。
 * scheduled は定期更新だけが指定する。利用者の操作で確認を先送りできると、第三者が期限切れまで更新を止められる。
 */
export async function applyCheckResult(
  tx: Tx,
  youtubeId: string,
  result: LookupResult,
  { scheduled = false } = {},
): Promise<Sky | undefined> {
  if (result.status === 'found' && result.youtubeId !== youtubeId) throw new Error('別のチャンネルの確認結果です');
  if (result.status === 'not_found') await lockClosures(tx);

  const handle = result.status === 'found' ? result.handle : null;
  const locked = await tx
    .select()
    .from(channels)
    .where(or(eq(channels.youtubeChannelId, youtubeId), handle ? eq(channels.handle, handle) : undefined))
    .orderBy(channels.id)
    .for('update');
  const sky = locked.find((row) => row.youtubeChannelId === youtubeId);

  if (result.status === 'found') {
    // handleを手放した側を先に空ける。相手の新しいhandleは、すぐに行う再確認で埋まる
    for (const other of locked) {
      if (other.id === sky?.id) continue;
      await tx.update(channels).set({ handle: null, nextCheckAt: sql`now()` }).where(eq(channels.id, other.id));
    }
    // handleの行き先が変わったら、新旧どちらのURLも古い夜空を返さないようにする
    const moved = locked.some((row) => row.handle !== (row.id === sky?.id ? handle : null));
    if (moved) await enqueuePurge(tx, [...new Set([sky?.handle ?? null, handle].flatMap(handleCachePaths))]);
    if (!sky) return undefined;
    return updateSky(tx, sky.id, {
      handle,
      missingCount: 0,
      lastMissedOn: null,
      refreshedAt: sql`now()`,
      nextCheckAt: sql`now() + interval '14 days'`,
    });
  }
  if (!sky) return undefined;
  if (result.status === 'unavailable') {
    return scheduled ? updateSky(tx, sky.id, { nextCheckAt: sql`now() + interval '1 day'` }) : sky;
  }

  const missed = await updateSky(tx, sky.id, {
    // 同じ日に何度確認しても1回と数える
    missingCount: sql`${channels.missingCount} +
      CASE WHEN ${channels.lastMissedOn} IS NULL OR ${channels.lastMissedOn} < sokusai_date(now()) THEN 1 ELSE 0 END`,
    lastMissedOn: sql`sokusai_date(now())`,
    nextCheckAt: sql`now() + interval '1 day'`,
  });
  if (missed.missingCount < MISSES_TO_CLOSE || !(await mayCloseMissing(tx))) return missed;
  return close(tx, missed, 'missing');
}

/** 大量閉鎖の防止（仕様書 7.2）。YouTube側の異常で多くの夜空を失わないよう、上限で止める */
async function mayCloseMissing(tx: Tx): Promise<boolean> {
  const { rows } = await tx.execute<{ paused: boolean; exempt: boolean; reached: boolean }>(sql`
    SELECT
      EXISTS (SELECT 1 FROM closure_pauses WHERE resumed_at IS NULL) AS paused,
      EXISTS (SELECT 1 FROM closure_pauses WHERE resumed_at > now() - interval '24 hours') AS exempt,
      (SELECT count(*) FROM channels
        WHERE close_reason = 'missing' AND sokusai_date(closed_at) = sokusai_date(now()))
      >= greatest(5, (SELECT count(*) FROM channels WHERE status IN ('open', 'hidden')) * 0.01) AS reached`);
  const state = rows[0];
  if (!state || state.paused) return false;
  if (state.exempt || !state.reached) return true;
  await tx.insert(closurePauses).values({});
  await enqueueNotice(tx, { kind: 'closure-paused' });
  logger.error('夜空の閉鎖が1日の上限に達したため、閉鎖を停止しました。運営者の確認が必要です');
  return false;
}
