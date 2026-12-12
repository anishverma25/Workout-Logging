import { levelsOf, overallOf, type SymptomLevels } from '@/domain/cycle/levels';
import { useState, type ReactNode } from 'react';
import { BottomSheet, PrimaryButton, SecondaryButton, TextButton } from '@/components/kit';
import { Minus, Plus } from 'lucide-react';
import { TextArea } from '@/components/ui/Fields';
import { haptic } from '@/lib/haptics';
import { useToast } from '@/components/ui/Toast';
import { db } from '@/data/db';
import { deleteCycleDay, logCycleDay } from '@/data/repositories/health';
import { mayBeSpotting, type Period } from '@/domain/cycle/cycles';
import {
  CYCLE_SYMPTOMS,
  type CycleSymptom,
  FLOW_LEVELS,
  FLOW_SIGNS,
  type CycleContext,
  type CycleDayData,
  type CycleEntry,
  type PERIOD_PRODUCTS,
} from '@/domain/models/schemas';
import { ChoiceRow } from './CycleSetupPage';
import { bleedWord, FLOW_LABEL, shortDay, SIGN_LABEL } from './copy';
import { SymptomPicker } from './SymptomPicker';

type Product = (typeof PERIOD_PRODUCTS)[number];
type Soak = { light: number; half: number; full: number };
const NO_SOAK: Soak = { light: 0, half: 0, full: 0 };

/**
 * Logging one day (plan section 8.1): start or end, flow, counts for what she uses (the
 * bleeding chart for pads and tampons, ml for a cup, changes for cloth), heavy-flow signs,
 * symptoms and a short note. Everything is optional; nothing is "no symptoms" unless she says.
 */
export function DaySheet({
  open,
  onClose,
  date,
  entry,
  periods,
  context,
  products,
  today,
  presetStart = false,
  symptomOrder = CYCLE_SYMPTOMS,
  usualSymptoms = 0,
}: {
  presetStart?: boolean;
  /** Chips with her usual ones first. */
  symptomOrder?: readonly CycleSymptom[];
  usualSymptoms?: number;
  open: boolean;
  onClose: () => void;
  date: string;
  entry: CycleEntry | null;
  periods: Period[];
  context: CycleContext;
  products: Product[];
  today: string;
}) {
  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={date === today ? 'Today' : shortDay(date)}
      subtitle="Log what you want. Everything is optional."
      tall
    >
      {open ? (
        <DayForm
          presetStart={presetStart}
          date={date}
          entry={entry}
          periods={periods}
          context={context}
          products={products}
          symptomOrder={symptomOrder}
          usualSymptoms={usualSymptoms}
          onDone={onClose}
        />
      ) : null}
    </BottomSheet>
  );
}

