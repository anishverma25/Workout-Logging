import { useId, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Chips, MultiChips, TextArea, TextField } from '@/components/ui/Fields';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Sheet } from '@/components/ui/Sheet';
import { readableError } from '@/lib/errors';
import { useToast } from '@/components/ui/Toast';
import { db } from '@/data/db';
import { Switch } from '@/components/kit';
import { shareExercise, ShareExerciseError } from '@/app/sharedExercises';
import { useAccount } from '@/app/account';
import { EXERCISE_GROUPS, GROUP_FOR_LEGACY, legacyMuscles } from '@/domain/muscles/custom';
import { useLiveData } from '@/data/hooks';
import {
  createCustomExercise,
  exerciseDependents,
  updateCustomExercise,
} from '@/data/repositories/exercises';
import {
  CATEGORY_LABELS,
  EQUIPMENT_LABELS,
  LOAD_MODE_LABELS,
  TRACKING_HINTS,
  TRACKING_LABELS,
} from '@/domain/models/labels';
import {
  Equipment,
  TrackingType,
  type CustomExerciseInput,
  type Exercise,
} from '@/domain/models/schemas';

interface Props {
  open: boolean;
  onClose: () => void;
  /** Edit this exercise; create a new one when absent. */
  exercise?: Exercise | null;
  /** Prefill the name, for example from a search that found nothing. */
  initialName?: string;
  onSaved?: (exercise: Exercise) => void;
}

const blank = (name = ''): CustomExerciseInput => ({
  name,
  primaryMuscle: 'chest',
  secondaryMuscles: [],
  primaryGroup: 'pecs',
  secondaryGroups: [],
  equipment: 'barbell',
  category: 'compound',
  trackingType: 'weight_reps',
  loadMode: 'total',
  instructions: '',
});

const fromExercise = (e: Exercise): CustomExerciseInput => ({
  name: e.name,
  primaryMuscle: e.primaryMuscle,
  secondaryMuscles: e.secondaryMuscles,
  equipment: e.equipment,
  category: e.category,
  trackingType: e.trackingType,
  loadMode: e.loadMode,
  instructions: e.instructions ?? '',
  // Exercises saved before December 2026 had only the 12 groups: start from the nearest one.
  primaryGroup: e.primaryGroup ?? GROUP_FOR_LEGACY[e.primaryMuscle],
  secondaryGroups:
    e.secondaryGroups ??
    e.secondaryMuscles.map((m) => GROUP_FOR_LEGACY[m]).filter((g) => g !== 'cardio'),
});

/** The muscle groups by body region, in the order of the body (chest first, neck last). */
const REGIONS = [...new Set(EXERCISE_GROUPS.map((g) => g.region))].map((region) => ({
  region,
  options: EXERCISE_GROUPS.filter((g) => g.region === region).map((g) => ({
    value: g.id,
    label: g.label,
  })),
}));

/** Form state lives in the open sheet only, so each opening starts from the current values. */
export function CustomExerciseSheet(props: Props) {
  return props.open ? <CustomExerciseForm {...props} /> : null;
}

