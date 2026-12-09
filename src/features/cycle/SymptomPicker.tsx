import { Check } from 'lucide-react';
import type { CycleSymptom } from '@/domain/models/schemas';
import { cn } from '@/lib/cn';
import { SYMPTOM_LABEL } from './copy';

export type SymptomLevel = 'none' | 'mild' | 'strong';

const LEVELS: { value: SymptomLevel; label: string }[] = [
  { value: 'none', label: 'None' },
  { value: 'mild', label: 'Mild' },
  { value: 'strong', label: 'Strong' },
];

/** Each level's colour, for the chosen button, its dot and the chips picked under it. */
const TONE: Record<SymptomLevel, { solid: string; dot: string; chip: string }> = {
  none: {
    solid: 'bg-fill text-text-1 ring-1 ring-inset ring-text-3',
    dot: 'bg-text-3',
    chip: 'bg-lime-dim text-lime ring-1 ring-inset ring-lime/50',
  },
  mild: {
    solid: 'bg-symptom-mild text-on-symptom-mild',
    dot: 'bg-symptom-mild',
    chip: 'bg-symptom-mild-dim text-symptom-mild ring-1 ring-inset ring-symptom-mild/55',
  },
  strong: {
    solid: 'bg-symptom-strong text-on-symptom-strong',
    dot: 'bg-symptom-strong',
    chip: 'bg-symptom-strong-dim text-symptom-strong ring-1 ring-inset ring-symptom-strong/55',
  },
};

/**
 * How she feels: None, Mild or Strong, each in its own colour, then the symptoms (shown once
 * she picks Mild or Strong) in that same colour, so a Mild day and a Strong day look different
 * at a glance. Used by the day sheet and the workout check-in.
 */
export function SymptomPicker({
  level,
  onLevel,
  symptoms,
  onToggle,
  order,
  usualCount = 0,
  label = 'Symptoms today',
}: {
  level: SymptomLevel | null;
  onLevel: (l: SymptomLevel) => void;
  symptoms: CycleSymptom[];
  onToggle: (s: CycleSymptom) => void;
  /** Chips in this order (her usual ones first). */
  order: readonly CycleSymptom[];
  /** How many at the front are her usual ones, for the hint. */
  usualCount?: number;
  label?: string;
}) {
  const tone = level ? TONE[level] : null;
  return (
    <div className="flex flex-col gap-3" data-symptom-picker>
      <div role="radiogroup" aria-label={label} className="grid grid-cols-3 gap-2">
        {LEVELS.map((l) => {
          const on = level === l.value;
          return (
            <button
              key={l.value}
              type="button"
              role="radio"
              aria-checked={on}
              data-level={l.value}
              onClick={() => onLevel(l.value)}
              className={cn(
                'pressable chrome type-subhead inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-3 font-semibold transition-colors',
                on ? TONE[l.value].solid : 'bg-surface-2 text-text-1',
              )}
            >
              {on ? null : (
                <span
                  aria-hidden
                  className={cn('size-2 shrink-0 rounded-full', TONE[l.value].dot)}
                />
              )}
              {l.label}
            </button>
          );
        })}
      </div>
      {level === 'mild' || level === 'strong' ? (
        <div className="flex flex-col gap-2">
          <div role="group" aria-label="Symptoms" className="flex flex-wrap gap-2">
            {order.map((s) => {
              const on = symptoms.includes(s);
              return (
                <button
                  key={s}
                  type="button"
                  aria-pressed={on}
                  data-symptom={s}
                  onClick={() => onToggle(s)}
                  className={cn(
                    'pressable chrome type-subhead inline-flex min-h-11 items-center gap-1.5 rounded-full px-4 font-semibold transition-colors',
                    on && tone ? tone.chip : 'bg-surface-2 text-text-1',
                  )}
                >
                  {on ? <Check className="size-4 shrink-0" aria-hidden /> : null}
                  {SYMPTOM_LABEL[s]}
                </button>
              );
            })}
          </div>
          {usualCount > 0 ? (
            <p className="type-meta text-text-3">Your usual ones are first.</p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