function DayForm({
  presetStart,
  date,
  entry,
  periods,
  context,
  products,
  symptomOrder,
  usualSymptoms,
  onDone,
}: {
  symptomOrder: readonly CycleSymptom[];
  usualSymptoms: number;
  date: string;
  entry: CycleEntry | null;
  periods: Period[];
  context: CycleContext;
  products: Product[];
  onDone: () => void;
  presetStart: boolean;
}) {
  const toast = useToast();
  const d = entry?.data ?? {};
  const word = bleedWord(context);
  const [start, setStart] = useState(!!d.periodStart || presetStart);
  const [end, setEnd] = useState(!!d.periodEnd);
  const [flow, setFlow] = useState<CycleDayData['flow']>(d.flow ?? null);
  const [pads, setPads] = useState<Soak>(d.pads ?? NO_SOAK);
  const [tampons, setTampons] = useState<Soak>(d.tampons ?? NO_SOAK);
  const [clotsSmall, setClotsSmall] = useState(d.clotsSmall ?? 0);
  const [clotsLarge, setClotsLarge] = useState(d.clotsLarge ?? 0);
  const [flooding, setFlooding] = useState(d.flooding ?? 0);
  const [cupMl, setCupMl] = useState(d.cupMl ?? 0);
  const [changes, setChanges] = useState(d.changes ?? 0);
  const [signs, setSigns] = useState<string[]>(d.flowSigns ?? []);
  const [overall, setOverall] = useState<'none' | 'mild' | 'strong' | ''>(d.overall ?? '');
  const [levels, setLevels] = useState<SymptomLevels>(() => levelsOf(d));
  const symptoms = Object.keys(levels) as CycleSymptom[];
  const [note, setNote] = useState(d.note ?? '');
  const [askSpotting, setAskSpotting] = useState(false);
  const [busy, setBusy] = useState(false);

  // What she uses decides the counters; with nothing chosen, pads (the most common in India).
  const uses = new Set<Product>(products.length ? products : ['pads']);
  const bleeding =
    start ||
    (!!flow && flow !== 'spotting') ||
    periods.some((p) => p.start <= date && (p.end ?? date) >= date);

  async function save(spotting = false) {
    if (start && !d.periodStart && !spotting && !askSpotting && mayBeSpotting(periods, date)) {
      setAskSpotting(true);
      return;
    }
    setBusy(true);
    try {
      const startNow = spotting ? false : start;
      await logCycleDay(db, date, {
        periodStart: startNow,
        periodEnd: end,
        flow: spotting ? 'spotting' : flow,
        pads: uses.has('pads') ? pads : undefined,
        tampons: uses.has('tampons') ? tampons : undefined,
        clotsSmall,
        clotsLarge,
        flooding,
        cupMl: uses.has('cup') ? cupMl : undefined,
        changes: uses.has('cloth') || uses.has('underwear') ? changes : undefined,
        flowSigns: signs as CycleDayData['flowSigns'],
        overall: overallOf(overall || null, levels),
        // Symptoms count only on a Mild or Strong day, each with its own level.
        symptoms: overall === 'mild' || overall === 'strong' ? symptoms : [],
        symptomLevels: overall === 'mild' || overall === 'strong' ? levels : {},
        note: note.trim(),
      });
      toast('Saved');
      onDone();
    } catch {
      toast('Could not save. Try again.');
      setBusy(false);
    }
  }

  if (askSpotting)
    return (
      <div className="flex flex-col gap-4 pt-2" data-cycle-spotting>
        <p className="type-headline text-text-1">New period or spotting?</p>
        <p className="type-body text-text-2">
          Your last {word.toLowerCase()} started less than 10 days before this day. Spotting is
          logged as flow and does not start a new cycle.
        </p>
        <PrimaryButton block loading={busy} onClick={() => void save(false)}>
          New {word.toLowerCase()}
        </PrimaryButton>
        <SecondaryButton block disabled={busy} onClick={() => void save(true)}>
          Spotting
        </SecondaryButton>
      </div>
    );

  const toggle = (set: (f: (x: string[]) => string[]) => void) => (v: string) =>
    set((x) => (x.includes(v) ? x.filter((y) => y !== v) : [...x, v]));

  return (
    <div className="flex flex-col gap-7 pt-1 pb-2" data-cycle-day={date}>
      <Block title={word}>
        <div className="grid grid-cols-2 gap-2">
          <ToggleTile
            on={start}
            onClick={() => setStart((v) => !v)}
            label={`${word} started`}
            data="start"
          />
          <ToggleTile
            on={end}
            onClick={() => setEnd((v) => !v)}
            label={`${word} ended`}
            data="end"
          />
        </div>
      </Block>

      <Block title="Flow">
        <ChoiceRow
          label="Flow"
          options={FLOW_LEVELS.map((v) => ({ value: v, label: FLOW_LABEL[v] }))}
          value={flow ? [flow] : []}
          onToggle={(v) => setFlow((f) => (f === v ? null : v))}
        />
      </Block>

      {bleeding || start || flow ? (
        <>
          {uses.has('pads') ? (
            <Block
              title="Pads changed today"
              hint="By how soaked each one was. This builds the bleeding chart doctors use."
            >
              <SoakCounters value={pads} onChange={setPads} kind="pad" />
            </Block>
          ) : null}
          {uses.has('tampons') ? (
            <Block title="Tampons changed today" hint="By how soaked each one was.">
              <SoakCounters value={tampons} onChange={setTampons} kind="tampon" />
            </Block>
          ) : null}
          {uses.has('cup') ? (
            <Block title="Cup" hint="Add up the ml marked on the cup each time you empty it.">
              <Counter label="ml today" value={cupMl} onChange={setCupMl} max={500} step={5} />
            </Block>
          ) : null}
          {uses.has('cloth') || uses.has('underwear') ? (
            <Block
              title="Changes today"
              hint="Cloth pads and period underwear are counted as changes."
            >
              <Counter label="Changes" value={changes} onChange={setChanges} max={30} />
            </Block>
          ) : null}
          <Block title="Clots and flooding">
            <div className="flex flex-col gap-2">
              <Counter
                label="Small clots (smaller than a coin)"
                value={clotsSmall}
                onChange={setClotsSmall}
              />
              <Counter
                label="Large clots (a coin or bigger)"
                value={clotsLarge}
                onChange={setClotsLarge}
              />
              <Counter label="Times it leaked through" value={flooding} onChange={setFlooding} />
            </div>
          </Block>
          <Block title="Any of these?">
            <ChoiceRow
              label="Heavy flow signs"
              options={FLOW_SIGNS.map((v) => ({ value: v as string, label: SIGN_LABEL[v] }))}
              value={signs}
              onToggle={toggle(setSigns)}
            />
          </Block>
        </>
      ) : null}

      <Block title="How you feel">
        <SymptomPicker
          level={overall || null}
          onLevel={(l) => setOverall(l)}
          levels={levels}
          onLevels={setLevels}
          order={symptomOrder}
          usualCount={usualSymptoms}
        />
        {(overall === 'mild' || overall === 'strong') &&
        (symptoms.includes('dizziness') || symptoms.includes('breathlessness')) ? (
          <p
            className="type-meta mt-3 rounded-card bg-warning-dim px-3.5 py-3 text-text-1"
            role="note"
            data-cycle-urgent
          >
            Heavy bleeding with dizziness or breathlessness needs care today. If it’s severe, call
            112.
          </p>
        ) : null}
      </Block>

      <TextArea
        label="Note (optional)"
        value={note}
        maxLength={200}
        onChange={(e) => setNote(e.target.value)}
        placeholder="Anything you want to remember"
      />

      <div className="flex flex-col gap-2">
        <PrimaryButton block loading={busy} onClick={() => void save()} data-cycle-save>
          Save
        </PrimaryButton>
        {entry ? (
          <TextButton
            tone="danger"
            className="self-center"
            onClick={async () => {
              await deleteCycleDay(db, entry.id);
              toast('Day deleted');
              onDone();
            }}
          >
            Delete this day
          </TextButton>
        ) : null}
      </div>
    </div>
  );
}

