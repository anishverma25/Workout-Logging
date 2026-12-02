import { useEffect, useId, useState } from 'react';
import type { BodyArea } from '@/domain/analytics/bodyMap';
import maleFront from '@/assets/body/male-front.webp';
import maleBack from '@/assets/body/male-back.webp';
import femaleFront from '@/assets/body/female-front.webp';
import femaleBack from '@/assets/body/female-back.webp';
import { BodyMap as DrawnBodyMap } from './BodyMap';
import { rgb, heat, tables } from './heat';
import { groupHeat } from './realBody';
import { MASKS, VIEW_H, VIEW_W, type MaskGroup } from './realMasks';

/** The images, bundled with the app: fingerprinted, precached for offline, served with the app. */
export const BODY_IMAGES = {
  male: { front: maleFront, back: maleBack },
  female: { front: femaleFront, back: femaleBack },
} as const;

type Sex = 'male' | 'female';
type Side = 'front' | 'back';

/** Loads both images of a figure; `failed` if either cannot be shown. */
function useImages(urls: string[]) {
  // The result is stored with the images it belongs to, so new images read as loading at once.
  const [done, setDone] = useState<{ key: string; ok: boolean } | null>(null);
  const key = urls.join('|');
  useEffect(() => {
    let live = true;
    Promise.all(
      key.split('|').map(
        (src) =>
          new Promise<void>((resolve, reject) => {
            const img = new Image();
            img.onload = () => resolve();
            img.onerror = () => reject(new Error(src));
            img.src = src;
          }),
      ),
    ).then(
      () => live && setDone({ key, ok: true }),
      () => live && setDone({ key, ok: false }),
    );
    return () => {
      live = false;
    };
  }, [key]);
  if (!done || done.key !== key) return 'loading' as const;
  return done.ok ? ('ready' as const) : ('failed' as const);
}

/**
 * One side of the body: the illustration dimmed a little, then every trained muscle as the same
 * illustration clipped to that muscle's outline and toned red from its own shading, so fibres
 * and grooves stay. The hardest-hit muscles glow.
 */
function Figure({
  sex,
  side,
  heatOf,
  label,
  idBase,
}: {
  sex: Sex;
  side: Side;
  heatOf: Map<MaskGroup, number>;
  label: string;
  idBase: string;
}) {
  const href = BODY_IMAGES[sex][side];
  const masks = MASKS[sex][side];
  const id = `${idBase}-${side}`;
  return (
    <figure className="m-0 flex min-w-0 flex-1 flex-col items-center" data-real-body={side}>
      <svg
        viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
        className="h-auto w-full max-w-[12.5rem]"
        role="img"
        aria-label={label}
        preserveAspectRatio="xMidYMid meet"
      >
        <defs>
          {masks.map((m, i) => {
            const t = heatOf.get(m.group);
            if (t === undefined) return null;
            const [r, g, b] = tables(t);
            return (
              <g key={i}>
                <filter id={`${id}-t${i}`} colorInterpolationFilters="sRGB">
                  <feColorMatrix
                    type="matrix"
                    values="1.9 0 0 0 -.62  1.9 0 0 0 -.62  1.9 0 0 0 -.62  0 0 0 1 0"
                  />
                  <feComponentTransfer>
                    <feFuncR type="table" tableValues={r} />
                    <feFuncG type="table" tableValues={g} />
                    <feFuncB type="table" tableValues={b} />
                  </feComponentTransfer>
                </filter>
                <filter id={`${id}-f${i}`} x="-5%" y="-5%" width="110%" height="110%">
                  <feGaussianBlur stdDeviation="0.55" />
                </filter>
                <mask
                  id={`${id}-m${i}`}
                  maskUnits="userSpaceOnUse"
                  x="0"
                  y="0"
                  width={VIEW_W}
                  height={VIEW_H}
                >
                  <path
                    d={m.d}
                    transform={`translate(${m.x} ${m.y})`}
                    fill="white"
                    filter={`url(#${id}-f${i})`}
                  />
                </mask>
              </g>
            );
          })}
          <filter id={`${id}-glow`} x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur stdDeviation="3.2" />
          </filter>
        </defs>
        <image
          href={href}
          width={VIEW_W}
          height={VIEW_H}
          opacity={0.9}
          className="real-body-base"
        />
        {masks.map((m, i) => {
          const t = heatOf.get(m.group);
          if (t === undefined || t <= 0.55) return null;
          return (
            <path
              key={`g${i}`}
              d={m.d}
              transform={`translate(${m.x} ${m.y})`}
              fill="var(--heat-glow)"
              opacity={(0.18 + 0.5 * t).toFixed(2)}
              filter={`url(#${id}-glow)`}
            />
          );
        })}
        {masks.map((m, i) =>
          heatOf.has(m.group) ? (
            <g
              key={`m${i}`}
              mask={`url(#${id}-m${i})`}
              data-muscle={m.group}
              data-heat={heatOf.get(m.group)!.toFixed(2)}
            >
              <image href={href} width={VIEW_W} height={VIEW_H} filter={`url(#${id}-t${i})`} />
            </g>
          ) : null,
        )}
      </svg>
      <figcaption className="type-caption mt-1 text-text-2">{label}</figcaption>
    </figure>
  );
}

/**
 * The realistic muscle map (December 2026): a real anatomical illustration, front and back, each
 * trained muscle tinted red by how much of the workout went to it. If an image cannot be shown,
 * the drawn body takes its place, so the map is never empty.
 */
export function RealBodyMap({
  sets,
  levels,
  sex,
  sides = ['front', 'back'],
}: {
  /** Sets per area, for the strength of each tint. */
  sets: Map<BodyArea, number>;
  /** The three-step shading, used only by the drawn fallback. */
  levels: Map<BodyArea, 1 | 2 | 3>;
  sex: Sex;
  sides?: Side[];
}) {
  const idBase = useId().replace(/:/g, '');
  const state = useImages(sides.map((s) => BODY_IMAGES[sex][s]));
  const heatOf = groupHeat(sets);
  if (state === 'failed') return <DrawnBodyMap levels={levels} sex={sex} />;
  return (
    <div
      className="real-body-map flex items-start justify-center gap-3"
      data-body-map
      data-real-body-map={state}
    >
      {state === 'loading'
        ? sides.map((s) => (
            <div key={s} className="flex min-w-0 flex-1 flex-col items-center" aria-hidden>
              <div className="aspect-[1365/2048] w-full max-w-[12.5rem] animate-pulse rounded-panel bg-surface-2" />
              <span className="type-caption mt-1 text-transparent">.</span>
            </div>
          ))
        : sides.map((s) => (
            <Figure
              key={s}
              sex={sex}
              side={s}
              heatOf={heatOf}
              label={s === 'front' ? 'Front' : 'Back'}
              idBase={idBase}
            />
          ))}
    </div>
  );
}

/** The colour of a muscle's dot in the list under the map. */
export const heatColor = (t: number) => rgb(heat(t));

export default RealBodyMap;
