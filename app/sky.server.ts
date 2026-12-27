import { data, redirect } from 'react-router';
import { db } from '../server/db/client.ts';
import { env } from '../server/env.ts';
import { getSky } from '../server/services/skies.ts';

/** 共通の夜空のキャッシュ（仕様書 4）。stale-* は、非公開後に古い夜空が出るため付けない */
const SHARED = 'public, max-age=0, s-maxage=600';

/** クエリ（内部用の _routes も含む）が付いたURLは消去の対象にできないため、キャッシュさせない */
export const sharedCache = (request: Request) => ({
  'Cache-Control': new URL(request.url).search ? 'no-store' : SHARED,
});

export type SkyMissing = { reason: 'unavailable' | 'unknown' };
export const skyMissing = (reason: SkyMissing['reason']) => data<SkyMissing>({ reason }, { status: 404 });

/**
 * URLの表記を1つに揃える。/@Foo や /%40foo のような別表記をキャッシュすると、
 * 非公開にしたときに消し漏れるため、正しいURLへ転送する。
 */
export function requireCanonical(url: URL, path: string) {
  if (url.pathname !== path) throw redirect(path, { headers: { 'Cache-Control': 'no-store' } });
}

export async function loadSky(request: Request, skyId: string) {
  const sky = await getSky(db(), skyId);
  if (!sky) throw skyMissing('unavailable');
  return data({ skyId, sky, origin: env().APP_URL }, { headers: sharedCache(request) });
}
