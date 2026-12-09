import { describe, expect, it } from 'vitest';
import type { CycleDayData, CycleEntry, HealthContext, HealthContextData } from '../models/schemas';
import { addDaysKey } from './cycles';
import { protectTrend } from './protect';

let n = 0;
const at = '2026-01-01T10:00:00.000Z';
const id = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;
const day = (date: string, data: CycleDayData): CycleEntry => ({
  id: id(),
  date,
  data,
  createdAt: at,
  updatedAt: at,
  deletedAt: null,
  origin: 'user',
});
const ctxRow = (data: HealthContextData): HealthContext => ({
  id: id(),
  effectiveFrom: '2025-01-01',
  data,
  createdAt: at,
  updatedAt: at,
  deletedAt: null,
  origin: 'user',
});
const regular: HealthContextData = { context: 'regular', statedLength: '26_30' };

const FIRST = '2026-01-10';
const starts = [0, 28, 56, 84, 112].map((d) => addDaysKey(FIRST, d));
const entries = starts.flatMap((s) => [
  day(s, { periodStart: true }),
  day(addDaysKey(s, 4), { periodEnd: true }),
]);

/** A flat 64 kg with a 1 kg bump on the 4 days before each start (and before the next one). */
function weighIns(until: string, nextStart = addDaysKey(starts.at(-1)!, 28)) {
  const all = [...starts, nextStart];
  const out: { id: string; measuredAt: string; weightKg: number }[] = [];
  for (let d = addDaysKey(FIRST, -20); d <= until; d = addDaysKey(d, 1)) {
    const bump = all.some((s) => d >= addDaysKey(s, -4) && d < s) ? 1 : 0;
    const wobble = ((d.charCodeAt(9) % 3) - 1) * 0.05;
    out.push({ id: d, measuredAt: `${d}T07:00:00.000Z`, weightKg: 64 + bump + wobble });
  }
  return out;
}

describe('protectTrend', () => {
  it('leaves out her window around every logged start once it is hers', () => {
    const today = addDaysKey(starts.at(-1)!, 10);
    const r = protectTrend(weighIns(today), entries, [ctxRow(regular)], today);
    expect(r.window?.established).toBe(true);
    expect(r.window!.from).toBeLessThanOrEqual(-3);
    expect(r.window!.to).toBeLessThan(0);
    // Every bump day is left out, and nothing far from a start.
    for (const s of starts.slice(1))
      for (let o = -4; o < 0; o++) expect(r.left.map((w) => w.id)).toContain(addDaysKey(s, o));
    expect(r.left.map((w) => w.id)).not.toContain(addDaysKey(starts[2]!, 10));
  });

  it('leaves out the days before a predicted start, never days after it', () => {
    const next = addDaysKey(starts.at(-1)!, 28);
    const today = addDaysKey(next, -2);
    const r = protectTrend(weighIns(today), entries, [ctxRow(regular)], today);
    const ids = r.left.map((w) => w.id);
    expect(ids).toContain(addDaysKey(next, -3));
    expect(ids).toContain(today);
    expect(ids).not.toContain(addDaysKey(next, -15));
  });

  it('leaves nothing out when the module is off, or before three cycles', () => {
    const today = addDaysKey(starts.at(-1)!, 10);
    const off = protectTrend(weighIns(today), entries, [ctxRow({ ...regular, off: true })], today);
    expect(off.left).toEqual([]);
    const early = addDaysKey(starts[1]!, 10);
    const r = protectTrend(
      weighIns(early),
      entries.filter((e) => e.date <= early),
      [ctxRow(regular)],
      early,
    );
    expect(r.left).toEqual([]);
  });

  it('leaves nothing out for a flat weight with no bump', () => {
    const today = addDaysKey(starts.at(-1)!, 10);
    const flat = weighIns(today).map((w) => ({ ...w, weightKg: 64 }));
    expect(protectTrend(flat, entries, [ctxRow(regular)], today).left).toEqual([]);
  });
});
