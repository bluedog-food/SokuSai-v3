import { useEffect, useState } from 'react';
import type { MyStars, SkyData } from '../../../domain/sky.ts';

const REFRESH_MS = 10 * 60 * 1000;
const NO_STARS: MyStars = { normal: [], special: [] };

async function load<T>(path: string): Promise<{ status: number; body?: T }> {
  const response = await fetch(path);
  return response.ok ? { status: response.status, body: await response.json() } : { status: response.status };
}

/** 共通の夜空と自分の星を重ね、見ている間は10分ごとに取り直す（仕様書 6.6） */
export function useLiveSky(skyId: string, initial: SkyData) {
  const [view, setView] = useState({ sky: initial, mine: NO_STARS });
  const [gone, setGone] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let refreshedAt = Date.now();

    const refreshMine = async () => {
      // 401は未ログイン。共通の夜空だけを見せる
      const { body } = await load<MyStars>(`/api/skies/${skyId}/mine`);
      if (body && !cancelled) setView((v) => ({ ...v, mine: body }));
    };
    const refresh = async () => {
      if (document.hidden || Date.now() - refreshedAt < REFRESH_MS) return;
      refreshedAt = Date.now();
      try {
        const { status, body } = await load<SkyData>(`/api/skies/${skyId}`);
        if (cancelled) return;
        if (status === 404) return setGone(true);
        if (body) setView((v) => ({ ...v, sky: body }));
        await refreshMine();
      } catch {
        // 通信できない間は、いまの夜空を見せ続ける
      }
    };
    refreshMine().catch(() => {});
    const timer = setInterval(refresh, 30_000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      cancelled = true;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [skyId]);

  return { ...view, gone };
}
