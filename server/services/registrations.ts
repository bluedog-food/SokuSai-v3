import { and, asc, eq, ne } from 'drizzle-orm';
import { normalizeNickname } from '../../domain/nickname.ts';
import { parseChannelUrl } from '../../domain/youtube-url.ts';
import type { Db } from '../db/client.ts';
import { withRetry } from '../db/retry.ts';
import { channels, registrations, users } from '../db/schema.ts';
import { AppError } from '../errors.ts';
import { lookupChannel } from '../youtube/client.ts';
import { applyCheckResult } from './check-result.ts';
import { paperState } from './planes.ts';

export const REGISTRATION_LIMIT = 10;

function requireNickname(input: string): string {
  const nickname = normalizeNickname(input);
  if (!nickname) throw new AppError('INVALID_NICKNAME');
  return nickname;
}

/** 推しの登録（B-3、仕様書 6.3）。YouTube APIはトランザクションの外で呼ぶ */
export async function registerOshi(db: Db, userId: string, input: { nickname: string; url: string }): Promise<string> {
  const nickname = requireNickname(input.nickname);
  const target = parseChannelUrl(input.url);
  if (!target) throw new AppError('INVALID_URL');

  const result = await lookupChannel(db, 'registration', target);
  if (result.status !== 'found') {
    // handleで見つからないのは、変更されただけかもしれない。数えるのはIDで照会したときだけ
    if (target.by === 'id') await withRetry(db, (tx) => applyCheckResult(tx, target.value, result));
    throw new AppError(result.status === 'not_found' ? 'CHANNEL_NOT_FOUND' : 'YOUTUBE_UNAVAILABLE');
  }
  if (result.handle) await recheckHandleOwner(db, result.handle, result.youtubeId);

  return withRetry(db, async (tx) => {
    let sky = await applyCheckResult(tx, result.youtubeId, result);
    sky ??= (
      await tx.insert(channels).values({ youtubeChannelId: result.youtubeId, handle: result.handle }).returning()
    )[0];
    if (!sky) throw new Error('夜空を作成できませんでした');
    if (sky.status !== 'open') throw new AppError('SKY_UNAVAILABLE');

    // 登録数の確認を1人ずつ行う。FOR UPDATE は、夜空をロック中の「飛ばす」とデッドロックするため使わない
    const [user] = await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for('no key update');
    if (!user) throw new AppError('UNAUTHENTICATED');
    const own = await tx
      .select({ id: registrations.id, channelId: registrations.channelId })
      .from(registrations)
      .where(eq(registrations.userId, userId));
    const existing = own.find((row) => row.channelId === sky.id);
    if (existing) throw new AppError('ALREADY_REGISTERED', { registrationId: existing.id });
    if (own.length >= REGISTRATION_LIMIT) throw new AppError('REGISTRATION_LIMIT');

    const [created] = await tx
      .insert(registrations)
      .values({ userId, channelId: sky.id, nickname })
      .returning({ id: registrations.id });
    if (!created) throw new Error('推しを登録できませんでした');
    return created.id;
  });
}

/** 登録したいチャンネルのhandleを別の夜空が持っていたら、先にそちらを確認し直す */
async function recheckHandleOwner(db: Db, handle: string, youtubeId: string) {
  const [owner] = await db
    .select({ youtubeId: channels.youtubeChannelId })
    .from(channels)
    .where(and(eq(channels.handle, handle), ne(channels.youtubeChannelId, youtubeId)));
  const ownerId = owner?.youtubeId;
  if (!ownerId) return;
  const result = await lookupChannel(db, 'registration', { by: 'id', value: ownerId });
  await withRetry(db, (tx) => applyCheckResult(tx, ownerId, result));
  if (result.status === 'unavailable') throw new AppError('YOUTUBE_UNAVAILABLE');
}

const view = { id: registrations.id, nickname: registrations.nickname, status: channels.status, skyId: channels.id };

export function listOshi(db: Db, userId: string) {
  return db
    .select({ ...view, paper: paperState() })
    .from(registrations)
    .innerJoin(channels, eq(channels.id, registrations.channelId))
    .where(eq(registrations.userId, userId))
    .orderBy(asc(registrations.createdAt), asc(registrations.id));
}

const owned = (userId: string, id: string) => and(eq(registrations.id, id), eq(registrations.userId, userId));

/** 他人の登録IDも「ない」ものとして扱う */
export async function getOshi(db: Db, userId: string, id: string) {
  const [oshi] = await db
    .select(view)
    .from(registrations)
    .innerJoin(channels, eq(channels.id, registrations.channelId))
    .where(owned(userId, id));
  if (!oshi) throw new AppError('NOT_FOUND');
  return oshi;
}

export async function renameOshi(db: Db, userId: string, id: string, input: string) {
  const { rowCount } = await db
    .update(registrations)
    .set({ nickname: requireNickname(input) })
    .where(owned(userId, id));
  if (rowCount !== 1) throw new AppError('NOT_FOUND');
}

export async function unregisterOshi(db: Db, userId: string, id: string) {
  const { rowCount } = await db.delete(registrations).where(owned(userId, id));
  if (rowCount !== 1) throw new AppError('NOT_FOUND');
}
