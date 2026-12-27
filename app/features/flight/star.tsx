/** 飛び終えた紙飛行機がともす光。夜空の星と同じく、通常は白い円、特別は淡い水色の十字にする */
export function Star({ special }: { special: boolean }) {
  return (
    <svg aria-hidden="true" className="size-24 motion-safe:animate-light" data-testid="star" viewBox="-50 -50 100 100">
      {[30, 20, 12].map((r) => (
        <circle className={special ? 'fill-light-blue-200' : 'fill-white'} fillOpacity="0.16" key={r} r={r} />
      ))}
      {special ? (
        <path className="fill-light-blue-100" d="M0-44Q3-3 44 0Q3 3 0 44Q-3 3-44 0Q-3-3 0-44Z" />
      ) : (
        <circle className="fill-white" r="6" />
      )}
    </svg>
  );
}
