import type {
  Exercise,
  FoodLog,
  Goal,
  ReminderPrefs,
  RoutineDay,
  RoutineExercise,
} from '@/domain/models/schemas';
import { isLoadEligible, type Session } from '@/domain/analytics/sessions';
import { plannedDayOn } from '@/domain/analytics/schedule';
import { mealTemplates } from '@/domain/nutrition/analysis';
import {
  addDays,
  differenceInCalendarDays,
  startOfDay,
  startOfWeek,
  toDateKey,
  type WeekStartsOn,
} from '@/lib/dates';
import { formatWeightValue, type WeightUnit } from '@/lib/units';

/**
 * Reminders the iPhone app schedules for itself, written for one person from their own data.
 *
 * Every reminder is chosen from scenarios (first workout, back after a break, a record within
 * reach, the session that completes the week, a streak, a rematch with last time's top set, a
 * usual breakfast, a food-logging run, protein earlier in the day...). Each scenario only counts
 * when its facts are true for this person, and the most specific one wins, so the line reads as
 * if it was written for them. Lines rotate by date, so the same one does not show two days
 * running.
 *
 * House rules (owner, 15 December 2026): short and cheeky in the Zomato spirit, a little
 * Hinglish, every number real and from the person's own logs, no guilt about food, weight or
 * missed days, no emoji, no em dashes, nothing between 10 pm and 7 am, at most two meal nudges a
 * day.
 */

export type ReminderKind = 'workout' | 'meal' | 'weekly' | 'trial' | 'comeback';

export interface PlannedReminder {
  id: number;
  kind: ReminderKind;
  /** Which scenario picked the line (for tests and the approval sheet). */
  scenario: string;
  at: Date;
  title: string;
  body: string;
  /** Where a tap opens. */
  route: string;
}

export const QUIET_START = 22;
export const QUIET_END = 7;
/** How far ahead workout reminders are scheduled (iOS keeps at most 64 pending). */
export const WORKOUT_DAYS_AHEAD = 14;
/** Days without opening the app before a "where were we" note, then a second one. */
export const COMEBACK_AFTER_DAYS = [4, 10];

const ID_BASE: Record<ReminderKind, number> = {
  workout: 1000,
  meal: 2000,
  weekly: 3000,
  trial: 4000,
  comeback: 5000,
};

type Meal = 'breakfast' | 'lunch' | 'dinner';
const MEAL_DEFAULT_TIME: Record<Meal, string> = {
  breakfast: '09:30',
  lunch: '14:00',
  dinner: '21:00',
};

export interface ReminderInput {
  now: Date;
  prefs: ReminderPrefs | null | undefined;
  name: string | null;
  goal: Goal | null;
  dietType: 'veg' | 'egg' | 'nonveg' | 'jain' | null;
  days: RoutineDay[];
  slots: RoutineExercise[];
  exercises: Exercise[];
  /** Completed workouts, oldest first. */
  sessions: Session[];
  unit: WeightUnit;
  /** Sessions a week the person aims for. */
  weekTarget: number | null;
  /** Weeks in a row on target. */
  streakWeeks: number;
  foodLogs: FoodLog[];
  proteinTargetG: number | null;
  pro: boolean;
  trialEndsAt: Date | null;
  trialStartedAt: Date | null;
  /** The person's own week start (Monday unless they chose Sunday). */
  weekStartsOn?: WeekStartsOn;
}

interface Line {
  title: string;
  body: string;
}
interface Scenario {
  name: string;
  /** Higher is more specific to this person. */
  score: number;
  lines: Line[];
}

/** "18:30" on a date, moved out of quiet hours (22:00 to 07:00). */
export function atTime(date: Date, hhmm: string): Date {
  const [h, m] = hhmm.split(':').map(Number) as [number, number];
  let hour = Number.isFinite(h) ? h : 18;
  let minute = Number.isFinite(m) ? m : 0;
  if (hour >= QUIET_START) [hour, minute] = [21, 30];
  if (hour < QUIET_END) [hour, minute] = [7, 0];
  const at = new Date(date);
  at.setHours(hour, minute, 0, 0);
  return at;
}

const daySeed = (d: Date) => Math.floor(startOfDay(d).getTime() / 86_400_000);
const firstName = (name: string | null) => name?.trim().split(/\s+/)[0] || null;
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/**
 * The scenario to use: the most specific one, but when others are close (within 15) they take
 * turns by date, so a strong scenario does not become the only thing a person ever reads.
 */
