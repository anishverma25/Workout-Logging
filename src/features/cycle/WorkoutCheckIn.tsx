import { levelsOf, overallOf, type SymptomLevels } from '@/domain/cycle/levels';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { AlertTriangle, Check, Droplet, HeartPulse, X } from 'lucide-react';
import {
  BottomSheet,
  IconButton as KitIconButton,
  OptionCard,
  PrimaryButton,
  SecondaryButton,
  TextButton,
} from '@/components/kit';
import { useToast } from '@/components/ui/Toast';
import { db } from '@/data/db';
import { useLiveData, useProfile } from '@/data/hooks';
import { exerciseIdFor, SYSTEM_EXERCISE_KEYS, SYSTEM_EXERCISES } from '@/data/library/exercises';
import { applyCheckIn, checkInUndo, undoCheckIn } from '@/data/repositories/cycleSession';
import { logCycleDay } from '@/data/repositories/health';
import { daysByDate } from '@/domain/cycle/cycles';
import { heavyFlowDay, URGENT_TEXT } from '@/domain/cycle/flags';
import { headsUpAnswers, headsUpToday } from '@/domain/cycle/headsUp';
import {
  changeCount,
  changesFor,
  isUrgent,
  offersFor,
  OPTION_LABEL,
  planExercises,
  plannedWorkingSets,
  type SessionChanges,
  type SessionOption,
} from '@/domain/cycle/options';
import {
  pastChoice,
  pastChoiceLine,
  sessionRecords,
  type SessionRecord,
} from '@/domain/cycle/profile';
import type { CycleDayData, CycleSymptom } from '@/domain/models/schemas';
import type { WorkoutView } from '@/data/repositories/workoutView';
import { equipmentFits } from '@/domain/workout/equipment';
import { haptic } from '@/lib/haptics';
import { cn } from '@/lib/cn';
import { SYMPTOM_LABEL } from './copy';
import { SymptomPicker, type SymptomLevel } from './SymptomPicker';
import { symptomOrder } from './symptomOrder';
import { useCycle } from './useCycle';

/**
 * The check-in on a hard day (plan "Macrotrophy for women", section 8.2, pass 1B): one slim row
 * at the top of the workout for women who track their cycle, opening a sheet with how she feels,
 * then options matched to what she ticked. Only sets not yet done change, Undo puts them back
 * exactly, and Keep my plan is always there. Started only by her, never by the calendar.
 */

const KEY_BY_ID = new Map(SYSTEM_EXERCISE_KEYS.map((k) => [exerciseIdFor(k), k]));
const LIBRARY = new Map(SYSTEM_EXERCISES.map((e) => [e.id, e]));

