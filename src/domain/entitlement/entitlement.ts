import { FREE_PROGRESS_DAYS, FREE_ROUTINES } from './limits';
import { z } from 'zod';

/**
 * Who gets what. The single place access is decided: every Pro gate in the app calls
 * `hasFeature`, and nothing else reads plan data.
 *
 * Inputs come from the server (`get_my_subscription`): timestamps set by the database and the
 * server's own clock, so changing the device clock, local storage or the URL changes nothing.
 */

export { TRIAL_DAYS, TRIAL_HOURS } from './limits';

const ts = z
  .string()
  .nullable()
  .transform((v) => (v ? new Date(v) : null))
  .refine((d) => d === null || !Number.isNaN(d.getTime()), 'Invalid timestamp');

export const SubscriptionSnapshot = z.object({
  status: z.enum(['trialing', 'payment_pending', 'active', 'expired', 'revoked']),
  trial_started_at: ts,
  trial_expires_at: ts,
  pro_started_at: ts,
  pro_expires_at: ts,
  payment_reference: z.string().nullable(),
  payment_submitted_at: ts,
  updated_at: ts,
  server_now: ts,
  /** Early access is open: every account has every Pro feature, with no clock. */
  early_access: z.boolean().optional().default(false),
  /** Joined during early access. Stays true after it ends. */
  founding_member: z.boolean().optional().default(false),
  /** The Razorpay plan the account is on (monthly, quarterly, yearly), if any. */
  billing_plan: z.string().nullable().optional().default(null),
  /** How Pro was bought: a renewing subscription, or a single payment ('once'). */
  billing_kind: z.string().nullable().optional().default(null),
  /** The plan was bought at a price that has since changed (servers before 0024 leave it out). */
  legacy_price: z.boolean().nullable().optional().default(null),
  /** The code an early member can still use, and its percent (servers from 0027). */
  early_code: z.string().nullable().optional().default(null),
  early_percent: z.number().nullable().optional().default(null),
  /** Razorpay's state of that subscription: active, pending, halted, cancelled... */
  billing_status: z.string().nullable().optional().default(null),
  /** Renewal is off: Pro runs to the end of the paid period, then stops. */
  cancel_at_period_end: z.boolean().optional().default(false),
  /** 1:1 coaching runs until this time (November 2026). Absent on older servers. */
  coaching_expires_at: ts.optional().default(null),
  /** Pro bought in the App Store or Google Play (servers from 0050). */
  store: z.enum(['app_store', 'play']).nullable().optional().default(null),
  store_product: z.string().nullable().optional().default(null),
  store_expires_at: ts.optional().default(null),
  store_will_renew: z.boolean().nullable().optional().default(null),
});
export type SubscriptionSnapshot = z.infer<typeof SubscriptionSnapshot>;

export type Plan = 'guest' | 'free' | 'trial' | 'pro' | 'founding';

export interface Entitlement {
  plan: Plan;
  /** Pro features are available (during the trial or with Pro). */
  pro: boolean;
  trialEndsAt: Date | null;
  trialEnded: boolean;
  proEndsAt: Date | null;
  /** Had Pro before, and it has run out. */
  proEnded: boolean;
  /** A UPI reference was submitted and is waiting for the administrator. */
  paymentPending: boolean;
  paymentReference: string | null;
  /** Time left in the current trial or Pro period. */
  remainingMs: number | null;
  /** This account's trial length in hours (168 before 15 November 2026, 336 after). */
  trialHours: number | null;
  /** Joined during early access. */
  foundingMember: boolean;
  /** The paid plan, when Pro comes from a Razorpay subscription. */
  billingPlan: string | null;
  /** The subscription renews by itself at the end of the period. */
  renews: boolean;
  /** Pro was paid for once, with no renewal. */
  paidOnce: boolean;
  /** Razorpay could not take the last renewal (pending or halted). */
  paymentIssue: boolean;
  /** The running plan was bought at a price that has since changed; it ends with its paid period. */
  legacyPrice: boolean;
  /** Paid before the November 2026 prices and has a code of their own still to use. */
  earlyCode: { code: string; percent: number } | null;
  /** 1:1 coaching is on (it includes Pro), and when it ends. */
  coaching: boolean;
  coachingEndsAt: Date | null;
  /** The current Pro comes from an App Store or Google Play subscription. */
  store: 'app_store' | 'play' | null;
  /** That store subscription renews by itself. */
  storeRenews: boolean;
}

const GUEST: Entitlement = {
  plan: 'guest',
  pro: false,
  trialEndsAt: null,
  trialEnded: false,
  proEndsAt: null,
  proEnded: false,
  paymentPending: false,
  paymentReference: null,
  remainingMs: null,
  trialHours: null,
  foundingMember: false,
  billingPlan: null,
  renews: false,
  paidOnce: false,
  paymentIssue: false,
  legacyPrice: false,
  earlyCode: null,
  coaching: false,
  coachingEndsAt: null,
  store: null,
  storeRenews: false,
};

