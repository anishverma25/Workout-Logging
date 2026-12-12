import type { CycleDayData, CycleSymptom } from '@/domain/models/schemas';

/**
 * Each symptom's own level (December 2026): a mild headache and strong back pain on the same
 * day. Days saved before this have no `symptomLevels`; their symptoms take the day's level.
 */
export type SymptomStrength = 'mild' | 'strong';
export type SymptomLevels = Partial<Record<CycleSymptom, SymptomStrength>>;

/** How strong one symptom was on a day, or null when she did not have it. */
export function levelOf(
  d: CycleDayData | undefined | null,
  s: CycleSymptom,
): SymptomStrength | null {
  if (!d || !(d.symptoms ?? []).includes(s)) return null;
  const own = (d.symptomLevels as SymptomLevels | undefined)?.[s];
  if (own === 'mild' || own === 'strong') return own;
  return d.overall === 'strong' ? 'strong' : 'mild';
}

/** Every symptom of the day with its level, for days old and new. */
export function levelsOf(d: CycleDayData | undefined | null): SymptomLevels {
  const out: SymptomLevels = {};
  for (const s of d?.symptoms ?? []) out[s] = levelOf(d, s) ?? 'mild';
  return out;
}

/** The strongest level among the symptoms, or null with none. */
export function strongestOf(levels: SymptomLevels): SymptomStrength | null {
  const v = Object.values(levels);
  if (v.includes('strong')) return 'strong';
  return v.length ? 'mild' : null;
}

/**
 * One tap on a symptom. It starts at the level she chose above (Mild or Strong), a second tap
 * switches it to the other level, a third takes it off.
 */
export function tapSymptom(
  levels: SymptomLevels,
  s: CycleSymptom,
  chosen: SymptomStrength,
): SymptomLevels {
  const next = { ...levels };
  const now = next[s];
  if (!now) next[s] = chosen;
  else if (now === chosen) next[s] = chosen === 'mild' ? 'strong' : 'mild';
  else delete next[s];
  return next;
}

/** Choosing Mild for the day makes any Strong symptom Mild, so the two never disagree. */
export function capAt(levels: SymptomLevels, chosen: SymptomStrength): SymptomLevels {
  if (chosen === 'strong') return levels;
  const next: SymptomLevels = {};
  for (const [s, l] of Object.entries(levels) as [CycleSymptom, SymptomStrength][])
    next[s] = l === 'strong' ? 'mild' : l;
  return next;
}

/** The day's overall level: what she chose, raised to her strongest symptom. */
export function overallOf(
  chosen: 'none' | 'mild' | 'strong' | null,
  levels: SymptomLevels,
): 'none' | 'mild' | 'strong' | null {
  if (chosen === 'none' || chosen === null) return chosen;
  return strongestOf(levels) === 'strong' ? 'strong' : chosen;
}
