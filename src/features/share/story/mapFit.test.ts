import { boxGeometry, FRAME_BOTTOM, FRAME_TOP, FRAME_X, CARD_W } from '@/domain/share/layout';
import type { MapArt } from './mapArt';
import { fittedMapPlacement, mapBoxSize } from './render';

const art = { aspect: 0.42 } as MapArt;

describe('an untouched muscle map on a story card', () => {
  it('never covers the stats and stays in the safe frame, wherever the stats are', () => {
    const { w0, h0 } = mapBoxSize(art);
    for (const sh of [300, 500, 700, 900]) {
      for (const py of [0, 0.3, 0.6, 1]) {
        const stats = boxGeometry({ px: 0, py, size: 100, tilt: 0 }, 600, sh / 1.15);
        const m = boxGeometry(fittedMapPlacement(art, stats), w0, h0);
        const apart = m.top + m.h <= stats.top || stats.top + stats.h <= m.top;
        expect(apart).toBe(true);
        expect(m.top).toBeGreaterThanOrEqual(FRAME_TOP - 1e-6);
        expect(m.top + m.h).toBeLessThanOrEqual(FRAME_BOTTOM + 1e-6);
        expect(m.left).toBeGreaterThanOrEqual(FRAME_X - 1e-6);
        expect(m.left + m.w).toBeLessThanOrEqual(CARD_W - FRAME_X + 1e-6);
      }
    }
  });

  it('keeps its full size when there is room', () => {
    const stats = boxGeometry({ px: 0, py: 1, size: 100, tilt: 0 }, 600, 300);
    expect(fittedMapPlacement(art, stats).size).toBe(100);
  });
});