/** `now` must already be on the server's clock (see `serverNow`). */
export function resolveEntitlement(sub: SubscriptionSnapshot | null, now: Date): Entitlement {
  if (!sub) return GUEST;
  const t = now.getTime();
  const revoked = sub.status === 'revoked';
  const proStarted = !sub.pro_started_at || sub.pro_started_at.getTime() <= t;
  const proActive =
    !revoked && !!sub.pro_expires_at && proStarted && t < sub.pro_expires_at.getTime();
  const trialActive = !!sub.trial_expires_at && t < sub.trial_expires_at.getTime();
  // Early access comes from the server's setting; a revoked account does not get it.
  const founding = sub.early_access && !revoked;
  const storeActive =
    proActive && !!sub.store && !!sub.store_expires_at && t < sub.store_expires_at.getTime();
  const plan: Plan = founding ? 'founding' : proActive ? 'pro' : trialActive ? 'trial' : 'free';
  const endsAt =
    plan === 'pro' ? sub.pro_expires_at : plan === 'trial' ? sub.trial_expires_at : null;
  return {
    plan,
    pro: plan === 'pro' || plan === 'trial' || plan === 'founding',
    trialEndsAt: sub.trial_expires_at,
    trialEnded: !trialActive && !founding,
    proEndsAt: sub.pro_expires_at,
    proEnded: !proActive && !!sub.pro_expires_at && sub.pro_expires_at.getTime() <= t,
    paymentPending: sub.status === 'payment_pending' && !proActive && !founding,
    paymentReference: sub.payment_reference,
    remainingMs: endsAt ? Math.max(0, endsAt.getTime() - t) : null,
    trialHours:
      sub.trial_started_at && sub.trial_expires_at
        ? Math.round((sub.trial_expires_at.getTime() - sub.trial_started_at.getTime()) / 3_600_000)
        : null,
    foundingMember: sub.founding_member,
    billingPlan: sub.billing_plan,
    paidOnce: !!sub.billing_plan && sub.billing_kind === 'once',
    renews:
      !!sub.billing_plan &&
      sub.billing_kind !== 'once' &&
      (sub.billing_status === 'active' || sub.billing_status === 'authenticated') &&
      !sub.cancel_at_period_end,
    paymentIssue: sub.billing_status === 'pending' || sub.billing_status === 'halted',
    legacyPrice: plan === 'pro' && sub.legacy_price === true && sub.billing_kind !== 'once',
    earlyCode:
      !revoked && sub.early_code && sub.early_percent
        ? { code: sub.early_code, percent: sub.early_percent }
        : null,
    coaching: !revoked && !!sub.coaching_expires_at && t < sub.coaching_expires_at.getTime(),
    coachingEndsAt: sub.coaching_expires_at,
    store: storeActive ? sub.store : null,
    storeRenews: storeActive && sub.store_will_renew === true,
  };
}

/**
 * The server's current time, estimated from the last response: the device clock may be wrong
 * or changed on purpose, but the time elapsed since that response is still measured locally.
 */
export function serverNow(clockOffsetMs: number, deviceNow: number = Date.now()): Date {
  return new Date(deviceNow + clockOffsetMs);
}

export type ProFeature =
  | 'long_range'
  | 'muscle_balance'
  | 'progression'
  | 'strength_levels'
  | 'training_balance'
  | 'plateaus'
  | 'weekly_checkin'
  | 'goal_projection'
  | 'recaps'
  | 'ai_coach'
  | 'ai_food'
  | 'food_insights'
  | 'group_boards'
  | 'weekly_report'
  | 'adaptive_plan'
  | 'meal_plan'
  | 'copy_routines'
  | 'story_designs'
  | 'unlimited_routines'
  | 'eat_next'
  | 'gym_tools'
  | 'body_measurements'
  | 'usual_meals'
  | 'recipe_builder';

