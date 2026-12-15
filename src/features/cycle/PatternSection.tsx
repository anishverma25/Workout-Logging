import { nativeShareFile } from '@/lib/nativeOut';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import {
  Activity,
  AlertCircle,
  ChevronRight,
  FileText,
  Lock,
  Scale,
  Utensils,
  Waves,
} from 'lucide-react';
import { useFeature } from '@/app/entitlement';
import { BottomSheet, PrimaryButton, SecondaryButton, Section, TextButton } from '@/components/kit';
import { useToast } from '@/components/ui/Toast';
import { db } from '@/data/db';
import { useHealthData } from '@/data/hooks';
import { downloadText } from '@/data/export';
import { saveTargetSettings } from '@/data/repositories/profile';
import { updateHealthSettings } from '@/data/repositories/health';
import { UNDERFUEL_TEXT } from '@/domain/cycle/flags';
import {
  appetiteLine,
  APPETITE_CYCLES,
  MAP_CYCLES,
  patternLine,
  STRENGTH_SESSIONS,
  strengthLine,
  WEIGHT_CYCLES,
  weightLine,
} from '@/domain/cycle/profile';
import { doctorSummary, summaryText } from '@/domain/cycle/summary';
import type { HealthContextData } from '@/domain/models/schemas';
import { useFoodContext } from '@/features/food/useFoodContext';
import { useNow } from '@/lib/useNow';
import { cn } from '@/lib/cn';
import type { CycleProfile } from './useCycleProfile';

/**
 * "Your pattern" (plan section 9): what her own logs show, each with where it came from and
 * turning on only when its gate is met. Before that, how far along she is.
 */
export function PatternSection({ profile }: { profile: CycleProfile }) {
  const strengthOn = useFeature('adaptive_plan');
  const ctx = profile.cycle.context as HealthContextData & { appetiteOff?: boolean };
  const fuelOn = profile.rules.underfueling.on;
  const { map, weight, appetite, strength } = profile;
  const usual = (ctx.hardDays ?? []).length > 0 || (ctx.usualSymptoms ?? []).length > 0;

  return (
    <Section title="Your pattern" id="cycle-pattern">
      <div className="flex flex-col gap-2" data-cycle-pattern>
        <PatternCard icon={<Waves />} title="How you usually feel" tone="rose">
          {map.established ? (
            map.patterns.length ? (
              <ul className="flex flex-col gap-1.5">
                {[...map.patterns]
                  .sort((a, b) => b.hits - a.hits || b.days.length - a.days.length)
                  .slice(0, 4)
                  .map((p) => (
                    <li key={p.symptom} className="type-subhead text-text-1">
                      {patternLine(p)}
                    </li>
                  ))}
              </ul>
            ) : (
              <p className="type-subhead text-text-1">
                No symptom shows up in most of your cycles. From your last {map.cycles} cycles.
              </p>
            )
          ) : (
            <Progress
              done={map.cycles}
              of={MAP_CYCLES}
              what="cycles with how you feel logged"
              extra={usual ? 'Until then, the check-in uses what you told us in setup.' : undefined}
            />
          )}
        </PatternCard>

        <PatternCard icon={<Scale />} title="Your weight around your period" tone="sky">
          {weight.established ? (
            <>
              <p className="type-subhead text-text-1">{weightLine(weight)}</p>
              <p className="type-meta mt-1.5 text-text-2">
                The plan and your targets leave these weigh-ins out of your trend, so they never
                read as a gain. Your chart still shows every one.
              </p>
            </>
          ) : (
            <Progress
              done={weight.cycles}
              of={WEIGHT_CYCLES}
              what="cycles with weigh-ins in the week before"
              extra="Weight can move a little around your period. Your 7-day trend smooths this."
            />
          )}
        </PatternCard>

        {fuelOn ? null : (
          <PatternCard icon={<Utensils />} title="Your appetite before your period" tone="amber">
            {appetite.established ? (
              ctx.appetiteOff ? (
                <div className="flex items-center justify-between gap-3">
                  <p className="type-subhead text-text-2">Hidden by you.</p>
                  <TextButton
                    small
                    onClick={() =>
                      void updateHealthSettings(db, {
                        appetiteOff: false,
                      } as Partial<HealthContextData>)
                    }
                  >
                    Show
                  </TextButton>
                </div>
              ) : (
                <>
                  <p className="type-subhead text-text-1" data-cycle-appetite>
                    {appetiteLine(appetite)}
                  </p>
                  <p className="type-meta mt-1.5 text-text-2">
                    On those days, eating up to your usual extra isn’t counted as over your target.
                  </p>
                  <div className="mt-2">
                    <TextButton
                      small
                      onClick={() =>
                        void updateHealthSettings(db, {
                          appetiteOff: true,
                        } as Partial<HealthContextData>)
                      }
                    >
                      Hide this
                    </TextButton>
                  </div>
                </>
              )
            ) : (
              <Progress
                done={appetite.cycles}
                of={APPETITE_CYCLES}
                what="cycles with food logged on 5 or more days before and after"
              />
            )}
          </PatternCard>
        )}

        <PatternCard icon={<Activity />} title="Your strength on period days" tone="lime">
          {!strengthOn ? (
            <Link
              to="/pro"
              className="type-subhead flex items-center gap-2 text-text-2"
              data-cycle-strength-pro
            >
              <Lock className="size-4 shrink-0" aria-hidden />
              With Pro: your top sets on period days against your own trend.
            </Link>
          ) : strength.established ? (
            <>
              <p className="type-subhead text-text-1" data-cycle-strength>
                {strengthLine(strength)}
              </p>
              <p className="type-meta mt-1.5 text-text-2">
                Most studies find no difference across the month, so “no clear difference” is a
                common answer.
              </p>
            </>
          ) : (
            <Progress
              done={Math.min(strength.periodSessions, strength.otherSessions)}
              of={STRENGTH_SESSIONS}
              what="sessions on period days and on other days, with the same lifts"
            />
          )}
        </PatternCard>
      </div>
    </Section>
  );
}