function choose(scenarios: Scenario[], seed: number): { scenario: string; line: Line } {
  const sorted = scenarios.filter((s) => s.lines.length).sort((a, b) => b.score - a.score);
  const top = sorted[0]!;
  const close = sorted.filter((s) => top.score - s.score < 15);
  const s = close[Math.abs(seed) % close.length]!;
  return { scenario: s.name, line: s.lines[Math.abs(Math.floor(seed / close.length)) % s.lines.length]! };
}

// ---------------------------------------------------------------------------------------------
// Facts from the logs
// ---------------------------------------------------------------------------------------------

interface ExerciseFacts {
  name: string;
  /** Best working set of the latest session: "62.5 kg x 8". */
  lastTop: string | null;
  /** The latest top set is the heaviest weight ever lifted on it, and the most reps at it. */
  atBest: { weight: string; reps: number } | null;
}

function exerciseFacts(exercise: Exercise, sessions: Session[], unit: WeightUnit): ExerciseFacts {
  const all = sessions.flatMap((s) =>
    s.exercises
      .filter((e) => e.workoutExercise.exerciseId === exercise.id)
      .flatMap((e) => e.sets.filter((set) => isLoadEligible(set, e.exercise))),
  );
  const latest = [...sessions]
    .reverse()
    .find((s) => s.exercises.some((e) => e.workoutExercise.exerciseId === exercise.id));
  const lastSets = latest
    ? latest.exercises
        .filter((e) => e.workoutExercise.exerciseId === exercise.id)
        .flatMap((e) => e.sets.filter((set) => isLoadEligible(set, e.exercise)))
    : [];
  if (!lastSets.length) return { name: exercise.name, lastTop: null, atBest: null };
  const top = lastSets.reduce((a, b) =>
    (b.weightKg ?? 0) > (a.weightKg ?? 0) ||
    ((b.weightKg ?? 0) === (a.weightKg ?? 0) && (b.reps ?? 0) > (a.reps ?? 0))
      ? b
      : a,
  );
  const w = (kg: number) => `${formatWeightValue(kg, unit)} ${unit}`;
  const heaviest = Math.max(...all.map((s) => s.weightKg ?? 0));
  const mostAtTop = Math.max(
    ...all.filter((s) => s.weightKg === top.weightKg).map((s) => s.reps ?? 0),
  );
  const atBest =
    all.length >= 3 && top.weightKg === heaviest && top.reps === mostAtTop
      ? { weight: w(top.weightKg ?? 0), reps: top.reps ?? 0 }
      : null;
  return { name: exercise.name, lastTop: `${w(top.weightKg ?? 0)} x ${top.reps}`, atBest };
}

/** Days in a row, up to yesterday, with at least one food logged. */
function foodRun(logs: FoodLog[], today: Date): number {
  const days = new Set(logs.filter((l) => l.deletedAt === null).map((l) => l.date));
  let run = 0;
  for (let d = addDays(today, -1); days.has(toDateKey(d)); d = addDays(d, -1)) run++;
  return run;
}

/** When the person usually logs a meal (median of the last 4 weeks), else a sensible default. */
export function usualMealTime(logs: FoodLog[], meal: Meal, today: Date): string {
  const from = toDateKey(addDays(today, -28));
  const minutes = logs
    .filter((l) => l.deletedAt === null && l.meal === meal && l.date >= from)
    .map((l) => {
      const d = new Date(l.createdAt);
      return toDateKey(d) === l.date ? d.getHours() * 60 + d.getMinutes() : null;
    })
    .filter((m): m is number => m !== null)
    .sort((a, b) => a - b);
  if (minutes.length < 3) return MEAL_DEFAULT_TIME[meal];
  // A nudge 30 minutes after they usually log, if it is still empty then.
  const median = minutes[Math.floor(minutes.length / 2)]! + 30;
  const h = Math.min(21, Math.floor(median / 60));
  return `${String(h).padStart(2, '0')}:${String(h === 21 ? Math.min(30, median % 60) : median % 60).padStart(2, '0')}`;
}

// ---------------------------------------------------------------------------------------------
// Scenarios
// ---------------------------------------------------------------------------------------------

