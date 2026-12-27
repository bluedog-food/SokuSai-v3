import { cardPath } from '../../domain/sky-path.ts';
import { getCard } from '../../server/card.ts';
import { db } from '../../server/db/client.ts';
import { getSky } from '../../server/services/skies.ts';
import { isUuid } from '../http.server.ts';
import { sharedCache } from '../sky.server.ts';
import type { Route } from './+types/sky.card';

const noStore = { 'Cache-Control': 'no-store' };

export async function loader({ request, params: { skyId } }: Route.LoaderArgs) {
  const { pathname, search } = new URL(request.url);
  // 別表記は、キャッシュを消し漏れるため受け付けない。末尾に .data が付いたURLもここで断る
  if (!isUuid(skyId) || pathname !== cardPath(skyId.toLowerCase())) return new Response(null, { status: 404, headers: noStore });
  // クエリを変えながら画像を作らせ続けることを防ぐ
  if (search) return new Response(null, { status: 302, headers: { ...noStore, Location: pathname } });
  const sky = await getSky(db(), skyId);
  if (!sky) return new Response(null, { status: 404, headers: noStore });
  const card = await getCard(skyId, sky);
  if (!card) return new Response(null, { status: 503, headers: { ...noStore, 'Retry-After': '5' } });
  return new Response(new Uint8Array(card), {
    headers: { 'Content-Type': 'image/png', 'X-Content-Type-Options': 'nosniff', ...sharedCache(request) },
  });
}
