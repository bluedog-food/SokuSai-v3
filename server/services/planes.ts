import { and, eq, type SQL, sql } from 'drizzle-orm';
import { starKeyFromUuid } from '../../domain/star-key.ts';
import type { Db, Tx } from '../db/client.ts';
import { channels, planes, registrations } from '../db/schema.ts';
import { AppError } from '../errors.ts';

export type PaperState = 'normal' | 'special' | 'used' | 'unavailable';
export type Flight = { star: string; isSpecial: boolean };

/** 本番では必ずDBの時計を使う。テストで日付の境界を確かめるときだけ差し替える */
const DB_NOW = sql`now()`;

// 列は必ずテーブル名付きで書く。${registrations.userId} は、1テーブルだけのクエリではテーブル名が省かれ、
// サブクエリの中で a.user_id 自身を指してしまう（ほかの利用者の記念日で特別になる）
const isSpecialDay = (now: SQL) => sql<boolean>`EXISTS (
  SELECT 1 FROM anniversaries a
  WHERE a.user_id = registrations.user_id AND a.channel_id = registrations.channel_id
    AND a.effective_from <= sokusai_date(${now}) AND is_anniversary(a.month, a.day, sokusai_date(${now})))`;

/** 用紙の状態（C-1）。registrations と channels を結合したクエリの中で使う */
export const paperState = (now: SQL = DB_NOW) => sql<PaperState>`CASE
  WHEN ${channels.status} <> 'open' THEN 'unavailable'
  WHEN EXISTS (
    SELECT 1 FROM planes p
    WHERE p.user_id = registrations.user_id AND p.channel_id = registrations.channel_id
      AND p.flown_on = sokusai_date(${now})) THEN 'used'
  WHEN ${isSpecialDay(now)} THEN 'special'
  ELSE 'normal' END`;

const owned = (userId: string, id: string) => and(eq(registrations.id, id), eq(registrations.userId, userId));

export async function getPaper(db: Db, userId: string, registrationId: string, now: SQL = DB_NOW) {
  const [row] = await db
    .select({ paper: paperState(now), date: sql<string>`sokusai_date(${now})::text` })
    .from(registrations)
    .innerJoin(channels, eq(channels.id, registrations.channelId))
    .where(owned(userId, registrationId));
  if (!row) throw new AppError('NOT_FOUND');
  return row;
}

type Input = { userId: string; registrationId: string; requestId: string };

/** 飛ばす（C-3、仕様書 6.4）。再送なら replayed: true で最初の結果を返す */
export function fly(db: Db, input: Input, now: SQL = DB_NOW): Promise<Flight & { replayed: boolean }> {
  const { userId, registrationId, requestId } = input;
  return db.transaction(async (tx) => {
    const [registration] = await tx
      .select({ channelId: registrations.channelId })
      .from(registrations)
      .where(owned(userId, registrationId));
    if (!registration) throw new AppError('NOT_FOUND');
    const { channelId } = registration;

    // 夜空の行を最初に1回だけロックする。非公開が確定したあとに星が増えることも防ぐ
    const [sky] = await tx
      .select({ status: channels.status })
      .from(channels)
      .where(eq(channels.id, channelId))
      .for('no key update');
    const earlier = await findByRequest(tx, userId, requestId, channelId);
    if (earlier) return { ...earlier, replayed: true };
    if (sky?.status !== 'open') throw new AppError('SKY_UNAVAILABLE');

    const [today] = await tx
      .select({ date: sql<string>`sokusai_date(${now})::text`, isSpecial: isSpecialDay(now) })
      .from(registrations)
      .where(owned(userId, registrationId));
    if (!today) throw new AppError('NOT_FOUND');

    const [plane] = await tx
      .insert(planes)
      .values({ userId, channelId, requestId, flownOn: today.date, isSpecial: today.isSpecial })
      .onConflictDoNothing()
      .returning({ id: planes.id });
    if (!plane) {
      // 同じ requestId が、別の推しへ同時に使われた場合はここで見つかる
      await findByRequest(tx, userId, requestId, channelId);
      throw new AppError('ALREADY_FLOWN');
    }
    await tx
      .update(channels)
      .set({
        planeCount: sql`${channels.planeCount} + 1`,
        specialCount: sql`${channels.specialCount} + ${today.isSpecial ? 1 : 0}`,
      })
      .where(eq(channels.id, channelId));
    return { star: starKeyFromUuid(plane.id), isSpecial: today.isSpecial, replayed: false };
  });
}

async function findByRequest(tx: Tx, userId: string, requestId: string, channelId: string): Promise<Flight | null> {
  const [plane] = await tx
    .select({ id: planes.id, channelId: planes.channelId, isSpecial: planes.isSpecial })
    .from(planes)
    .where(and(eq(planes.userId, userId), eq(planes.requestId, requestId)));
  if (!plane) return null;
  if (plane.channelId !== channelId) throw new AppError('REQUEST_ID_CONFLICT');
  return { star: starKeyFromUuid(plane.id), isSpecial: plane.isSpecial };
}
