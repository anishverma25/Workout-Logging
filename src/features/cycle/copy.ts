import type {
  CycleContext,
  CYCLE_SYMPTOMS,
  FLOW_LEVELS,
  FLOW_SIGNS,
  HARD_DAYS,
  HEALTH_MODULES,
  PERIOD_PRODUCTS,
  STATED_LENGTHS,
} from '@/domain/models/schemas';
import { METHOD_RULES } from '@/domain/cycle/context';

/**
 * Words for cycle and health (plan "Macrotrophy for women", section 15): sentence case, short,
 * never blaming, symptoms and her own history, never phases or hormones. `copy.test.ts` scans
 * every file in this folder for words the plan rules out.
 */

export const PAGE_TITLE = 'Cycle and health';
/** The neutral name in discreet mode. */
export const DISCREET_TITLE = 'Health';

export const SYMPTOM_LABEL: Record<(typeof CYCLE_SYMPTOMS)[number], string> = {
  cramps: 'Cramps',
  tiredness: 'Tiredness',
  headache: 'Headache',
  bloating: 'Bloating',
  back_pain: 'Back pain',
  breast_tenderness: 'Breast tenderness',
  low_mood: 'Low mood',
  poor_sleep: 'Poor sleep',
  dizziness: 'Dizziness',
  breathlessness: 'Breathlessness',
};

export const FLOW_LABEL: Record<(typeof FLOW_LEVELS)[number], string> = {
  spotting: 'Spotting',
  light: 'Light',
  medium: 'Medium',
  heavy: 'Heavy',
  very_heavy: 'Very heavy',
};

export const SIGN_LABEL: Record<(typeof FLOW_SIGNS)[number], string> = {
  under_2_hours: 'Changing in under 2 hours',
  soaking_hourly: 'Soaking through every hour',
  doubling_up: 'Doubling up',
  changing_at_night: 'Changing at night',
  large_clots: 'Clots bigger than a coin',
};

export const PRODUCT_LABEL: Record<(typeof PERIOD_PRODUCTS)[number], string> = {
  pads: 'Pads',
  cloth: 'Cloth pads',
  tampons: 'Tampons',
  cup: 'Cup',
  underwear: 'Period underwear',
};

export const HARD_DAY_LABEL: Record<(typeof HARD_DAYS)[number], string> = {
  before: 'Before it starts',
  day1: 'Day 1',
  day2: 'Day 2',
  day3: 'Day 3',
  later: 'Later',
  none: 'None',
};

export const LENGTH_LABEL: Record<(typeof STATED_LENGTHS)[number], string> = {
  '21_25': 'About 21 to 25 days',
  '26_30': 'About 26 to 30 days',
  '31_35': 'About 31 to 35 days',
  varies: 'It varies',
  unknown: 'I don’t know',
};

/** What would help, in setup. Pass 2 parts are chosen now and switch on when they arrive. */
export const MODULE_LABEL: Record<
  (typeof HEALTH_MODULES)[number],
  { label: string; later?: boolean }
> = {
  tracking: { label: 'Track my period and symptoms' },
  hard_days: { label: 'Better sessions on hard days', later: true },
  weight: { label: 'Stop my period from messing up my weight and calories' },
  heavy: { label: 'Heavy periods' },
  nutrients: { label: 'Iron and calcium from my food', later: true },
  pcos: { label: 'PCOS', later: true },
  pelvic: { label: 'Leaks or pressure when lifting', later: true },
};

export const CONTEXT_OPTIONS: { value: CycleContext; label: string; detail?: string }[] = [
  { value: 'regular', label: METHOD_RULES.regular.label },
  { value: 'irregular', label: METHOD_RULES.irregular.label },
  { value: 'pill', label: METHOD_RULES.pill.label },
  { value: 'hormonal_coil', label: METHOD_RULES.hormonal_coil.label, detail: 'For example Mirena' },
  { value: 'implant_injection', label: METHOD_RULES.implant_injection.label },
  { value: 'copper_coil', label: METHOD_RULES.copper_coil.label },
  { value: 'no_periods', label: METHOD_RULES.no_periods.label },
  { value: 'pregnant', label: METHOD_RULES.pregnant.label },
  { value: 'not_say', label: METHOD_RULES.not_say.label },
];

/** Has bleeding to log (setup asks about hard days and products only then). */
export const hasPeriods = (c: CycleContext) => c !== 'no_periods' && c !== 'pregnant';

/** What a bleed is called with her method, for buttons ("Period started", "Bleeding started"). */
export function bleedWord(c: CycleContext): string {
  const logs = METHOD_RULES[c].logs;
  return logs === 'bleed' ? 'Bleed' : logs === 'bleeding' ? 'Bleeding' : 'Period';
}

const dayMonth = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});
/** "12 Dec" for a yyyy-mm-dd key. */
export const shortDay = (key: string) => dayMonth.format(new Date(`${key}T12:00:00Z`));
/** "12 to 16 Dec", or "30 Dec to 3 Jan". */
export function windowText(from: string, to: string): string {
  if (from === to) return shortDay(from);
  const sameMonth = from.slice(0, 7) === to.slice(0, 7);
  return sameMonth
    ? `${Number(from.slice(8))} to ${shortDay(to)}`
    : `${shortDay(from)} to ${shortDay(to)}`;
}
