import type {
  CycleContext,
  HealthContext,
  HealthContextData,
  Profile,
} from '@/domain/models/schemas';

/**
 * Her method or situation sets what the app expects (plan section 8.5). No brands, doses or
 * advice about contraception, ever: the category only.
 */
export interface MethodRule {
  label: string;
  /** What a bleed is called with this method. */
  logs: 'period' | 'bleed' | 'bleeding' | 'symptoms';
  /** Whether a window is predicted. */
  predicts: boolean;
  /** Months without a period before the missed-period note (pass 1B), or null when off. */
  missedMonths: 3 | 6 | null;
  /** Unexpected heavy bleeding is still watched. */
  heavyWatch: boolean;
  /** One plain line the page shows for this method, or null for the standard page. */
  note: string | null;
}

export const METHOD_RULES: Record<CycleContext, MethodRule> = {
  regular: {
    label: 'Regular periods',
    logs: 'period',
    predicts: true,
    missedMonths: 3,
    heavyWatch: true,
    note: null,
  },
  irregular: {
    label: 'Irregular periods',
    logs: 'period',
    predicts: false,
    missedMonths: 6,
    heavyWatch: true,
    note: 'Your cycle varies, so we track without guessing dates.',
  },
  pill: {
    label: 'On the pill',
    logs: 'bleed',
    predicts: false,
    missedMonths: null,
    heavyWatch: true,
    note: 'Bleeds on the pill follow your pack. We track what you log.',
  },
  hormonal_coil: {
    label: 'Hormonal coil',
    logs: 'bleeding',
    predicts: false,
    missedMonths: null,
    heavyWatch: true,
    note: 'Irregular bleeding or no bleeding is common with your method. Tell your doctor if it worries you.',
  },
  implant_injection: {
    label: 'Implant or injection',
    logs: 'bleeding',
    predicts: false,
    missedMonths: null,
    heavyWatch: true,
    note: 'Irregular bleeding or no bleeding is common with your method. Tell your doctor if it worries you.',
  },
  copper_coil: {
    label: 'Copper coil',
    logs: 'period',
    predicts: true,
    missedMonths: 3,
    heavyWatch: true,
    note: 'Heavier periods and cramps are common with a copper coil, especially at first. Very heavy bleeding is still worth checking.',
  },
  no_periods: {
    label: 'No periods right now',
    logs: 'symptoms',
    predicts: false,
    missedMonths: null,
    heavyWatch: false,
    note: 'We track how you feel. Nothing is predicted.',
  },
  pregnant: {
    label: 'Pregnant or breastfeeding',
    logs: 'symptoms',
    predicts: false,
    missedMonths: null,
    heavyWatch: false,
    note: 'We don’t change training for pregnancy yet. Your doctor can tell you what’s right for you. Most women can keep exercising in pregnancy with their doctor’s OK.',
  },
  not_say: {
    label: 'Prefer not to say',
    logs: 'period',
    predicts: false,
    missedMonths: null,
    heavyWatch: true,
    note: null,
  },
};

export const methodRule = (context: CycleContext) => METHOD_RULES[context];

const alive = (c: HealthContext) => c.deletedAt === null;

/** Her context on a day: the latest change that started on or before it. */
export function contextOn(rows: HealthContext[], date: string): HealthContext | null {
  return (
    rows
      .filter((r) => alive(r) && r.effectiveFrom <= date)
      .sort(
        (a, b) =>
          b.effectiveFrom.localeCompare(a.effectiveFrom) || b.createdAt.localeCompare(a.createdAt),
      )[0] ?? null
  );
}

/**
 * Her settings now: the newest row, whatever its start date. Settings such as discreet mode
 * live on the newest row and are copied forward when the method changes.
 */
export function latestContext(rows: HealthContext[]): HealthContext | null {
  return (
    rows
      .filter(alive)
      .sort(
        (a, b) =>
          b.effectiveFrom.localeCompare(a.effectiveFrom) || b.createdAt.localeCompare(a.createdAt),
      )[0] ?? null
  );
}

/** Set up and switched on. Turned off: nothing shows or acts; data is kept. */
export const isOn = (ctx: HealthContextData | null | undefined): ctx is HealthContextData =>
  !!ctx && ctx.off !== true;

/** Tracking is for 18 and over at launch (DPDP Rules 2025); education for everyone. */
export const ADULT_AGE = 18;

export type Audience = 'invite' | 'available' | 'hidden' | 'under_18' | 'ask_age';

/**
 * Who sees what: women 18 and over are invited once; unspecified sex finds it in More with no
 * invitation; men do not see it (it appears if sex is changed in Profile); under 18 gets
 * education only; no birth date asks "Are you 18 or over?" once.
 */
export function audienceFor(
  profile: Pick<Profile, 'sex' | 'birthDate'> | null | undefined,
  age: number | null,
  adultConfirmed: boolean,
): Audience {
  const sex = profile?.sex ?? null;
  if (sex === 'male') return 'hidden';
  if (age !== null && age < ADULT_AGE) return 'under_18';
  if (age === null && !adultConfirmed) return 'ask_age';
  return sex === 'female' ? 'invite' : 'available';
}

/**
 * Stops every calorie cut in the app (plan section 8.9): the Brain, the setup plan, the energy
 * targets and a typed target. Only while she is set up and switched on.
 */
export function noCutReason(ctx: HealthContextData | null | undefined): 'pregnant' | null {
  return isOn(ctx) && ctx.context === 'pregnant' ? 'pregnant' : null;
}
