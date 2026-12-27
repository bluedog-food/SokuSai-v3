import { skyPath } from '../../domain/sky-path.ts';
import { SkyErrorBoundary, SkyPage } from '../features/sky/sky-page.tsx';
import { isUuid } from '../http.server.ts';
import { loadSky, requireCanonical, skyMissing } from '../sky.server.ts';
import { skyMeta } from '../sky-meta.ts';
import type { Route } from './+types/sky';

export const meta: Route.MetaFunction = ({ loaderData }) => skyMeta(loaderData);
export const headers: Route.HeadersFunction = ({ loaderHeaders, errorHeaders }) => errorHeaders ?? loaderHeaders;

export function loader({ request, url, params }: Route.LoaderArgs) {
  if (!isUuid(params.skyId)) throw skyMissing('unavailable');
  const skyId = params.skyId.toLowerCase();
  requireCanonical(url, skyPath(skyId));
  return loadSky(request, skyId);
}

export default function Sky({ loaderData }: Route.ComponentProps) {
  return <SkyPage key={loaderData.skyId} sky={loaderData.sky} skyId={loaderData.skyId} />;
}

export const ErrorBoundary = SkyErrorBoundary;
