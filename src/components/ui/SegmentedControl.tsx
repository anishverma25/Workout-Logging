import { cn } from '@/lib/cn';

interface Option<T extends string> {
  value: T;
  label: string;
}

interface SegmentedControlProps<T extends string> {
  label: string;
  value: T;
  options: Option<T>[];
  onChange: (value: T) => void;
  /** Fill the row with equal segments (forms). Default: as wide as the labels. */
  block?: boolean;
}

/**
 * The iOS segmented control. A label never wraps onto a second line inside a segment (December
 * 2026: "One dumbbell or side (volume counts both)" broke the custom exercise sheet); keep
 * labels to a word or two and explain the rest under the control. `devices.spec.ts` fails on
 * any segment whose text wraps.
 */
export function SegmentedControl<T extends string>({
  label,
  value,
  options,
  onChange,
  block,
}: SegmentedControlProps<T>) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn(
        'chrome max-w-full gap-0.5 rounded-[0.5625rem] bg-fill p-0.5',
        block ? 'flex w-full' : 'inline-flex',
      )}
      data-segmented
    >
      {options.map((opt) => {
        const selected = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(opt.value)}
            className={cn(
              'type-meta tabular h-8 rounded-[0.4375rem] font-semibold whitespace-nowrap transition-colors duration-[var(--dur-press)]',
              block ? 'min-w-0 flex-1 px-2' : 'min-w-14 px-4',
              // UI v3 (G7): the iOS segmented control.
              selected
                ? 'bg-seg-selected text-text-1 shadow-[0_1px_3px_rgb(0_0_0/0.3)]'
                : 'text-text-1',
            )}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
