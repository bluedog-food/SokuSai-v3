import { sql } from 'drizzle-orm';
import { HttpResponse, http } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { auth, deleteAccount } from '../../server/auth.ts';
import { accounts, channels, planes, rateLimits, registrations, sessions, users } from '../../server/db/schema.ts';
import { consume } from '../../server/rate-limit.ts';
import { APP_URL, createUser, useDatabase, youtubeId } from './helpers.ts';

const context = useDatabase();
const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
const now = Math.floor(Date.now() / 1000);
const idToken = [
  part({ alg: 'none' }),
  part({
    iss: 'https://accounts.google.com', aud: 'client-id', sub: 'google-1', iat: now, exp: now + 3600,
    email: 'fan@example.com', email_verified: true, name: '本名', picture: 'https://example.com/me.png',
  }),
  'x',
].join('.');
const google = setupServer(
  http.post('https://oauth2.googleapis.com/token', () =>
    HttpResponse.json({ access_token: 'secret-access', refresh_token: 'secret-refresh', id_token: idToken, expires_in: 3600, token_type: 'Bearer' }),
  ),
);
beforeAll(() => google.listen({ onUnhandledFrame: 'error' }));
afterAll(() => google.close());
beforeEach(() => context.db.execute(sql`TRUNCATE users, channels CASCADE`));

const cookies = (headers: Headers) =>
  headers.getSetCookie().map((cookie) => cookie.split(';')[0]).join('; ');

async function loginWithGoogle() {
  const start = await auth().api.signInSocial({
    body: { provider: 'google', callbackURL: '/home', disableRedirect: true },
    returnHeaders: true,
  });
  const state = new URL(start.response.url ?? '').searchParams.get('state');
  return auth().handler(
    new Request(`${APP_URL}/api/auth/callback/google?code=c&state=${state}`, {
      headers: { cookie: cookies(start.headers) },
    }),
  );
}

test('Googleでログインでき、不要な個人情報とトークンを保存しない', async () => {
  for (let i = 0; i < 2; i++) {
    const response = await loginWithGoogle();
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toMatch(/\/home$/);
    const cookie = response.headers.getSetCookie().find((c) => c.includes('session_token')) ?? '';
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
    const session = await auth().api.getSession({ headers: new Headers({ cookie: cookies(response.headers) }) });
    expect(session?.user.id).toMatch(/^[0-9a-f-]{36}$/);
  }
  const stored = {
    users: await context.db.select().from(users),
    accounts: await context.db.select().from(accounts),
    sessions: await context.db.select().from(sessions),
  };
  expect(stored.users).toMatchObject([{ email: 'fan@example.com', name: '', image: null }]);
  expect(stored.accounts).toMatchObject([{ accountId: 'google-1', accessToken: null, refreshToken: null, idToken: null }]);
  expect(stored.sessions).toHaveLength(2);
  expect(JSON.stringify(stored)).not.toMatch(/secret-|本名|me\.png/);
});

test('メールアドレスが同じでも、別のGoogleアカウントではログインできない', async () => {
  await loginWithGoogle();
  await context.db.update(accounts).set({ accountId: 'google-2' });
  const response = await loginWithGoogle();
  expect(response.headers.get('location')).toMatch(/\/login\?error=/);
  expect(response.headers.getSetCookie().join()).not.toContain('session_token=');
  expect(await context.db.$count(accounts)).toBe(1);
});

test('退会すると個人情報が消え、星は匿名で残る', async () => {
  const userId = await createUser(context.db);
  const [sky] = await context.db.insert(channels).values({ youtubeChannelId: youtubeId(1) }).returning();
  const channelId = sky?.id ?? '';
  await context.db.insert(registrations).values({ userId, channelId, nickname: '推し' });
  await context.db.insert(planes).values({ userId, channelId, requestId: crypto.randomUUID(), flownOn: '2026-12-26', isSpecial: false });
  await consume('register', userId);
  await deleteAccount(context.db, userId);
  expect(await context.db.$count(users)).toBe(0);
  expect(await context.db.$count(registrations)).toBe(0);
  expect(await context.db.$count(rateLimits)).toBe(0);
  expect(await context.db.select().from(planes)).toMatchObject([{ userId: null, channelId }]);
});

test('登録は1時間に20回まで', async () => {
  const userId = await createUser(context.db);
  for (let i = 0; i < 20; i++) await consume('register', userId);
  await expect(consume('register', userId)).rejects.toMatchObject({ code: 'RATE_LIMITED', retryAfterSeconds: expect.any(Number) });
  await consume('register', await createUser(context.db));
});
