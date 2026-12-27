import { and, eq, sql } from 'drizzle-orm';
import { ANNIVERSARY_LIMIT, CHANGE_INTERVAL_DAYS, type MonthDay } from '../../domain/anniversary.ts';
import type { Db, Tx } from '../db/client.ts';
import { anniversaries, anniversaryChanges, registrations, users } from '../db/schema.ts';
import { AppError } from '../errors.ts';

type Target = { userId: string; channelId: string };

const mine = (table: typeof anniversaries | typeof anniversaryChanges, { userId, channelId }: Target) =>
  and(eq(table.userId, userId), eq(table.channelId, channelId));

async function findTarget(db: Db | Tx, userId: string, registrationId: string): Promise<Target> {
  const [row] = await db
    .select({ channelId: registrations.channelId })
    .from(registrations)
    .where(and(eq(registrations.id, registrationId), eq(registrations.userId, userId)));
  if (!row) throw new AppError('NOT_FOUND');
  return { userId, channelId: row.channelId };
}

/** 次に変更・削除できる日。いま変更できるなら null。登録を解除しても履歴は残る */
async function lockedUntil(db: Db | Tx, target: Target): Promise<string | null> {
  const next = sql`max(${anniversaryChanges.changedOn}) + ${CHANGE_INTERVAL_DAYS}::int`;
  const [row] = await db
    .select({ until: sql<string | null>`CASE WHEN ${next} > sokusai_date(now()) THEN (${next})::text END` })
    .from(anniversaryChanges)
    .where(mine(anniversaryChanges, target));
  return row?.until ?? null;
}

export async function listAnniversaries(db: Db, userId: string, registrationId: string) {
  const target = await findTarget(db, userId, registrationId);
  const items = await db
    .select({
      slot: anniversaries.slot,
      month: anniversaries.month,
      day: anniversaries.day,
      effective: sql<boolean>`${anniversaries.effectiveFrom} <= sokusai_date(now())`,
    })
    .from(anniversaries)
    .where(mine(anniversaries, target))
    .orderBy(anniversaries.month, anniversaries.day);
  return { items, lockedUntil: await lockedUntil(db, target) };
}

/** 同じ利用者の操作を1件ずつ行う */
function change(db: Db, userId: string, registrationId: string, run: (tx: Tx, target: Target) => Promise<void>) {
  return db.transaction(async (tx) => {
    await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for('no key update');
    await run(tx, await findTarget(tx, userId, registrationId));
  });
}

const tomorrow = sql`sokusai_date(now()) + 1`;

async function rejectDuplicate(tx: Tx, target: Target, date: MonthDay) {
  const same = and(mine(anniversaries, target), eq(anniversaries.month, date.month), eq(anniversaries.day, date.day));
  if ((await tx.$count(anniversaries, same)) > 0) throw new AppError('ANNIVERSARY_DUPLICATE');
}

/** 変更と削除は、合わせて30日に1回まで（Q3） */
async function recordChange(tx: Tx, target: Target) {
  if (await lockedUntil(tx, target)) throw new AppError('ANNIVERSARY_LOCKED');
  await tx.insert(anniversaryChanges).values({ ...target, changedOn: sql`sokusai_date(now())` });
}

/** 空き枠への追加は自由。翌日から有効 */
export const addAnniversary = (db: Db, userId: string, registrationId: string, date: MonthDay) =>
  change(db, userId, registrationId, async (tx, target) => {
    const used = await tx.select({ slot: anniversaries.slot }).from(anniversaries).where(mine(anniversaries, target));
    const slot = Array.from({ length: ANNIVERSARY_LIMIT }, (_, i) => i + 1).find((n) => !used.some((u) => u.slot === n));
    if (!slot) throw new AppError('ANNIVERSARY_LIMIT');
    await rejectDuplicate(tx, target, date);
    await tx.insert(anniversaries).values({ ...target, slot, ...date, effectiveFrom: tomorrow });
  });

export const changeAnniversary = (db: Db, userId: string, registrationId: string, slot: number, date: MonthDay) =>
  change(db, userId, registrationId, async (tx, target) => {
    await rejectDuplicate(tx, target, date);
    await recordChange(tx, target);
    const { rowCount } = await tx
      .update(anniversaries)
      .set({ ...date, effectiveFrom: tomorrow })
      .where(and(mine(anniversaries, target), eq(anniversaries.slot, slot)));
    if (rowCount !== 1) throw new AppError('NOT_FOUND');
  });

export const removeAnniversary = (db: Db, userId: string, registrationId: string, slot: number) =>
  change(db, userId, registrationId, async (tx, target) => {
    await recordChange(tx, target);
    const { rowCount } = await tx
      .delete(anniversaries)
      .where(and(mine(anniversaries, target), eq(anniversaries.slot, slot)));
    if (rowCount !== 1) throw new AppError('NOT_FOUND');
  });
