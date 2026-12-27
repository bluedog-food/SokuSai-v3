import { sql } from 'drizzle-orm';
import { beforeEach, expect, test } from 'vitest';
import { channels, registrations } from '../../server/db/schema.ts';
import { addAnniversary, changeAnniversary, listAnniversaries, removeAnniversary } from '../../server/services/anniversaries.ts';
import { createUser, useDatabase, youtubeId } from './helpers.ts';

const context = useDatabase();
let user: string;
let oshi: string;

async function register() {
  const [sky] = await context.db.select().from(channels);
  const [row] = await context.db.insert(registrations).values({ userId: user, channelId: sky?.id ?? '', nickname: 'a' }).returning();
  oshi = row?.id ?? '';
}
const add = (month: number, day: number) => addAnniversary(context.db, user, oshi, { month, day });
const list = () => listAnniversaries(context.db, user, oshi);
const daysPass = (days: number) => context.db.execute(sql`UPDATE anniversary_changes SET changed_on = changed_on - ${days}::int`);

beforeEach(async () => {
  await context.db.execute(sql`TRUNCATE users, channels CASCADE`);
  user = await createUser(context.db);
  await context.db.insert(channels).values({ youtubeChannelId: youtubeId(1) });
  await register();
});

test('追加は自由で、並列でも3件まで。翌日から有効になる', async () => {
  const results = await Promise.allSettled([add(1, 1), add(2, 29), add(3, 3), add(4, 4), add(5, 5)]);
  expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(3);
  const { items, lockedUntil } = await list();
  expect(items).toHaveLength(3);
  expect(items.every((item) => !item.effective)).toBe(true);
  expect(lockedUntil).toBeNull();
});

test('変更と削除は、合わせて30日に1回まで', async () => {
  await add(1, 1);
  await add(2, 2);
  await changeAnniversary(context.db, user, oshi, 1, { month: 6, day: 1 });
  expect((await list()).lockedUntil).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  await expect(removeAnniversary(context.db, user, oshi, 2)).rejects.toThrow('ANNIVERSARY_LOCKED');
  await add(3, 3); // 空き枠への追加は、制限中でもできる
  await daysPass(29);
  await expect(removeAnniversary(context.db, user, oshi, 2)).rejects.toThrow('ANNIVERSARY_LOCKED');
  await daysPass(1);
  await removeAnniversary(context.db, user, oshi, 2);
  expect((await list()).items.map((i) => i.month)).toEqual([3, 6]);
});

test('同時に変更しても1回だけ通る', async () => {
  await add(1, 1);
  const results = await Promise.allSettled([2, 3, 4].map((month) => changeAnniversary(context.db, user, oshi, 1, { month, day: 1 })));
  expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
});

test('登録を解除して再登録しても、記念日と制限は元のまま', async () => {
  await add(1, 1);
  await changeAnniversary(context.db, user, oshi, 1, { month: 2, day: 2 });
  await context.db.delete(registrations);
  await register();
  expect((await list()).items).toMatchObject([{ month: 2, day: 2 }]);
  await expect(removeAnniversary(context.db, user, oshi, 1)).rejects.toThrow('ANNIVERSARY_LOCKED');
});

test('失敗した変更は、回数に数えない', async () => {
  await add(1, 1);
  await add(2, 2);
  await expect(add(1, 1)).rejects.toThrow('ANNIVERSARY_DUPLICATE');
  await expect(changeAnniversary(context.db, user, oshi, 1, { month: 2, day: 2 })).rejects.toThrow('ANNIVERSARY_DUPLICATE');
  await expect(removeAnniversary(context.db, user, oshi, 3)).rejects.toThrow('NOT_FOUND');
  expect((await list()).lockedUntil).toBeNull();
});

test('他人の登録には触れない', async () => {
  const other = await createUser(context.db);
  await expect(listAnniversaries(context.db, other, oshi)).rejects.toThrow('NOT_FOUND');
  await expect(addAnniversary(context.db, other, oshi, { month: 1, day: 1 })).rejects.toThrow('NOT_FOUND');
});