export const PRO_FEATURES: Record<ProFeature, { title: string; description: string }> = {
  long_range: {
    title: '30-day, 90-day and all-time trends',
    description: `Free shows your last ${FREE_PROGRESS_DAYS} days. Pro shows strength, volume and consistency across months.`,
  },
  unlimited_routines: {
    title: 'Unlimited routines',
    description: `Free keeps ${FREE_ROUTINES} routines. Pro keeps as many as you like: a cut, a bulk, a travel plan.`,
  },
  // Macros for meals and the day are free for everyone (December 2026); Pro keeps Eat next.
  eat_next: {
    title: 'What to eat next',
    description:
      'Foods you usually eat that fit the calories and protein left in your day, added in one tap.',
  },
  gym_tools: {
    title: 'Gym tools',
    description:
      'Plate calculator, warm-up sets, supersets and smart exercise swaps in the logger.',
  },
  body_measurements: {
    title: 'Body measurements and photo comparison',
    description:
      'Waist, chest, arms and more with a trend for each, a body-fat estimate, and progress photos side by side.',
  },
  recipe_builder: {
    title: 'Recipe builder',
    description:
      'Build any dish made at home from the food database, in grams or spoons, and log a share of the pot. Recipes you already made stay yours to log.',
  },
  usual_meals: {
    title: 'Usual meals in one tap',
    description:
      'Log the breakfast or lunch you eat most days with one tap, from Home or the Food page.',
  },
  muscle_balance: {
    title: 'Sets per muscle group',
    description: 'Weekly hard sets for every muscle, to spot what is under or over trained.',
  },
  progression: {
    title: 'Progression suggestions',
    description: 'When you hit the top of your rep range at the right effort, the app says so.',
  },
  strength_levels: {
    title: 'Strength levels and DOTS',
    description:
      'See how your main lifts compare with standard levels for your body weight, and your DOTS score.',
  },
  training_balance: {
    title: 'Balance ratios',
    description: 'Push against pull, quads against hamstrings, upper against lower body.',
  },
  plateaus: {
    title: 'Plateau detection',
    description: 'Spots lifts that have stalled for 3 weeks and suggests what to change.',
  },
  weekly_checkin: {
    title: 'Weekly check-in',
    description: 'Every Monday: what improved, what stalled and one thing to focus on.',
  },
  goal_projection: {
    title: 'Goal projections',
    description: 'When you will reach each goal at your current rate of progress.',
  },
  recaps: {
    title: 'Monthly and yearly recaps',
    description: 'Your month and your year in numbers, as a card you can share.',
  },
  ai_coach: {
    title: 'Macrotrophy AI',
    description:
      'Ask about your training and food in any language, or tap Explain on a card. Answers use your own logged numbers.',
  },
  ai_food: {
    title: 'AI food logging',
    description:
      'Snap your plate or tell Macrotrophy AI what you ate, typed or spoken. It finds any food, brand or restaurant dish, reads nutrition labels and fills your plate.',
  },
  group_boards: {
    title: 'Every group leaderboard',
    description:
      'Consistency, effort, progress and volume boards in your groups, on top of the Macrotrophy Score.',
  },
  weekly_report: {
    title: 'Weekly intelligence report',
    description:
      'Every week, your training and food read together: what changed, what it means and three things to do next week. Download it as a PDF.',
  },
  adaptive_plan: {
    title: 'A plan that adapts every week',
    description:
      'Every week the app reads your weight, food and lifts and proposes next week: calories, protein, sets per muscle, a lighter week when you need one. It plans around exams, travel, fasts and anything that hurts. Nothing changes without your yes.',
  },
  meal_plan: {
    title: 'Indian meal plan and grocery list',
    description:
      'Seven days of meals that hit your targets, built for home, hostel, mess or PG food, your diet and your budget, with one grocery list.',
  },
  copy_routines: {
    title: 'Copy routines from the leaderboard',
    description:
      'See what the people at the top of the board train, and copy their plan into your own routines in one tap.',
  },
  story_designs: {
    title: 'Every story card design',
    description:
      'LED scoreboard, die-cut sticker, caption note and rings widget, on top of the free designs.',
  },
  food_insights: {
    title: 'Food insights',
    description:
      'A daily analysis of your food against published ranges, your real maintenance calories from what you eat and weigh, food trends and protein help with one tap.',
  },
};

/**
 * Always free, during and after the trial. History is never locked. Macrotrophy AI is Pro only
 * (its services are on free tiers). Free is a complete logger; Pro is what tells you what to do.
 */
export const FREE_FEATURES = [
  'Unlimited workout logging with last time beside every set',
  'Your full workout history and every personal record',
  `${FREE_ROUTINES} routines, from any template or built your own`,
  'Indian food logging with calories and macros, by the katori, plate or roti',
  'A group, a duel a week and the global leaderboard',
  'Body weight, goals and progress photos',
  `Progress for the last ${FREE_PROGRESS_DAYS} days`,
  'Backup and sync across your devices',
];

export function hasFeature(entitlement: Entitlement, _feature: ProFeature): boolean {
  // Every Pro feature is included in both the trial and Pro.
  return entitlement.pro;
}

/** "3 days 4 hours", "5 hours 10 minutes", "12 minutes". */
export function formatRemaining(ms: number): string {
  const minutes = Math.floor(ms / 60_000);
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const mins = minutes % 60;
  const unit = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
  if (days > 0)
    return hours > 0 ? `${unit(days, 'day')} ${unit(hours, 'hour')}` : unit(days, 'day');
  if (hours > 0)
    return mins > 0 ? `${unit(hours, 'hour')} ${unit(mins, 'minute')}` : unit(hours, 'hour');
  return unit(Math.max(1, mins), 'minute');
}
