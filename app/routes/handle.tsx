import { data } from 'react-router';
import { publicSkyPath } from '../../domain/sky-path.ts';
import { normalizeHandle } from '../../domain/youtube-url.ts';
import { db } from '../../server/db/client.ts';
import { findSkyByHandle } from '../../server/services/skies.ts';
import { SkyErrorBoundary, SkyPage } from '../features/sky/sky-page.tsx';
import { loadSky, requireCanonical, skyMissing } from '../sky.server.ts';
import { skyMeta } from '../sky-meta.ts';
import type { Route } from './+types/handle';

export const meta: Route.MetaFunction = ({ loaderData }) => skyMeta(loaderData);
export const headers: Route.HeadersFunction = ({ loaderHeaders, errorHeaders }) => errorHeaders ?? loaderHeaders;

/** /@{handle}。React Routerは部分的な動的セグメントに対応しないため、1階層のURLをすべて受ける */
export async function loader({ request, url, params }: Route.LoaderArgs) {
  if (!params.at.startsWith('@')) throw data(null, { status: 404 });
  const handle = normalizeHandle(params.at);
  const sky = handle && (await findSkyByHandle(db(), handle));
  if (!sky) throw skyMissing('unknown');
  requireCanonical(url, publicSkyPath({ id: sky.id, handle }));
  return loadSky(request, sky.id);
}

export default function HandleSky({ loaderData }: Route.ComponentProps) {
  return <SkyPage key={loaderData.skyId} sky={loaderData.sky} skyId={loaderData.skyId} />;
}

export const ErrorBoundary = SkyErrorBoundary;
