import { levelOf } from './levels';
import type { CycleDayData, HealthContextData } from '@/domain/models/schemas';
import { methodRule } from './context';
import { addDaysKey, daysBetween, PBAC_HEAVY, type FlowTotals, type Period } from './cycles';

/**
 * Warning signs and under-fueling (plan "Macrotrophy for women", section 8.7, pass 1B), and the
 * order rules win in (section 10). Pure functions. The app refers and never diagnoses: every
 * card names the reason and who can help.
 */

export type FlagId =
  'heavy' | 'long_period' | 'missed' | 'strong_cramps' | 'short_cycles' | 'underfueling';

export interface Flag {
  id: FlagId;
  level: 'worth_checking';
  /** The reason in her own numbers. */
  reason: string;
  /** Who can help. */
  who: string;
}

/** Heavy flow on a day: heavy or very heavy, or soaking through every hour. */
export const heavyFlowDay = (d: CycleDayData | undefined) =>
  !!d &&
  (d.flow === 'heavy' || d.flow === 'very_heavy' || (d.flowSigns ?? []).includes('soaking_hourly'));

/** Heavy flow with dizziness or breathlessness today: care today, every suggestion stops. */
export function urgentToday(d: CycleDayData | undefined): boolean {
  if (!heavyFlowDay(d)) return false;
  const s = d!.symptoms ?? [];
  return s.includes('dizziness') || s.includes('breathlessness');
}

export const URGENT_TEXT =
  "Heavy bleeding with dizziness or breathlessness needs care today. If it's severe, call 112.";

export const MISSED_TEXT =
  "Periods can stop for many reasons: pregnancy, stress, a big change in training or eating, PCOS and others. If there's any chance of pregnancy, a test is the first step. A doctor can help find the reason.";

export const UNDERFUEL_TEXT =
  'Training hard while eating too little can stop periods. A doctor or sports dietitian can help.';

/** Periods over this many days are worth checking. */
export const LONG_PERIOD_DAYS = 7;
/** Cycles under this many days twice in a row are worth checking (usual normal range). */
export const SHORT_CYCLE_DAYS = 21;
/** No period for this many days after regular cycles is the under-fueling main signal. */
export const UNDERFUEL_GAP_DAYS = 60;
/** Faster than this share of body weight a week is a supporting signal. */
export const FAST_LOSS_SHARE = 0.0075;
/** Intake under this on most logged days for 2 weeks is a supporting signal. */
export const LOW_INTAKE_KCAL = 1500;

export interface FlagInput {
  today: string;
  ctx: HealthContextData | null;
  days: Map<string, CycleDayData>;
  periods: Period[];
  /** Bleeding chart and signs per period, oldest first (same order as `periods`). */
  totals: FlowTotals[];
  /** Supporting signals for under-fueling. */
  deficitGoal: boolean;
  /** Weekly weight change as a share of body weight (negative is loss), or null. */
  weeklyChange: number | null;
  /** Logged kcal per day for the last 14 days (only days with food logged). */
  recentKcal: number[];
}

const monthsDays = (m: number) => m * 30;

/** The latest period start, or her setup answer, or null. */
const lastStartOf = (input: FlagInput) =>
  input.periods.at(-1)?.start ?? input.ctx?.lastStart ?? null;

export function missedPeriod(input: FlagInput): { days: number } | null {
  if (!input.ctx) return null;
  const months = methodRule(input.ctx.context).missedMonths;
  const last = lastStartOf(input);
  if (!months || !last) return null;
  const gap = daysBetween(last, input.today);
  return gap >= monthsDays(months) ? { days: gap } : null;
}

