/** ウユニ塩湖のような、空を映す水面 */
export function Scenery() {
  const stars = Array.from({ length: 46 }, (_, i) => ({
    x: (i * 379.7) % 1000,
    y: ((i * 211.3) % 330) * ((i % 5) / 6 + 0.3),
    r: 0.8 + (i % 4) * 0.35,
  }));
  return (
    <svg
      aria-hidden="true"
      className="absolute inset-0 size-full"
      preserveAspectRatio="xMidYMid slice"
      viewBox="0 0 1000 1000"
    >
      <defs>
        <linearGradient id="sky" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#1b2f63" />
          <stop offset="0.45" stopColor="#5b7fbd" />
          <stop offset="0.8" stopColor="#f0b9a8" />
          <stop offset="1" stopColor="#ffe3bd" />
        </linearGradient>
        <linearGradient id="water" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.28" />
          <stop offset="0.2" stopColor="#16305f" stopOpacity="0.12" />
          <stop offset="1" stopColor="#0c1c44" stopOpacity="0.42" />
        </linearGradient>
        <radialGradient id="sun" cx="0.5" cy="1" r="0.6">
          <stop offset="0" stopColor="#fff4d6" stopOpacity="0.95" />
          <stop offset="1" stopColor="#fff4d6" stopOpacity="0" />
        </radialGradient>
        <g id="half">
          <rect fill="url(#sky)" height="561" width="1000" />
          {stars.map(({ x, y, r }) => (
            <circle cx={x} cy={y} fill="#fff" fillOpacity="0.7" key={`${x}-${y}`} r={r} />
          ))}
          <rect fill="url(#sun)" height="300" width="700" x="150" y="260" />
          <path
            d="M0 560V541l70-9 60 7 90-19 80 15 70-6 90 14 130 5 110-9 80-15 70 11 80-18 70 21V560Z"
            fill="#5a6796"
            fillOpacity="0.75"
          />
        </g>
      </defs>
      <use href="#half" />
      <use href="#half" transform="matrix(1 0 0 -1 0 1120)" />
      <rect fill="url(#water)" height="440" width="1000" y="560" />
    </svg>
  );
}
