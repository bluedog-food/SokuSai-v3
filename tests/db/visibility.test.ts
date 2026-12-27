import { eq, sql } from 'drizzle-orm';
import { HttpResponse } from 'msw';
import { beforeEach, expect, test } from 'vitest';
import { channels, visibilityRequests } from '../../server/db/schema.ts';
import { registerOshi } from '../../server/services/registrations.ts';
import { createRequest, getRequest, verifyRequest } from '../../server/services/visibility.ts';
import { createUser, skyByYoutubeId, useDatabase, useFakeYoutube, youtubeId } from './helpers.ts';

const context = useDatabase();
const youtube = useFakeYoutube().state;
const ID = youtubeId(1);

beforeEach(async () => {
  youtube.override = undefined;
  youtube.channels.clear();
  youtube.descriptions.clear();
  youtube.channels.set(ID, 'oshi');
  await context.db.execute(sql`TRUNCATE channels, users, visibility_requests CASCADE`);
  await context.db.execute(sql`DELETE FROM pgboss.job`);
});

const addSky = (values: Partial<typeof channels.$inferInsert> = {}) =>
  context.db.insert(channels).values({ youtubeChannelId: ID, handle: 'oshi', ...values });
const request = (kind: 'hide' | 'reopen') => createRequest(context.db, { kind, url: '@oshi' });
const verify = (id: string) => verifyRequest(context.db, id);
/** 申請のコードを、本人の概要欄に載せる */
async function publish(id: string) {
  const code = (await getRequest(context.db, id))?.code;
  youtube.descriptions.set(ID, `はじめまして\n${code}\nよろしく`);
}
const stateOf = async () => {
  const sky = await skyByYoutubeId(context.db, ID);
  return sky && [sky.status, sky.hiddenBy];
};

test('コードを確かめて非公開にし、チャンネルIDを申請から消す', async () => {
  await addSky();
  const id = await request('hide');
  expect((await getRequest(context.db, id))?.code).toMatch(/^sokusai-[0-9a-f]{20}$/);
  await expect(verify(id)).rejects.toMatchObject({ code: 'CODE_NOT_FOUND' });
  expect(await stateOf()).toEqual(['open', null]);
  await publish(id);
  await verify(id);
  expect(await stateOf()).toEqual(['hidden', 'owner']);
  const [row] = await context.db.select().from(visibilityRequests);
  expect(row).toMatchObject({ status: 'verified', youtubeChannelId: null });
  expect(row?.channelId).toBeTruthy();
  expect((await context.db.execute(sql`SELECT 1 FROM pgboss.job WHERE name = 'cache-purge'`)).rowCount).toBe(2);
});

test('非公開用のコードでは再公開できず、使い終えたコードも使えない', async () => {
  await addSky();
  const hide = await request('hide');
  await publish(hide);
  await verify(hide);
  const reopen = await request('reopen');
  await expect(verify(reopen)).rejects.toMatchObject({ code: 'CODE_NOT_FOUND' });
  await publish(reopen);
  await verify(reopen);
  expect(await stateOf()).toEqual(['open', null]);
  // 使い終えた申請をもう一度確認しても、状態は変わらない
  await publish(hide);
  await verify(hide);
  expect(await stateOf()).toEqual(['open', null]);
});

test('夜空がなくても、先に非公開にできる。そのあとの登録は断る', async () => {
  const id = await request('hide');
  await publish(id);
  await verify(id);
  expect(await stateOf()).toEqual(['hidden', 'owner']);
  const userId = await createUser(context.db);
  await expect(registerOshi(context.db, userId, { nickname: 'x', url: '@oshi' })).rejects.toMatchObject({ code: 'SKY_UNAVAILABLE' });
});

test('同時に登録されても、必ず非公開で終わる', async () => {
  const userId = await createUser(context.db);
  for (let round = 0; round < 10; round++) {
    await context.db.execute(sql`TRUNCATE channels CASCADE`);
    const id = await request('hide');
    await publish(id);
    await Promise.all([verify(id), registerOshi(context.db, userId, { nickname: 'x', url: '@oshi' }).catch(() => {})]);
    expect(await stateOf()).toEqual(['hidden', 'owner']);
  }
});

test('運営者が止めた夜空は、本人の申請では変わらない', async () => {
  await addSky({ status: 'hidden', hiddenBy: 'operator' });
  await expect(request('reopen')).rejects.toMatchObject({ code: 'HIDDEN_BY_OPERATOR' });
  const hide = await request('hide');
  await publish(hide);
  await verify(hide);
  expect(await stateOf()).toEqual(['hidden', 'operator']);

  // 申請したあとに運営者が止めた場合も、確認の時点で断る
  await context.db.update(channels).set({ hiddenBy: 'owner' });
  const reopen = await request('reopen');
  await context.db.update(channels).set({ hiddenBy: 'operator' });
  await publish(reopen);
  await expect(verify(reopen)).rejects.toMatchObject({ code: 'HIDDEN_BY_OPERATOR' });
  expect(await stateOf()).toEqual(['hidden', 'operator']);
});

test('期限切れの申請は、掃除の前でも使えない', async () => {
  await addSky();
  const id = await request('hide');
  await publish(id);
  await context.db.update(visibilityRequests).set({ expiresAt: sql`now() - interval '1 second'` }).where(eq(visibilityRequests.id, id));
  expect((await getRequest(context.db, id))?.state).toBe('expired');
  await expect(verify(id)).rejects.toMatchObject({ code: 'REQUEST_EXPIRED' });
  expect(await stateOf()).toEqual(['open', null]);
});

test('連打しても1回だけ反映する', async () => {
  await addSky();
  const id = await request('hide');
  await publish(id);
  await Promise.all([verify(id), verify(id), verify(id)]);
  expect(await stateOf()).toEqual(['hidden', 'owner']);
  expect((await context.db.execute(sql`SELECT 1 FROM pgboss.job WHERE name = 'cache-purge'`)).rowCount).toBe(2);
});

test('申請できない理由を区別する', async () => {
  await expect(request('reopen')).rejects.toMatchObject({ code: 'SKY_NOT_HIDDEN' });
  await expect(createRequest(context.db, { kind: 'hide', url: 'https://youtu.be/x' })).rejects.toMatchObject({ code: 'INVALID_URL' });
  await expect(createRequest(context.db, { kind: 'hide', url: '@nobody' })).rejects.toMatchObject({ code: 'CHANNEL_NOT_FOUND' });
  youtube.override = () => new HttpResponse(null, { status: 503 });
  await expect(request('hide')).rejects.toMatchObject({ code: 'YOUTUBE_UNAVAILABLE' });
  expect(await context.db.$count(visibilityRequests)).toBe(0);
});