function workoutScenarios(input: {
  person: string | null;
  day: RoutineDay;
  date: Date;
  first: ExerciseFacts | null;
  others: number;
  sessionsBefore: number;
  daysSinceLast: number | null;
  doneThisWeek: number | null;
  weekTarget: number | null;
  streakWeeks: number;
}): Scenario[] {
  const { day, first: ex, person } = input;
  const hi = person ? `${person}, ` : '';
  const out: Scenario[] = [];
  if (input.sessionsBefore === 0)
    out.push({
      name: 'first-workout',
      score: 95,
      lines: [
        { title: 'Day one energy', body: `${hi}your first ${day.name} is ready. Small start, big story.` },
        { title: 'Every legend has a first rep', body: `${day.name} is set up for you. Just open it at the gym.` },
      ],
    });
  if (input.daysSinceLast !== null && input.daysSinceLast >= 5)
    out.push({
      name: 'comeback',
      score: 90,
      lines: [
        { title: 'Every comeback starts somewhere', body: `${day.name} is right where you left it. Go lighter today if you like.` },
        { title: 'No explanations needed', body: `${hi}${day.name} is ready whenever you are.` },
        ...(ex?.lastTop
          ? [{ title: 'Where were we?', body: `${ex.name}, ${ex.lastTop}. Pick it up from there.` }]
          : []),
      ],
    });
  if (ex?.atBest)
    out.push({
      name: 'record-close',
      score: 80,
      lines: [
        { title: 'A record is one rep away', body: `${ex.name}: ${ex.atBest.weight} x ${ex.atBest.reps} is your best. Make it ${ex.atBest.reps + 1} today.` },
        { title: 'Same weight, one more rep', body: `${ex.atBest.weight} on ${ex.name} for ${ex.atBest.reps + 1} would be a new best. ${day.name} is up.` },
      ],
    });
  if (input.weekTarget && input.doneThisWeek !== null && input.doneThisWeek < input.weekTarget) {
    const last = input.doneThisWeek === input.weekTarget - 1;
    out.push({
      name: last ? 'week-closer' : 'week-progress',
      score: last ? 75 : 45,
      lines: last
        ? [
            { title: 'This one completes your week', body: `${input.doneThisWeek} of ${input.weekTarget} done. ${day.name} makes it a full house.` },
            { title: 'Final boss of the week', body: `${day.name} is session ${input.weekTarget} of ${input.weekTarget}. Finish strong.` },
          ]
        : [
            { title: `${input.doneThisWeek} of ${input.weekTarget} this week`, body: `${day.name} makes it ${input.doneThisWeek + 1}. Chalo, let's go.` },
          ],
    });
  }
  if (input.streakWeeks >= 2)
    out.push({
      name: 'streak',
      score: 55 + Math.min(15, input.streakWeeks),
      lines: [
        { title: `${input.streakWeeks} weeks in a row. Legend behaviour`, body: `${day.name} keeps the streak warm.` },
        { title: 'Consistency looks good on you', body: `${input.streakWeeks} weeks on target. ${day.name} is today's chapter.` },
      ],
    });
  if (ex?.lastTop)
    out.push({
      name: 'rematch',
      score: 50,
      lines: [
        { title: `${day.name} day. The bar remembers you`, body: `Last time: ${ex.lastTop} on ${ex.name}. One more rep and it's a new story.` },
        { title: `${ex.name} wants a rematch`, body: `You did ${ex.lastTop} last time. The plates are waiting.` },
        { title: 'Plot twist: you get stronger today', body: `${day.name} is up. Beat ${ex.lastTop} on ${ex.name}.` },
      ],
    });
  out.push({
    name: 'plan-ready',
    score: 10,
    lines: [
      {
        title: `${day.name} has entered the chat`,
        body: ex
          ? `${ex.name}${input.others ? ` and ${input.others} more` : ''}. You bring the energy, the plan is ready.`
          : 'You bring the energy, the plan is ready.',
      },
      { title: 'Gym bag ready?', body: `${hi}${day.name} is today's plan. Tap to start when you walk in.` },
    ],
  });
  return out;
}

const BREAKFAST_FOODS: Record<NonNullable<ReminderInput['dietType']> | 'any', string> = {
  veg: 'Poha, paratha or upma',
  jain: 'Poha, upma or fruit',
  egg: 'Eggs, poha or paratha',
  nonveg: 'Eggs, poha or paratha',
  any: 'Poha, paratha or protein',
};

