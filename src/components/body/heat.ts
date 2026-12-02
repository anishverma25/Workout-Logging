/**
 * The red heat scale of the realistic muscle map, from the `--heat-*` tokens. Read once from the
 * page's CSS so the colours live in tokens.css; the fallbacks are the same values, used only
 * where styles are not available (tests).
 */
type Rgb = [number, number, number];

const FALLBACK: Record<'1' | '2' | '3', Rgb> = {
  '1': [255, 122, 64],
  '2': [222, 38, 38],
  '3': [142, 12, 20],
};

let cached: Record<'1' | '2' | '3', Rgb> | null = null;

function parse(value: string): Rgb | null {
  const m = value.match(/(\d+(?:\.\d+)?)[\s,]+(\d+(?:\.\d+)?)[\s,]+(\d+(?:\.\d+)?)/);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

function stops() {
  if (cached) return cached;
  const out = { ...FALLBACK };
  if (typeof document !== 'undefined') {
    const css = getComputedStyle(document.documentElement);
    for (const k of ['1', '2', '3'] as const) {
      const v = parse(css.getPropertyValue(`--heat-${k}`));
      if (v) out[k] = v;
    }
  }
  cached = out;
  return out;
}

export const mix = (a: Rgb, b: Rgb, t: number): Rgb =>
  [0, 1, 2].map((i) => Math.round(a[i]! + (b[i]! - a[i]!) * t)) as Rgb;

/** The colour for a muscle at `t` (0 a sliver of the work, 1 the most trained). */
export function heat(t: number): Rgb {
  const s = stops();
  const x = 0.1 + 0.9 * Math.max(0, Math.min(1, t));
  return x < 0.5 ? mix(s['1'], s['2'], x / 0.5) : mix(s['2'], s['3'], (x - 0.5) / 0.5);
}

export const rgb = (c: Rgb) => `rgb(${c[0]} ${c[1]} ${c[2]})`;

/**
 * The tone curve that turns the grey illustration red while keeping its shading: deep shadows,
 * the colour in the middle, lighter highlights (an feComponentTransfer table per channel).
 */
export function tables(t: number): [string, string, string] {
  const c = heat(t);
  const k = [
    mix(c, [0, 0, 0], 0.82),
    mix(c, [0, 0, 0], 0.5),
    mix(c, [0, 0, 0], 0.12),
    c,
    mix(c, [255, 255, 255], 0.28),
    mix(c, [255, 255, 255], 0.55),
  ];
  return [0, 1, 2].map((i) => k.map((x) => (x[i]! / 255).toFixed(3)).join(' ')) as [
    string,
    string,
    string,
  ];
}
