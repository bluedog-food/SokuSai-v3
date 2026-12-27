import { randomBytes } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import { parseChannelUrl } from '../../domain/youtube-url.ts';
import type { Db } from '../db/client.ts';
import { withRetry } from '../db/retry.ts';
import { channels, visibilityRequests } from '../db/schema.ts';
import { AppError } from '../errors.ts';
import { lookupChannel, lookupWithCode } from '../youtube/client.ts';
import { applyCheckResult } from './check-result.ts';
import { hide, reopen, type Sky } from './sky-state.ts';

// 本人による非公開・再公開の申請（E-4、E-5、仕様書 6.8）

export type RequestKind = (typeof visibilityRequests.$inferSelect)['kind'];

const newCode = () => `sokusai-${randomBytes(10).toString('hex')}`;

/** 再公開できる夜空かを確かめる。申請時と、確認が済んだときの両方で使う */
function requireReopenable(sky: Sky | undefined): Sky {
  if (sky?.status !== 'hidden') throw new AppError('SKY_NOT_HIDDEN');
  if (sky.hiddenBy === 'operator') throw new AppError('HIDDEN_BY_OPERATOR');
  return sky;
}

export async function createRequest(db: Db, input: { kind: RequestKind; url: string }): Promise<string> {
  const target = parseChannelUrl(input.url);
  if (!target) throw new AppError('INVALID_URL');
  const result = await lookupChannel(db, 'visibility', target);
  const youtubeId = result.status === 'found' ? result.youtubeId : target.by === 'id' ? target.value : null;
  const sky = youtubeId ? await withRetry(db, (tx) => applyCheckResult(tx, youtubeId, result)) : undefined;
  if (result.status === 'not_found') throw new AppError('CHANNEL_NOT_FOUND');
  if (result.status === 'unavailable') throw new AppError('YOUTUBE_UNAVAILABLE');
  if (input.kind === 'reopen') requireReopenable(sky);
  const [request] = await db
    .insert(visibilityRequests)
    .values({ kind: input.kind, youtubeChannelId: result.youtubeId, code: newCode() })
    .returning({ id: visibilityRequests.id });
  if (!request) throw new Error('申請を作成できませんでした');
  return request.id;
}

/** 期限が過ぎた申請は、掃除の前でも期限切れとして扱う */
const state = sql<'pending' | 'verified' | 'expired'>`CASE
  WHEN ${visibilityRequests.status} = 'pending' AND ${visibilityRequests.expiresAt} <= now() THEN 'expired'
  ELSE ${visibilityRequests.status} END`;

export async function getRequest(db: Db, id: string) {
  const [request] = await db
    .select({
      kind: visibilityRequests.kind,
      code: visibilityRequests.code,
      skyId: visibilityRequests.channelId,
      expiresAt: visibilityRequests.expiresAt,
      state,
    })
    .from(visibilityRequests)
    .where(eq(visibilityRequests.id, id));
  return request ?? null;
}

/** 概要欄のコードを確かめ、状態を切り替える */
export async function verifyRequest(db: Db, id: string): Promise<void> {
  const [request] = await db
    .select({ kind: visibilityRequests.kind, code: visibilityRequests.code, youtubeId: visibilityRequests.youtubeChannelId, state })
    .from(visibilityRequests)
    .where(eq(visibilityRequests.id, id));
  if (!request) throw new AppError('NOT_FOUND');
  if (request.state === 'verified') return;
  const { youtubeId } = request;
  if (request.state === 'expired' || !youtubeId) throw new AppError('REQUEST_EXPIRED');

  const { result, matched } = await lookupWithCode(db, youtubeId, request.code);
  if (result.status !== 'found' || !matched) {
    await withRetry(db, (tx) => applyCheckResult(tx, youtubeId, result));
    if (result.status === 'not_found') throw new AppError('CHANNEL_NOT_FOUND');
    throw new AppError(result.status === 'unavailable' ? 'YOUTUBE_UNAVAILABLE' : 'CODE_NOT_FOUND');
  }

  await withRetry(db, async (tx) => {
    // 夜空の行を先にロックする。閉鎖の処理も、夜空、申請の順にロックする
    const sky = await applyCheckResult(tx, youtubeId, result);
    const [pending] = await tx
      .select({ status: visibilityRequests.status, usable: sql<boolean>`${state} = 'pending'` })
      .from(visibilityRequests)
      .where(eq(visibilityRequests.id, id))
      .for('update');
    // 「確認する」の連打では、先に終わったほうの結果をそのまま使う
    if (pending?.status === 'verified') return;
    if (!pending?.usable) throw new AppError('REQUEST_EXPIRED');

    let changed: Sky | undefined;
    if (request.kind === 'reopen') changed = await reopen(tx, requireReopenable(sky));
    else if (sky) changed = await hide(tx, sky, 'owner');
    else {
      // まだ夜空がなくても、本人が先に止められるようにする（Q2）
      [changed] = await tx
        .insert(channels)
        .values({ youtubeChannelId: youtubeId, handle: result.handle, status: 'hidden', hiddenBy: 'owner' })
        .returning();
    }
    if (!changed) throw new Error('夜空の状態を切り替えられませんでした');
    await tx
      .update(visibilityRequests)
      .set({ status: 'verified', youtubeChannelId: null, channelId: changed.id })
      .where(and(eq(visibilityRequests.id, id), eq(visibilityRequests.status, 'pending')));
  });
}
