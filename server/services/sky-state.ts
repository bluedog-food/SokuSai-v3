import { and, eq, inArray, sql } from 'drizzle-orm';
import type { PgUpdateSetSource } from 'drizzle-orm/pg-core';
import { allCachePaths } from '../../domain/sky-path.ts';
import type { Db, Tx } from '../db/client.ts';
import { withRetry } from '../db/retry.ts';
import { channels, visibilityRequests } from '../db/schema.ts';
import { enqueuePurge } from '../jobs/queue.ts';

// 夜空の状態を切り替える処理は、すべてここに置く（機能定義 3）。
// ロックは必ず、lockClosures、夜空の行、申請の行の順に取る。

export type Sky = typeof channels.$inferSelect;

/** YouTube由来のデータの保存期限は30日。ジョブの遅れを見込んで1日早く処理する */
export const EXPIRE_AFTER_DAYS = 29;

/** 閉鎖の判定を1件ずつ行うためのロック。夜空の行より先に取る */
export const lockClosures = (tx: Tx) => tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('sokusai:closure'))`);

export async function lockSky(tx: Tx, id: string): Promise<Sky | undefined> {
  const [sky] = await tx.select().from(channels).where(eq(channels.id, id)).for('update');
  return sky;
}

export async function updateSky(tx: Tx, id: string, values: PgUpdateSetSource<typeof channels>): Promise<Sky> {
  const [row] = await tx.update(channels).set(values).where(eq(channels.id, id)).returning();
  if (!row) throw new Error('ロックした夜空がありません');
  return row;
}

/** YouTube由来のデータを消す前に、確認中の申請を終わらせ、キャッシュの消去を登録する */
async function forgetYoutube(tx: Tx, sky: Sky) {
  if (sky.youtubeChannelId) {
    await tx
      .update(visibilityRequests)
      .set({ status: 'expired', youtubeChannelId: null })
      .where(and(eq(visibilityRequests.youtubeChannelId, sky.youtubeChannelId), eq(visibilityRequests.status, 'pending')));
  }
  await enqueuePurge(tx, allCachePaths(sky));
}

/** 夜空を閉じる（仕様書 6.2.1）。呼び出し側で lockClosures と夜空の行のロックを済ませておくこと */
export async function close(tx: Tx, sky: Sky, reason: NonNullable<Sky['closeReason']>): Promise<Sky> {
  await forgetYoutube(tx, sky);
  return updateSky(tx, sky.id, {
    status: 'closed',
    hiddenBy: null,
    youtubeChannelId: null,
    handle: null,
    closedAt: sql`now()`,
    closeReason: reason,
  });
}

/** YouTubeと切り離し、星だけを残す（仕様書 6.2.2）。ロックの条件は close と同じ */
async function detach(tx: Tx, sky: Sky): Promise<Sky> {
  await forgetYoutube(tx, sky);
  return updateSky(tx, sky.id, {
    status: 'detached',
    youtubeChannelId: null,
    handle: null,
    detachedAt: sql`now()`,
  });
}

export const isExpired = and(
  inArray(channels.status, ['open', 'hidden']),
  sql`${channels.refreshedAt} <= now() - make_interval(days => ${EXPIRE_AFTER_DAYS})`,
);

/** 期限に達した夜空を、公開中なら切り離し、非公開なら閉じる。待っている間に更新されていれば何もしない */
export function expireSky(db: Db, id: string): Promise<Sky | undefined> {
  return withRetry(db, async (tx) => {
    await lockClosures(tx);
    const [sky] = await tx.select().from(channels).where(and(eq(channels.id, id), isExpired)).for('update');
    if (!sky) return undefined;
    return sky.status === 'open' ? detach(tx, sky) : close(tx, sky, 'expired');
  });
}

/** 非公開にする。運営者が止めた夜空は、本人の申請で上書きしない（仕様書 6.8） */
export async function hide(tx: Tx, sky: Sky, by: NonNullable<Sky['hiddenBy']>): Promise<Sky> {
  await enqueuePurge(tx, allCachePaths(sky));
  return updateSky(tx, sky.id, { status: 'hidden', hiddenBy: sky.hiddenBy === 'operator' ? 'operator' : by });
}

export async function reopen(tx: Tx, sky: Sky): Promise<Sky> {
  await enqueuePurge(tx, allCachePaths(sky));
  return updateSky(tx, sky.id, { status: 'open', hiddenBy: null });
}