export function WorkoutCheckIn({
  view,
  doneSets,
  first = false,
}: {
  view: WorkoutView;
  doneSets: number;
  /** No readiness row above it: it takes that row's space from the header. */
  first?: boolean;
}) {
  const cycle = useCycle();
  const [open, setOpen] = useState(false);
  const [hidden, setHidden] = useState(false);
  const toast = useToast();
  const workoutId = view.workout.id;
  const undo = useLiveData(() => checkInUndo(db, workoutId), [workoutId]);
  const today = cycle.today;
  const day = useMemo(() => daysByDate(cycle.entries).get(today), [cycle.entries, today]);
  const record = useMemo(
    () =>
      ((day as { sessions?: SessionRecord[] } | undefined)?.sessions ?? []).find(
        (r) => r && r.workoutId === workoutId,
      ) ?? null,
    [day, workoutId],
  );

  const ctx = cycle.context;
  const eligible =
    cycle.on &&
    !!ctx &&
    ctx.context !== 'pregnant' &&
    (cycle.periods.length > 0 || !!ctx.lastStart || !!day);
  if (!eligible || cycle.loading) return null;
  const answered = !!record || !!day?.overall;
  // Like the readiness row: offered before the first set, kept once she has answered.
  if (hidden || (doneSets > 0 && !answered)) return null;

  const plannedLighter =
    headsUpToday(headsUpAnswers(daysByDate(cycle.entries)), today)?.kind === 'lighter';
  const question = plannedLighter
    ? 'You planned this lighter. Choose how?'
    : cycle.discreet
      ? 'Symptoms today?'
      : 'Period symptoms today?';
  const chosen = record?.options.filter((o) => o !== 'keep') ?? [];
  const status = !answered
    ? question
    : chosen.length
      ? `Eased: ${chosen.map((o) => OPTION_LABEL[o]).join(', ')}`
      : day?.overall === 'none'
        ? 'No symptoms today'
        : 'Check-in saved';

  async function doUndo() {
    const ok = await undoCheckIn(db, workoutId);
    if (ok) {
      haptic('medium');
      toast('Your plan is back as it was');
    }
  }

  return (
    <>
      <div
        className={cn(
          'flex min-h-12 items-center gap-3 rounded-card bg-surface py-2 pr-2 pl-4',
          first ? 'mt-4' : 'mt-2',
        )}
        data-cycle-checkin-row
      >
        <span className="type-subhead flex min-w-0 flex-1 items-center gap-2 text-text-1">
          {answered ? (
            <Check className="size-4 shrink-0 text-lime" aria-hidden />
          ) : cycle.discreet ? (
            <HeartPulse className="size-4 shrink-0 text-text-2" aria-hidden />
          ) : (
            <Droplet className="size-4 shrink-0 text-symptom-strong" aria-hidden />
          )}
          <span className="min-w-0 truncate">{status}</span>
        </span>
        {undo.data ? (
          <TextButton small onClick={() => void doUndo()} data-cycle-undo>
            Undo
          </TextButton>
        ) : null}
        {undo.data ? null : (
          <TextButton small onClick={() => setOpen(true)} data-cycle-checkin-open>
            {answered ? 'Edit' : 'Answer'}
          </TextButton>
        )}
        {answered ? null : (
          <KitIconButton
            label="Skip this check-in"
            icon={<X />}
            size={32}
            className="bg-transparent text-text-3"
            onClick={() => setHidden(true)}
          />
        )}
      </div>
      <BottomSheet
        open={open}
        onClose={() => setOpen(false)}
        title={cycle.discreet ? 'How you feel today' : 'Your period today'}
        subtitle="Optional. Only sets you haven’t done can change."
        tall
      >
        {open ? (
          <CheckInForm
            view={view}
            day={day}
            initialLevel={(record?.level ?? day?.overall ?? null) as SymptomLevel | null}
            initialLevels={record ? levelsFromRecord(record, day) : levelsOf(day)}
            bleeding={!!cycle.current || !!day?.flow}
            onDone={() => setOpen(false)}
          />
        ) : null}
      </BottomSheet>
    </>
  );
}

/** A saved check-in's symptoms with their levels: the day's own levels, else the check-in's. */
function levelsFromRecord(
  record: { level?: string; symptoms?: CycleSymptom[] },
  day: CycleDayData | undefined,
): SymptomLevels {
  const fromDay = levelsOf(day);
  const out: SymptomLevels = {};
  for (const s of record.symptoms ?? [])
    out[s] = fromDay[s] ?? (record.level === 'strong' ? 'strong' : 'mild');
  return out;
}

