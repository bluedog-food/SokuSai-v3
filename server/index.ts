import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequestHandler } from '@react-router/express';
import express from 'express';
import { CLIENT_IP_HEADER } from './client-ip.ts';
import { db } from './db/client.ts';
import { env, trustedProxies } from './env.ts';
import { isWorkerHealthy } from './jobs/heartbeat.ts';
import { describeError, logger, redactPath } from './log.ts';

// 試作の確認だけなら、DBやAPIキーがなくても起動できる
if (process.env.SOKUSAI_LAB !== '1') env();

/** 受け取るのは短いフォームとJSONだけ。Caddyfile の max_size と揃える */
const MAX_BODY_BYTES = 64 * 1024;

const root = resolve(import.meta.dirname, '..');
const app = express();
app.disable('x-powered-by');
// 指定した範囲からの X-Forwarded-For だけを信じる。未設定なら信じない
app.set('trust proxy', trustedProxies(process.env.TRUSTED_PROXIES));

app.get('/healthz', (_request, response) => {
  response.set('Cache-Control', 'no-store').send('ok');
});
// workerが止まると保存期限を守れないため、外部の監視から確認する（仕様書 7）
app.get('/healthz/worker', async (_request, response) => {
  response.set('Cache-Control', 'no-store');
  try {
    const healthy = await isWorkerHealthy(db());
    response.status(healthy ? 200 : 503).send(healthy ? 'ok' : 'stale');
  } catch (error) {
    logger.error(describeError(error), 'workerの状態を確認できませんでした');
    response.status(503).send('unknown');
  }
});
app.use('/assets', express.static(resolve(root, 'build/client/assets'), { immutable: true, maxAge: '1y' }));
app.use(express.static(resolve(root, 'build/client'), { index: false, maxAge: '1h' }));

app.use((request, response, next) => {
  // 明示しなかった応答は、エラーも含めてキャッシュさせない（仕様書 4）。
  // 画面を持たないルートの例外は entry.server.tsx を通らないため、送る直前に補う
  const writeHead = response.writeHead;
  response.writeHead = function (this: typeof response, ...args: unknown[]) {
    if (!response.hasHeader('Cache-Control')) response.setHeader('Cache-Control', 'no-store');
    return Reflect.apply(writeHead, this, args);
  } as typeof writeHead;
  request.headers[CLIENT_IP_HEADER] = request.ip ?? 'unknown';
  const startedAt = performance.now();
  const path = redactPath(request.originalUrl);
  response.on('finish', () => {
    const ms = Math.round(performance.now() - startedAt);
    logger.info({ method: request.method, path, status: response.statusCode, ms }, 'request');
  });
  next();
});
app.use((request, response, next) => {
  // new URL() は /%2e/sky/… を /sky/… に直すため、直る前のパスで断る。通すと、CDNのキャッシュを消し漏れる
  const [path = ''] = request.originalUrl.split('?');
  const url = `http://x${request.originalUrl}`;
  if (!URL.canParse(url) || new URL(url).pathname !== path) return void response.status(404).end();
  // 長さを示さない本文も断る。示された長さを超える分は、Node.js が読まない
  const tooLarge = Number(request.headers['content-length'] ?? 0) > MAX_BODY_BYTES;
  if (tooLarge || request.headers['transfer-encoding']) {
    return void response.status(tooLarge ? 413 : 411).set('Connection', 'close').end();
  }
  next();
});
app.use(
  createRequestHandler({
    build: () => import(pathToFileURL(resolve(root, 'build/server/index.js')).href),
    mode: 'production',
  }),
);

const port = Number(process.env.PORT ?? 3000);
const server = app.listen(port, process.env.HOST ?? '0.0.0.0', (error) => {
  if (error) throw error;
  logger.info({ port }, '起動しました');
});
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, () => {
    server.close(() => process.exit(0));
    server.closeIdleConnections();
  });
}
