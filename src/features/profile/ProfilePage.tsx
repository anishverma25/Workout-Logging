import {
  Activity,
  CalendarDays,
  Cake,
  Dumbbell,
  Gauge,
  Pencil,
  Ruler,
  Scale,
  Sparkles,
  Target,
  Timer,
  UserRound,
  Users,
} from 'lucide-react';
import { ButtonLink } from '@/components/ui/Button';
import { ListGroup, ListRow } from '@/components/ui/List';
import { PhotoPicker } from './PhotoPicker';
import { ProRow } from '@/features/pro/ProRow';
import { PageHeader } from '@/app/layout/PageHeader';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/States';
import { bodyWeightSummary } from '@/domain/analytics/bodyweight';
import {
  ACTIVITY_LABEL,
  EQUIPMENT_LABEL,
  EXPERIENCE_LABEL,
  GOAL_LABEL,
  SEX_LABEL,
} from '@/domain/models/labels';
import { usePreferences, useTrainingData } from '@/data/hooks';
import { ageFromBirthDate } from '@/lib/dates';
import { formatWeight } from '@/lib/units';
import { formatLength } from '@/features/body/format';

const NOT_SET = 'Not set';

export function ProfilePage() {
  const training = useTrainingData();
  const prefs = usePreferences();
  const profile = training.data?.profile;
  const bw = training.data ? bodyWeightSummary(training.data.bodyWeights) : null;
  // The demo profile is fictional and read only; editing creates the person's own.
  const editable = profile && profile.origin !== 'demo' ? profile : null;
  const age = profile?.birthDate ? ageFromBirthDate(profile.birthDate) : null;

  return (
    <>
      <PageHeader back={{ to: '/more', label: 'More' }} title="Profile" />
      {training.status === 'loading' ? <Skeleton className="h-48 max-w-2xl" /> : null}
      {training.status === 'error' ? <ErrorState error={training.error} /> : null}
      {training.status === 'success' && !profile ? (
        <EmptyState
          icon={<UserRound className="size-5" aria-hidden />}
          title="No profile yet"
          body="Your goal, experience and a few body details. They fit your routine, rep ranges and daily calories to you."
          actions={
            <>
              <ButtonLink to="/setup?next=/profile">Set up profile</ButtonLink>
              <ButtonLink variant="secondary" to="/profile/edit">
                Fill in a form instead
              </ButtonLink>
            </>
          }
        />
      ) : null}
      {profile ? (
        <div className="flex max-w-2xl flex-col gap-7">
          <section className="flex flex-col items-center rounded-[var(--radius-card)] bg-surface px-5 pb-5 pt-6 text-center">
            <PhotoPicker profile={profile} editable={editable !== null} />
            <p className="mt-3 font-display text-[1.5rem] font-bold leading-tight tracking-tight">
              {profile.displayName}
            </p>
            <p className="mt-0.5 text-sm text-faint">
              {GOAL_LABEL[profile.goal]}, {EXPERIENCE_LABEL[profile.experience].toLowerCase()}
            </p>
            {profile.origin === 'demo' ? (
              <p className="type-subhead mt-1.5 text-text-2">Fictional demo profile</p>
            ) : null}
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <ButtonLink
                size="sm"
                variant="secondary"
                to="/profile/edit"
                icon={<Pencil className="size-4" aria-hidden />}
                data-edit-profile-link
              >
                {editable ? 'Edit profile' : 'Set up yours'}
              </ButtonLink>
              <ButtonLink
                size="sm"
                variant="secondary"
                to="/setup?next=/profile"
                icon={<Sparkles className="size-4" aria-hidden />}
              >
                Run setup again
              </ButtonLink>
            </div>
          </section>

          <ProRow />

          <ListGroup
            title="Training"
            footer="Used to recommend a routine, set rep ranges, rest and sets, and size sessions."
          >
            <ListRow icon={Target} tone="lime" title="Goal" value={GOAL_LABEL[profile.goal]} />
            <ListRow
              icon={Gauge}
              tone="amber"
              title="Experience"
              value={EXPERIENCE_LABEL[profile.experience]}
            />
            <ListRow
              icon={CalendarDays}
              tone="ember"
              title="Days a week"
              value={profile.trainingDays ?? NOT_SET}
            />
            <ListRow
              icon={Timer}
              tone="iris"
              title="Session length"
              value={profile.sessionMinutes ? `${profile.sessionMinutes} min` : NOT_SET}
            />
            <ListRow
              icon={Dumbbell}
              tone="graphite"
              title="Equipment"
              value={profile.equipment ? EQUIPMENT_LABEL[profile.equipment] : NOT_SET}
            />
          </ListGroup>

          <ListGroup
            title="Body"
            footer="Used by the energy, BMI, body fat and strength formulas. Leave anything blank to skip the numbers that need it."
          >
            <ListRow
              icon={Users}
              tone="rose"
              title="Sex"
              value={profile.sex ? SEX_LABEL[profile.sex] : NOT_SET}
            />
            <ListRow icon={Cake} tone="plum" title="Age" value={age ?? NOT_SET} />
            <ListRow
              icon={Ruler}
              tone="sky"
              title="Height"
              value={profile.heightCm ? formatLength(profile.heightCm, prefs.lengthUnit) : NOT_SET}
            />
            <ListRow
              icon={Scale}
              tone="sky"
              title="Body weight"
              to="/body"
              value={bw ? formatWeight(bw.latest.weightKg, prefs.weightUnit) : 'Not logged'}
            />
            <ListRow
              icon={Activity}
              tone="lime"
              title="Daily activity"
              value={profile.dailyActivity ? ACTIVITY_LABEL[profile.dailyActivity] : NOT_SET}
            />
          </ListGroup>
        </div>
      ) : null}
    </>
  );
}
