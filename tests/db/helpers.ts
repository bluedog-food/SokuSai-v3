import { randomBytes, randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { HttpResponse, http } from 'msw';
import { setupServer } from 'msw/node';
import pg from 'pg';
import { afterAll, beforeAll, inject } from 'vitest';
import { type Db, db, pool } from '../../server/db/client.ts';
import { stopSender } from '../../server/jobs/queue.ts';
import { channels, users } from '../../server/db/schema.ts';

export const APP_URL = 'http://sokusai.test';

/** テストファイルごとに、マイグレーション済みの独立したDBを用意する */
export function useDatabase(): { db: Db } {
  const name = `sokusai_test_${randomBytes(6).toString('hex')}`;
  const admin = async (query: string) => {
    const client = new pg.Client({ connectionString: inject('pgUrl') });
    await client.connect();
    await client.query(query).finally(() => client.end());
  };
  const context = {} as { db: Db };
  beforeAll(async () => {
    // テンプレートの複製は同時に実行できないため、順番に行う
    const client = new pg.Client({ connectionString: inject('pgUrl') });
    await client.connect();
    await client.query('SELECT pg_advisory_lock(1)');
    await client.query(`CREATE DATABASE ${name} TEMPLATE ${inject('template')}`).finally(() => client.end());
    const url = new URL(inject('pgUrl'));
    url.pathname = name;
    Object.assign(process.env, {
      DATABASE_URL: url.href,
      APP_URL,
      BETTER_AUTH_SECRET: 'test-secret-test-secret-test-secret',
      GOOGLE_CLIENT_ID: 'client-id',
      GOOGLE_CLIENT_SECRET: 'client-secret',
      YOUTUBE_API_KEY: 'key',
    });
    context.db = db();
  });
  afterAll(async () => {
    await stopSender();
    await pool().end();
    await admin(`DROP DATABASE ${name} WITH (FORCE)`);
  });
  return context;
}

export async function createUser(database: Db): Promise<string> {
  const [user] = await database
    .insert(users)
    .values({ name: '', email: `${randomUUID()}@example.com` })
    .returning({ id: users.id });
  if (!user) throw new Error('unreachable');
  return user.id;
}

export async function skyByYoutubeId(database: Db, youtubeId: string) {
  const [sky] = await database.select().from(channels).where(eq(channels.youtubeChannelId, youtubeId));
  return sky;
}

export const youtubeId = (n: number) => `UC${String(n).padStart(22, '0')}`;

export const channelList = (items: { id: string; customUrl?: string; description?: string }[]) => ({
  kind: 'youtube#channelListResponse',
  pageInfo: { totalResults: items.length, resultsPerPage: 5 },
  ...(items.length > 0 && { items: items.map(({ id, ...snippet }) => ({ id, snippet: { title: 'x', ...snippet } })) }),
});

/** チャンネルID → handle の対応を持つ、偽のYouTube Data API */
export function useFakeYoutube() {
  const state = { channels: new Map<string, string>(), descriptions: new Map<string, string>(), override: undefined as (() => Response | Promise<Response>) | undefined, calls: 0 };
  const server = setupServer(
    http.get('https://youtube.googleapis.com/youtube/v3/channels', ({ request }) => {
      state.calls++;
      if (state.override) return state.override();
      const query = new URL(request.url).searchParams;
      const handle = query.get('forHandle');
      const found = [...state.channels].filter(([id, own]) => query.getAll('id').includes(id) || own.toLowerCase() === handle);
      return HttpResponse.json(channelList(found.map(([id, own]) => ({ id, customUrl: `@${own}`, description: state.descriptions.get(id) }))));
    }),
  );
  beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
  afterAll(() => server.close());
  return { state, server };
}
