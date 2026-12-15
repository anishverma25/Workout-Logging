import type { DailyActivity, Experience, Goal, GymAccess, Sex } from '@/domain/models/schemas';
import type { DietType } from '@/features/setup/plan';
import type { WeightUnit } from '@/lib/units';

/**
 * The plan someone builds before they have an account (onboarding v2, December 2026). It lives
 * only on this phone: in localStorage, or in memory where storage is blocked. It never holds
 * cycle details, an email or a password. It is written into the account once the account opens
 * (`applyOnboarding`), then deleted. Internal names stay "overload".
 */
export const DRAFT_KEY = 'overload.onboarding.v1';
export const DRAFT_VERSION = 1;
/** An unfinished plan is kept this long, then starts over. */
export const DRAFT_DAYS = 14;

export type Motivation =
  'confidence' | 'health' | 'event' | 'sport' | 'consistency' | 'strength_daily';
export type Obstacle = 'gym_unsure' | 'no_progress' | 'food_hard' | 'motivation' | 'injury';

export interface OnboardingAnswers {
  goal: Goal | null;
  motivation: Motivation[];
  /** yyyy-mm-dd, only with the "event" reason. */
  eventDate: string | null;
  obstacles: Obstacle[];
  name: string;
  sex: Sex | null;
  birthDate: string;
  experience: Experience | null;
  trainingDays: number | null;
  sessionMinutes: number | null;
  equipment: GymAccess | null;
  heightCm: number | null;
  heightUnit: 'cm' | 'ft';
  /** Body weight today and the target, in `weightUnit`. */
  weight: number | null;
  targetWeight: number | null;
  weightUnit: WeightUnit;
  waistCm: number | null;
  bodyFatPct: number | null;
  dailyActivity: DailyActivity | null;
  dietType: DietType | null;
  /** Women 18+: whether the plan should work around her cycle. Only yes or no, nothing else. */
  cycleIntent: 'yes' | 'no' | null;
  /** The recommended routine is made with the account, unless they chose to pick one later. */
  routine: 'template' | 'none' | 'blank';
  committedAt: string | null;
  /**
   * Store apps: the workout reminder chosen on the commitment screen, "HH:MM", or "off". Null
   * where it was never asked (the website).
   */
  reminderTime: string | null;
}

export interface OnboardingDraft {
  v: typeof DRAFT_VERSION;
  /** Random, made on this phone: links the steps and the Pro screen variant to the account. */
  id: string;
  createdAt: string;
  /** The furthest screen reached, to resume there. */
  step: string;
  /** The Pro screen variant, fixed the first time "I'm new" is tapped. */
  variant: 'a' | 'b' | null;
  answers: OnboardingAnswers;
}

export const emptyAnswers = (): OnboardingAnswers => ({
  goal: null,
  motivation: [],
  eventDate: null,
  obstacles: [],
  name: '',
  sex: null,
  birthDate: '',
  experience: null,
  trainingDays: null,
  sessionMinutes: 60,
  equipment: null,
  heightCm: null,
  heightUnit: 'cm',
  weight: null,
  targetWeight: null,
  weightUnit: 'kg',
  waistCm: null,
  bodyFatPct: null,
  dailyActivity: null,
  dietType: null,
  cycleIntent: null,
  routine: 'template',
  committedAt: null,
  reminderTime: null,
});

const newId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
      });

export function newDraft(now: Date = new Date()): OnboardingDraft {
  return {
    v: DRAFT_VERSION,
    id: newId(),
    createdAt: now.toISOString(),
    step: 'welcome',
    variant: null,
    answers: emptyAnswers(),
  };
}

/** Where storage is blocked (some private windows), one sitting still works in memory. */
let memory: string | null = null;

function readRaw(): string | null {
  try {
    return localStorage.getItem(DRAFT_KEY);
  } catch {
    return memory;
  }
}

function writeRaw(value: string | null) {
  memory = value;
  try {
    if (value === null) localStorage.removeItem(DRAFT_KEY);
    else localStorage.setItem(DRAFT_KEY, value);
  } catch {
    // Kept in memory only.
  }
}

