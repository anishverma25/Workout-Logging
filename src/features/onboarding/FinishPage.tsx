import { useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { useAccount, useSyncStatus } from '@/app/account';
import { markSetupAsked } from '@/app/layout/SetupGate';
import { clearDraft, loadDraft, type OnboardingDraft } from '@/app/onboardingDraft';
import { linkSession } from '@/app/onboardingEvents';
import { db } from '@/data/db';
import { useProfile } from '@/data/hooks';
import { applyPlan, type PlanStep } from '@/data/repositories/onboarding';
import { BrandMark } from '@/app/layout/BrandMark';
import { planToSave, readApplied, writeApplied } from './apply';
import { markGuidePending } from './guideState';
import { ObPrimary, ObScreen, ObSecondary, ObTitle } from './ui';

/** How long to wait for the first sync before deciding the account has no plan yet. */
const SYNC_WAIT_MS = 8000;

/**
 * Right after the account opens: the plan made on the phone is written into it once, then the
 * phone copy is deleted. A reload halfway carries on from where it stopped (`readApplied`), and
 * an account that already has a plan is never overwritten without asking.
 */
export function FinishPage() {
  const account = useAccount();
  const userId = account.user?.id ?? null;
  const [draft] = useState<OnboardingDraft | null>(() => loadDraft());
  const applied = userId ? readApplied(userId) : null;
  if (!userId) return <Working />;
  if (!draft) {
    // Already written (a reload after it finished), or nothing to write: on to the app.
    if (applied?.complete) return <Navigate to={`/plan-ready${cycleQuery(applied.id)}`} replace />;
    return <Navigate to="/" replace />;
  }
  return <Apply userId={userId} draft={draft} />;
}

const cycleKey = (id: string) => `overload.onboarding.cycle.${id}`;
function cycleQuery(id: string) {
  try {
    return localStorage.getItem(cycleKey(id)) === 'yes' ? '?cycle=1' : '';
  } catch {
    return '';
  }
}

function Apply({ userId, draft }: { userId: string; draft: OnboardingDraft }) {
  const navigate = useNavigate();
  const sync = useSyncStatus();
  const profile = useProfile();
  const [waited, setWaited] = useState(false);
  const [error, setError] = useState(false);
  const [useNew, setUseNew] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const started = useRef(false);

  useEffect(() => {
    const t = window.setTimeout(() => setWaited(true), SYNC_WAIT_MS);
    return () => window.clearTimeout(t);
  }, []);

  const ready = (sync.lastSyncedAt !== null || waited) && profile.status === 'success';
  const own = profile.data && profile.data.origin === 'user' ? profile.data : null;
  // A plan from this very draft (a reload just after the profile was saved) is carried on.
  const existing = own && own.onboardingId !== draft.id ? own : null;

  useEffect(() => {
    if (!ready || started.current) return;
    // An account that already has a plan waits for their answer below.
    if (existing && !useNew) return;
    started.current = true;
    const before = readApplied(userId);
    const done = new Set<PlanStep>(before?.id === draft.id ? before.steps : []);
    void (async () => {
      try {
        await applyPlan(db, planToSave(draft), {
          done,
          onStep: (step) => {
            done.add(step);
            writeApplied(userId, { id: draft.id, steps: [...done], complete: false });
          },
        });
        writeApplied(userId, { id: draft.id, steps: [...done], complete: true });
        markSetupAsked(userId);
        markGuidePending(userId);
        try {
          if (draft.answers.cycleIntent === 'yes') localStorage.setItem(cycleKey(draft.id), 'yes');
        } catch {
          // Without storage she can set up her cycle from More.
        }
        void linkSession(draft.id);
        const cycle = draft.answers.cycleIntent === 'yes' ? '?cycle=1' : '';
        clearDraft();
        navigate(`/plan-ready${cycle}`, { replace: true });
      } catch {
        started.current = false;
        setError(true);
      }
    })();
  }, [ready, existing, useNew, userId, draft, navigate, attempt]);

  if (error) {
    return (
      <ObScreen
        footer={
          <ObPrimary
            onClick={() => {
              setError(false);
              setAttempt((n) => n + 1);
            }}
          >
            Try again
          </ObPrimary>
        }
      >
        <ObTitle
          title="Your plan could not be saved yet"
          sub="Your answers are still on this phone. Check your connection and try again."
        />
      </ObScreen>
    );
  }

  if (ready && existing && !useNew) {
    return (
      <ObScreen
        footer={
          <>
            <ObPrimary
              onClick={() => {
                // Their current plan stays; the new answers are not used.
                clearDraft();
                markSetupAsked(userId);
                navigate('/', { replace: true });
              }}
              data-keep-current
            >
              Keep my current plan
            </ObPrimary>
            <ObSecondary onClick={() => setUseNew(true)} data-use-new-plan>
              Use the new plan
            </ObSecondary>
          </>
        }
      >
        <ObTitle
          title="You already have a plan"
          sub="This account already has a profile and a plan. Keep it, or replace your goal, targets and routine with the plan you just made."
        />
      </ObScreen>
    );
  }

  return <Working />;
}

function Working() {
  return (
    <div
      className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-bg"
      aria-busy
      aria-label="Saving your plan"
      data-finish-working
    >
      <BrandMark className="size-12 opacity-70" />
      <p className="type-meta text-text-2">Saving your plan...</p>
    </div>
  );
}