function mealScenarios(input: {
  meal: Meal;
  date: Date;
  isToday: boolean;
  person: string | null;
  usual: string[] | null;
  run: number;
  proteinSoFar: { g: number; target: number } | null;
  dietType: ReminderInput['dietType'];
}): Scenario[] {
  const { meal, usual } = input;
  const out: Scenario[] = [];
  if (usual?.length) {
    const food = usual.slice(0, 2).map(lower).join(' and ');
    out.push({
      name: 'usual-meal',
      score: 80,
      lines: [
        { title: 'Old habits. Good ones', body: `Had your usual ${food}? One tap logs it.` },
        { title: 'The usual suspect?', body: `${food.charAt(0).toUpperCase() + food.slice(1)} again today? It's ready to log.` },
      ],
    });
  }
  if (meal === 'dinner' && input.isToday && input.proteinSoFar && input.proteinSoFar.g < input.proteinSoFar.target) {
    const left = Math.round(input.proteinSoFar.target - input.proteinSoFar.g);
    out.push({
      name: 'protein-gap',
      score: 75,
      lines: [
        { title: 'The protein department has an update', body: `Earlier today you were ${left} g short of your ${input.proteinSoFar.target} g. Dinner can close it.` },
        { title: 'Dinner, the closer', body: `You were at ${Math.round(input.proteinSoFar.g)} of ${input.proteinSoFar.target} g protein earlier. Log dinner and see.` },
      ],
    });
  }
  if (input.run >= 3)
    out.push({
      name: 'food-run',
      score: 60 + Math.min(20, input.run),
      lines: [
        { title: 'Your food diary is on a roll', body: `${input.run} days in a row. ${meal === 'dinner' ? 'Dinner' : meal === 'lunch' ? 'Lunch' : 'Breakfast'} keeps it going.` },
        { title: `${input.run} days of zero guesswork`, body: `Log ${meal} and make it ${input.run + 1}.` },
      ],
    });
  const generic: Record<Meal, Line[]> = {
    breakfast: [
      { title: 'Breakfast has entered the chat', body: `${BREAKFAST_FOODS[input.dietType ?? 'any']}? Tell us.` },
      { title: 'Chai counts too, by the way', body: 'Log your breakfast, chai included.' },
      { title: 'Aaj nashta mein kya tha?', body: 'Snap it. Log it. Carry on.' },
      { title: 'Breaking news. Breaking fast', body: "What's on your plate this morning?" },
    ],
    lunch: [
      { title: 'Lunch in one tap', body: "Tap + and last time's amount is already there." },
      { title: 'Roti, rice or a plot twist?', body: "Whatever's on the plate, let's log it." },
      { title: 'Midday check-in', body: 'Lunch is still empty in your log. Snap it or tap it.' },
    ],
    dinner: [
      { title: 'Kya khaya, boss?', body: "Give your dinner a little space in today's log." },
      { title: 'Your food diary has a cliffhanger', body: "What's for dinner? Finish today's story." },
      { title: 'Food first. Maths later', body: 'Enjoy dinner. Macrotrophy will handle the numbers.' },
      { title: 'Every plate tells a story', body: "What's yours tonight?" },
    ],
  };
  out.push({ name: 'meal-generic', score: 10, lines: generic[meal] });
  return out;
}

function weeklyScenarios(goal: Goal | null, streakWeeks: number, person: string | null): Scenario[] {
  const out: Scenario[] = [];
  if (streakWeeks >= 2)
    out.push({
      name: 'weekly-streak',
      score: 60,
      lines: [{ title: 'Your week has receipts', body: `${streakWeeks} weeks on target. See what moved and what's next.` }],
    });
  const byGoal: Partial<Record<Goal, Line>> = {
    fat_loss: { title: 'Seven days. One trend', body: 'See where your weight trend, food and training landed.' },
    recomposition: { title: 'Seven days. One trend', body: 'See where your weight trend, food and training landed.' },
    strength: { title: 'The numbers have spoken', body: 'See which lifts moved last week.' },
    strength_hypertrophy: { title: 'The numbers have spoken', body: 'See which lifts moved last week.' },
    hypertrophy: { title: 'Progress, without the guesswork', body: 'Sets per muscle, lifts that moved, one change for next week.' },
  };
  const goalLine = goal ? byGoal[goal] : undefined;
  if (goalLine) out.push({ name: 'weekly-goal', score: 50, lines: [goalLine] });
  out.push({
    name: 'weekly-generic',
    score: 10,
    lines: [
      { title: 'Monday. New week. Better data', body: 'Your weekly report is ready.' },
      { title: person ? `Dear ${person},` : 'Dear future you,', body: "Here's what last week's version of you got done." },
    ],
  });
  return out;
}

