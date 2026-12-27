import { createHash } from 'node:crypto';

const INLINE_SCRIPT = /<script(?![^>]*\ssrc=)([^>]*)>([\s\S]*?)<\/script>/gi;

/**
 * HTML は CDN で使い回すため、nonce ではなくハッシュで許可する（仕様書 8）。
 * React Router のインラインスクリプトはページのデータを含むので、応答ごとに計算する。
 * 許可するのは、描画のたびに変わる目印（nonce）が付いたスクリプトだけ。目印は応答の前に withoutMark で取り除く。
 */
export function contentSecurityPolicy(html: string, mark: string): string {
  const hashes = new Set<string>();
  for (const [, attributes = '', body = ''] of html.matchAll(INLINE_SCRIPT)) {
    if (!attributes.includes(` nonce="${mark}"`)) continue;
    hashes.add(`'sha256-${createHash('sha256').update(body, 'utf8').digest('base64')}'`);
  }
  return [
    "default-src 'none'",
    ["script-src 'self'", ...hashes].join(' '),
    "style-src 'self'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "connect-src 'self'",
    "base-uri 'none'",
    // ログインのフォームは、Googleへの転送で終わる
    "form-action 'self' https://accounts.google.com",
    "frame-ancestors 'none'",
  ].join('; ');
}

export const withoutMark = (html: string, mark: string) => html.replaceAll(` nonce="${mark}"`, '');
