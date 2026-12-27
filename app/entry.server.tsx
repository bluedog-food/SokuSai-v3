import { randomUUID } from 'node:crypto';
import { Writable } from 'node:stream';
import { renderToPipeableStream } from 'react-dom/server';
import { type EntryContext, isRouteErrorResponse, ServerRouter } from 'react-router';
import { describeError, logger } from '../server/log.ts';
import { contentSecurityPolicy, withoutMark } from './csp.server.ts';

const RENDER_TIMEOUT_MS = 5_000;

function renderToHtml(url: string, context: EntryContext, nonce: string) {
  return new Promise<{ html: string; failed: boolean }>((resolve, reject) => {
    const chunks: Buffer[] = [];
    let failed = false;
    const sink = new Writable({
      write(chunk, _encoding, done) {
        chunks.push(Buffer.from(chunk));
        done();
      },
      final(done) {
        clearTimeout(timer);
        resolve({ html: Buffer.concat(chunks).toString('utf8'), failed });
        done();
      },
    });
    const { pipe, abort } = renderToPipeableStream(<ServerRouter context={context} nonce={nonce} url={url} />, {
      nonce,
      onAllReady: () => pipe(sink),
      onShellError: (error) => {
        clearTimeout(timer);
        reject(error);
      },
      onError: (error) => {
        failed = true;
        logger.error(describeError(error), '画面を生成できませんでした');
      },
    });
    const timer = setTimeout(abort, RENDER_TIMEOUT_MS);
  });
}

/** 明示的に許可した応答だけをキャッシュさせる */
function keepPrivate(headers: Headers) {
  if (!headers.has('Cache-Control')) headers.set('Cache-Control', 'private, no-store');
}

export function handleDataRequest(response: Response) {
  if (response.status >= 400) response.headers.set('Cache-Control', 'no-store');
  keepPrivate(response.headers);
  return response;
}

/** 既定ではURLごと記録されるため、handleが残らない形で記録する */
export function handleError(error: unknown, { request }: { request: Request }) {
  if (request.signal.aborted || (isRouteErrorResponse(error) && error.status < 500)) return;
  logger.error(describeError(error), 'リクエストを処理できませんでした');
}

/** CSP のハッシュを計算するため、ストリーミングせずに HTML を作り終えてから返す。 */
export default async function handleRequest(
  request: Request,
  status: number,
  headers: Headers,
  context: EntryContext,
) {
  const mark = randomUUID();
  const { html: marked, failed } = await renderToHtml(request.url, context, mark);
  const html = withoutMark(marked, mark);
  const finalStatus = failed && status < 400 ? 500 : status;
  headers.set('Content-Type', 'text/html; charset=utf-8');
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  // 開発時は Vite がスクリプトとスタイルを差し込むため、本番ビルドでだけ付ける
  if (import.meta.env.PROD) headers.set('Content-Security-Policy', contentSecurityPolicy(marked, mark));
  if (finalStatus >= 300) headers.set('Cache-Control', 'no-store');
  keepPrivate(headers);
  return new Response(`<!DOCTYPE html>${html.replace(/^<!DOCTYPE html>/i, '')}`, {
    status: finalStatus,
    headers,
  });
}
