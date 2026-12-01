/**
 * Where the stats box sits on a story card, and how it moves and grows (share cards 2.0). Pure
 * geometry in card pixels (1080 × 1920), shared by the editor and the final drawing so the saved
 * image is exactly what the person arranged.
 *
 * The position is a fraction of the free room inside the safe frame (`px`, `py` from 0 to 1:
 * 0 is the frame's left or top edge, 1 its right or bottom edge), so it stays sensible when the
 * box is resized or the design changes, and the presets never put text under Instagram's own
 * controls or against the card's edge (December 2026). The box may go partly off the card, but at
 * least `KEEP` of it always stays on, so it can be grabbed back.
 */

export const CARD_W = 1080;
export const CARD_H = 1920;
/** Instagram covers the top 250 px and the bottom 270 px with its own controls. */
export const SAFE_TOP = 250;
export const SAFE_BOTTOM = 1650;
/** The frame the presets use: 64 px from each side, 24 px inside the safe area. */
export const FRAME_X = 64;
export const FRAME_TOP = SAFE_TOP + 24;
export const FRAME_BOTTOM = SAFE_BOTTOM - 24;

export const SIZE_MIN = 30;
export const SIZE_MAX = 220;
/** At 100% the box is drawn at 1.15 times its natural width (confirmed in the preview). */
export const BASE_SCALE = 1.15;
export const KEEP = 0.15;
export const TILT_MAX = 12;

export interface BoxPlacement {
  px: number;
  py: number;
  /** 30 to 220, in percent. */
  size: number;
  /** Degrees, -12 to 12. */
  tilt: number;
}

/** Bottom left of the safe frame. */
export const DEFAULT_PLACEMENT: BoxPlacement = { px: 0, py: 1, size: 100, tilt: 0 };