// ---------------------------------------------------------------------------------------------
// The plan
// ---------------------------------------------------------------------------------------------

/**
 * Everything to schedule from now: workout reminders on planned days (not on a day already
 * trained), up to two meal nudges today and tomorrow for meals not yet logged, the weekly report
 * on Monday (Pro), one note before the trial ends, and "where were we" notes if the app is not
 * opened for a few days (each app open makes a new plan, so those move forward).
 */
export function planReminders(input: ReminderInput): PlannedReminder[] {
  const prefs = input.prefs;
  if (!prefs) return [];
  const out: PlannedReminder[] = [];
  const now = input.now;
  const today = startOfDay(now);
  const person = firstName(input.name);
  const trained = new Set(input.sessions.map((s) => toDateKey(s.date)));
  const lastSession = input.sessions[input.sessions.length - 1] ?? null;
  const weekStart = startOfWeek(today, input.weekStartsOn ?? 1);
  const workoutDays = new Set<string>();

  if (prefs.workout && input.days.length) {
    for (let i = 0; i < WORKOUT_DAYS_AHEAD; i++) {
      const date = addDays(today, i);
      const day = plannedDayOn(date, input.days);
      if (!day || trained.has(toDateKey(date))) continue;
      const at = atTime(date, prefs.trainingTime);
      if (at <= now) continue;
      const slots = input.slots
        .filter((s) => s.routineDayId === day.id && s.deletedAt === null)
        .sort((a, b) => a.order - b.order);
      const firstExercise = slots
        .map((s) => input.exercises.find((e) => e.id === s.exerciseId))
        .find((e): e is Exercise => !!e);
      const inThisWeek = date < addDays(weekStart, 7);
      const chosen = choose(
        workoutScenarios({
          person,
          day,
          date,
          first: firstExercise ? exerciseFacts(firstExercise, input.sessions, input.unit) : null,
          others: Math.max(0, slots.length - 1),
          sessionsBefore: input.sessions.length,
          daysSinceLast: lastSession ? differenceInCalendarDays(date, lastSession.date) : null,
          doneThisWeek: inThisWeek
            ? input.sessions.filter((s) => s.date >= weekStart && s.date < addDays(weekStart, 7))
                .length
            : null,
          weekTarget: input.weekTarget,
          streakWeeks: input.streakWeeks,
        }),
        daySeed(date),
      );
      workoutDays.add(toDateKey(date));
      out.push({
        id: ID_BASE.workout + i,
        kind: 'workout',
        scenario: chosen.scenario,
        at,
        ...chosen.line,
        route: '/',
      });
    }
  }

  if (prefs.meals) {
    const todayKey = toDateKey(today);
    const breakfastHabit =
      new Set(
        input.foodLogs
          .filter(
            (l) =>
              l.deletedAt === null &&
              l.meal === 'breakfast' &&
              l.date >= toDateKey(addDays(today, -7)) &&
              l.date < todayKey,
          )
          .map((l) => l.date),
      ).size >= 3;
    const meals: Meal[] = [breakfastHabit ? 'breakfast' : 'lunch', 'dinner'];
    const run = foodRun(input.foodLogs, today);
    const todayLogs = input.foodLogs.filter((l) => l.deletedAt === null && l.date === todayKey);
    const proteinToday = todayLogs.reduce((t, l) => t + l.proteinG, 0);
    for (let d = 0; d < 2; d++) {
      const date = addDays(today, d);
      const key = toDateKey(date);
      meals.forEach((meal, k) => {
        if (d === 0 && todayLogs.some((l) => l.meal === meal)) return;
        const at = atTime(date, usualMealTime(input.foodLogs, meal, today));
        if (at <= now) return;
        const usual = mealTemplates(input.foodLogs, meal, key).find((t) => t.kind === 'usual');
        const chosen = choose(
          mealScenarios({
            meal,
            date,
            isToday: d === 0,
            person,
            usual: usual ? usual.items.map((i) => i.foodName) : null,
            run: run + d,
            proteinSoFar:
              d === 0 && todayLogs.length && input.proteinTargetG
                ? { g: proteinToday, target: input.proteinTargetG }
                : null,
            dietType: input.dietType,
          }),
          daySeed(date) + k,
        );
        out.push({
          id: ID_BASE.meal + d * 3 + k,
          kind: 'meal',
          scenario: chosen.scenario,
          at,
          ...chosen.line,
          route: '/food',
        });
      });
    }
  }

  if (prefs.weekly && input.pro) {
    const toMonday = (8 - today.getDay()) % 7 || 7;
    const date = addDays(today, toMonday);
    const chosen = choose(weeklyScenarios(input.goal, input.streakWeeks, person), daySeed(date));
    out.push({
      id: ID_BASE.weekly,
      kind: 'weekly',
      scenario: chosen.scenario,
      at: atTime(date, '09:30'),
      ...chosen.line,
      route: '/report',
    });
  }

  if (prefs.trialEnd && input.trialEndsAt) {
    const at = atTime(addDays(startOfDay(input.trialEndsAt), -2), '11:00');
    if (at > now) {
      const since = input.trialStartedAt ?? addDays(input.trialEndsAt, -14);
      const workouts = input.sessions.filter((s) => s.date >= since).length;
      const meals = new Set(
        input.foodLogs
          .filter((l) => l.deletedAt === null && new Date(l.createdAt) >= since)
          .map((l) => `${l.date}:${l.meal}`),
      ).size;
      const used =
        workouts + meals > 0
          ? `${workouts} ${workouts === 1 ? 'workout' : 'workouts'} and ${meals} ${meals === 1 ? 'meal' : 'meals'} logged so far.`
          : null;
      out.push({
        id: ID_BASE.trial,
        kind: 'trial',
        scenario: used ? 'trial-used' : 'trial',
        at,
        title: 'Two days. Still fully Pro',
        body: used
          ? `${used} See what Pro keeps for you.`
          : 'Continue with Pro or keep tracking for free. Your history stays yours.',
        route: '/pro',
      });
    }
  }

  if (prefs.workout) {
    // Only reached if the app is not opened again: every open makes a fresh plan.
    COMEBACK_AFTER_DAYS.forEach((after, k) => {
      const date = addDays(today, after);
      if (workoutDays.has(toDateKey(date))) return;
      const next = input.days.length
        ? Array.from({ length: 7 }, (_, j) => plannedDayOn(addDays(date, j), input.days)).find(
            (d): d is RoutineDay => !!d,
          )
        : null;
      const lines: Line[] = next
        ? [
            { title: 'Where were we?', body: `${next.name} is right where you left it.` },
            { title: 'Every comeback starts somewhere', body: `${person ? `${person}, y` : 'Y'}our next workout is ready whenever you are.` },
          ]
        : [
            { title: 'Ready for the next chapter?', body: 'Your progress is saved. Let us build on it.' },
            { title: "You haven't lost your starting point", body: "Everything you've worked for is still here." },
          ];
      out.push({
        id: ID_BASE.comeback + k,
        kind: 'comeback',
        scenario: 'comeback-open',
        at: atTime(date, prefs.trainingTime),
        ...lines[(daySeed(date) + k) % lines.length]!,
        route: '/',
      });
    });
  }
  return out.sort((a, b) => a.at.getTime() - b.at.getTime());
}

/** Every id this app may have scheduled, so a new plan clears the old one first. */
export const ALL_REMINDER_IDS: number[] = [
  ...Array.from({ length: WORKOUT_DAYS_AHEAD }, (_, i) => ID_BASE.workout + i),
  ...Array.from({ length: 6 }, (_, i) => ID_BASE.meal + i),
  ID_BASE.weekly,
  ID_BASE.trial,
  ID_BASE.comeback,
  ID_BASE.comeback + 1,
];

/** Defaults when someone turns reminders on: workouts at their time, weekly report and trial. */
export function defaultReminderPrefs(trainingTime: string, timezone: string): ReminderPrefs {
  return { trainingTime, workout: true, meals: true, weekly: true, trialEnd: true, timezone };
}
