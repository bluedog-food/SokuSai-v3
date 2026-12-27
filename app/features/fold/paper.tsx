import type { ReactNode } from 'react';
import type { Face, Point, Tone } from './geometry.ts';

const FILL: Record<'normal' | 'special', Record<Tone, string>> = {
  normal: { inner: 'fill-white', outer: 'fill-solid-gray-50', keel: 'fill-solid-gray-200' },
  special: { inner: 'fill-light-blue-100', outer: 'fill-light-blue-200', keel: 'fill-light-blue-400' },
};

const toPoints = (points: Point[]) => points.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(' ');

type Props = { faces: Face[]; special: boolean; className?: string; children?: ReactNode };

/** 折り紙の絵。形の意味は隣の文章で伝えるため、読み上げの対象にしない。children は紙の上に重ねる */
export function Paper({ faces, special, className, children }: Props) {
  const fill = FILL[special ? 'special' : 'normal'];
  return (
    <svg aria-hidden="true" className={`overflow-visible ${className ?? ''}`} viewBox="-140 -30 280 340">
      {faces.map(({ points, tone, shade = 0, shadow }, i) => (
        <g key={i}>
          {shadow && <polygon className="fill-black" fillOpacity="0.12" points={toPoints(shadow)} />}
          <polygon
            className={`${fill[tone]} ${special ? 'stroke-light-blue-900' : 'stroke-solid-gray-600'}`}
            points={toPoints(points)}
            strokeLinejoin="round"
            strokeWidth="1.5"
          />
          {shade > 0 && <polygon className="fill-black" fillOpacity={(shade * 0.14).toFixed(3)} points={toPoints(points)} />}
        </g>
      ))}
      {children}
    </svg>
  );
}