function CheckInForm({
  view,
  day,
  initialLevel,
  initialLevels,
  bleeding,
  onDone,
}: {
  view: WorkoutView;
  day: CycleDayData | undefined;
  initialLevel: SymptomLevel | null;
  initialLevels: SymptomLevels;
  bleeding: boolean;
  onDone: () => void;
}) {
  const cycle = useCycle();
  const profile = useProfile();
  const toast = useToast();
  const navigate = useNavigate();
  const [step, setStep] = useState<'feel' | 'options'>('feel');
  const [level, setLevel] = useState<SymptomLevel | null>(initialLevel);
  const [levels, setLevels] = useState<SymptomLevels>(initialLevels);
  const symptoms = useMemo(() => Object.keys(levels) as CycleSymptom[], [levels]);
  const [heavy, setHeavy] = useState(heavyFlowDay(day));
  const [picked, setPicked] = useState<SessionOption[]>([]);
  const [skipSwaps, setSkipSwaps] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const chips = useMemo(
    () => symptomOrder(cycle.entries, cycle.periods, cycle.context),
    [cycle.entries, cycle.periods, cycle.context],
  );
  const records = useMemo(() => sessionRecords(daysByDate(cycle.entries)), [cycle.entries]);
  // Working sets done in each earlier checked-in workout, for "finished all 18 sets".
  const done = useLiveData(async () => {
    const ids = [...new Set(records.map((r) => r.workoutId))];
    const out = new Map<string, number>();
    for (const id of ids) {
      const w = await db.workouts.get(id);
      if (!w || w.deletedAt !== null || w.status !== 'completed') continue;
      const sets = await db.sets.where('workoutId').equals(id).toArray();
      out.set(
        id,
        sets.filter((s) => s.deletedAt === null && s.completedAt !== null && s.setType !== 'warmup')
          .length,
      );
    }
    return out;
  }, [records]);

  const checkIn = {
    level: overallOf(level, levels) === 'strong' ? ('strong' as const) : ('mild' as const),
    symptoms,
    heavyFlow: heavy,
    levels,
  };
  const urgent = isUrgent(checkIn);
  const past = useMemo(
    () => (done.data ? pastChoice(records, symptoms, (id) => done.data!.get(id) ?? null) : null),
    [done.data, records, symptoms],
  );
  const offers = offersFor(checkIn, past?.option ?? null);

  const exercises = useMemo(
    () =>
      planExercises(
        view.exercises.map((e) => e.workoutExercise),
        view.exercises.flatMap((e) => e.sets),
        (id) => KEY_BY_ID.get(id) ?? null,
      ),
    [view.exercises],
  );
  const equipment = profile.data?.equipment ?? null;
  const changes: SessionChanges = useMemo(() => {
    const all = changesFor(picked, exercises, symptoms, (key) => {
      const id = exerciseIdFor(key);
      const e = id ? LIBRARY.get(id) : undefined;
      if (!id || !e) return null;
      return {
        key,
        exerciseId: id,
        name: e.name,
        fits: equipmentFits(e.equipment, equipment, key),
      };
    });
    return { ...all, swaps: all.swaps.filter((s) => !skipSwaps.includes(s.workoutExerciseId)) };
  }, [picked, exercises, symptoms, equipment, skipSwaps]);
  const allSwaps = useMemo(
    () =>
      changesFor(picked, exercises, symptoms, (key) => {
        const id = exerciseIdFor(key);
        const e = id ? LIBRARY.get(id) : undefined;
        if (!id || !e) return null;
        return {
          key,
          exerciseId: id,
          name: e.name,
          fits: equipmentFits(e.equipment, equipment, key),
        };
      }).swaps,
    [picked, exercises, symptoms, equipment],
  );

  function toggleOption(o: SessionOption) {
    haptic('light');
    setPicked((xs) => {
      if (o === 'keep') return xs.includes('keep') ? [] : ['keep'];
      if (o === 'movement') return xs.includes('movement') ? [] : ['movement'];
      const rest = xs.filter((x) => x !== 'keep' && x !== 'movement');
      return rest.includes(o) ? rest.filter((x) => x !== o) : [...rest, o];
    });
  }

  async function save(options: SessionOption[], c: SessionChanges) {
    setBusy(true);
    try {
      await applyCheckIn(db, {
        workoutId: view.workout.id,
        date: cycle.today,
        level: overallOf(level, levels) ?? 'none',
        symptoms: level === 'none' ? [] : symptoms,
        symptomLevels: level === 'none' ? {} : levels,
        options,
        changes: c,
        planned: plannedWorkingSets(exercises, c),
      });
      return true;
    } catch {
      toast('Could not save. Try again.');
      setBusy(false);
      return false;
    }
  }

  async function saveFeel() {
    if (level === 'none') {
      if (await save([], { removeSets: [], rir: [], swaps: [] })) {
        toast('Saved');
        onDone();
      }
      return;
    }
    // A heavy-flow day she ticked here is kept on her day too.
    if (heavy && !heavyFlowDay(day)) {
      await logCycleDay(db, cycle.today, { flow: 'heavy' });
    }
    setStep('options');
  }

  async function apply() {
    const options: SessionOption[] = picked.length ? picked : ['keep'];
    const c = options.includes('keep') || options.includes('movement') ? NONE : changes;
    if (!(await save(options, c))) return;
    haptic('medium');
    if (options.includes('movement')) {
      onDone();
      navigate('/activity?add=walk');
      return;
    }
    const n = changeCount(c);
    toast(n ? `Plan eased: ${describe(c)}` : 'Saved. Train as planned.');
    onDone();
  }

  if (step === 'feel')
    return (
      <div className="flex flex-col gap-5 pt-1" data-cycle-checkin-form>
        <SymptomPicker
          level={level}
          onLevel={setLevel}
          levels={levels}
          onLevels={setLevels}
          order={chips.order}
          usualCount={chips.usual}
          label={cycle.discreet ? 'How you feel' : 'Period symptoms'}
        />
        {level !== 'none' && level !== null && bleeding ? (
          <button
            type="button"
            aria-pressed={heavy}
            onClick={() => setHeavy((v) => !v)}
            className={cn(
              'pressable chrome type-subhead inline-flex min-h-11 items-center gap-2 self-start rounded-full px-4 font-semibold transition-colors',
              heavy
                ? 'bg-symptom-strong-dim text-symptom-strong ring-1 ring-inset ring-symptom-strong/55'
                : 'bg-surface-2 text-text-1',
            )}
            data-cycle-heavy
          >
            {heavy ? <Check className="size-4" aria-hidden /> : null}
            Heavy flow today
          </button>
        ) : null}
        <PrimaryButton
          disabled={level === null || busy}
          onClick={() => void saveFeel()}
          data-cycle-next
        >
          {level === 'none' ? 'Save' : 'See options'}
        </PrimaryButton>
      </div>
    );

  if (urgent)
    return (
      <div className="flex flex-col gap-4 pt-1" data-cycle-urgent-card>
        <div className="flex gap-3 rounded-card bg-warning-dim px-4 py-3.5" role="alert">
          <AlertTriangle className="mt-0.5 size-5 shrink-0 text-warning" aria-hidden />
          <p className="type-body text-text-1">{URGENT_TEXT}</p>
        </div>
        <p className="type-meta text-text-2">
          No training suggestions today. Your symptoms are saved on your day.
        </p>
        <PrimaryButton
          disabled={busy}
          onClick={async () => {
            if (await save([], NONE)) onDone();
          }}
        >
          Save and close
        </PrimaryButton>
      </div>
    );

  const n = changeCount(changes);
  const only = picked.length === 1 ? picked[0] : null;
  return (
    <div className="flex flex-col gap-4 pt-1" data-cycle-options>
      {past ? (
        <p className="type-subhead rounded-card bg-surface-2 px-4 py-3 text-text-1" data-cycle-past>
          {pastChoiceLine(past)}
        </p>
      ) : null}
      <p className="type-meta -mt-1 text-text-3">
        These are our own comfort rules, not a treatment.{' '}
        {symptoms.length
          ? `For: ${symptoms.map((s) => SYMPTOM_LABEL[s].toLowerCase()).join(', ')}.`
          : ''}
      </p>
      <div role="group" aria-label="Options for today" className="flex flex-col gap-2">
        {offers.map((o) => (
          <OptionCard
            key={o.option}
            role="checkbox"
            title={OPTION_LABEL[o.option]}
            description={o.why}
            selected={picked.includes(o.option)}
            onSelect={() => toggleOption(o.option)}
          />
        ))}
      </div>

      {n > 0 || allSwaps.length > 0 ? (
        <div className="rounded-card bg-surface-2 px-4 py-3" data-cycle-preview>
          <p className="type-footnote font-semibold text-text-2">What changes</p>
          <ul className="mt-2 flex flex-col gap-2">
            {changes.removeSets.length ? (
              <li className="type-subhead text-text-1">
                {changes.removeSets.length === 1 ? '1 set' : `${changes.removeSets.length} sets`}{' '}
                off: {unique(changes.removeSets.map((r) => r.name)).join(', ')}
              </li>
            ) : null}
            {changes.rir.length ? (
              <li className="type-subhead text-text-1">
                One more rep in reserve on {changes.rir.length}{' '}
                {changes.rir.length === 1 ? 'exercise' : 'exercises'}
              </li>
            ) : null}
            {allSwaps.map((s) => {
              const on = !skipSwaps.includes(s.workoutExerciseId);
              return (
                <li key={s.workoutExerciseId}>
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() =>
                      setSkipSwaps((xs) =>
                        on
                          ? [...xs, s.workoutExerciseId]
                          : xs.filter((x) => x !== s.workoutExerciseId),
                      )
                    }
                    className="pressable type-subhead flex w-full items-center gap-2 text-left text-text-1"
                    data-cycle-swap
                  >
                    <span
                      aria-hidden
                      className={cn(
                        'inline-flex size-5 shrink-0 items-center justify-center rounded-full',
                        on ? 'bg-lime text-on-lime' : 'border-[1.5px] border-text-3',
                      )}
                    >
                      {on ? <Check className="size-3" strokeWidth={3} /> : null}
                    </span>
                    <span className="min-w-0">
                      {s.fromName} to {s.toName}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : picked.some((o) => o === 'shorter' || o === 'lighter' || o === 'gentler') ? (
        <p className="type-meta text-text-2" data-cycle-nothing>
          Nothing left to change for that in this workout.
        </p>
      ) : null}

      {/* Always in reach while the options scroll. */}
      <div className="sticky -bottom-5 -mx-5 -mb-5 flex gap-2 border-t-[0.5px] border-divider bg-surface px-5 pt-3 pb-5 before:pointer-events-none before:absolute before:inset-x-0 before:-top-6 before:h-6 before:bg-gradient-to-t before:from-surface before:to-transparent before:content-['']">
        <SecondaryButton disabled={busy} onClick={() => setStep('feel')} className="shrink-0 px-5">
          Back
        </SecondaryButton>
        <PrimaryButton
          disabled={busy}
          onClick={() => void apply()}
          className="min-w-0 flex-1"
          data-cycle-apply
        >
          {only === 'movement'
            ? 'Log a walk instead'
            : picked.length === 0 || only === 'keep'
              ? 'Keep my plan'
              : n > 0
                ? 'Apply'
                : 'Save'}
        </PrimaryButton>
      </div>
    </div>
  );
}

const NONE: SessionChanges = { removeSets: [], rir: [], swaps: [] };
const unique = (xs: string[]) => [...new Set(xs)];

function describe(c: SessionChanges): string {
  const parts: string[] = [];
  if (c.removeSets.length)
    parts.push(c.removeSets.length === 1 ? '1 set off' : `${c.removeSets.length} sets off`);
  if (c.rir.length) parts.push(`lighter on ${c.rir.length}`);
  if (c.swaps.length) parts.push(c.swaps.length === 1 ? '1 swap' : `${c.swaps.length} swaps`);
  return parts.join(', ');
}
