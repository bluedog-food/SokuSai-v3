import { isRouteErrorResponse } from 'react-router';
import type { SkyData } from '../../../domain/sky.ts';
import { ButtonLink } from '../../components/button.tsx';
import { ErrorPage } from '../../components/error-page.tsx';
import { Footer } from '../../components/footer.tsx';
import { SkyCanvas } from './sky-canvas.tsx';
import { useLiveSky } from './use-live-sky.ts';

/** 閲覧専用の夜空（D-1）。機数や「まだ届いていません」は表示しない */
export function SkyPage({ skyId, sky }: { skyId: string; sky: SkyData }) {
  const live = useLiveSky(skyId, sky);
  if (live.gone) return <SkyUnavailable />;
  return (
    <>
      <main className="relative h-dvh overflow-hidden bg-night">
        <h1 className="sr-only">夜空</h1>
        <SkyCanvas mine={live.mine} sky={live.sky} skyId={skyId} />
        <div className="absolute bottom-4 left-4">
          <ButtonLink to="/" variant="outline">
            SokuSai
          </ButtonLink>
        </div>
      </main>
      <Footer />
    </>
  );
}

function SkyUnavailable() {
  return (
    <ErrorPage title="この夜空は見られません">
      <p>ほかの夜空は、YouTubeチャンネルのURLで探せます。</p>
      <SearchLink />
    </ErrorPage>
  );
}

const SearchLink = () => (
  <div className="mt-6">
    <ButtonLink size="lg" to="/search" variant="solid-fill">
      夜空をさがす
    </ButtonLink>
  </div>
);

export function SkyErrorBoundary({ error }: { error: unknown }) {
  const reason = isRouteErrorResponse(error) && error.status === 404 ? error.data?.reason : undefined;
  if (reason === 'unavailable') return <SkyUnavailable />;
  if (reason === 'unknown') {
    return (
      <ErrorPage title="夜空が見つかりません">
        <p>チャンネルのURLが変わったか、まだ夜空がない可能性があります。YouTubeチャンネルのURLで探してみてください。</p>
        <SearchLink />
      </ErrorPage>
    );
  }
  throw error;
}
