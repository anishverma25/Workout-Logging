import { useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import {
  BookOpen,
  CalendarDays,
  Download,
  Droplet,
  EyeOff,
  HeartPulse,
  Lock,
  Power,
  Trash2,
} from 'lucide-react';
import { PageHeader } from '@/app/layout/PageHeader';
import {
  BottomSheet,
  ConfirmSheet,
  OptionCard,
  PrimaryButton,
  SecondaryButton,
  Section,
  Switch,
  TextField,
} from '@/components/kit';
import { ListGroup, ListRow } from '@/components/ui/List';
import { Skeleton } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';
import { db } from '@/data/db';
import { cycleCsv, downloadText } from '@/data/export';
import {
  changeMethod,
  deleteAllHealth,
  logCycleDay,
  updateHealthSettings,
} from '@/data/repositories/health';
import { saveTargetSettings } from '@/data/repositories/profile';
import { methodRule } from '@/domain/cycle/context';
import {
  cycleLengths,
  daysBetween,
  flowTotals,
  mayBeSpotting,
  PBAC_HEAVY,
} from '@/domain/cycle/cycles';
import type { CycleContext, PERIOD_PRODUCTS } from '@/domain/models/schemas';
import { useFoodContext } from '@/features/food/useFoodContext';
import { useNow } from '@/lib/useNow';
import { CalendarCard } from './CalendarCard';
import { ChoiceRow } from './CycleSetupPage';
import { DaySheet } from './DaySheet';
import { symptomOrder } from './symptomOrder';
import {
  bleedWord,
  CONTEXT_OPTIONS,
  DISCREET_TITLE,
  PAGE_TITLE,
  PRODUCT_LABEL,
  shortDay,
  windowText,
} from './copy';
import { MiniStat, Under18Notice } from './parts';
import { useCycle, type CycleState } from './useCycle';
import { useCycleProfile } from './useCycleProfile';
import { DoctorSummary, PatternSection, WarningCards } from './PatternSection';

type Product = (typeof PERIOD_PRODUCTS)[number];

/**
 * Cycle and health (plan "Macrotrophy for women", pass 1A): today, the calendar, her logged
 * periods with the bleeding chart, her method, and the privacy controls. Every number is from
 * her own logs; the window is never one exact date and never for birth control.
 */
export function CyclePage() {
  const cycle = useCycle();
  const title = cycle.discreet ? DISCREET_TITLE : PAGE_TITLE;
  return (
    <>
      <PageHeader
        back={{ to: '/more', label: 'More' }}
        title={title}
        subtitle={cycle.on ? 'Private to you. Never shared.' : undefined}
      />
      {cycle.loading ? (
        <Skeleton className="h-72 rounded-panel" />
      ) : cycle.audience === 'under_18' ? (
        <Under18Notice />
      ) : !cycle.context ? (
        <NotSetUp />
      ) : !cycle.on ? (
        <TurnedOff />
      ) : (
        <SetUp cycle={cycle} />
      )}
    </>
  );
}

function NotSetUp() {
  const navigate = useNavigate();
  return (
    <div className="flex max-w-2xl flex-col gap-6" data-cycle-page="intro">
      <div className="rounded-panel bg-surface px-5 py-6">
        <span
          aria-hidden
          className="flex size-12 items-center justify-center rounded-[1rem] bg-lime-dim text-lime"
        >
          <Droplet className="size-6" />
        </span>
        <h2 className="type-title mt-4 text-text-1 [text-wrap:balance]">
          Your training and food, read with your cycle
        </h2>
        <p className="type-body mt-2 text-text-2">
          Log your period and how you feel. The app learns your own pattern, stops your monthly
          water weight from cutting your calories, and keeps an eye on your health.
        </p>
        <p className="type-meta mt-3 flex items-center gap-2 text-text-2">
          <Lock className="size-4 shrink-0" aria-hidden />
          Private. Never in Community, groups or Macrotrophy AI.
        </p>
        <div className="mt-5">
          <PrimaryButton block onClick={() => navigate('/cycle/setup')} data-cycle-setup-link>
            Set it up (1 minute)
          </PrimaryButton>
        </div>
      </div>
      <ScienceLink />
    </div>
  );
}

function TurnedOff() {
  const toast = useToast();
  return (
    <div className="flex max-w-2xl flex-col gap-4" data-cycle-page="off">
      <div className="rounded-panel bg-surface px-5 py-6">
        <h2 className="type-title text-text-1">Turned off</h2>
        <p className="type-body mt-2 text-text-2">
          Nothing shows or changes while it is off. What you logged is kept until you delete it.
        </p>
        <div className="mt-5">
          <PrimaryButton
            block
            onClick={async () => {
              await updateHealthSettings(db, { off: false });
              toast('Turned on');
            }}
          >
            Turn on again
          </PrimaryButton>
        </div>
      </div>
      <DataGroup />
    </div>
  );
}

function SetUp({ cycle }: { cycle: CycleState }) {
  const ctx = cycle.context!;
  const chips = useMemo(
    () => symptomOrder(cycle.entries, cycle.periods, ctx),
    [cycle.entries, cycle.periods, ctx],
  );
  const rule = methodRule(ctx.context);
  const word = bleedWord(ctx.context);
  const profile = useCycleProfile();
  const [dayOpen, setDayOpen] = useState<string | null>(null);
  const [presetStart, setPresetStart] = useState(false);
  const [method, setMethod] = useState(false);
  const [productsOpen, setProductsOpen] = useState(false);
  const toast = useToast();
  const logs = rule.logs !== 'symptoms';

  const entryFor = (date: string) =>
    cycle.entries
      .filter((e) => e.date === date)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0] ?? null;

  const lengths = cycleLengths(cycle.periods);
  const durations = cycle.periods
    .filter((p) => p.days !== null && !p.endGuessed)
    .map((p) => p.days!);
  const recent = [...cycle.periods].reverse().slice(0, 6);
  const lastDone = [...cycle.periods].reverse().find((p) => p.end !== null) ?? null;
  const lastTotals = cycle.current
    ? flowTotals(cycle.entries, cycle.current, cycle.today)
    : lastDone
      ? flowTotals(cycle.entries, lastDone, cycle.today)
      : null;

  async function quickStart() {
    // A start within 10 days of the last may be spotting: the day sheet asks first.
    if (mayBeSpotting(cycle.periods, cycle.today)) {
      setPresetStart(true);
      setDayOpen(cycle.today);
      return;
    }
    await logCycleDay(db, cycle.today, { periodStart: true });
    toast(`${word} started today`);
  }
  async function quickEnd() {
    await logCycleDay(db, cycle.today, { periodEnd: true });
    toast(`${word} ended today`);
  }

  return (
    <div className="flex max-w-2xl flex-col gap-8" data-cycle-page="on">
      <TodayCard
        cycle={cycle}
        word={word}
        logs={logs}
        onStart={() => void quickStart()}
        onEnd={() => void quickEnd()}
        onLog={() => setDayOpen(cycle.today)}
      />

      {ctx.context === 'pregnant' ? <PregnancyTargets /> : null}

      {profile ? <WarningCards profile={profile} /> : null}

      {rule.note ? (
        <p className="type-meta rounded-card bg-surface px-4 py-3.5 text-text-2" data-method-note>
          {rule.note}
        </p>
      ) : null}

      <Section title="Calendar">
        <CalendarCard
          entries={cycle.entries}
          periods={cycle.periods}
          prediction={cycle.prediction}
          today={cycle.today}
          onPick={setDayOpen}
        />
      </Section>

      {logs && cycle.periods.length ? (
        <Section title="Your cycles">
          {lengths.length ? (
            <div className="mb-3 grid grid-cols-2 gap-3" data-cycle-stats>
              <MiniStat
                label="Usual cycle"
                value={`${Math.round(lengths.reduce((s, n) => s + n, 0) / lengths.length)} days`}
                sub={`${lengths.length} ${lengths.length === 1 ? 'cycle' : 'cycles'} logged`}
              />
              <MiniStat
                label="Usual period"
                value={
                  durations.length
                    ? `${Math.round(durations.reduce((s, n) => s + n, 0) / durations.length)} days`
                    : 'Not yet'
                }
                sub="Start to end"
              />
            </div>
          ) : null}
          {lastTotals && (lastTotals.pbac !== null || lastTotals.cupMl !== null) ? (
            <div className="rounded-card bg-surface px-4 py-3.5" data-cycle-pbac>
              <p className="type-meta text-text-2">
                {cycle.current ? 'This period so far' : 'Last period'}
              </p>
              {lastTotals.pbac !== null ? (
                <p className="type-headline mt-1 text-text-1">
                  Bleeding chart score <span className="tabular">{lastTotals.pbac}</span>
                </p>
              ) : null}
              {lastTotals.cupMl !== null ? (
                <p className="type-headline mt-1 text-text-1">
                  Cup total <span className="tabular">{lastTotals.cupMl} ml</span>
                </p>
              ) : null}
              <p className="type-meta mt-1 text-text-2">
                Doctors use this chart for heavy periods
                {lastTotals.pbac !== null && lastTotals.pbac >= PBAC_HEAVY
                  ? `. A score of ${PBAC_HEAVY} or more on more than one period is worth checking with a gynaecologist.`
                  : '. It adds up the pads or tampons you log.'}
              </p>
            </div>
          ) : null}
          <ListGroup className="mt-3" label="Your periods">
            {recent.map((p, i) => {
              const after = cycle.periods[cycle.periods.indexOf(p) + 1];
              const len = after ? daysBetween(p.start, after.start) : null;
              const t = flowTotals(cycle.entries, p, cycle.today);
              return (
                <ListRow
                  key={p.start}
                  icon={Droplet}
                  tone="lime"
                  title={`${shortDay(p.start)}${p.end ? ` to ${shortDay(p.end)}` : ', going on'}`}
                  detail={[
                    p.days ? `${p.days} days${p.endGuessed ? ' (end a guess)' : ''}` : null,
                    len ? `cycle ${len} days` : i === 0 ? 'latest' : null,
                    t.pbac !== null ? `score ${t.pbac}` : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                  onClick={() => setDayOpen(p.start)}
                />
              );
            })}
          </ListGroup>
        </Section>
      ) : null}

      {profile && logs ? <PatternSection profile={profile} /> : null}
      {profile && logs ? <DoctorSummary profile={profile} /> : null}

      <Section title="Settings">
        <ListGroup>
          <ListRow
            icon={HeartPulse}
            tone="sky"
            title="Your cycle right now"
            detail={rule.label}
            onClick={() => setMethod(true)}
          />
          {logs ? (
            <ListRow
              icon={CalendarDays}
              tone="lime"
              title="What you use"
              detail={
                (ctx.products ?? []).map((p) => PRODUCT_LABEL[p]).join(', ') || 'Not chosen yet'
              }
              onClick={() => setProductsOpen(true)}
            />
          ) : null}
        </ListGroup>
        <div className="mt-3 flex flex-col gap-2">
          <SettingSwitch
            id="cycle-discreet"
            icon={<EyeOff />}
            title="Discreet mode"
            detail="Nothing about periods on Home, and the page is called “Health” in More."
            checked={ctx.discreet === true}
            onChange={(v) => void updateHealthSettings(db, { discreet: v })}
          />
          {rule.predicts ? (
            <SettingSwitch
              id="cycle-predict"
              icon={<CalendarDays />}
              title="Show my next window"
              detail="From your own cycles. Not for birth control."
              checked={ctx.predictionOn !== false}
              onChange={(v) => void updateHealthSettings(db, { predictionOn: v })}
            />
          ) : null}
        </div>
      </Section>

      <DataGroup />
      <ScienceLink />

      <DaySheet
        open={dayOpen !== null}
        onClose={() => {
          setDayOpen(null);
          setPresetStart(false);
        }}
        presetStart={presetStart}
        date={dayOpen ?? cycle.today}
        entry={dayOpen ? entryFor(dayOpen) : null}
        periods={cycle.periods}
        context={ctx.context}
        products={(ctx.products ?? []) as Product[]}
        today={cycle.today}
        symptomOrder={chips.order}
        usualSymptoms={chips.usual}
      />
      <MethodSheet
        open={method}
        onClose={() => setMethod(false)}
        current={ctx.context}
        today={cycle.today}
      />
      <ProductsSheet
        open={productsOpen}
        onClose={() => setProductsOpen(false)}
        current={(ctx.products ?? []) as Product[]}
      />
    </div>
  );
}

/** Where she is today: day of the period, or the next window, with one-tap logging. */
function TodayCard({
  cycle,
  word,
  logs,
  onStart,
  onEnd,
  onLog,
}: {
  cycle: CycleState;
  word: string;
  logs: boolean;
  onStart: () => void;
  onEnd: () => void;
  onLog: () => void;
}) {
  const p = cycle.prediction;
  const lastDay = !!cycle.current && cycle.current.end === cycle.today && !cycle.current.endGuessed;
  const headline = cycle.current
    ? lastDay
      ? `Day ${cycle.day}, the last day of your ${word.toLowerCase()}`
      : `Day ${cycle.day} of your ${word.toLowerCase()}`
    : p.kind === 'window'
      ? p.passed
        ? `Expected ${windowText(p.from, p.to)}`
        : `Next ${word.toLowerCase()} ${windowText(p.from, p.to)}`
      : logs
        ? cycle.periods.length
          ? `Last ${word.toLowerCase()} started ${shortDay(cycle.periods.at(-1)!.start)}`
          : `Log your ${word.toLowerCase()} when it starts`
        : 'How do you feel today?';
  const sub = cycle.current
    ? cycle.current.start === cycle.today
      ? 'Started today.'
      : `Started ${shortDay(cycle.current.start)}.`
    : p.kind === 'window'
      ? p.passed
        ? 'Not logged yet. Log it when it starts.'
        : `${p.source === 'logs' ? `From your last ${p.cycles} cycles` : 'From what you told us'}. Not for birth control.`
      : p.kind === 'none' && p.reason === 'varies'
        ? 'Your cycle length varies, so we won’t guess dates.'
        : null;
  return (
    <section
      className="relative overflow-hidden rounded-panel bg-surface px-5 pt-5 pb-5"
      data-cycle-today
      aria-label="Today"
    >
      <span
        aria-hidden
        className="pointer-events-none absolute -top-16 -right-16 size-48 rounded-full bg-lime/10 blur-2xl"
      />
      <p className="type-meta text-text-2">Today</p>
      <h2 className="type-title mt-1 text-text-1 [text-wrap:balance]" data-cycle-headline>
        {headline}
      </h2>
      {sub ? <p className="type-meta mt-1 text-text-2">{sub}</p> : null}
      <div className="mt-5 grid grid-cols-2 gap-2">
        {logs && !lastDay ? (
          cycle.current ? (
            <SecondaryButton block onClick={onEnd} data-cycle-end>
              {word} ended
            </SecondaryButton>
          ) : (
            <PrimaryButton block onClick={onStart} data-cycle-started>
              {word} started
            </PrimaryButton>
          )
        ) : null}
        <SecondaryButton
          block
          onClick={onLog}
          data-cycle-log
          className={logs && !lastDay ? '' : 'col-span-2'}
        >
          Log today
        </SecondaryButton>
      </div>
    </section>
  );
}

/**
 * Pregnant or breastfeeding: the app never cuts calories (plan 8.9). Her own typed target under
 * her maintenance is shown with one tap to raise it; it is hers, so it is never changed silently.
 */
function PregnancyTargets() {
  const now = useNow();
  const food = useFoodContext(now);
  const toast = useToast();
  const own = food.profile?.targetMode === 'own' ? (food.profile.calorieTarget ?? null) : null;
  const maintenance = food.snapshot?.energy?.tdee ?? null;
  if (own === null || maintenance === null || own >= maintenance - 50) return null;
  const to = Math.round(maintenance / 50) * 50;
  return (
    <div className="rounded-card bg-surface px-4 py-4" data-pregnancy-targets>
      <p className="type-headline text-text-1">Your calorie target is under your maintenance</p>
      <p className="type-meta mt-1 text-text-2">
        You set {own.toLocaleString('en-IN')} kcal. While you’re pregnant or breastfeeding the app
        doesn’t plan a deficit; your maintenance is about {to.toLocaleString('en-IN')} kcal. Your
        doctor can tell you what’s right for you.
      </p>
      <div className="mt-3">
        <PrimaryButton
          block
          onClick={async () => {
            await saveTargetSettings(db, { targetMode: 'own', calorieTarget: to });
            toast(`Calorie target set to ${to.toLocaleString('en-IN')} kcal`);
          }}
        >
          Use {to.toLocaleString('en-IN')} kcal
        </PrimaryButton>
      </div>
    </div>
  );
}

function SettingSwitch({
  id,
  icon,
  title,
  detail,
  checked,
  onChange,
}: {
  id: string;
  icon: ReactNode;
  title: string;
  detail: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-center gap-3 rounded-card bg-surface px-4 py-3.5">
      <span aria-hidden className="inline-flex size-5 shrink-0 text-text-2 [&>svg]:size-5">
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span id={id} className="type-headline block text-text-1">
          {title}
        </span>
        <span className="type-meta block text-text-2">{detail}</span>
      </span>
      <Switch checked={checked} onChange={onChange} aria-labelledby={id} />
    </div>
  );
}

function DataGroup() {
  const navigate = useNavigate();
  const toast = useToast();
  const cycle = useCycle();
  const [confirm, setConfirm] = useState<'delete' | 'off' | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <Section title="Your data">
      <ListGroup>
        <ListRow
          icon={Download}
          tone="sky"
          title="Download my cycle data"
          detail="A CSV file of every day you logged"
          onClick={() => {
            downloadText(cycleCsv(cycle.entries), `macrotrophy-cycle-${cycle.today}.csv`);
          }}
        />
        {cycle.on ? (
          <ListRow
            icon={Power}
            tone="graphite"
            title="Turn off"
            detail="Everything stops. What you logged is kept."
            onClick={() => setConfirm('off')}
          />
        ) : null}
        <ListRow
          icon={Trash2}
          tone="rose"
          title="Delete all cycle and health data"
          detail="From every device. This cannot be undone."
          danger
          onClick={() => setConfirm('delete')}
        />
      </ListGroup>
      <ConfirmSheet
        open={confirm === 'off'}
        title="Turn off cycle and health?"
        body="Nothing shows or changes while it is off, including the pregnancy rule. What you logged is kept until you delete it."
        confirmLabel="Turn off"
        busy={busy}
        onClose={() => setConfirm(null)}
        onConfirm={async () => {
          setBusy(true);
          await updateHealthSettings(db, { off: true });
          setBusy(false);
          setConfirm(null);
          toast('Turned off');
        }}
      />
      <ConfirmSheet
        open={confirm === 'delete'}
        title="Delete all cycle and health data?"
        body="Every day you logged and your settings are deleted from every device. This cannot be undone."
        confirmLabel="Delete everything"
        destructive
        busy={busy}
        onClose={() => setConfirm(null)}
        onConfirm={async () => {
          setBusy(true);
          await deleteAllHealth(db);
          setBusy(false);
          setConfirm(null);
          toast('Deleted');
          navigate('/more');
        }}
      />
    </Section>
  );
}

function ScienceLink() {
  return (
    <Link
      to="/science#cycle-health"
      className="type-subhead inline-flex items-center gap-2 self-start font-semibold text-lime"
      data-cycle-science
    >
      <BookOpen className="size-4" aria-hidden />
      How this works, and the science
    </Link>
  );
}

/** A new method or situation, from a day she chooses; old days keep theirs. */
function MethodSheet({
  open,
  onClose,
  current,
  today,
}: {
  open: boolean;
  onClose: () => void;
  current: CycleContext;
  today: string;
}) {
  return (
    <BottomSheet open={open} onClose={onClose} title="Your cycle right now" tall>
      {open ? <MethodForm current={current} today={today} onDone={onClose} /> : null}
    </BottomSheet>
  );
}

function MethodForm({
  current,
  today,
  onDone,
}: {
  current: CycleContext;
  today: string;
  onDone: () => void;
}) {
  const toast = useToast();
  const [value, setValue] = useState<CycleContext>(current);
  const [from, setFrom] = useState(today);
  const [busy, setBusy] = useState(false);
  return (
    <div className="flex flex-col gap-5 pt-1" data-method-form>
      <div className="flex flex-col gap-2" role="radiogroup" aria-label="Your cycle right now">
        {CONTEXT_OPTIONS.map((o) => (
          <OptionCard
            key={o.value}
            title={o.label}
            description={o.detail}
            selected={value === o.value}
            onSelect={() => setValue(o.value)}
          />
        ))}
      </div>
      {value !== current ? (
        <TextField
          label="From when?"
          type="date"
          value={from}
          max={today}
          onChange={(e) => setFrom(e.target.value || today)}
        />
      ) : null}
      <p className="type-meta text-text-2">
        Days before this keep what they were. Charts never compare across a change.
      </p>
      <PrimaryButton
        block
        loading={busy}
        disabled={value === current}
        onClick={async () => {
          setBusy(true);
          await changeMethod(db, value, from);
          toast('Saved');
          onDone();
        }}
      >
        Save
      </PrimaryButton>
    </div>
  );
}

function ProductsSheet({
  open,
  onClose,
  current,
}: {
  open: boolean;
  onClose: () => void;
  current: Product[];
}) {
  return (
    <BottomSheet open={open} onClose={onClose} title="What you use">
      {open ? <ProductsForm current={current} onDone={onClose} /> : null}
    </BottomSheet>
  );
}

function ProductsForm({ current, onDone }: { current: Product[]; onDone: () => void }) {
  const [value, setValue] = useState<Product[]>(current);
  const options = useMemo(
    () =>
      (Object.keys(PRODUCT_LABEL) as Product[]).map((v) => ({ value: v, label: PRODUCT_LABEL[v] })),
    [],
  );
  return (
    <div className="flex flex-col gap-5 pt-1">
      <ChoiceRow
        label="What you use"
        options={options}
        value={value}
        onToggle={(v) => setValue((x) => (x.includes(v) ? x.filter((y) => y !== v) : [...x, v]))}
      />
      <p className="type-meta text-text-2">
        Pads and tampons build the bleeding chart; a cup is counted in ml; cloth pads and period
        underwear as changes.
      </p>
      <PrimaryButton
        block
        onClick={async () => {
          await updateHealthSettings(db, { products: value });
          onDone();
        }}
      >
        Save
      </PrimaryButton>
    </div>
  );
}
