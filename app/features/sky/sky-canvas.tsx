import { useEffect, useRef, useState } from 'react';
import type { MyStars, SkyData } from '../../../domain/sky.ts';
import type { FrameStats, SkyRenderer } from './renderer.ts';

type Props = {
  skyId: string;
  sky: SkyData;
  mine: MyStars;
  onStats?: (stats: FrameStats) => void;
};

export function SkyCanvas({ skyId, sky, mine, onStats }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const renderer = useRef<SkyRenderer>(undefined);
  const latest = useRef({ sky, mine });
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');

  useEffect(() => {
    latest.current = { sky, mine };
    renderer.current?.setView(latest.current);
  }, [sky, mine]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        // PixiJS は夜空を開いたときだけ読み込む
        const { createSkyRenderer } = await import('./renderer.ts');
        if (cancelled || !host.current) return;
        const created = await createSkyRenderer(host.current, skyId, onStats);
        if (cancelled) return created.destroy();
        renderer.current = created;
        created.setView(latest.current);
        setState('ready');
      } catch (error) {
        console.error(error);
        if (!cancelled) setState('failed');
      }
    })();
    return () => {
      cancelled = true;
      renderer.current?.destroy();
      renderer.current = undefined;
    };
  }, [skyId, onStats]);

  return (
    <>
      <div
        aria-label="星がゆっくりまたたく夜空"
        className="absolute inset-0"
        data-state={state}
        data-testid="sky"
        ref={host}
        role="img"
      />
      {state === 'failed' && (
        <p className="absolute inset-x-4 top-6 rounded-8 bg-white p-4 text-std-16N-170 text-solid-gray-800" role="alert">
          お使いの環境では星を表示できませんでした。ブラウザを最新版にするか、別の端末でお試しください。
        </p>
      )}
    </>
  );
}
