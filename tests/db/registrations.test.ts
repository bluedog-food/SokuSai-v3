import { sql } from 'drizzle-orm';
import { HttpResponse } from 'msw';
import { beforeEach, expect, test } from 'vitest';
import { channels, registrations } from '../../server/db/schema.ts';
import {
  getOshi, listOshi, REGISTRATION_LIMIT, registerOshi, renameOshi, unregisterOshi,
} from '../../server/services/registrations.ts';
import { createUser, skyByYoutubeId, useDatabase, useFakeYoutube, youtubeId } from './helpers.ts';

const context = useDatabase();
const youtube = useFakeYoutube().state;
const url = (n: number) => `https://www.youtube.com/channel/${youtubeId(n)}`;
const register = (userId: string, n: number, nickname = '推し') =>
  registerOshi(context.db, userId, { nickname, url: url(n) });
const codes = (results: PromiseSettledResult<string>[]) =>
  results.map((r) => (r.status === 'fulfilled' ? 'ok' : r.reason.code)).sort();

beforeEach(async () => {
  await context.db.execute(sql`TRUNCATE users, channels CASCADE`);
  youtube.channels = new Map(Array.from({ length: 20 }, (_, n) => [youtubeId(n), `h${n}`]));
  youtube.override = undefined;
});

test('夜空を作って登録し、2人目は同じ夜空に紐づく', async () => {
  const [a, b] = [await createUser(context.db), await createUser(context.db)];
  await registerOshi(context.db, a, { nickname: ' 推し ', url: 'youtube.com/@H1/videos?si=x' });
  await register(b, 1);
  const [first] = await listOshi(context.db, a);
  expect(first).toMatchObject({ nickname: '推し', status: 'open' });
  expect((await listOshi(context.db, b))[0]?.skyId).toBe(first?.skyId);
});

test('同じ新しいチャンネルへ同時に登録しても、夜空は1つだけできる', async () => {
  const ids = await Promise.all(Array.from({ length: 8 }, () => createUser(context.db)));
  expect(codes(await Promise.allSettled(ids.map((id) => register(id, 1))))).toEqual(Array(8).fill('ok'));
  expect(await context.db.$count(channels)).toBe(1);
});

test('同時に登録しても10件を超えず、断られた分の夜空は残らない', async () => {
  const user = await createUser(context.db);
  const results = await Promise.allSettled(Array.from({ length: 14 }, (_, n) => register(user, n)));
  expect(codes(results)).toEqual([...Array(4).fill('REGISTRATION_LIMIT'), ...Array(10).fill('ok')]);
  expect(await context.db.$count(registrations)).toBe(REGISTRATION_LIMIT);
  expect(await context.db.$count(channels)).toBe(REGISTRATION_LIMIT);
  // 1件解除すれば、別の推しを登録できる
  const [oshi] = await listOshi(context.db, user);
  await unregisterOshi(context.db, user, oshi?.id ?? '');
  await register(user, 19);
});

test('同じ推しの連打は1件だけ登録する', async () => {
  const user = await createUser(context.db);
  const results = await Promise.allSettled([register(user, 1), register(user, 1), register(user, 1)]);
  expect(codes(results)).toEqual(['ALREADY_REGISTERED', 'ALREADY_REGISTERED', 'ok']);
});

test('非公開の夜空には登録できない', async () => {
  await context.db.insert(channels).values({ youtubeChannelId: youtubeId(1), status: 'hidden', hiddenBy: 'owner' });
  await expect(register(await createUser(context.db), 1)).rejects.toMatchObject({ code: 'SKY_UNAVAILABLE' });
});

test('別人に移ったhandleで登録すると、元の夜空のhandleを直してから登録する', async () => {
  const user = await createUser(context.db);
  await register(user, 1);
  youtube.channels.set(youtubeId(1), 'renamed').set(youtubeId(2), 'h1');
  await registerOshi(context.db, user, { nickname: '別の推し', url: '@h1' });
  expect((await skyByYoutubeId(context.db, youtubeId(1)))?.handle).toBe('renamed');
  expect((await skyByYoutubeId(context.db, youtubeId(2)))?.handle).toBe('h1');
});

test('見つからない、障害、不正な入力では何も作らない', async () => {
  const user = await createUser(context.db);
  await expect(register(user, 99)).rejects.toMatchObject({ code: 'CHANNEL_NOT_FOUND' });
  await expect(registerOshi(context.db, user, { nickname: 'a', url: 'https://example.com/@a' })).rejects.toMatchObject({ code: 'INVALID_URL' });
  await expect(register(user, 1, ' ')).rejects.toMatchObject({ code: 'INVALID_NICKNAME' });
  youtube.override = () => new HttpResponse(null, { status: 503 });
  await expect(register(user, 1)).rejects.toMatchObject({ code: 'YOUTUBE_UNAVAILABLE' });
  expect(await context.db.$count(channels)).toBe(0);
});

test('IDで見つからなければ夜空に数え、handleで見つからないときは数えない', async () => {
  const user = await createUser(context.db);
  await register(user, 1);
  youtube.channels.clear();
  await expect(registerOshi(context.db, user, { nickname: 'a', url: '@h1' })).rejects.toThrow('CHANNEL_NOT_FOUND');
  expect((await skyByYoutubeId(context.db, youtubeId(1)))?.missingCount).toBe(0);
  await expect(register(user, 1)).rejects.toThrow('CHANNEL_NOT_FOUND');
  expect((await skyByYoutubeId(context.db, youtubeId(1)))?.missingCount).toBe(1);
});

test('他人の登録は、見ることも変えることもできない', async () => {
  const [owner, other] = [await createUser(context.db), await createUser(context.db)];
  const id = await register(owner, 1);
  await expect(getOshi(context.db, other, id)).rejects.toMatchObject({ code: 'NOT_FOUND' });
  await expect(renameOshi(context.db, other, id, 'x')).rejects.toMatchObject({ code: 'NOT_FOUND' });
  await expect(unregisterOshi(context.db, other, id)).rejects.toMatchObject({ code: 'NOT_FOUND' });
  await renameOshi(context.db, owner, id, '👩‍🚀'.repeat(10));
  expect((await getOshi(context.db, owner, id)).nickname).toBe('👩‍🚀'.repeat(10));
});
