import type { BodyArea } from '@/domain/analytics/bodyMap';
import type { MaskGroup } from './realMasks';

/**
 * Where each body area of the app shows on the realistic body (December 2026). The outlines
 * have 14 groups; the app counts 17 areas. Traps are the "upper back" outline (from the front
 * they are the slope between neck and shoulder); the app's "Lats and upper back" lights the lats
 * fully and the rhomboid and mid-trap region at 60%. Adductors, shins and neck have no outline
 * on these drawings: they stay in the list under the map, never painted somewhere wrong.
 */
const AREA_GROUPS: Record<BodyArea, [MaskGroup, number][]> = {
  chest: [['chest', 1]],
  deltoids: [['shoulders', 1]],
  trapezius: [['upper_back', 1]],
  'upper-back': [
    ['lats', 1],
    ['upper_back', 0.6],
  ],
  'lower-back': [['lower_back', 1]],
  biceps: [['biceps', 1]],
  triceps: [['triceps', 1]],
  forearm: [['forearms', 1]],
  abs: [['abs', 1]],
  obliques: [['obliques', 1]],
  quadriceps: [['quads', 1]],
  hamstring: [['hamstrings', 1]],
  gluteal: [['glutes', 1]],
  calves: [['calves', 1]],
  adductors: [],
  tibialis: [],
  neck: [],
};

/**
 * How strongly each outline is tinted, 0 to 1, from the sets per area: each area against the
 * most trained one, and an outline takes its strongest area.
 */
export function groupHeat(sets: Map<BodyArea, number>, minSets = 0.5): Map<MaskGroup, number> {
  const top = Math.max(0, ...[...sets.values()].filter((v) => v >= minSets));
  const out = new Map<MaskGroup, number>();
  if (top <= 0) return out;
  for (const [area, v] of sets) {
    if (v < minSets) continue;
    for (const [group, weight] of AREA_GROUPS[area]) {
      const t = (v / top) * weight;
      if (t > (out.get(group) ?? 0)) out.set(group, t);
    }
  }
  return out;
}

/** Areas that have no outline on the realistic body. */
export const UNDRAWN_AREAS = (Object.keys(AREA_GROUPS) as BodyArea[]).filter(
  (a) => AREA_GROUPS[a].length === 0,
);
