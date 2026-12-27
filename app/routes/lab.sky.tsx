import { useCallback, useRef, useState } from 'react';
import { data } from 'react-router';
import { Button, ButtonLink } from '../components/button.tsx';
import type { FrameStats } from '../features/sky/renderer.ts';
import { SkyCanvas } from '../features/sky/sky-canvas.tsx';
import { fakeSky, labEnabled } from '../lab.server.ts';
import type { Route } from './+types/lab.sky';

const SCALES = [
  { planes: 0, label: '0機' },
  { planes: 100, label: '100機' },
  { planes: 3_000, label: '3,000機' },
  { planes: 10_000, label: '1万機' },
  { planes: 100_000, label: '10万機' },
  { planes: 1_000_000, label: '100万機' },
];
const SKY_ID = '00000000-0000-4000-8000-000000000001';

export const meta: Route.MetaFunction = () => [
  { title: '夜空の試作 | SokuSai' },
  { name: 'robots', content: 'noindex' },
];

export function loader({ url }: Route.LoaderArgs) {
  if (!labEnabled()) throw data(null, { status: 404 });
  const params = url.searchParams;
  const planes = SCALES.find((s) => String(s.planes) === params.get('planes'))?.planes ?? 10_000;
  const step = Math.min(1_000, Math.max(0, Math.trunc(Number(params.get('step'))) || 0));
  return { planes, step, ...fakeSky(planes, step) };
}

type Summary = FrameStats & { minutes: number; lowest: number };

export default function LabSky({ loaderData }: Route.ComponentProps) {
  const { planes, step, sky, mine } = loaderData;
  const [open, setOpen] = useState(true);
  const [summary, setSummary] = useState<Summary>();
  const session = useRef({ startedAt: 0, lowest: Number.POSITIVE_INFINITY });

  const onStats = useCallback((stats: FrameStats) => {
    const s = session.current;
    if (s.startedAt === 0) s.startedAt = performance.now();
    s.lowest = Math.min(s.lowest, stats.fps);
    setSummary({ ...stats, lowest: s.lowest, minutes: (performance.now() - s.startedAt) / 60_000 });
  }, []);

  return (
    <main className="relative h-dvh overflow-hidden bg-night">
      <h1 className="sr-only">夜空の試作</h1>
      <SkyCanvas key={planes} mine={mine} onStats={onStats} sky={sky} skyId={SKY_ID} />
      <div className="absolute inset-x-2 bottom-2 flex flex-col items-start gap-2">
        {open && (
          <section
            aria-label="試作の操作"
            className="w-full max-w-2xl rounded-16 border border-solid-gray-420 bg-white p-4 text-solid-gray-800"
          >
            <nav aria-label="紙飛行機の数" className="flex flex-wrap gap-2">
              {SCALES.map((scale) => (
                <ButtonLink
                  aria-current={scale.planes === planes ? 'page' : undefined}
                  key={scale.planes}
                  replace
                  to={`?planes=${scale.planes}`}
                  variant="outline"
                >
                  {scale.label}
                </ButtonLink>
              ))}
            </nav>
            <div className="mt-2">
              <ButtonLink replace to={`?planes=${planes}&step=${step + 1}`} variant="text">
                10分後の更新を再現する
              </ButtonLink>
            </div>
            <p className="mt-2 text-std-16N-170 tabular-nums" data-testid="stats">
              {summary
                ? `${summary.fps.toFixed(0)}fps（最低${summary.lowest.toFixed(0)}）、1フレームの処理${summary.cpuMs.toFixed(1)}ms、経過${summary.minutes.toFixed(1)}分`
                : '計測しています'}
            </p>
          </section>
        )}
        <Button aria-expanded={open} onClick={() => setOpen(!open)} variant="outline">
          {open ? '操作を隠す' : '操作を表示'}
        </Button>
      </div>
    </main>
  );
}