function CustomExerciseForm({ onClose, exercise, initialName, onSaved }: Props) {
  const toast = useToast();
  const [form, setForm] = useState<CustomExerciseInput>(() =>
    exercise ? fromExercise(exercise) : blank(initialName),
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [forEveryone, setForEveryone] = useState(false);
  const signedIn = useAccount().status === 'signedIn';
  const shareLabel = useId();
  const editing = !!exercise;

  const deps = useLiveData(
    async () => (exercise ? exerciseDependents(db, exercise.id) : null),
    [exercise?.id],
  );
  const trackingLocked = editing && (deps.data?.loggedSets ?? 0) > 0;
  const set = <K extends keyof CustomExerciseInput>(key: K, value: CustomExerciseInput[K]) =>
    setForm((f) => ({ ...f, [key]: value }));
  // The detailed groups decide the 12-group fields older app versions read.
  const setGroups = (primary: string, secondary: string[]) => {
    const sec = [...new Set(secondary)].filter((g) => g !== primary && g !== 'cardio');
    setForm((f) => ({
      ...f,
      primaryGroup: primary,
      secondaryGroups: sec,
      ...legacyMuscles(primary, sec),
    }));
  };
  const pickPrimary = (g: string) => setGroups(g, form.secondaryGroups ?? []);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const saved = editing
        ? await updateCustomExercise(db, exercise.id, form)
        : await createCustomExercise(db, form);
      let note = editing ? 'Exercise updated' : `${saved.name} added to your exercises`;
      if (forEveryone) {
        try {
          const { existing } = await shareExercise(saved);
          note = existing
            ? `${note}. The library already has an exercise named ${saved.name}.`
            : `${note}, and to the library for everyone.`;
        } catch (e) {
          note = `${note}. ${e instanceof ShareExerciseError ? e.message : 'It could not be added for everyone.'}`;
        }
      }
      toast(note);
      onSaved?.(saved);
      onClose();
    } catch (err) {
      setError(readableError(err));
    } finally {
      setBusy(false);
    }
  }

  const weightTracked =
    form.trackingType !== 'duration' &&
    form.trackingType !== 'distance' &&
    form.trackingType !== 'bodyweight_reps';

  return (
    <Sheet
      open
      onClose={onClose}
      size="lg"
      title={editing ? 'Edit exercise' : 'New exercise'}
      description={
        editing
          ? 'Changes apply everywhere this exercise is used. Logged workouts keep the name they were logged with.'
          : 'Your own exercise, tracked just like the built-in ones.'
      }
      footer={
        <div className="flex items-center justify-between gap-3">
          {error ? (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          ) : (
            <span />
          )}
          <Button onClick={save} disabled={busy || form.name.trim().length < 2}>
            {editing ? 'Save changes' : 'Create exercise'}
          </Button>
        </div>
      }
    >
      <form
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <TextField
          label="Name"
          value={form.name}
          maxLength={80}
          autoComplete="off"
          onChange={(e) => set('name', e.target.value)}
          placeholder="For example, landmine press"
        />

        <fieldset className="flex flex-col gap-3" data-primary-groups>
          <legend className="mb-2 text-sm font-medium text-muted">Main muscle</legend>
          {REGIONS.map((r) => (
            <div key={r.region}>
              <p className="type-caption mb-1.5 text-text-2">{r.region}</p>
              <Chips
                label={`Main muscle, ${r.region}`}
                options={r.options}
                value={
                  r.options.some((o) => o.value === form.primaryGroup) ? form.primaryGroup! : null
                }
                onChange={(g) => g && pickPrimary(g)}
              />
            </div>
          ))}
        </fieldset>

        <fieldset className="flex flex-col gap-3" data-secondary-groups>
          <legend className="mb-2 text-sm font-medium text-muted">
            Also works <span className="font-normal text-faint">(optional)</span>
          </legend>
          {REGIONS.filter((r) => r.region !== 'Cardio').map((r) => (
            <div key={r.region}>
              <p className="type-caption mb-1.5 text-text-2">{r.region}</p>
              <MultiChips<string>
                label={`Also works, ${r.region}`}
                options={r.options.filter((o) => o.value !== form.primaryGroup)}
                value={(form.secondaryGroups ?? []).filter((g) =>
                  r.options.some((o) => o.value === g),
                )}
                onChange={(v) =>
                  setGroups(form.primaryGroup!, [
                    ...(form.secondaryGroups ?? []).filter(
                      (g) => !r.options.some((o) => o.value === g),
                    ),
                    ...v,
                  ])
                }
              />
            </div>
          ))}
          <p className="text-sm text-faint">
            Muscle workload counts a working set as 1 for the main muscle and 0.5 for each one it
            also works.
          </p>
        </fieldset>

        <fieldset>
          <legend className="mb-2 text-sm font-medium text-muted">Equipment</legend>
          <Chips
            label="Equipment"
            options={Equipment.options.map((e) => ({ value: e, label: EQUIPMENT_LABELS[e] }))}
            value={form.equipment}
            onChange={(e) => e && set('equipment', e)}
            className="sm:flex-wrap"
          />
        </fieldset>

        <div className="flex flex-col gap-2">
          <span className="text-sm font-medium text-muted">Type</span>
          <SegmentedControl
            block
            label="Exercise type"
            value={form.category}
            options={(['compound', 'isolation'] as const).map((c) => ({
              value: c,
              label: CATEGORY_LABELS[c],
            }))}
            onChange={(c) => set('category', c)}
          />
        </div>

        <fieldset disabled={trackingLocked} className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-medium text-muted">How it is tracked</legend>
          <Chips
            label="Tracking type"
            options={TrackingType.options.map((t) => ({ value: t, label: TRACKING_LABELS[t] }))}
            value={form.trackingType}
            onChange={(t) => t && set('trackingType', t)}
            className="sm:flex-wrap"
          />
          <p className="text-sm text-faint">
            {trackingLocked
              ? 'Locked because sets are already logged with this exercise. Changing it would change what those numbers mean.'
              : TRACKING_HINTS[form.trackingType]}
          </p>
          {weightTracked ? (
            <div className="mt-2 flex flex-col gap-2">
              <span className="text-sm font-medium text-muted">Load you enter</span>
              <SegmentedControl
                block
                label="Load you enter"
                value={form.loadMode}
                options={(['total', 'per_hand'] as const).map((m) => ({
                  value: m,
                  label: LOAD_MODE_LABELS[m],
                }))}
                onChange={(m) => !trackingLocked && set('loadMode', m)}
              />
              <p className="text-sm text-faint">
                Per dumbbell or side: you log one dumbbell, and volume counts both.
              </p>
            </div>
          ) : null}
        </fieldset>

        <TextArea
          label="Instructions (optional)"
          value={form.instructions ?? ''}
          maxLength={1000}
          onChange={(e) => set('instructions', e.target.value)}
          placeholder="Setup and cues you want to remember"
        />

        {signedIn ? (
          <div
            className="flex items-start gap-3 rounded-nested bg-surface-2 px-4 py-3"
            data-share-exercise
          >
            <div className="min-w-0 flex-1">
              <p id={shareLabel} className="type-headline text-text-1">
                Add it to the library for everyone
              </p>
              <p className="type-caption mt-0.5 text-text-2">
                Anyone can then find it and add it to their routines. Your name is never shown.
              </p>
            </div>
            <Switch checked={forEveryone} onChange={setForEveryone} aria-labelledby={shareLabel} />
          </div>
        ) : null}
      </form>
    </Sheet>
  );
}
