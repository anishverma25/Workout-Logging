import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { EXERCISE_ALIASES } from '@/data/library/shares';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Sheet } from '@/components/ui/Sheet';
import { Skeleton } from '@/components/ui/States';
import { useExerciseCatalog, useProfile } from '@/data/hooks';
import { equipmentFits } from '@/domain/workout/equipment';
import {
  EMPTY_FILTERS,
  filterExercises,
  hasActiveFilters,
  recentExercises,
  type ExerciseFilters,
} from '@/domain/exercises/search';
import { pluralize } from '@/lib/format';
import type { MuscleGroup } from '@/domain/models/schemas';
import { useAccount } from '@/app/account';
import {
  adoptSharedExercises,
  loadSharedExercises,
  sharedAsExercise,
  useSharedExercises,
} from '@/app/sharedExercises';
import { db } from '@/data/db';
import { CustomExerciseSheet } from './CustomExerciseSheet';
import { ExerciseFilterChips, SearchField } from './ExerciseFilters';
import { ExerciseRow } from './ExerciseRow';

interface Props {
  open: boolean;
  onClose: () => void;
  title: string;
  /** multi: tick several, then add. single: one tap picks and closes (swapping). */
  mode: 'multi' | 'single';
  onPick: (exerciseIds: string[]) => void | Promise<void>;
  /** Exercises already present; shown as such but still pickable. */
  presentIds?: string[];
  confirmLabel?: (count: number) => string;
  /** Start filtered to this muscle (swapping an exercise for a similar one). */
  suggestMuscle?: MuscleGroup;
}

export function ExercisePicker(props: Props) {
  return props.open ? <PickerContent {...props} /> : null;
}

