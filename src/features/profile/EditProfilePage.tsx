import { useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import {
  Activity,
  CalendarDays,
  Check,
  Dumbbell,
  Gauge,
  Salad,
  Target,
  Timer,
  type LucideIcon,
} from 'lucide-react';
import { PageHeader } from '@/app/layout/PageHeader';
import { BottomSheet, NumberField, PrimaryButton, Stepper, TextField } from '@/components/kit';
import { BirthDateField } from '@/components/ui/BirthDateField';
import { IconTile, ListRow, type TileTone } from '@/components/ui/List';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { ErrorState, Skeleton } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';
import { useTrainingData } from '@/data/hooks';
import { db } from '@/data/db';
import { ProfileError, saveProfile } from '@/data/repositories/profile';
import {
  ACTIVITY_DETAIL,
  ACTIVITY_LABEL,
  DEFAULT_SESSION,
  EQUIPMENT_DETAIL,
  EQUIPMENT_LABEL,
  EXPERIENCE_LABEL,
  GOAL_DETAIL,
  GOAL_LABEL,
  SEX_LABEL,
} from '@/domain/models/labels';
import type {
  DailyActivity,
  Experience,
  Goal,
  GymAccess,
  Profile,
  Sex,
} from '@/domain/models/schemas';
import { DIET_LABEL } from '@/features/food/foodText';
import { cn } from '@/lib/cn';
import { haptic } from '@/lib/haptics';
import { PhotoPicker } from './PhotoPicker';

type Diet = NonNullable<Profile['dietType']>;

interface Draft {
  displayName: string;
  birthDate: string;
  sex: Sex | null;
  heightCm: number | null;
  goal: Goal;
  experience: Experience;
  trainingDays: number | null;
  sessionMinutes: number | null;
  equipment: GymAccess | null;
  dailyActivity: DailyActivity | null;
  dietType: Diet | null;
}

const draftOf = (p: Profile | null): Draft => ({
  displayName: p?.displayName ?? '',
  birthDate: p?.birthDate ?? '',
  sex: p?.sex ?? null,
  heightCm: p?.heightCm ?? null,
  goal: p?.goal ?? 'strength_hypertrophy',
  experience: p?.experience ?? 'beginner',
  trainingDays: p?.trainingDays ?? null,
  sessionMinutes: p?.sessionMinutes ?? null,
  equipment: p?.equipment ?? null,
  dailyActivity: p?.dailyActivity ?? null,
  dietType: p?.dietType ?? null,
});

const same = (a: Draft, b: Draft) =>
  (Object.keys(a) as (keyof Draft)[]).every((k) => a[k] === b[k]);

type Choice = 'goal' | 'equipment' | 'activity' | 'diet';

/**
 * Edit profile (December 2026): a page in the iOS Settings style instead of a long sheet of
 * chips. Short choices sit in their row as segmented controls; longer ones open a sheet where
 * every option says what it means. Save stays off until something changed, and the page only
 * leaves once the profile is saved.
 */
export function EditProfilePage() {
  const training = useTrainingData();
  const profile = training.data?.profile ?? null;
  return (
    <>
      <PageHeader back={{ to: '/profile', label: 'Profile' }} title="Edit profile" />
      {training.status === 'loading' ? <Skeleton className="h-96 max-w-2xl" /> : null}
      {training.status === 'error' ? <ErrorState error={training.error} /> : null}
      {training.status === 'success' ? (
        // The demo profile is fictional and read only: editing starts the person's own.
        <EditForm
          key={profile?.id ?? 'new'}
          profile={profile}
          initial={profile && profile.origin !== 'demo' ? profile : null}
        />
      ) : null}
    </>
  );
}

function EditForm({ profile, initial }: { profile: Profile | null; initial: Profile | null }) {
  const navigate = useNavigate();
  const toast = useToast();
  const start = useMemo(() => draftOf(initial), [initial]);
  const [d, setD] = useState<Draft>(start);
  const [choice, setChoice] = useState<Choice | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => {
    setError(null);
    setD((x) => ({ ...x, [k]: v }));
  };
  const dirty = !same(d, start);
  const nameMissing = !d.displayName.trim();

  async function save() {
    if (nameMissing) {
      setError('Enter a name.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await saveProfile(db, {
        displayName: d.displayName,
        birthDate: d.birthDate || null,
        sex: d.sex,
        heightCm: d.heightCm,
        goal: d.goal,
        experience: d.experience,
        trainingDays: d.trainingDays,
        sessionMinutes: d.sessionMinutes,
        equipment: d.equipment,
        dailyActivity: d.dailyActivity,
        dietType: d.dietType,
      });
      haptic('success');
      toast('Profile saved');
      navigate('/profile', { replace: true });
    } catch (e) {
      setError(e instanceof ProfileError ? e.message : 'Could not save. Try again.');
      setBusy(false);
    }
  }

  return (
    <form
      className="mx-auto flex w-full max-w-2xl flex-col gap-7 pb-32"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
      data-edit-profile
    >
      <section className="flex flex-col items-center gap-4 rounded-card bg-surface px-5 pt-6 pb-5">
        {profile && initial ? (
          <PhotoPicker profile={initial} editable />
        ) : (
          <span className="type-meta text-text-2">Add a photo after you save</span>
        )}
        <TextField
          label="Name"
          autoComplete="given-name"
          maxLength={60}
          value={d.displayName}
          onChange={(e) => set('displayName', e.target.value)}
          error={nameMissing && error ? error : undefined}
          className="w-full"
          data-name
        />
      </section>

      <Group
        title="About you"
        footer="Used by the energy, BMI, body fat and strength formulas. Leave anything blank to skip the numbers that need it."
      >
        <Row label="Sex" stack>
          <SegmentedControl
            label="Sex"
            block
            value={d.sex ?? 'unset'}
            options={[
              { value: 'male', label: SEX_LABEL.male },
              { value: 'female', label: SEX_LABEL.female },
              { value: 'unspecified', label: 'Not saying' },
            ]}
            onChange={(v) => set('sex', v === 'unset' ? null : (v as Sex))}
          />
        </Row>
        <Row label="Birth date" stack>
          <BirthDateField
            value={d.birthDate}
            onChange={(v) => set('birthDate', v)}
            label="Birth date"
          />
        </Row>
        <Row label="Height">
          <NumberField
            label="Height"
            hideLabel
            unit="cm"
            value={d.heightCm}
            min={100}
            max={250}
            onValueChange={(v) => set('heightCm', v)}
            className="w-32"
            inputMode="decimal"
          />
        </Row>
      </Group>

      <Group
        title="Training"
        footer="Sets your routine, rep ranges, rest, sets per week and how long sessions run."
      >
        <ul className="list-group" role="list">
          <ChoiceRow
            icon={Target}
            tone="lime"
            title="Goal"
            value={GOAL_LABEL[d.goal]}
            onClick={() => setChoice('goal')}
          />
        </ul>
        <Row label="Experience" icon={Gauge} tone="amber" stack>
          <SegmentedControl
            label="Experience"
            block
            value={d.experience}
            options={(Object.keys(EXPERIENCE_LABEL) as Experience[]).map((v) => ({
              value: v,
              label: EXPERIENCE_LABEL[v],
            }))}
            onChange={(v) => set('experience', v)}
          />
        </Row>
        <Row label="Days a week" icon={CalendarDays} tone="ember" stack>
          <SegmentedControl
            label="Days a week"
            block
            value={d.trainingDays ? String(d.trainingDays) : 'unset'}
            options={['1', '2', '3', '4', '5', '6', '7'].map((v) => ({ value: v, label: v }))}
            onChange={(v) => set('trainingDays', Number(v))}
          />
        </Row>
        <Row
          label="Session length"
          icon={Timer}
          tone="iris"
          detail={d.sessionMinutes ? undefined : 'Not set yet'}
        >
          <Stepper
            label="Session length"
            value={d.sessionMinutes ?? DEFAULT_SESSION}
            min={15}
            max={240}
            step={5}
            size="headline"
            format={(v) =>
              v >= 60 && v % 60 === 0
                ? `${v / 60} h`
                : v > 60
                  ? `${Math.floor(v / 60)} h ${v % 60}`
                  : `${v} min`
            }
            onChange={(v) => set('sessionMinutes', v)}
          />
        </Row>
        <ul className="list-group" role="list">
          <ChoiceRow
            icon={Dumbbell}
            tone="graphite"
            title="Equipment"
            value={d.equipment ? EQUIPMENT_LABEL[d.equipment] : 'Not set'}
            onClick={() => setChoice('equipment')}
          />
        </ul>
      </Group>

      <Group
        title="Daily life"
        footer="Your day outside the gym and what you eat shape your calories and food suggestions."
      >
        <ul className="list-group" role="list">
          <ChoiceRow
            icon={Activity}
            tone="lime"
            title="Daily activity"
            value={d.dailyActivity ? ACTIVITY_LABEL[d.dailyActivity] : 'Not set'}
            onClick={() => setChoice('activity')}
          />
          <ChoiceRow
            icon={Salad}
            tone="sky"
            title="Diet"
            value={d.dietType ? DIET_LABEL[d.dietType].title : 'Not set'}
            onClick={() => setChoice('diet')}
          />
        </ul>
      </Group>

      {error && !nameMissing ? (
        <p role="alert" className="type-meta text-danger-text" data-profile-error>
          {error}
        </p>
      ) : null}

      <div
        className="fixed inset-x-0 bottom-0 z-20 border-t-[0.5px] border-divider bg-bg/85 px-4 pt-3 backdrop-blur-xl lg:static lg:border-0 lg:bg-transparent lg:px-0 lg:pt-0 lg:backdrop-blur-none"
        style={{ bottom: 0, paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 0.75rem)' }}
        data-bottom-bar
      >
        <div className="mx-auto max-w-2xl">
          <PrimaryButton type="submit" block disabled={busy || !dirty} data-save-profile>
            {busy ? 'Saving' : dirty ? 'Save changes' : 'No changes yet'}
          </PrimaryButton>
        </div>
      </div>

      {choice === 'goal' ? (
        <ChoiceSheet
          title="Goal"
          value={d.goal}
          options={(Object.keys(GOAL_LABEL) as Goal[]).map((v) => ({
            value: v,
            label: GOAL_LABEL[v],
            detail: GOAL_DETAIL[v],
          }))}
          onPick={(v) => set('goal', v)}
          onClose={() => setChoice(null)}
        />
      ) : null}
      {choice === 'equipment' ? (
        <ChoiceSheet
          title="Equipment"
          value={d.equipment}
          options={(Object.keys(EQUIPMENT_LABEL) as GymAccess[]).map((v) => ({
            value: v,
            label: EQUIPMENT_LABEL[v],
            detail: EQUIPMENT_DETAIL[v],
          }))}
          onPick={(v) => set('equipment', v)}
          onClose={() => setChoice(null)}
        />
      ) : null}
      {choice === 'activity' ? (
        <ChoiceSheet
          title="Outside the gym, your day is"
          value={d.dailyActivity}
          options={(Object.keys(ACTIVITY_LABEL) as DailyActivity[]).map((v) => ({
            value: v,
            label: ACTIVITY_LABEL[v],
            detail: ACTIVITY_DETAIL[v],
          }))}
          onPick={(v) => set('dailyActivity', v)}
          onClose={() => setChoice(null)}
        />
      ) : null}
      {choice === 'diet' ? (
        <ChoiceSheet
          title="Diet"
          value={d.dietType}
          options={(Object.keys(DIET_LABEL) as Diet[]).map((v) => ({
            value: v,
            label: DIET_LABEL[v].title,
            detail: DIET_LABEL[v].description,
          }))}
          onPick={(v) => set('dietType', v)}
          onClose={() => setChoice(null)}
        />
      ) : null}
    </form>
  );
}

function Group({
  title,
  footer,
  children,
}: {
  title: string;
  footer?: string;
  children: ReactNode;
}) {
  return (
    <section aria-label={title}>
      <h2 className="type-section mb-2 text-text-1">{title}</h2>
      <div className="edit-group overflow-hidden rounded-card bg-surface">{children}</div>
      {footer ? <p className="type-meta mt-2 px-4 text-text-2">{footer}</p> : null}
    </section>
  );
}

/** A row with its control: beside the label, or under it (`stack`) for wide controls. */
function Row({
  label,
  detail,
  icon: Icon,
  tone,
  stack,
  children,
}: {
  label: string;
  detail?: string;
  icon?: LucideIcon;
  tone?: TileTone;
  stack?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        'edit-row flex gap-3 px-4 py-3',
        stack ? 'flex-col' : 'items-center justify-between',
      )}
    >
      <div className="flex min-w-0 items-center gap-3">
        {Icon && tone ? <IconTile icon={Icon} tone={tone} /> : null}
        <div className="min-w-0">
          <p className="type-headline font-medium text-text-1">{label}</p>
          {detail ? <p className="type-meta text-text-2">{detail}</p> : null}
        </div>
      </div>
      <div className={cn(stack ? 'w-full' : 'shrink-0')}>{children}</div>
    </div>
  );
}