/** Answers that are numbers; every other answer is text, a list or null. */
const NUMBER_KEYS = new Set<keyof OnboardingAnswers>([
  'trainingDays',
  'sessionMinutes',
  'heightCm',
  'weight',
  'targetWeight',
  'waistCm',
  'bodyFatPct',
]);

/** What each text answer may be; anything else is dropped. */
const ALLOWED: Partial<Record<keyof OnboardingAnswers, RegExp>> = {
  goal: /^(hypertrophy|strength|strength_hypertrophy|fat_loss|recomposition|general_fitness)$/,
  motivation: /^(confidence|health|event|sport|consistency|strength_daily)$/,
  obstacles: /^(gym_unsure|no_progress|food_hard|motivation|injury)$/,
  sex: /^(male|female|unspecified)$/,
  birthDate: /^(\d{4}-\d{2}-\d{2})?$/,
  eventDate: /^\d{4}-\d{2}-\d{2}$/,
  experience: /^(beginner|intermediate|advanced)$/,
  equipment: /^(full_gym|dumbbells|home)$/,
  heightUnit: /^(cm|ft)$/,
  weightUnit: /^(kg|lb)$/,
  dailyActivity: /^(sitting|mixed|on_feet|physical)$/,
  dietType: /^(veg|egg|nonveg|jain)$/,
  cycleIntent: /^(yes|no)$/,
  routine: /^(template|none|blank)$/,
  committedAt: /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/,
  reminderTime: /^(off|([01]\d|2[0-3]):[0-5]\d)$/,
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Checks and repairs a stored draft: anything unexpected falls back to the empty value. */
export function parseDraft(raw: string | null, now: Date = new Date()): OnboardingDraft | null {
  if (!raw) return null;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!data || typeof data !== 'object') return null;
  const d = data as Partial<OnboardingDraft>;
  if (d.v !== DRAFT_VERSION || typeof d.id !== 'string' || !UUID.test(d.id)) return null;
  const created = typeof d.createdAt === 'string' ? Date.parse(d.createdAt) : NaN;
  if (!Number.isFinite(created)) return null;
  if (now.getTime() - created > DRAFT_DAYS * 86_400_000) return null;
  const base = emptyAnswers();
  const a = (
    d.answers && typeof d.answers === 'object' ? d.answers : {}
  ) as Partial<OnboardingAnswers>;
  const answers = { ...base } as OnboardingAnswers;
  for (const key of Object.keys(base) as (keyof OnboardingAnswers)[]) {
    const value = a[key];
    if (value === undefined) continue;
    const fallback = base[key];
    const set = (v: unknown) => ((answers as unknown as Record<string, unknown>)[key] = v);
    if (Array.isArray(fallback)) {
      if (Array.isArray(value)) {
        const allowed = ALLOWED[key]!;
        set(value.filter((v: unknown) => typeof v === 'string' && allowed.test(v)).slice(0, 8));
      }
    } else if (value === null) {
      if (fallback === null) set(null);
    } else if (NUMBER_KEYS.has(key)) {
      if (typeof value === 'number' && Number.isFinite(value)) set(value);
    } else if (typeof value === 'string' && value.length <= 120) {
      const allowed = ALLOWED[key];
      if (allowed ? allowed.test(value) : true) set(value);
    }
  }
  return {
    v: DRAFT_VERSION,
    id: d.id,
    createdAt: new Date(created).toISOString(),
    step: typeof d.step === 'string' && /^[a-z_]{1,24}$/.test(d.step) ? d.step : 'welcome',
    variant: d.variant === 'a' || d.variant === 'b' ? d.variant : null,
    answers,
  };
}

export function loadDraft(now: Date = new Date()): OnboardingDraft | null {
  const draft = parseDraft(readRaw(), now);
  // An expired or broken draft is removed, so it never comes back.
  if (!draft && readRaw() !== null) writeRaw(null);
  return draft;
}

export function saveDraft(draft: OnboardingDraft): void {
  writeRaw(JSON.stringify(draft));
}

export function clearDraft(): void {
  writeRaw(null);
}

/** Whether there is an unfinished plan worth offering to continue. */
export function hasDraftToResume(now: Date = new Date()): boolean {
  const d = loadDraft(now);
  return !!d && d.step !== 'welcome';
}
