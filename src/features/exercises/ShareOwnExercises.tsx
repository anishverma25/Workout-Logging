import { useEffect, useMemo, useState } from 'react';
import { Check, Globe, Plus } from 'lucide-react';
import { useAccount } from '@/app/account';
import {
  adoptedFrom,
  loadSharedExercises,
  shareExercise,
  ShareExerciseError,
  useSharedExercises,
} from '@/app/sharedExercises';
import { CapsuleButton } from '@/components/kit';
import { Sheet } from '@/components/ui/Sheet';
import { useToast } from '@/components/ui/Toast';
import { shareableExercises } from '@/domain/exercises/sharing';
import { primaryMuscleLabel } from '@/domain/models/labels';
import type { Exercise } from '@/domain/models/schemas';
import { pluralize } from '@/lib/format';

/**
 * Owner, 2 Dec 2026: exercises people made before "Add it to the library for everyone" existed can
 * be added too. Exercises shows how many of the person's own are not in the library yet; the sheet
 * adds them one at a time (the server allows 10 a day).
 */
export function useShareableExercises(exercises: readonly Exercise[] | undefined) {
  const account = useAccount();
  const signedIn = account.status === 'signedIn';
  const accountId = account.user?.id ?? 'device';
  const shared = useSharedExercises();
  useEffect(() => {
    if (signedIn) void loadSharedExercises();
  }, [signedIn]);
  return useMemo(
    () =>
      signedIn && exercises
        ? shareableExercises(
            exercises,
            shared.map((s) => s.name),
            adoptedFrom(shared, accountId),
          )
        : [],
    [signedIn, exercises, shared, accountId],
  );
}

/** The row on Exercises that opens the sheet. */
export function ShareOwnRow({ count, onOpen }: { count: number; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="pressable chrome flex w-full items-center gap-3 rounded-card bg-surface p-4 text-left"
      data-share-own
    >
      <span
        className="flex size-10 shrink-0 items-center justify-center rounded-tile bg-lime-dim text-lime"
        aria-hidden
      >
        <Globe className="size-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="type-headline block text-text-1">Add yours to the library</span>
        <span className="type-meta block text-text-2">
          {pluralize(count, 'exercise')} of yours {count === 1 ? 'is' : 'are'} only on your account
        </span>
      </span>
      <span className="type-subhead shrink-0 font-semibold text-lime">Choose</span>
    </button>
  );
}

export function ShareOwnSheet({
  open,
  onClose,
  exercises,
}: {
  open: boolean;
  onClose: () => void;
  exercises: Exercise[];
}) {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Add to the library for everyone"
      description="Anyone can then find them and add them to their routines. Your name is never shown."
    >
      {open ? <ShareList exercises={exercises} /> : null}
    </Sheet>
  );
}

function ShareList({ exercises }: { exercises: Exercise[] }) {
  const toast = useToast();
  // Kept for this sheet: an exercise added stays in the list, marked, until the sheet closes.
  const [list] = useState(exercises);
  const [done, setDone] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);

  async function add(e: Exercise) {
    setBusy(e.id);
    try {
      const { existing } = await shareExercise(e);
      setDone((d) => new Set(d).add(e.id));
      toast(
        existing
          ? `The library already has an exercise named ${e.name}`
          : `${e.name} added to the library`,
      );
    } catch (err) {
      toast(err instanceof ShareExerciseError ? err.message : 'It could not be added right now.');
    } finally {
      setBusy(null);
    }
  }

  if (!list.length)
    return <p className="type-body text-text-2">All your exercises are in the library.</p>;
  return (
    <ul className="flex flex-col gap-2" data-share-own-list>
      {list.map((e) => {
        const added = done.has(e.id);
        return (
          <li
            key={e.id}
            className="flex items-center gap-3 rounded-nested bg-surface-2 py-2.5 pr-3 pl-4"
            data-share-own-item={e.name}
          >
            <span className="min-w-0 flex-1">
              <span className="type-headline block [overflow-wrap:anywhere] text-text-1">
                {e.name}
              </span>
              <span className="type-meta block text-text-2">{primaryMuscleLabel(e)}</span>
            </span>
            {added ? (
              <span className="type-subhead inline-flex shrink-0 items-center gap-1 font-semibold text-lime">
                <Check className="size-4" aria-hidden />
                Added
              </span>
            ) : (
              <CapsuleButton
                tone="lime"
                icon={<Plus className="size-4" aria-hidden />}
                disabled={busy !== null}
                onClick={() => void add(e)}
                aria-label={`Add ${e.name} to the library`}
              >
                Add
              </CapsuleButton>
            )}
          </li>
        );
      })}
    </ul>
  );
}
