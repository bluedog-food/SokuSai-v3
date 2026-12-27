import { animate } from 'motion';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { skyPath } from '../../../domain/sky-path.ts';
import { ButtonLink } from '../../components/button.tsx';
import { Footer } from '../../components/footer.tsx';
import { Paper } from '../fold/paper.tsx';
import { planeFaces } from '../fold/plane.ts';
import { useReducedMotion } from '../reduced-motion.ts';
import { flightAt, STAR } from './route.ts';
import { Scenery } from './scenery.tsx';
import { Star } from './star.tsx';

const FLIGHT_SECONDS = 3.4;
const LIGHT_MS = 800;

type Props = { skyId: string; special: boolean; paperChanged: boolean };

/** 記録に成功したあとの飛行とメッセージ（C-3） */
export function Flight({ skyId, special, paperChanged }: Props) {
  const message = useRef<HTMLHeadingElement>(null);
  const [t, setT] = useState(0);
  const [landed, setLanded] = useState(false);
  const reduced = useReducedMotion();
  const lit = t === 1 || reduced;
  const arrived = landed || reduced;

  // 折る画面を下へ送っていると、星がともる空が画面の外に出てしまう
  // scrollTo はPromiseを返すブラウザがあるため、後始末の関数と取り違えられないよう、値を返さない
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  useEffect(() => {
    if (reduced) return;
    const flight = animate(0, 1, { duration: FLIGHT_SECONDS, ease: [0.45, 0, 0.7, 1], onUpdate: setT });
    return () => flight.stop();
  }, [reduced]);

  useEffect(() => {
    if (!lit) return;
    const timer = setTimeout(() => setLanded(true), LIGHT_MS);
    return () => clearTimeout(timer);
  }, [lit]);

  useEffect(() => {
    if (arrived) message.current?.focus();
  }, [arrived]);

  // この画面はブラウザでだけ描くため、style はHTMLに残らず、CSPに触れない
  const { x, y, scale, opacity, pose } = flightAt(t);
  return (
    <>
      <main className="relative h-dvh overflow-hidden bg-key-1200">
        <div className="absolute inset-0 motion-safe:animate-appear">
          <Scenery />
        </div>
        {lit ? (
          <div className="absolute -translate-1/2" style={{ left: `${STAR.x}%`, top: `${STAR.y}%` }}>
            <Star special={special} />
          </div>
        ) : (
          <div
            className="absolute"
            data-testid="plane"
            style={{ left: `${x}%`, top: `${y}%`, opacity, transform: `translate(-50%, -50%) scale(${scale})` }}
          >
            <Paper className="h-[min(38dvh,300px)]" faces={planeFaces(pose)} special={special} />
          </div>
        )}
        {arrived && (
          <div className="absolute inset-x-4 bottom-6 mx-auto max-w-xl rounded-16 border border-solid-gray-420 bg-white p-6 text-solid-gray-800 motion-safe:animate-arrive">
            <h1 className="text-std-24B-150 outline-none" ref={message} tabIndex={-1}>
              想いが届きますように。
            </h1>
            {paperChanged && <p className="mt-2 text-std-16N-170">日付が変わったため、今日の用紙で飛びました。</p>}
            <p className="mt-2 text-std-16N-170">
              明日もまた新しい用紙が届きます。飛ばした紙飛行機は「推しの夜空」に星として広がります。
            </p>
            <div className="mt-6 flex flex-wrap gap-2">
              <ButtonLink size="lg" to={skyPath(skyId)} variant="solid-fill">
                推しの夜空を見る
              </ButtonLink>
              <ButtonLink size="lg" to="/home" variant="text">
                推しの一覧へ
              </ButtonLink>
            </div>
          </div>
        )}
      </main>
      <Footer />
    </>
  );
}
