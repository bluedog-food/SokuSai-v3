import { animate } from 'motion';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '../../components/button.tsx';
import { useReducedMotion } from '../reduced-motion.ts';
import { foldFrame, STEPS } from './geometry.ts';
import { Paper } from './paper.tsx';
import { mixPose, planeFaces, READY, TOP_VIEW } from './plane.ts';

const FOLD_SECONDS = 1;
const AUTO_PAUSE_MS = 400;
// 動きを抑えているときは、説明を読む時間を長めに取る
const REDUCED_PAUSE_MS = 2100;
const LAST = STEPS.length - 1;
// 最後の工程は、翼を広げたあと（t が 1 から 2）、機体が斜めを向くまで続ける
const endOf = (step: number) => (step === LAST ? 2 : 1);
const NAME_ON_PAPER = 10;

/** 用紙に書く宛名。紙の幅に収まるよう、長い名前は途中で省く */
function shorten(nickname: string) {
  const letters = [...nickname];
  return letters.length > NAME_ON_PAPER ? `${letters.slice(0, NAME_ON_PAPER - 1).join('')}…` : nickname;
}

/** date は「今日」（YYYY-MM-DD）。端末の時計ではなく、サーバーから受け取った値を使う */
type Props = { nickname: string; date: string; special: boolean; sending: boolean; onFly: () => void };

/** 6工程を折る（C-2）。step は折っている、または折り終えた工程で、折る前は -1 */
export function Fold({ nickname, date, special, sending, onFly }: Props) {
  const [mode, setMode] = useState<'manual' | 'auto'>();
  const [step, setStep] = useState(-1);
  const [t, setT] = useState(0);
  const reduced = useReducedMotion();
  const playing = useRef<{ stop: () => void }>(undefined);

  const play = useCallback(
    (next: number) => {
      // 途中で次へ進んだら、いまの工程は終わったことにする
      playing.current?.stop();
      setStep(next);
      const end = endOf(next);
      setT(reduced ? end : 0);
      if (!reduced) playing.current = animate(0, end, { duration: FOLD_SECONDS * end, ease: 'easeInOut', onUpdate: setT });
    },
    [reduced],
  );
  useEffect(() => () => playing.current?.stop(), []);

  const settled = step >= 0 && t === endOf(step);
  useEffect(() => {
    if (mode !== 'auto' || !settled || step >= LAST) return;
    const timer = setTimeout(() => play(step + 1), reduced ? REDUCED_PAUSE_MS : AUTO_PAUSE_MS);
    return () => clearTimeout(timer);
  }, [mode, step, settled, reduced, play]);

  const start = (chosen: 'manual' | 'auto') => {
    setMode(chosen);
    play(0);
  };
  const next = STEPS[step + 1];
  const finished = step === LAST && settled;
  const faces = t > 1 ? planeFaces(mixPose(TOP_VIEW, READY, t - 1)) : foldFrame(Math.max(step, 0), t);
  // 宛名と日付は、折り始めるとすぐに消える
  const ink = step > 0 ? 0 : Math.max(0, 1 - t * 5);

  return (
    <div>
      <div className="rounded-16 bg-key-50 p-6">
        <div className="motion-safe:animate-arrive">
          {/* 記録を待つあいだは、少し後ろに引いて構える */}
          <div
            className={`motion-safe:transition-transform motion-safe:duration-300 ${sending ? 'motion-safe:-translate-x-4 motion-safe:translate-y-4 motion-safe:-rotate-3' : ''}`}
            data-testid="paper"
          >
            <div className={finished ? 'motion-safe:animate-float' : ''}>
              <Paper className="mx-auto h-[min(45dvh,360px)]" faces={faces} special={special}>
                {ink > 0 && (
                  <g className="fill-solid-gray-700" fillOpacity={ink}>
                    <text fontSize="15" x="-84" y="34">
                      {shorten(nickname)}へ
                    </text>
                    <text fontSize="11" textAnchor="end" x="84" y="262">
                      {date.replaceAll('-', '.')}
                    </text>
                  </g>
                )}
              </Paper>
            </div>
          </div>
        </div>
      </div>
      <ol aria-label="折る工程" className="mt-6 flex justify-center gap-2">
        {STEPS.map(({ action }, i) => (
          <li
            aria-current={i === step ? 'step' : undefined}
            className={`size-4 rounded-full border-2 border-key-900 ${i <= step ? 'bg-key-900' : 'bg-white'}`}
            key={action}
          >
            <span className="sr-only">
              {action}
              {i < step || (i === step && settled) ? '（済み）' : ''}
            </span>
          </li>
        ))}
      </ol>
      <p aria-live="polite" className="mt-6 min-h-14 break-words text-center text-std-16N-170">
        {step < 0 ? '折り方を選んでください。' : `${step + 1}/${STEPS.length}　${STEPS[step]?.text}`}
        {finished && (
          <>
            <br />
            {nickname}へ、想いを込めて飛ばしましょう。
          </>
        )}
      </p>
      <div className="mt-6 flex flex-col items-center justify-center gap-2 md:flex-row">
        {step < 0 ? (
          <>
            <Button key="main" onClick={() => start('manual')} size="lg" variant="solid-fill">
              一つずつ折る
            </Button>
            <Button onClick={() => start('auto')} size="lg" variant="outline">
              おまかせで折る
            </Button>
          </>
        ) : next ? (
          mode === 'auto' ? (
            <Button onClick={() => setMode('manual')} size="lg" variant="outline">
              ここから一つずつ折る
            </Button>
          ) : (
            <Button key="main" onClick={() => play(step + 1)} size="lg" variant="solid-fill">
              {next.action}
            </Button>
          )
        ) : (
          <Button key="main" onClick={onFly} size="lg" variant="solid-fill">
            {sending ? '飛ばしています' : '飛ばす'}
          </Button>
        )}
      </div>
    </div>
  );
}
