import {
  boxGeometry,
  CARD_H,
  CARD_W,
  DEFAULT_PLACEMENT,
  FRAME_BOTTOM,
  FRAME_TOP,
  FRAME_X,
  handlePoint,
  hitsBox,
  moveBox,
  presetBox,
  resizeBox,
  sanePlacement,
} from './layout';

const W0 = 600;
const H0 = 500;

describe('story box layout', () => {
  it('starts at the bottom left of the safe frame at the confirmed size', () => {
    const g = boxGeometry(DEFAULT_PLACEMENT, W0, H0);
    expect(g.scale).toBeCloseTo(1.15, 5);
    expect(g.left).toBeCloseTo(FRAME_X, 5);
    expect(g.top + g.h).toBeCloseTo(FRAME_BOTTOM, 5);
    // Lower part of the card, never near the middle.
    expect(g.top + g.h / 2).toBeGreaterThan(CARD_H * 0.6);
  });

  it('keeps the default and every preset inside the safe frame, for every box that fits', () => {
    for (const w0 of [300, 460, 560, 650, 800]) {
      for (const h0 of [200, 400, 700, 1000]) {
        for (const size of [30, 60, 100, 140]) {
          for (const px of [0, 0.5, 1]) {
            for (const py of [0, 0.5, 1]) {
              const g = boxGeometry({ px, py, size, tilt: 0 }, w0, h0);
              const fits = g.w <= CARD_W - 2 * FRAME_X && g.h <= FRAME_BOTTOM - FRAME_TOP;
              if (!fits) continue;
              expect(g.left).toBeGreaterThanOrEqual(FRAME_X - 1e-6);
              expect(g.left + g.w).toBeLessThanOrEqual(CARD_W - FRAME_X + 1e-6);
              expect(g.top).toBeGreaterThanOrEqual(FRAME_TOP - 1e-6);
              expect(g.top + g.h).toBeLessThanOrEqual(FRAME_BOTTOM + 1e-6);
            }
          }
        }
      }
    }
  });

  it('centres a box bigger than the frame at the middle fraction', () => {
    const g = boxGeometry({ px: 0.5, py: 0.5, size: 220, tilt: 0 }, 900, 1500);
    expect(g.left + g.w / 2).toBeCloseTo(CARD_W / 2, 5);
    expect(g.top + g.h / 2).toBeCloseTo((FRAME_TOP + FRAME_BOTTOM) / 2, 5);
  });

  it('moves by exactly the dragged distance and back', () => {
    const a = boxGeometry(DEFAULT_PLACEMENT, W0, H0);
    const moved = boxGeometry(moveBox(DEFAULT_PLACEMENT, 40, -120, W0, H0), W0, H0);
    expect(moved.left - a.left).toBeCloseTo(40, 5);
    expect(moved.top - a.top).toBeCloseTo(-120, 5);
  });

  it('never grows past the card', () => {
    const g = boxGeometry({ ...DEFAULT_PLACEMENT, size: 220 }, W0, H0);
    expect(g.w).toBeLessThanOrEqual(CARD_W + 1e-6);
    expect(g.h).toBeLessThanOrEqual(CARD_H + 1e-6);
  });

  it('lets the box go partly off the card but keeps 15% on', () => {
    const far = moveBox(DEFAULT_PLACEMENT, -5000, 5000, W0, H0);
    const g = boxGeometry(far, W0, H0);
    expect(g.left).toBeCloseTo(-0.85 * g.w, 5);
    expect(g.top).toBeCloseTo(CARD_H - 0.15 * g.h, 5);
    const back = moveBox(far, 99999, -99999, W0, H0);
    const b = boxGeometry(back, W0, H0);
    expect(b.left).toBeCloseTo(CARD_W - 0.15 * b.w, 5);
    expect(b.top).toBeCloseTo(-0.85 * b.h, 5);
  });

  it('keeps the corner when resized by the handle and the middle when resized by the slider', () => {
    const a = boxGeometry(DEFAULT_PLACEMENT, W0, H0);
    const byCorner = boxGeometry(resizeBox(DEFAULT_PLACEMENT, 60, 'corner', W0, H0), W0, H0);
    expect(byCorner.left).toBeCloseTo(a.left, 5);
    expect(byCorner.top).toBeCloseTo(a.top, 5);
    const bySlider = boxGeometry(resizeBox(DEFAULT_PLACEMENT, 60, 'centre', W0, H0), W0, H0);
    expect(bySlider.left + bySlider.w / 2).toBeCloseTo(a.left + a.w / 2, 5);
    expect(bySlider.top + bySlider.h / 2).toBeCloseTo(a.top + a.h / 2, 5);
    expect(resizeBox(DEFAULT_PLACEMENT, 999, 'centre', W0, H0).size).toBe(220);
    expect(resizeBox(DEFAULT_PLACEMENT, 1, 'centre', W0, H0).size).toBe(30);
  });

  it('moves to presets and reads stored placements safely', () => {
    expect(presetBox(DEFAULT_PLACEMENT, 'y', 0.08).py).toBe(0.08);
    expect(sanePlacement(null)).toEqual(DEFAULT_PLACEMENT);
    expect(sanePlacement({ px: Number.NaN, size: 999, tilt: -40 })).toEqual({
      px: 0,
      py: 1,
      size: 220,
      tilt: -12,
    });
  });

  it('finds the box and its handle under a tilt', () => {
    const g = boxGeometry(DEFAULT_PLACEMENT, W0, H0);
    const cx = g.left + g.w / 2;
    const cy = g.top + g.h / 2;
    expect(hitsBox(g, 10, cx, cy)).toBe(true);
    expect(hitsBox(g, 10, cx + g.w, cy)).toBe(false);
    const h0 = handlePoint(g, 0);
    expect(h0.x).toBeCloseTo(g.left + g.w, 5);
    expect(h0.y).toBeCloseTo(g.top + g.h, 5);
    const h10 = handlePoint(g, 10);
    expect(hitsBox(g, 10, h10.x - 5, h10.y - 5)).toBe(true);
  });
});

describe('stored positions', () => {
  it('reads back every place the box can be dragged to without moving it', () => {
    for (const [w0, h0] of [
      [300, 200],
      [800, 1100],
    ] as const) {
      for (const [dx, dy] of [
        [-9e4, -9e4],
        [9e4, 9e4],
        [-9e4, 9e4],
        [9e4, -9e4],
      ] as const) {
        const p = moveBox(DEFAULT_PLACEMENT, dx, dy, w0, h0);
        expect(sanePlacement(JSON.parse(JSON.stringify(p)))).toEqual(p);
      }
    }
  });
});
