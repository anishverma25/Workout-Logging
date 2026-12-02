import { useEffect, useMemo, useRef, useState } from 'react';
import { LEARNING_WEEKS } from '@/domain/brain/limits';
import type { LearningProgress } from '@/domain/brain/progress';
import { cn } from '@/lib/cn';

const TAU = Math.PI * 2;
const UNLOCK_KEY = 'overload.brain.unlockSeen';

/** Seeded random numbers, so the brain is drawn the same way every time. */
function seeded(a: number) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Node {
  x: number;
  y: number;
  i: number;
}
interface Link {
  a: Node;
  b: Node;
}

/** The two halves of the brain: wobbly ellipses with a flat inner edge for the fissure. */
function hemisphere(side: -1 | 1) {
  const pts: string[] = [];
  for (let k = 0; k <= 72; k++) {
    const th = (k / 72) * TAU;
    const w = 1 + 0.045 * Math.sin(5 * th + 1) + 0.03 * Math.sin(9 * th);
    let x = side * 11 + Math.cos(th) * 21 * w;
    let y = Math.sin(th) * 26 * w;
    if (side < 0 && x > -1.6) x = -1.6;
    if (side > 0 && x < 1.6) x = 1.6;
    if (y > 22) y = 22 + (y - 22) * 0.35;
    pts.push(`${x.toFixed(1)} ${y.toFixed(1)}`);
  }
  return `M${pts.join('L')}Z`;
}

/** Points inside the outline, lit from the centre outwards, each joined to its nearest few. */
function buildGraph() {
  const r = seeded(11);
  const nodes: Node[] = [];
  const inside = (x: number, y: number) =>
    (((x + 11) / 18.8) ** 2 + (y / 23) ** 2 < 1 || ((x - 11) / 18.8) ** 2 + (y / 23) ** 2 < 1) &&
    Math.abs(x) > 3.2 &&
    y < 20;
  let guard = 0;
  while (nodes.length < 44 && guard++ < 8000) {
    const x = (r() * 2 - 1) * 32;
    const y = (r() * 2 - 1) * 27;
    if (!inside(x, y)) continue;
    if (nodes.some((n) => (n.x - x) ** 2 + (n.y - y) ** 2 < 46)) continue;
    nodes.push({ x, y, i: 0 });
  }
  nodes.sort((a, b) => Math.hypot(a.x, a.y * 0.85) - Math.hypot(b.x, b.y * 0.85));
  nodes.forEach((n, i) => (n.i = i));
  const links: Link[] = [];
  const seen = new Set<string>();
  for (const a of nodes) {
    nodes
      .filter((b) => b !== a)
      .map((b) => [b, Math.hypot(a.x - b.x, a.y - b.y)] as const)
      .filter(([, d]) => d < 16)
      .sort((p, q) => p[1] - q[1])
      .slice(0, 3)
      .forEach(([b]) => {
        const k = `${Math.min(a.i, b.i)}-${Math.max(a.i, b.i)}`;
        if (!seen.has(k)) {
          seen.add(k);
          links.push({ a, b });
        }
      });
  }
  return { nodes, links };
}

const GRAPH = buildGraph();
const OUTLINE = `${hemisphere(-1)} ${hemisphere(1)}`;

/** The stage names, by how many weeks it has read. */
const PHASES: [number, string, string][] = [
  [1, 'Meeting you', 'Log a workout, or three days of food, and it starts reading you.'],
  [
    2.5,
    'Learning your routine',
    'Your plan uses research defaults while it watches how you train and eat.',
  ],
  [4, 'Spotting your patterns', 'It is starting to see what moves your numbers and what does not.'],
  [6, 'Almost there', 'Your own responses are taking over from the research defaults.'],
];

