import { levelOf } from './levels';
import type { CycleEntry, CycleSymptom, HealthContext } from '@/domain/models/schemas';
import { methodRule } from './context';
import {
  cycleLengths,
  daysBetween,
  daysByDate,
  flowTotals,
  PBAC_HEAVY,
  type Period,
} from './cycles';

/**
 * The doctor summary (plan section 8.7): one page she saves or shares herself, written for a
 * gynaecologist to read in a minute. Everything in it is self-reported and says so. Never her
 * name or anything else about her account.
 */

const SYMPTOM_NAME: Record<CycleSymptom, string> = {
  cramps: 'cramps',
  tiredness: 'tiredness',
  headache: 'headache',
  bloating: 'bloating',
  back_pain: 'back pain',
  breast_tenderness: 'breast tenderness',
  low_mood: 'low mood',
  poor_sleep: 'poor sleep',
  dizziness: 'dizziness',
  breathlessness: 'breathlessness',
};
const SIGN_NAME: Record<string, string> = {
  under_2_hours: 'changing in under 2 hours',
  soaking_hourly: 'soaking through every hour',
  doubling_up: 'doubling up',
  changing_at_night: 'changing at night',
  large_clots: 'clots bigger than a coin',
};

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

const fmt = (key: string) =>
  new Date(`${key}T12:00:00`).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

export interface SummarySection {
  title: string;
  lines: string[];
}

export function doctorSummary(input: {
  entries: CycleEntry[];
  contexts: HealthContext[];
  periods: Period[];
  today: string;
}): { title: string; note: string; sections: SummarySection[] } {
  const { entries, periods, today } = input;
  const days = daysByDate(entries);
  const recent = periods.slice(-6);
  const sections: SummarySection[] = [];

  // Method and changes, oldest first.
  const contexts = input.contexts
    .filter((c) => c.deletedAt === null)
    .sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
  const methodLines: string[] = [];
  let last = '';
  for (const c of contexts) {
    const label = methodRule(c.data.context).label;
    if (label === last) continue;
    methodLines.push(`${label}, from ${fmt(c.effectiveFrom)}`);
    last = label;
  }
  if (methodLines.length) sections.push({ title: 'Method or situation', lines: methodLines });

  const lengths = cycleLengths(periods).slice(-6);
  if (lengths.length)
    sections.push({
      title: 'Cycle length',
      lines: [
        `Last ${lengths.length} ${lengths.length === 1 ? 'cycle' : 'cycles'}: ${lengths.join(', ')} days`,
        `Shortest ${Math.min(...lengths)}, longest ${Math.max(...lengths)} days`,
      ],
    });

  if (recent.length) {
    const lines = recent.map((p) => {
      const t = flowTotals(entries, p, today);
      const parts = [
        p.end ? `${p.days} days${p.endGuessed ? ' (end not logged)' : ''}` : 'going on',
        t.pbac !== null
          ? `bleeding chart score ${t.pbac}${t.pbac >= PBAC_HEAVY ? ' (100 or more)' : ''}`
          : null,
        t.cupMl !== null ? `cup ${t.cupMl} ml` : null,
        t.signs.length ? `signs: ${t.signs.map((s) => SIGN_NAME[s] ?? s).join(', ')}` : null,
      ].filter(Boolean);
      return `${fmt(p.start)}: ${parts.join('; ')}`;
    });
    sections.push({ title: 'Periods', lines });
  }

  // Symptom days in the 7 days before and the days of each of her last 3 periods.
  const counts = new Map<CycleSymptom, { days: number; strong: number }>();
  for (const p of recent.slice(-3)) {
    for (const [date, d] of days) {
      const o = daysBetween(p.start, date);
      if (o < -7 || o > Math.max(6, (p.days ?? 5) - 1)) continue;
      for (const s of d.symptoms ?? []) {
        const c = counts.get(s) ?? { days: 0, strong: 0 };
        c.days += 1;
        if (levelOf(d, s) === 'strong') c.strong += 1;
        counts.set(s, c);
      }
    }
  }
  if (counts.size)
    sections.push({
      title: `Symptoms around the last ${Math.min(3, recent.length)} periods`,
      lines: [...counts.entries()]
        .sort((a, b) => b[1].days - a[1].days)
        .map(
          ([s, c]) =>
            `${cap(SYMPTOM_NAME[s])}: ${c.days} ${c.days === 1 ? 'day' : 'days'}${c.strong ? `, ${c.strong} rated strong` : ''}`,
        ),
    });

  if (periods.length) {
    const gap = daysBetween(periods.at(-1)!.start, today);
    sections.push({
      title: 'Last period',
      lines: [`Started ${fmt(periods.at(-1)!.start)} (${gap} days ago)`],
    });
  }

  return {
    title: `Period summary, ${fmt(today)}`,
    note: 'Self-reported in the Macrotrophy app. The bleeding chart score is the PBAC (pads and tampons by how soaked).',
    sections,
  };
}

/** The summary as plain text, for sharing or saving. */
export function summaryText(s: ReturnType<typeof doctorSummary>): string {
  const out = [s.title, s.note, ''];
  for (const sec of s.sections) {
    out.push(sec.title);
    for (const l of sec.lines) out.push(`  ${l}`);
    out.push('');
  }
  return out.join('\n').trimEnd() + '\n';
}