export interface BoxGeometry {
  scale: number;
  /** Size on the card. */
  w: number;
  h: number;
  /** Top-left corner on the card, before tilt. */
  left: number;
  top: number;
  /** Room inside the frame the fractions 0 to 1 cover, where 0 is, and pixels per unit beyond. */
  rx: number;
  ry: number;
  x0: number;
  y0: number;
  outX: number;
  outY: number;
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** The box's place and size on the card, for a box whose natural size is `w0` × `h0`. */
export function boxGeometry(p: BoxPlacement, w0: number, h0: number): BoxGeometry {
  const nw = Math.max(1, w0);
  const nh = Math.max(1, h0);
  const scale = Math.min(
    (BASE_SCALE * clamp(p.size, SIZE_MIN, SIZE_MAX)) / 100,
    CARD_W / nw,
    CARD_H / nh,
  );
  const w = nw * scale;
  const h = nh * scale;
  const fw = CARD_W - 2 * FRAME_X;
  const fh = FRAME_BOTTOM - FRAME_TOP;
  const ax = axis(FRAME_X, fw, w);
  const ay = axis(FRAME_TOP, fh, h);
  return {
    scale,
    w,
    h,
    rx: ax.r,
    ry: ay.r,
    x0: ax.o,
    y0: ay.o,
    outX: ax.out,
    outY: ay.out,
    left: toPixel(p.px, ax),
    top: toPixel(p.py, ay),
  };
}

interface Axis {
  /** Where fraction 0 puts the box's near edge. */
  o: number;
  /** Room inside the frame: fraction 1 is `o + r`, so 0 to 1 never leaves the frame. */
  r: number;
  /** Pixels per unit beyond 0 or 1, so dragging off the frame stays smooth on a full box. */
  out: number;
}

/** One axis of the frame for a box of length `len`; a box longer than the frame centres on it. */
function axis(start: number, span: number, len: number): Axis {
  const r = Math.max(0, span - len);
  return { o: len > span ? start + (span - len) / 2 : start, r, out: Math.max(r, span * 0.25) };
}

function toPixel(f: number, a: Axis): number {
  if (f < 0) return a.o + f * a.out;
  if (f > 1) return a.o + a.r + (f - 1) * a.out;
  return a.o + f * a.r;
}

function toFraction(v: number, a: Axis): number {
  const d = v - a.o;
  if (d < 0) return d / a.out;
  if (d > a.r) return 1 + (d - a.r) / a.out;
  return a.r > 0 ? d / a.r : 0;
}

const axisOf = (g: BoxGeometry, which: 'x' | 'y'): Axis =>
  which === 'x' ? { o: g.x0, r: g.rx, out: g.outX } : { o: g.y0, r: g.ry, out: g.outY };

const clampLeft = (l: number, g: BoxGeometry) => clamp(l, -(1 - KEEP) * g.w, CARD_W - KEEP * g.w);
const clampTop = (t: number, g: BoxGeometry) => clamp(t, -(1 - KEEP) * g.h, CARD_H - KEEP * g.h);

/** Moves the box by `dx`, `dy` card pixels from where `from` had it. */
export function moveBox(
  from: BoxPlacement,
  dx: number,
  dy: number,
  w0: number,
  h0: number,
): BoxPlacement {
  const g = boxGeometry(from, w0, h0);
  return {
    ...from,
    px: toFraction(clampLeft(g.left + dx, g), axisOf(g, 'x')),
    py: toFraction(clampTop(g.top + dy, g), axisOf(g, 'y')),
  };
}

/**
 * Resizes the box, keeping its top-left corner (the corner handle) or its middle (the slider and
 * pinch) where it is.
 */
export function resizeBox(
  from: BoxPlacement,
  size: number,
  anchor: 'corner' | 'centre',
  w0: number,
  h0: number,
): BoxPlacement {
  const a = boxGeometry(from, w0, h0);
  const next = { ...from, size: Math.round(clamp(size, SIZE_MIN, SIZE_MAX)) };
  const b = boxGeometry(next, w0, h0);
  let left = a.left;
  let top = a.top;
  if (anchor === 'centre') {
    left += (a.w - b.w) / 2;
    top += (a.h - b.h) / 2;
  }
  return {
    ...next,
    px: toFraction(clampLeft(left, b), axisOf(b, 'x')),
    py: toFraction(clampTop(top, b), axisOf(b, 'y')),
  };
}

/** Puts the box at a preset spot: one axis to a fraction, the other kept. */
export function presetBox(from: BoxPlacement, axis: 'x' | 'y', value: number): BoxPlacement {
  return axis === 'x' ? { ...from, px: clamp(value, 0, 1) } : { ...from, py: clamp(value, 0, 1) };
}

/** Keeps a placement read back from storage within its limits. */
export function sanePlacement(p: Partial<BoxPlacement> | null | undefined): BoxPlacement {
  const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
  return {
    // Fractions slightly outside 0 to 1 are how the box sits partly off the card.
    px: clamp(num(p?.px, DEFAULT_PLACEMENT.px), -8, 9),
    py: clamp(num(p?.py, DEFAULT_PLACEMENT.py), -8, 9),
    size: clamp(Math.round(num(p?.size, DEFAULT_PLACEMENT.size)), SIZE_MIN, SIZE_MAX),
    tilt: clamp(Math.round(num(p?.tilt, 0)), -TILT_MAX, TILT_MAX),
  };
}

/** True when a point on the card (card pixels) falls inside the tilted box. */
export function hitsBox(g: BoxGeometry, tilt: number, x: number, y: number, pad = 0): boolean {
  const cx = g.left + g.w / 2;
  const cy = g.top + g.h / 2;
  const a = (-tilt * Math.PI) / 180;
  const dx = x - cx;
  const dy = y - cy;
  const lx = dx * Math.cos(a) - dy * Math.sin(a);
  const ly = dx * Math.sin(a) + dy * Math.cos(a);
  return Math.abs(lx) <= g.w / 2 + pad && Math.abs(ly) <= g.h / 2 + pad;
}

/** Where the box's bottom-right corner (the resize handle) lands after the tilt. */
export function handlePoint(g: BoxGeometry, tilt: number): { x: number; y: number } {
  const cx = g.left + g.w / 2;
  const cy = g.top + g.h / 2;
  const a = (tilt * Math.PI) / 180;
  const dx = g.w / 2;
  const dy = g.h / 2;
  return {
    x: cx + dx * Math.cos(a) - dy * Math.sin(a),
    y: cy + dx * Math.sin(a) + dy * Math.cos(a),
  };
}
