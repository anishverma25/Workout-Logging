import { BODY_IMAGES } from '@/components/body/RealBodyMap';
import { heat, mix } from '@/components/body/heat';
import { groupHeat } from '@/components/body/realBody';
import { MASKS, VIEW_W, type MaskGroup } from '@/components/body/realMasks';
import type { BodyArea } from '@/domain/analytics/bodyMap';

/** The muscle map of one workout, ready to draw on a story card: front and back. */
export interface MapArt {
  front: HTMLCanvasElement;
  back: HTMLCanvasElement;
  /** Width over height of one figure. */
  aspect: number;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('body image'));
    img.src = src;
  });
}

/** The illustration toned red at strength `t`, keeping its shading (as the in-app map does). */
function toned(img: HTMLImageElement, t: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0);
  const data = ctx.getImageData(0, 0, c.width, c.height);
  const base = heat(t);
  const stops = [
    mix(base, [0, 0, 0], 0.82),
    mix(base, [0, 0, 0], 0.5),
    mix(base, [0, 0, 0], 0.12),
    base,
    mix(base, [255, 255, 255], 0.28),
    mix(base, [255, 255, 255], 0.55),
  ];
  const n = stops.length - 1;
  const px = data.data;
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] === 0) continue;
    const l = Math.max(0, Math.min(1, (px[i]! / 255) * 1.9 - 0.62));
    const f = l * n;
    const k = Math.min(n - 1, Math.floor(f));
    const u = f - k;
    const a = stops[k]!;
    const b = stops[k + 1]!;
    px[i] = a[0] + (b[0] - a[0]) * u;
    px[i + 1] = a[1] + (b[1] - a[1]) * u;
    px[i + 2] = a[2] + (b[2] - a[2]) * u;
  }
  ctx.putImageData(data, 0, 0);
  return c;
}

async function figure(
  sex: 'male' | 'female',
  side: 'front' | 'back',
  heatOf: Map<MaskGroup, number>,
): Promise<HTMLCanvasElement> {
  const img = await loadImage(BODY_IMAGES[sex][side]);
  const out = document.createElement('canvas');
  out.width = img.naturalWidth;
  out.height = img.naturalHeight;
  const ctx = out.getContext('2d')!;
  const k = img.naturalWidth / VIEW_W;
  ctx.globalAlpha = 0.92;
  ctx.drawImage(img, 0, 0);
  ctx.globalAlpha = 1;
  const masks = MASKS[sex][side];
  const tones = new Map<number, HTMLCanvasElement>();
  // The hardest-hit muscles glow first, under the muscle itself.
  for (const m of masks) {
    const t = heatOf.get(m.group);
    if (t === undefined || t <= 0.55) continue;
    const c = heat(1);
    ctx.save();
    ctx.scale(k, k);
    ctx.translate(m.x, m.y);
    ctx.shadowColor = `rgba(${c[0]},${c[1]},${c[2]},${0.35 + 0.45 * t})`;
    ctx.shadowBlur = 26;
    ctx.fillStyle = `rgba(${c[0]},${c[1]},${c[2]},0.25)`;
    ctx.fill(new Path2D(m.d));
    ctx.restore();
  }
  for (const m of masks) {
    const t = heatOf.get(m.group);
    if (t === undefined) continue;
    const key = Math.round(t * 20) / 20;
    let tone = tones.get(key);
    if (!tone) {
      tone = toned(img, key);
      tones.set(key, tone);
    }
    ctx.save();
    ctx.scale(k, k);
    ctx.translate(m.x, m.y);
    ctx.clip(new Path2D(m.d));
    ctx.translate(-m.x, -m.y);
    ctx.scale(1 / k, 1 / k);
    ctx.drawImage(tone, 0, 0);
    ctx.restore();
  }
  return out;
}

/** Builds both figures for a workout. Rejects if an image cannot be loaded. */
export async function buildMapArt(
  sets: Map<BodyArea, number>,
  sex: 'male' | 'female',
): Promise<MapArt> {
  const heatOf = groupHeat(sets);
  const [front, back] = await Promise.all([
    figure(sex, 'front', heatOf),
    figure(sex, 'back', heatOf),
  ]);
  return { front, back, aspect: front.width / front.height };
}
