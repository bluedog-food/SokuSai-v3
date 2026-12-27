import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startPostgres } from '../../scripts/postgres.ts';
import { migrateDatabase } from '../../server/db/migrate.ts';
import { E2E } from './config.ts';

/** E2E用に、使い捨てのDB、偽のYouTube Data API、本番ビルドのサーバーをまとめて起動する */
const dir = await mkdtemp(join(tmpdir(), 'sokusai-e2e-'));
const database = await startPostgres({ databaseDir: join(dir, 'data'), port: E2E.databasePort, create: true });
await migrateDatabase(E2E.databaseUrl);

const descriptions = new Map<string, string>();
const youtube = createServer((request, response) => {
  const query = new URL(request.url ?? '/', 'http://x').searchParams;
  const handle = query.get('forHandle') ?? '';
  if (handle === 'outage') return void response.writeHead(503).end();
  // 末尾の数字をそのままIDにする。例: @oshi12 → UC…12
  const digits = /^oshi(\d+)$/.exec(handle)?.[1];
  // IDで照会されたら、テストが /description で登録した概要欄も返す
  const id = query.get('id') ?? (digits && `UC${digits.padStart(22, '0')}`);
  if (request.url?.startsWith('/description')) {
    descriptions.set(id ?? '', query.get('text') ?? '');
    return void response.end();
  }
  const items = id
    ? [{ id, snippet: { customUrl: `@oshi${Number(id.slice(2))}`, description: descriptions.get(id) } }]
    : undefined;
  response.setHeader('Content-Type', 'application/json');
  response.end(
    JSON.stringify({ kind: 'youtube#channelListResponse', pageInfo: { totalResults: items?.length ?? 0 }, items }),
  );
}).listen(E2E.youtubePort, '127.0.0.1');

const app = spawn(process.execPath, ['server/index.ts'], { stdio: 'inherit', env: { ...process.env, ...E2E.env } });

let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  app.kill();
  youtube.close();
  await database.stop();
  await rm(dir, { recursive: true, force: true });
  process.exit(0);
}
app.once('exit', stop);
process.once('SIGTERM', stop);
process.once('SIGINT', stop);