type Tone = 'rose' | 'sky' | 'amber' | 'lime';
const TONE: Record<Tone, string> = {
  rose: 'bg-symptom-strong-dim text-symptom-strong',
  sky: 'bg-info/15 text-info',
  amber: 'bg-symptom-mild-dim text-symptom-mild',
  lime: 'bg-lime-dim text-lime',
};

function PatternCard({
  icon,
  title,
  tone,
  children,
}: {
  icon: ReactNode;
  title: string;
  tone: Tone;
  children: ReactNode;
}) {
  return (
    <div className="flex gap-3 rounded-card bg-surface px-4 py-3.5">
      <span
        aria-hidden
        className={cn(
          'mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-full [&>svg]:size-4',
          TONE[tone],
        )}
      >
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <p className="type-headline text-text-1">{title}</p>
        <div className="mt-1">{children}</div>
      </div>
    </div>
  );
}

function Progress({
  done,
  of,
  what,
  extra,
}: {
  done: number;
  of: number;
  what: string;
  extra?: string;
}) {
  const n = Math.min(done, of);
  return (
    <div data-cycle-progress>
      <p className="type-subhead text-text-2">
        Shows up after {of} {what}.{' '}
        <span className="tabular text-text-1">
          {n} of {of}
        </span>{' '}
        so far.
      </p>
      <div className="mt-2 flex gap-1" aria-hidden>
        {Array.from({ length: of }, (_, i) => (
          <span
            key={i}
            className={cn('h-1.5 flex-1 rounded-full', i < n ? 'bg-text-2' : 'bg-fill')}
          />
        ))}
      </div>
      {extra ? <p className="type-meta mt-2 text-text-3">{extra}</p> : null}
    </div>
  );
}

/**
 * Warning cards (plan section 8.7): the urgent card today, "worth checking" notes with her own
 * numbers and who can help, and the under-fueling card with her maintenance. Quiet, never red,
 * never a diagnosis.
 */
export function WarningCards({ profile }: { profile: CycleProfile }) {
  const { rules } = profile;
  if (rules.urgent)
    return (
      <div
        className="flex gap-3 rounded-card bg-warning-dim px-4 py-3.5"
        role="alert"
        data-cycle-urgent
      >
        <AlertCircle className="mt-0.5 size-5 shrink-0 text-warning" aria-hidden />
        <p className="type-body text-text-1">
          Heavy bleeding with dizziness or breathlessness needs care today. If it’s severe, call
          112.
        </p>
      </div>
    );
  if (!rules.flags.length && !rules.underfueling.on) return null;
  return (
    <div className="flex flex-col gap-2" data-cycle-warnings>
      {rules.underfueling.on ? <Underfueling signals={rules.underfueling.signals} /> : null}
      {rules.flags
        .filter((f) => f.id !== 'underfueling')
        .map((f) => (
          <div
            key={f.id}
            className="flex gap-3 rounded-card bg-surface px-4 py-3.5"
            data-cycle-flag={f.id}
          >
            <AlertCircle className="mt-0.5 size-5 shrink-0 text-symptom-mild" aria-hidden />
            <div className="min-w-0">
              <p className="type-subhead text-text-1">{f.reason}</p>
              <p className="type-meta mt-1 text-text-2">{f.who}</p>
            </div>
          </div>
        ))}
    </div>
  );
}

