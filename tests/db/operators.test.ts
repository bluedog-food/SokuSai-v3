import { eq, sql } from 'drizzle-orm';
import { HttpResponse } from 'msw';
import { beforeEach, expect, test } from 'vitest';
import { channels, closurePauses, operatorActions } from '../../server/db/schema.ts';
import { findSkyId, getClosurePause, getSkyForOperator, operate, resumeClosures } from '../../server/services/operators.ts';
import { createUser, useDatabase, useFakeYoutube, youtubeId } from './helpers.ts';

const context = useDatabase();
const youtube = useFakeYoutube().state;
let operatorId: string;

beforeEach(async () => {
  youtube.override = undefined;
  youtube.channels.clear();
  await context.db.execute(sql`TRUNCATE channels, users, closure_pauses CASCADE`);
  operatorId = await createUser(context.db);
});

async function add(n: number, values: Partial<typeof channels.$inferInsert> = {}) {
  const [sky] = await context.db.insert(channels).values({ youtubeChannelId: youtubeId(n), handle: `h${n}`, ...values }).returning();
  if (!sky) throw new Error('unreachable');
  return sky;
}
const act = (skyId: string, action: 'hide' | 'reopen' | 'close', reason = '依頼') =>
  operate(context.db, operatorId, { skyId, action, reason });
const stateOf = async (id: string) => {
  const [sky] = await context.db.select().from(channels).where(eq(channels.id, id));
  return [sky?.status, sky?.hiddenBy, sky?.closeReason];
};

test('非公開と再公開を切り替え、理由と一緒に記録する', async () => {
  const { id } = await add(1);
  await act(id, 'hide');
  expect(await stateOf(id)).toEqual(['hidden', 'operator', null]);
  await act(id, 'reopen', ' 解決した ');
  expect(await stateOf(id)).toEqual(['open', null, null]);
  const sky = await getSkyForOperator(context.db, id);
  expect(sky?.history.map((item) => [item.action, item.reason])).toEqual([['reopen', '解決した'], ['hide', '依頼']]);
  expect(sky).not.toHaveProperty('planeCount');
});

test('本人が止めた夜空を、運営者の非公開に切り替える', async () => {
  const { id } = await add(1, { status: 'hidden', hiddenBy: 'owner' });
  await act(id, 'hide');
  expect(await stateOf(id)).toEqual(['hidden', 'operator', null]);
});

test('切り離した夜空は、閉じることだけができる', async () => {
  const { id } = await add(1, { status: 'detached', youtubeChannelId: null, handle: null, detachedAt: new Date() });
  await expect(act(id, 'hide')).rejects.toMatchObject({ code: 'SKY_STATE_CONFLICT' });
  await act(id, 'close');
  expect(await stateOf(id)).toEqual(['closed', null, 'operator']);
  await expect(act(id, 'close')).rejects.toMatchObject({ code: 'SKY_STATE_CONFLICT' });
});

test('理由がないか、状態に合わない操作では、何も変えず記録もしない', async () => {
  const { id } = await add(1);
  await expect(act(id, 'hide', '　')).rejects.toMatchObject({ code: 'INVALID_REASON' });
  await expect(act(id, 'reopen')).rejects.toMatchObject({ code: 'SKY_STATE_CONFLICT' });
  await expect(act(id, 'close')).rejects.toMatchObject({ code: 'SKY_STATE_CONFLICT' });
  expect(await stateOf(id)).toEqual(['open', null, null]);
  expect(await context.db.$count(operatorActions)).toBe(0);
});

test('URLはAPIで照合し、別人に移ったhandleで違う夜空を選ばない', async () => {
  await add(1, { handle: 'moved' });
  const owner = await add(2, { handle: null });
  youtube.channels.set(youtubeId(2), 'moved');
  expect(await findSkyId(context.db, 'https://www.youtube.com/@moved')).toBe(owner.id);
  youtube.override = () => new HttpResponse(null, { status: 500 });
  await expect(findSkyId(context.db, '@moved')).rejects.toMatchObject({ code: 'YOUTUBE_UNAVAILABLE' });
  // 障害のときも、固定URLかUUIDなら探せる
  expect(await findSkyId(context.db, `https://sokusai.test/sky/${owner.id}?x=1`)).toBe(owner.id);
  expect(await findSkyId(context.db, owner.id)).toBe(owner.id);
});

test('閉鎖の再開は1回だけ通り、候補をすぐに確認し直す', async () => {
  const { id } = await add(1, { missingCount: 3 });
  const other = await add(2, { missingCount: 2 });
  expect(await getClosurePause(context.db)).toBeNull();
  await context.db.insert(closurePauses).values({});
  expect(await getClosurePause(context.db)).toMatchObject({ total: 1, candidates: [{ id }] });
  const results = await Promise.allSettled([1, 2].map(() => resumeClosures(context.db, operatorId, '確認済み')));
  expect(results.map((result) => result.status).sort()).toEqual(['fulfilled', 'rejected']);
  expect((await context.db.select().from(closurePauses))[0]).toMatchObject({ resumedBy: operatorId, reason: '確認済み' });
  const due = await context.db.select({ id: channels.id }).from(channels).where(sql`next_check_at <= now()`);
  expect(due).toEqual([{ id }]);
  expect(other.missingCount).toBe(2);
});