function ChoiceRow(props: {
  icon: LucideIcon;
  tone: TileTone;
  title: string;
  value: string;
  onClick: () => void;
}) {
  return <ListRow {...props} />;
}

function ChoiceSheet<T extends string>({
  title,
  value,
  options,
  onPick,
  onClose,
}: {
  title: string;
  value: T | null;
  options: { value: T; label: string; detail: string }[];
  onPick: (v: T) => void;
  onClose: () => void;
}) {
  return (
    <BottomSheet open onClose={onClose} title={title}>
      <div
        role="radiogroup"
        aria-label={title}
        className="flex flex-col gap-2 pb-1"
        data-choice-sheet
      >
        {options.map((o) => {
          const on = o.value === value;
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => {
                haptic('light');
                onPick(o.value);
                onClose();
              }}
              className={cn(
                'pressable chrome flex min-h-16 w-full items-center gap-3 rounded-nested bg-surface-2 px-4 py-3 text-left',
                on && 'ring-2 ring-lime ring-inset',
              )}
              data-choice={o.value}
            >
              <span className="min-w-0 flex-1">
                <span className="type-headline block font-medium text-text-1">{o.label}</span>
                <span className="type-meta mt-0.5 block text-text-2">{o.detail}</span>
              </span>
              {on ? <Check className="size-5 shrink-0 text-lime" aria-hidden /> : null}
            </button>
          );
        })}
      </div>
    </BottomSheet>
  );
}
