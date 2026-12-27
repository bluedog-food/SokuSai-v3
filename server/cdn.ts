import { env } from './env.ts';

const TIMEOUT_MS = 10_000;

/**
 * CDNのキャッシュを消す。CDNを替えるときは、この関数だけを直す（技術スタック 5）。
 * 既定の実装は、URLの一覧を { files: [...] } で受け取る形式（Cloudflareの purge_cache など）。
 * 失敗したら例外を投げ、ジョブの再試行に任せる。
 */
export async function purge(paths: string[]): Promise<void> {
  const { APP_URL, CDN_PURGE_ENDPOINT, CDN_PURGE_TOKEN } = env();
  if (!CDN_PURGE_ENDPOINT) return; // CDNを置いていない環境
  const response = await fetch(CDN_PURGE_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${CDN_PURGE_TOKEN}` },
    body: JSON.stringify({ files: paths.map((path) => APP_URL + path) }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  // 応答の本文にはURL（handle）が含まれうるため、例外に入れない
  if (!response.ok) throw new Error(`キャッシュを消去できませんでした（HTTP ${response.status}）`);
}