function Block({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="type-subhead font-semibold text-text-1">{title}</h3>
      {hint ? <p className="type-meta mt-0.5 text-text-2">{hint}</p> : null}
      <div className="mt-2.5">{children}</div>
    </section>
  );
}

function ToggleTile({
  on,
  onClick,
  label,
  data,
}: {
  on: boolean;
  onClick: () => void;
  label: string;
  data: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      data-cycle-toggle={data}
      className={
        on
          ? 'pressable chrome type-subhead min-h-12 rounded-card bg-lime px-3 font-semibold text-on-lime'
          : 'pressable chrome type-subhead min-h-12 rounded-card bg-surface-2 px-3 font-semibold text-text-1'
      }
    >
      {label}
    </button>
  );
}

function Counter({
  label,
  value,
  onChange,
  max = 50,
  step = 1,
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
  max?: number;
  step?: number;
}) {
  const btn =
    'pressable chrome inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-fill text-text-1 disabled:text-text-3';
  return (
    <div
      className="flex min-h-14 items-center gap-3 rounded-card bg-surface-2 py-2 pr-2 pl-4"
      role="group"
      aria-label={label}
    >
      <span className="type-body min-w-0 flex-1 text-text-1">{label}</span>
      <button
        type="button"
        className={btn}
        aria-label={`Decrease ${label}`}
        disabled={value <= 0}
        onClick={() => onChange(Math.max(0, value - step))}
      >
        <Minus className="size-4" aria-hidden />
      </button>
      <output
        aria-live="polite"
        aria-label={label}
        className="type-headline tabular w-9 text-center text-text-1"
      >
        {value}
      </output>
      <button
        type="button"
        className={btn}
        aria-label={`Increase ${label}`}
        disabled={value >= max}
        onClick={() => {
          haptic('light');
          onChange(Math.min(max, value + step));
        }}
      >
        <Plus className="size-4" aria-hidden />
      </button>
    </div>
  );
}

function SoakCounters({
  value,
  onChange,
  kind,
}: {
  value: Soak;
  onChange: (s: Soak) => void;
  kind: 'pad' | 'tampon';
}) {
  const rows: { key: keyof Soak; label: string }[] = [
    { key: 'light', label: 'Lightly soaked' },
    { key: 'half', label: 'Half soaked' },
    { key: 'full', label: 'Fully soaked' },
  ];
  return (
    <div className="flex flex-col gap-2" data-soak={kind}>
      {rows.map((r) => (
        <Counter
          key={r.key}
          label={r.label}
          value={value[r.key]}
          onChange={(n) => onChange({ ...value, [r.key]: n })}
        />
      ))}
    </div>
  );
}
