import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import { milkyWayDensity, NORMAL_LIMIT, SPECIAL_LIMIT } from '../../domain/density.ts';
import type { MyStars, SkyData } from '../../domain/sky.ts';
import { starKeyFromUuid } from '../../domain/star-key.ts';
import type { Db } from '../db/client.ts';
import { channels, planes } from '../db/schema.ts';

const MY_STARS_LIMIT = 500;

/** 閲覧できるのは open と detached だけ。hidden、closed、存在しない夜空は区別しない */
const viewable = inArray(channels.status, ['open', 'detached']);

const stars = (rows: { id: string }[]) => rows.map((row) => starKeyFromUuid(row.id));

/** 共通の夜空（D-2、仕様書 4.1）。総数、日付、利用者の情報は返さない */
export async function getSky(db: Db, skyId: string): Promise<SkyData | null> {
  const [sky] = await db.select().from(channels).where(and(eq(channels.id, skyId), viewable));
  if (!sky) return null;
  const representatives = (isSpecial: boolean, limit: number) =>
    db
      .select({ id: planes.id })
      .from(planes)
      .where(and(eq(planes.channelId, skyId), eq(planes.isSpecial, isSpecial)))
      .orderBy(asc(planes.sortKey))
      .limit(limit);
  const [normal, special] = await Promise.all([
    representatives(false, NORMAL_LIMIT),
    representatives(true, SPECIAL_LIMIT),
  ]);
  const density = milkyWayDensity(sky.planeCount - sky.specialCount, sky.specialCount);
  return { v: 1, normal: stars(normal), special: stars(special), density };
}

/** 自分の星（D-3）。新しい順に500個まで */
export async function getMyStars(db: Db, userId: string, skyId: string): Promise<MyStars | null> {
  const [sky] = await db.select({ id: channels.id }).from(channels).where(and(eq(channels.id, skyId), viewable));
  if (!sky) return null;
  const rows = await db
    .select({ id: planes.id, isSpecial: planes.isSpecial })
    .from(planes)
    .where(and(eq(planes.userId, userId), eq(planes.channelId, skyId)))
    .orderBy(desc(planes.flownOn))
    .limit(MY_STARS_LIMIT);
  return { normal: stars(rows.filter((r) => !r.isSpecial)), special: stars(rows.filter((r) => r.isSpecial)) };
}

/** 保存済みのhandleだけで探す。ページを開くだけではYouTube APIを呼ばない */
export async function findSkyByHandle(db: Db, handle: string) {
  const [sky] = await db
    .select({ id: channels.id, status: channels.status })
    .from(channels)
    .where(eq(channels.handle, handle));
  return sky ?? null;
}
