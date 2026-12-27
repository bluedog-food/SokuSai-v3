import { db } from '../../server/db/client.ts';
import { getSky } from '../../server/services/skies.ts';
import { apiError } from '../api.server.ts';
import { isUuid } from '../http.server.ts';
import { sharedCache } from '../sky.server.ts';
import type { Route } from './+types/api.sky';

export async function loader({ request, url, params: { skyId } }: Route.LoaderArgs) {
  // 大文字などの別表記は、キャッシュを消し漏れるため受け付けない
  const canonical = isUuid(skyId) && url.pathname === `/api/skies/${skyId.toLowerCase()}`;
  // クエリを変えながらDBを読ませ続けることを防ぐ
  if (canonical && url.search) return new Response(null, { status: 302, headers: { 'Cache-Control': 'no-store', Location: url.pathname } });
  const sky = canonical ? await getSky(db(), skyId) : null;
  return sky ? Response.json(sky, { headers: sharedCache(request) }) : apiError('NOT_FOUND');
}