function PickerContent({
  onClose,
  title,
  mode,
  onPick,
  presentIds = [],
  confirmLabel = (n) => `Add ${pluralize(n, 'exercise')}`,
  suggestMuscle,
}: Props) {
  const catalog = useExerciseCatalog();
  const access = useProfile().data?.equipment ?? null;
  const [filters, setFilters] = useState<ExerciseFilters>(() =>
    suggestMuscle ? { ...EMPTY_FILTERS, muscle: suggestMuscle } : EMPTY_FILTERS,
  );
  const [selected, setSelected] = useState<string[]>([]);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const query = useDeferredValue(filters.query);

  // Exercises members added for everyone (December 2026), shown until used, then the person's own.
  const account = useAccount();
  const accountId = account.user?.id ?? 'device';
  const shared = useSharedExercises();
  useEffect(() => {
    void loadSharedExercises();
  }, []);
  const { exercises, memberIds } = useMemo(() => {
    const own = catalog.data?.exercises;
    if (!own) return { exercises: own, memberIds: new Set<string>() };
    const ids = new Set(own.map((e) => e.id));
    const names = new Set(own.map((e) => e.name.trim().toLowerCase()));
    const extra = shared
      .map((x) => sharedAsExercise(x, accountId))
      .filter((e) => !ids.has(e.id) && !names.has(e.name.toLowerCase()));
    return { exercises: [...own, ...extra], memberIds: new Set(extra.map((e) => e.id)) };
  }, [catalog.data, shared, accountId]);
  const results = useMemo(
    () => (exercises ? filterExercises(exercises, { ...filters, query }, EXERCISE_ALIASES) : []),
    [exercises, filters, query],
  );
  const recents = useMemo(
    () => (catalog.data ? recentExercises(catalog.data.exercises, catalog.data.usage, 6) : []),
    [catalog.data],
  );
  const showRecents = !hasActiveFilters(filters) && recents.length > 0;
  // Swapping (batch 13): what the person's equipment allows first, the rest after.
  const split = mode === 'single' && !!access && access !== 'full_gym';
  const fitting = split ? results.filter((e) => equipmentFits(e.equipment, access)) : results;
  const needsMore = split ? results.filter((e) => !equipmentFits(e.equipment, access)) : [];
  const present = new Set(presentIds);

  async function pick(ids: string[]) {
    if (ids.length === 0) return;
    setBusy(true);
    try {
      await onPick(await adoptSharedExercises(db, ids, shared, accountId));
      onClose();
    } finally {
      setBusy(false);
    }
  }

  const toggle = (id: string) => {
    if (mode === 'single') return void pick([id]);
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  };

  const row = (e: (typeof results)[number]) => (
    <li key={e.id}>
      <ExerciseRow
        exercise={e}
        selectable={mode === 'multi'}
        selected={selected.includes(e.id)}
        onSelect={() => toggle(e.id)}
        trailing={
          present.has(e.id) ? (
            <span className="text-sm text-faint">Current</span>
          ) : memberIds.has(e.id) ? (
            <span
              className="type-caption rounded-full bg-fill px-2 py-0.5 font-semibold text-text-2"
              data-member-exercise
            >
              Member
            </span>
          ) : undefined
        }
      />
    </li>
  );

  return (
    <>
      <Sheet
        open={!creating}
        onClose={onClose}
        title={title}
        size="lg"
        className="sm:h-[min(92dvh,52rem)]"
        footer={
          mode === 'multi' ? (
            <Button
              block
              size="lg"
              disabled={selected.length === 0 || busy}
              onClick={() => pick(selected)}
            >
              {selected.length === 0 ? 'Select exercises' : confirmLabel(selected.length)}
            </Button>
          ) : undefined
        }
      >
        <div className="sticky top-0 z-10 -mx-5 flex flex-col gap-3 bg-surface px-5 pb-3">
          <SearchField
            value={filters.query}
            onChange={(q) => setFilters((f) => ({ ...f, query: q }))}
          />
          <ExerciseFilterChips filters={filters} onChange={setFilters} />
        </div>

        {catalog.status === 'loading' ? <Skeleton className="h-64" /> : null}

        {showRecents ? (
          <section aria-labelledby="picker-recent" className="mb-4">
            <h3 id="picker-recent" className="mb-1 px-2 text-sm font-semibold text-faint">
              Recently used
            </h3>
            <ul>{recents.map(row)}</ul>
          </section>
        ) : null}

        {catalog.data ? (
          <section aria-labelledby="picker-all">
            <h3 id="picker-all" className="mb-1 px-2 text-sm font-semibold text-faint">
              {hasActiveFilters(filters)
                ? pluralize(results.length, 'match', 'matches')
                : 'All exercises'}
            </h3>
            {results.length > 0 ? (
              <>
                <ul>{fitting.map(row)}</ul>
                {needsMore.length > 0 ? (
                  <div data-needs-equipment>
                    <h3 className="mt-4 mb-1 px-2 text-sm font-semibold text-faint">
                      Needs other equipment
                    </h3>
                    <ul>{needsMore.map(row)}</ul>
                  </div>
                ) : null}
              </>
            ) : (
              <p className="px-2 py-6 text-muted">
                Nothing matches. Try fewer filters, or create it as your own exercise.
              </p>
            )}
          </section>
        ) : null}

        <button
          type="button"
          onClick={() => setCreating(true)}
          className="pressable chrome type-headline mt-3 flex h-13 w-full items-center gap-3 rounded-nested bg-surface-2 px-4 text-left text-text-1"
        >
          <Plus className="size-5" aria-hidden />
          {filters.query.trim() ? `Create “${filters.query.trim()}”` : 'Create your own exercise'}
        </button>
      </Sheet>

      <CustomExerciseSheet
        open={creating}
        onClose={() => setCreating(false)}
        initialName={filters.query.trim()}
        onSaved={(e) => {
          setCreating(false);
          // A new exercise goes straight in, with anything already ticked, so it is never left
          // waiting in a list that has just been cleared.
          void pick(mode === 'single' ? [e.id] : [...selected, e.id]);
          setFilters(EMPTY_FILTERS);
        }}
      />
    </>
  );
}