function useCalm() {
  const [calm, setCalm] = useState(
    () =>
      typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  useEffect(() => {
    if (typeof matchMedia !== 'function') return;
    const q = matchMedia('(prefers-reduced-motion: reduce)');
    const on = () => setCalm(q.matches);
    q.addEventListener('change', on);
    return () => q.removeEventListener('change', on);
  }, []);
  return calm;
}

const lit = (p: number, i: number, n: number) => Math.max(0, Math.min(1, (p * 1.12 * n - i) / 3));

/**
 * The Brain's learning stage (December 2026): a ring that fills a little every day of a logged
 * week, a brain of connected points that lights up from the centre as it learns, data flowing
 * in from the ring, and once it knows the person, the whole network lit with signals moving.
 * The moment it closes plays once per phone. Everything is still with reduced motion.
 */
export function BrainHero({
  learning,
  facts,
}: {
  learning: LearningProgress;
  /** Short things it has learned, from the person's own numbers (shown once it knows them). */
  facts: string[];
}) {
  const calm = useCalm();
  const target = learning.progress;
  const [shown, setShown] = useState(calm ? target : 0);
  const [flash, setFlash] = useState(false);
  const fx = useRef<SVGGElement>(null);
  const sig = useRef<SVGGElement>(null);
  const shownRef = useRef(shown);
  const n = GRAPH.nodes.length;

  // Grow to the real value on open; the unlock moment plays once per phone, the first time the
  // page is seen after the ring closed.
  useEffect(() => {
    if (calm) return;
    let seen = true;
    try {
      seen = localStorage.getItem(UNLOCK_KEY) === '1';
    } catch {
      seen = true;
    }
    const from = learning.learned && !seen ? 0.9 : 0;
    const start = performance.now();
    const dur = learning.learned && !seen ? 1400 : 1100;
    let raf = 0;
    const step = (now: number) => {
      const u = Math.min(1, (now - start) / dur);
      const e = 1 - (1 - u) ** 3;
      const v = from + (target - from) * e;
      shownRef.current = v;
      setShown(v);
      if (u < 1) raf = requestAnimationFrame(step);
      else if (learning.learned && !seen) {
        setFlash(true);
        burst.current = performance.now() / 1000;
        try {
          localStorage.setItem(UNLOCK_KEY, '1');
        } catch {
          // The moment may play again on this phone: harmless.
        }
      }
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [calm, target, learning.learned]);

  const burst = useRef<number | null>(null);

  // Data flowing in, signals along the lit links, and the burst: drawn straight into the SVG.
  useEffect(() => {
    if (calm) return;
    type Mote = { a: number; t0: number };
    type Signal = { l: Link; t0: number; rev: boolean };
    let motes: Mote[] = [];
    let signals: Signal[] = [];
    let lastMote = 0;
    let lastSig = 0;
    let raf = 0;
    const loop = (ms: number) => {
      const t = ms / 1000;
      const p = Math.min(1, shownRef.current / 1);
      const full = p >= 0.999;
      if (p > 0 && t - lastMote > (full ? 0.55 : 1.1)) {
        lastMote = t;
        motes.push({ a: Math.random() * TAU, t0: t });
      }
      if (t - lastSig > (full ? 0.18 : 0.5 - p * 0.2)) {
        lastSig = t;
        const live = GRAPH.links.filter((l) => l.a.i < p * 1.1 * n && l.b.i < p * 1.1 * n);
        if (live.length)
          signals.push({
            l: live[(Math.random() * live.length) | 0]!,
            t0: t,
            rev: Math.random() > 0.5,
          });
      }
      let out = '';
      motes = motes.filter((m) => {
        const u = (t - m.t0) / 1.5;
        if (u >= 1) return false;
        const r = 150 - u * u * 105;
        out += `<circle cx="${(140 + Math.cos(m.a) * r).toFixed(1)}" cy="${(140 + Math.sin(m.a) * r).toFixed(1)}" r="${(2.4 * (1 - u * 0.5)).toFixed(2)}" style="fill:var(--pro-a)" opacity="${(Math.sin(Math.min(1, u * 1.05) * Math.PI) * 0.9).toFixed(2)}"/>`;
        return true;
      });
      if (burst.current !== null) {
        const u = t - burst.current;
        if (u > 1.4) burst.current = null;
        else
          for (let i = 0; i < 36; i++) {
            const a = (i / 36) * TAU;
            const v = 0.6 + ((i * 37) % 11) / 10;
            const r = 135 + u * 70 * v;
            out += `<circle cx="${(140 + Math.cos(a) * r).toFixed(1)}" cy="${(140 + Math.sin(a) * r).toFixed(1)}" r="${Math.max(0, 3 * (1 - u / 1.4)).toFixed(2)}" style="fill:var(--pro-a)" opacity="${Math.max(0, 1 - u / 1.4).toFixed(2)}"/>`;
          }
      }
      let sg = '';
      signals = signals.filter((s) => {
        const u = (t - s.t0) / 0.9;
        if (u >= 1) return false;
        const e = u < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) ** 2;
        const a = s.rev ? s.l.b : s.l.a;
        const b = s.rev ? s.l.a : s.l.b;
        const x = a.x + (b.x - a.x) * e;
        const y = a.y + (b.y - a.y) * e;
        const o = Math.sin(u * Math.PI);
        sg += `<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="1.8" style="fill:var(--text-1)" opacity="${o.toFixed(2)}"/><circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="4" style="fill:var(--lime)" opacity="${(o * 0.35).toFixed(2)}"/>`;
        return true;
      });
      if (fx.current) fx.current.innerHTML = out;
      if (sig.current) sig.current.innerHTML = sg;
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [calm, n]);

  // With reduced motion the ring simply shows where it is.
  const p = calm ? target : shown;
  const full = learning.learned && p >= 0.999;
  const head = p * TAU - Math.PI / 2;
  const weeksIn = learning.progress * LEARNING_WEEKS;
  const phase = PHASES.find((x) => weeksIn < x[0]) ?? PHASES[3]!;
  const title = learning.learned ? 'It knows you' : phase[1];
  const desc = learning.learned
    ? 'Your plan now follows how your own body has responded, and keeps checking every week.'
    : phase[2];
  const weeks = Math.floor(learning.daysLeft / 7);
  const days = learning.daysLeft % 7;
  const left =
    learning.learned || learning.daysLeft === 0
      ? null
      : `About ${weeks ? `${weeks} week${weeks > 1 ? 's' : ''}${days ? ' and ' : ''}` : ''}${days || !weeks ? `${days} day${days === 1 ? '' : 's'}` : ''} to go`;

  const ticks = useMemo(
    () =>
      Array.from({ length: LEARNING_WEEKS }, (_, i) => {
        const a = (i / LEARNING_WEEKS) * TAU - Math.PI / 2;
        return {
          x1: 140 + Math.cos(a) * 125,
          y1: 140 + Math.sin(a) * 125,
          x2: 140 + Math.cos(a) * 141,
          y2: 140 + Math.sin(a) * 141,
          on: i > 0 && i / LEARNING_WEEKS <= p,
        };
      }),
    [p],
  );

  return (
    <section
      className={cn(
        'brain-stage relative isolate overflow-hidden rounded-panel px-4 pt-6 pb-6 text-center',
        full && 'is-full',
        flash && 'is-flash',
        calm && 'is-calm',
      )}
      style={{ '--k': p } as React.CSSProperties}
      aria-labelledby="brain-stage-title"
      data-brain-hero
      data-learned={learning.learned ? '' : undefined}
    >
      <div className="brain-ring relative mx-auto aspect-square w-[min(17.5rem,76vw)]" aria-hidden>
        <div className="brain-halo absolute inset-[20%] rounded-full" />
        <i className="brain-pulse absolute inset-[23%] rounded-full" />
        <i className="brain-pulse absolute inset-[23%] rounded-full" />
        <i className="brain-pulse absolute inset-[23%] rounded-full" />
        <svg viewBox="0 0 280 280" className="absolute inset-0 size-full">
          <circle cx="140" cy="140" r="133" fill="none" className="brain-track" strokeWidth="14" />
          {ticks.map(({ on, ...t }, i) => (
            <line
              key={i}
              {...t}
              strokeWidth="3"
              strokeLinecap="round"
              className={on ? 'brain-tick-on' : 'brain-tick'}
            />
          ))}
        </svg>
        <div
          className="brain-arc absolute inset-0 rounded-full"
          style={{ '--deg': `${p * 360}deg` } as React.CSSProperties}
        />
        <div className="brain-shimmer absolute inset-0 rounded-full" />
        <svg viewBox="0 0 280 280" className="absolute inset-0 size-full overflow-visible">
          {p > 0 && p < 1 ? (
            <g transform={`translate(${140 + Math.cos(head) * 133} ${140 + Math.sin(head) * 133})`}>
              <circle r="12" className="brain-head-glow" />
              <circle r="7.5" className="brain-head" />
            </g>
          ) : null}
          <g ref={fx} />
        </svg>
        <div className="absolute inset-[17%] grid place-items-center">
          <svg viewBox="-34 -34 68 68" className="size-full overflow-visible">
            <path
              d={OUTLINE}
              className="brain-outline"
              strokeWidth="0.9"
              strokeLinejoin="round"
              style={{ opacity: 0.22 + 0.55 * p }}
            />
            {GRAPH.links.map((l, i) => (
              <line
                key={i}
                x1={l.a.x}
                y1={l.a.y}
                x2={l.b.x}
                y2={l.b.y}
                className="brain-link"
                strokeWidth="0.7"
                strokeLinecap="round"
                style={{ opacity: 0.07 + 0.5 * Math.min(lit(p, l.a.i, n), lit(p, l.b.i, n)) }}
              />
            ))}
            {GRAPH.nodes.map((d) => {
              const o = lit(p, d.i, n);
              return (
                <circle
                  key={d.i}
                  cx={d.x}
                  cy={d.y}
                  r={1.2 + 0.5 * o}
                  className="brain-node"
                  style={{ opacity: 0.14 + 0.86 * o }}
                />
              );
            })}
            <g ref={sig} />
          </svg>
        </div>
      </div>

      <p className="type-caption tabular mt-4 font-semibold text-lime" data-brain-kicker>
        {learning.learned
          ? `${learning.read} weeks read`
          : `Week ${learning.week} of ${LEARNING_WEEKS}`}
      </p>
      <h2
        id="brain-stage-title"
        key={title}
        className="brain-swap mt-1 text-[1.875rem] leading-[1.1] font-bold tracking-[-0.02em] text-text-1"
        data-brain-stage
      >
        {title}
      </h2>
      <p key={desc} className="brain-swap type-subhead mx-auto mt-1.5 max-w-[32ch] text-text-2">
        {desc}
      </p>
      <div className="mx-1.5 mt-4 grid grid-cols-6 gap-1.5" aria-hidden>
        {Array.from({ length: LEARNING_WEEKS }, (_, i) => (
          <i key={i} className="brain-week relative h-1.5 overflow-hidden rounded-full">
            <b
              className="absolute inset-y-0 left-0 rounded-full"
              style={{ width: `${Math.max(0, Math.min(1, p * LEARNING_WEEKS - i)) * 100}%` }}
            />
          </i>
        ))}
      </div>
      {left ? (
        <p className="type-footnote tabular mt-2 text-text-2" data-brain-left>
          {left}
        </p>
      ) : null}
      {learning.learned && facts.length ? (
        <ul className="mt-4 flex flex-wrap justify-center gap-2" data-brain-facts>
          {facts.slice(0, 3).map((f, i) => (
            <li
              key={f}
              className="brain-fact type-caption rounded-full bg-fill px-3 py-1.5 text-text-1"
              style={{ animationDelay: `${i * 140}ms` }}
            >
              {f}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
