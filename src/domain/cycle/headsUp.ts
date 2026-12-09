import type { CycleDayData } from '@/domain/models/schemas';
import type { HeadsUp } from './profile';

/**
 * Her answer to the heads-up (plan section 9.6), kept privately on the day she answered (a
 * passthrough field on her cycle day, never a plan item, so it never reaches the AI). The app
 * changes nothing by itself: Move only shows the session on the new day, Lighter reminds the
 * check-in on the day.
 */
export type HeadsUpChoice = 'move' | 'lighter' | 'keep';

export interface HeadsUpAnswer {
  /** The hard day it was about. */
  date: string;
  choice: HeadsUpChoice;
  routineDayId: string;
  routineDayName: string;
  moveTo: string | null;
}

export function headsUpAnswers(days: Map<string, CycleDayData>): HeadsUpAnswer[] {
  const out: HeadsUpAnswer[] = [];
  for (const d of days.values()) {
    const a = (d as { headsUp?: unknown }).headsUp as Partial<HeadsUpAnswer> | undefined;
    if (
      a &&
      typeof a.date === 'string' &&
      (a.choice === 'move' || a.choice === 'lighter' || a.choice === 'keep') &&
      typeof a.routineDayId === 'string'
    )
      out.push({
        date: a.date,
        choice: a.choice,
        routineDayId: a.routineDayId,
        routineDayName: typeof a.routineDayName === 'string' ? a.routineDayName : 'Your session',
        moveTo: typeof a.moveTo === 'string' ? a.moveTo : null,
      });
  }
  return out;
}

export const answerFor = (answers: HeadsUpAnswer[], h: HeadsUp) =>
  answers.find((a) => a.date === h.date) ?? null;

export type HeadsUpToday =
  | { kind: 'moved_here'; name: string; routineDayId: string }
  | { kind: 'moved_away'; name: string; to: string }
  | { kind: 'lighter'; name: string };

/** What her answer means today, if anything. */
export function headsUpToday(answers: HeadsUpAnswer[], today: string): HeadsUpToday | null {
  for (const a of answers) {
    if (a.choice === 'move' && a.moveTo === today)
      return { kind: 'moved_here', name: a.routineDayName, routineDayId: a.routineDayId };
    if (a.choice === 'move' && a.date === today && a.moveTo)
      return { kind: 'moved_away', name: a.routineDayName, to: a.moveTo };
    if (a.choice === 'lighter' && a.date === today)
      return { kind: 'lighter', name: a.routineDayName };
  }
  return null;
}