function Underfueling({ signals }: { signals: string[] }) {
  const now = useNow();
  const food = useFoodContext(now);
  const toast = useToast();
  const maintenance = food.snapshot?.energy?.tdee ?? null;
  const to = maintenance !== null ? Math.round(maintenance / 50) * 50 : null;
  const own = food.profile?.targetMode === 'own' ? (food.profile.calorieTarget ?? null) : null;
  return (
    <div className="rounded-card bg-surface px-4 py-4" data-cycle-underfueling>
      <p className="type-headline text-text-1">Your periods have stopped</p>
      <p className="type-subhead mt-1 text-text-1">{UNDERFUEL_TEXT}</p>
      {signals.length ? (
        <ul className="type-meta mt-2 flex flex-col gap-1 text-text-2">
          {signals.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ul>
      ) : null}
      <p className="type-meta mt-2 text-text-2">
        Until then, the plan won’t take your calories below maintenance
        {to !== null ? `, about ${to.toLocaleString('en-IN')} kcal a day` : ''}. Consider eating at
        maintenance for now.
      </p>
      <div className="mt-3 flex flex-col gap-2">
        {to !== null && own !== null && own < to - 50 ? (
          <PrimaryButton
            block
            onClick={async () => {
              await saveTargetSettings(db, { targetMode: 'own', calorieTarget: to });
              toast(`Calorie target set to ${to.toLocaleString('en-IN')} kcal`);
            }}
          >
            Use {to.toLocaleString('en-IN')} kcal
          </PrimaryButton>
        ) : null}
        <SecondaryButton
          block
          onClick={async () => {
            await updateHealthSettings(db, {
              doctorAck: profileToday(),
            } as Partial<HealthContextData>);
            toast('Noted. This card comes back only if a new period is missed.');
          }}
          data-cycle-doctor-ack
        >
          I’ve talked to a doctor
        </SecondaryButton>
      </div>
    </div>
  );
}

const profileToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** The doctor summary: a readable preview, then share or save it herself. */
export function DoctorSummary({ profile }: { profile: CycleProfile }) {
  const [open, setOpen] = useState(false);
  const toast = useToast();
  const health = useHealthData();
  const { cycle } = profile;
  if (!cycle.periods.length) return null;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="pressable flex w-full items-center gap-3 rounded-card bg-surface px-4 py-3.5 text-left"
        data-cycle-summary-open
      >
        <span
          aria-hidden
          className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-fill text-text-1 [&>svg]:size-4"
        >
          <FileText />
        </span>
        <span className="min-w-0 flex-1">
          <span className="type-headline block text-text-1">Summary for your doctor</span>
          <span className="type-meta block text-text-2">
            Cycles, bleeding scores and symptoms on one page
          </span>
        </span>
        <ChevronRight className="size-4 shrink-0 text-text-3" aria-hidden />
      </button>
      <BottomSheet
        open={open}
        onClose={() => setOpen(false)}
        title="Summary for your doctor"
        subtitle="Everything here is what you logged."
        tall
      >
        {open ? (
          <SummaryBody
            summary={doctorSummary({
              entries: cycle.entries,
              contexts: health.data?.contexts ?? [],
              periods: cycle.periods,
              today: cycle.today,
            })}
            onDone={(msg) => {
              toast(msg);
              setOpen(false);
            }}
            name={`period-summary-${cycle.today}.txt`}
          />
        ) : null}
      </BottomSheet>
    </>
  );
}

function SummaryBody({
  summary: preview,
  name,
  onDone,
}: {
  summary: ReturnType<typeof doctorSummary>;
  name: string;
  onDone: (msg: string) => void;
}) {
  const text = summaryText(preview);
  async function share() {
    const file = new File([text], name, { type: 'text/plain' });
    try {
      if (await nativeShareFile(file, name)) {
        onDone('Shared');
        return;
      }
      if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file] });
        onDone('Shared');
        return;
      }
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return;
    }
    downloadText(text, name, 'text/plain');
    onDone('Saved to your downloads');
  }
  return (
    <div className="flex flex-col gap-4 pt-1" data-cycle-summary>
      <div className="rounded-card bg-surface-2 px-4 py-3.5">
        <p className="type-headline text-text-1">{preview.title}</p>
        <p className="type-meta mt-1 text-text-2">{preview.note}</p>
        {preview.sections.map((s) => (
          <div key={s.title} className="mt-3">
            <p className="type-footnote font-semibold text-text-2">{s.title}</p>
            <ul className="mt-1 flex flex-col gap-1">
              {s.lines.map((l) => (
                <li key={l} className="type-subhead tabular text-text-1">
                  {l}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <PrimaryButton block onClick={() => void share()} data-cycle-summary-share>
        Share or save
      </PrimaryButton>
    </div>
  );
}
