import { LEARNING_WEEKS } from './limits';

/** A week the Brain read: it counts once it has a workout or 3 food days (as in response.ts). */
export interface ReadWeek {
  weekStart: string;
  sessions: number;
  foodDays: number;
}

export interface LearningProgress {
  /** 0 to 1: how far round the ring is. */
  progress: number;
  /** Logged weeks that have ended. */
  completed: number;
  /** The week the ring is in, 1 to LEARNING_WEEKS while learning. */
  week: number;
  /** Days until the ring closes, if this week and the next ones are logged too. */
  daysLeft: number;
  /** The ring has closed: the sixth logged week has ended. */
  learned: boolean;
  /** Logged weeks so far, this one included (for "7 weeks read"). */
  read: number;
}

const counts = (w: ReadWeek) => w.sessions > 0 || w.foodDays >= 3;
const DAY = 86_400_000;
const dayIndex = (key: string) => Math.floor(Date.parse(`${key}T00:00:00Z`) / DAY);

/**
 * How far the Brain is through learning (December 2026). The ring fills a little every day of
 * a logged week, instead of one sixth at once when a week first counts. Each logged week that
 * has ended is one sixth; the week in progress adds the days gone (today included) once it
 * counts. "It knows you" comes when the sixth logged week has ended, the moment the ring closes.
 */
export function learningProgress(weeks: ReadWeek[], today: string): LearningProgress {
  const t = dayIndex(today);
  let completed = 0;
  let current = 0;
  for (const w of weeks) {
    if (!counts(w)) continue;
    const start = dayIndex(w.weekStart);
    if (t >= start + 7) completed += 1;
    else if (t >= start) current = Math.min(1, (t - start + 1) / 7);
  }
  const read = completed + (current > 0 ? 1 : 0);
  const learned = completed >= LEARNING_WEEKS;
  const progress = learned ? 1 : Math.min(1, (completed + current) / LEARNING_WEEKS);
  return {
    progress,
    completed,
    week: learned ? LEARNING_WEEKS : Math.min(LEARNING_WEEKS, completed + 1),
    daysLeft: learned ? 0 : Math.max(0, Math.round((1 - progress) * LEARNING_WEEKS * 7)),
    learned,
    read,
  };
}
