import { createHmac, randomBytes, randomUUID } from 'node:crypto';
import type { BrowserContext } from '@playwright/test';
import pg from 'pg';
import { E2E } from './config.ts';

export async function query(text: string, values: unknown[]) {
  const client = new pg.Client({ connectionString: E2E.databaseUrl });
  await client.connect();
  return client.query(text, values).finally(() => client.end());
}

/** Googleの画面は通れないため、ログイン済みのセッションをDBに直接作る */
export async function login(context: BrowserContext, loggedInAt = new Date()) {
  const token = randomBytes(24).toString('base64url');
  const { rows } = await query("INSERT INTO users (name, email) VALUES ('', $1) RETURNING id", [`${randomUUID()}@example.com`]);
  await query("INSERT INTO sessions (user_id, token, expires_at, created_at) VALUES ($1, $2, now() + interval '1 day', $3)", [rows[0].id, token, loggedInAt]);
  const signature = createHmac('sha256', E2E.env.BETTER_AUTH_SECRET).update(token).digest('base64');
  await context.addCookies([
    { name: 'better-auth.session_token', value: encodeURIComponent(`${token}.${signature}`), url: E2E.origin, httpOnly: true, sameSite: 'Lax' },
  ]);
  return rows[0].id as string;
}

/** 推しを1人登録した状態を作り、登録IDを返す */
export async function addOshi(userId: string, nickname = '推し') {
  const sky = await query('INSERT INTO channels (youtube_channel_id) VALUES ($1) RETURNING id', [`UC${randomUUID()}`]);
  const { rows } = await query(
    'INSERT INTO registrations (user_id, channel_id, nickname) VALUES ($1, $2, $3) RETURNING id',
    [userId, sky.rows[0].id, nickname],
  );
  return { id: rows[0].id as string, channelId: sky.rows[0].id as string };
}
