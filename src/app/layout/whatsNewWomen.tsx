/**
 * The first card of "Introducing Macrotrophy for Women": a cycle drawn as a ring of days, the
 * days around a period in their own colours, and what the app does for her in the middle. A
 * drawing, not data: no dates and no numbers about anyone.
 */
export function WomenHeroArt() {
  const days = 28;
  const r = 104;
  return (
    <div
      className="relative mx-auto w-full max-w-[20rem]"
      role="img"
      aria-label="A cycle drawn as a ring of days, with the days around a period highlighted"
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-10 bottom-2 h-20 rounded-full bg-symptom-strong/20 blur-3xl"
      />
      <svg viewBox="0 0 280 280" className="relative block w-full" aria-hidden>
        <circle cx="140" cy="140" r={r} fill="none" stroke="var(--fill)" strokeWidth="1" />
        {Array.from({ length: days }, (_, i) => {
          const a = (i / days) * Math.PI * 2 - Math.PI / 2;
          const x = 140 + r * Math.cos(a);
          const y = 140 + r * Math.sin(a);
          // Days 1 to 5 rose, the 4 days before amber, the rest quiet.
          const period = i < 5;
          const before = i >= days - 4;
          return (
            <circle
              key={i}
              cx={x}
              cy={y}
              r={period ? 9 : before ? 7.5 : 4.5}
              fill={
                period ? 'var(--symptom-strong)' : before ? 'var(--symptom-mild)' : 'var(--text-3)'
              }
              opacity={period || before ? 1 : 0.45}
            />
          );
        })}
        <text
          x="140"
          y="128"
          textAnchor="middle"
          fill="var(--text-2)"
          style={{ font: '600 13px var(--font-text)', letterSpacing: '0.02em' }}
        >
          Built around
        </text>
        <text
          x="140"
          y="156"
          textAnchor="middle"
          fill="var(--text-1)"
          style={{ font: '700 24px var(--font-heading)', letterSpacing: '-0.02em' }}
        >
          your cycle
        </text>
      </svg>
      <div
        className="relative mt-3 flex justify-center gap-4 type-footnote text-text-2"
        aria-hidden
      >
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2 rounded-full bg-symptom-strong" />
          Period days
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2 rounded-full bg-symptom-mild" />
          The days before
        </span>
      </div>
    </div>
  );
}