/** "Worth checking" cards, most important first. Never during an urgent day. */
export function worthChecking(input: FlagInput): Flag[] {
  const out: Flag[] = [];
  const ctx = input.ctx;
  if (!ctx) return out;
  const rule = methodRule(ctx.context);
  const recent = input.periods.slice(-3);
  const totals = input.totals.slice(-3);
  const gyn = 'Worth checking with a gynaecologist.';

  if (rule.heavyWatch) {
    const heavy = totals.filter((t) => (t.pbac ?? 0) >= PBAC_HEAVY || t.signs.length > 0);
    if (heavy.length >= 2) {
      const scored = totals.filter((t) => (t.pbac ?? 0) >= PBAC_HEAVY).length;
      out.push({
        id: 'heavy',
        level: 'worth_checking',
        reason:
          scored >= 2
            ? `Your last ${scored} periods scored over ${PBAC_HEAVY} on the bleeding chart.`
            : `You logged heavy-flow signs on ${heavy.length} of your last ${totals.length} periods.`,
        who:
          ctx.context === 'copper_coil'
            ? `Heavier periods are common with a copper coil, but very heavy bleeding is still worth checking. ${gyn}`
            : gyn,
      });
    }
    const long = recent.filter((p) => !p.endGuessed && (p.days ?? 0) > LONG_PERIOD_DAYS);
    if (long.length)
      out.push({
        id: 'long_period',
        level: 'worth_checking',
        reason: `A recent period lasted ${long.at(-1)!.days} days.`,
        who: gyn,
      });
  }

  const missed = missedPeriod(input);
  if (missed)
    out.push({
      id: 'missed',
      level: 'worth_checking',
      reason: `No period logged for ${Math.floor(missed.days / 30)} months.`,
      who: MISSED_TEXT,
    });

  // Strong cramps on most period days in each of her last 3 periods.
  if (recent.length >= 3) {
    const strongCramps = recent.every((p) => {
      const end = p.end ?? input.today;
      let n = 0;
      let hit = 0;
      for (let d = p.start; d <= end; d = addDaysKey(d, 1)) {
        const day = input.days.get(d);
        if (!day) continue;
        n++;
        if (levelOf(day, 'cramps') === 'strong') hit++;
      }
      return n > 0 && hit * 2 > n;
    });
    if (strongCramps)
      out.push({
        id: 'strong_cramps',
        level: 'worth_checking',
        reason: 'You logged strong cramps on most period days for 3 periods in a row.',
        who: gyn,
      });
  }

  const lengths = input.periods
    .slice(1)
    .map((p, i) => daysBetween(input.periods[i]!.start, p.start));
  const lastTwo = lengths.slice(-2);
  if (lastTwo.length === 2 && lastTwo.every((n) => n < SHORT_CYCLE_DAYS))
    out.push({
      id: 'short_cycles',
      level: 'worth_checking',
      reason: `Your last 2 cycles were ${lastTwo.join(' and ')} days.`,
      who: gyn,
    });
  return out;
}

export interface Underfueling {
  on: boolean;
  /** The supporting signals seen, as plain lines. */
  signals: string[];
}

/** Natural cycles and the copper coil only: other methods change bleeding on their own. */
const NATURAL = new Set(['regular', 'copper_coil']);

/**
 * Under-fueling: the missed-period flag, or no period for 2 months after regular cycles. Any
 * supporting signal makes the card specific. She can clear it with "I've talked to a doctor".
 */
export function underfueling(input: FlagInput): Underfueling {
  const ctx = input.ctx;
  if (!ctx || !NATURAL.has(ctx.context)) return { on: false, signals: [] };
  const acked = (ctx as { doctorAck?: string }).doctorAck;
  const last = lastStartOf(input);
  if (!last) return { on: false, signals: [] };
  const gap = daysBetween(last, input.today);
  const regularBefore = input.periods.length >= 2;
  const main = !!missedPeriod(input) || (regularBefore && gap >= UNDERFUEL_GAP_DAYS);
  // "I've talked to a doctor" holds until a new period is logged.
  if (!main || (acked && acked >= last)) return { on: false, signals: [] };
  const signals: string[] = [];
  if (input.deficitGoal) signals.push('Your goal is set to lose fat.');
  if (input.weeklyChange !== null && input.weeklyChange < -FAST_LOSS_SHARE)
    signals.push('Your weight is falling faster than 0.75% a week.');
  if (input.recentKcal.length >= 10) {
    const low = input.recentKcal.filter((k) => k < LOW_INTAKE_KCAL).length;
    if (low * 2 > input.recentKcal.length)
      signals.push(
        `You logged under ${LOW_INTAKE_KCAL.toLocaleString('en-IN')} kcal on most days.`,
      );
  }
  let tired = 0;
  for (let i = 0; i < 14; i++)
    if ((input.days.get(addDaysKey(input.today, -i))?.symptoms ?? []).includes('tiredness'))
      tired++;
  if (tired >= 4) signals.push('You logged tiredness often in the last 2 weeks.');
  return { on: true, signals };
}

export interface CycleState {
  /** 1. Urgent today: every training and food suggestion stops. */
  urgent: boolean;
  /** 2 to 4. Why no calorie cut is allowed, in the order that wins. */
  noCut: 'pregnant' | 'underfueling' | null;
  /** 5. Notes only. */
  flags: Flag[];
  underfueling: Underfueling;
}

/** Everything the rules say today, in the order of section 10. */
export function cycleState(input: FlagInput): CycleState {
  const today = input.days.get(input.today);
  const urgent = urgentToday(today);
  const fuel = underfueling(input);
  const pregnant = input.ctx?.context === 'pregnant';
  return {
    urgent,
    noCut: pregnant ? 'pregnant' : fuel.on ? 'underfueling' : null,
    flags: urgent ? [] : worthChecking(input),
    underfueling: fuel,
  };
}
