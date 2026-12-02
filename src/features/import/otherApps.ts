import {
  GenericImportError,
  readGenericWorkouts,
  type ColumnMap,
  type GenericFile,
  type KnownApp,
} from '@/domain/import/generic';
import type { DateOrder } from '@/domain/import/dates';
import type { ImportedLog } from '@/domain/import/formats';

/**
 * Import from any other app (December 2026). The apps people move from most, each with how to
 * get its file out. Their menus change between versions, so the steps say where to look rather
 * than promise exact buttons; any CSV or Excel file of workouts works, and the next screen shows
 * what was read before anything is saved.
 */
export type OtherAppKey = KnownApp | 'gravl' | 'sheet' | 'other';

export const OTHER_APPS: { key: OtherAppKey; name: string; how: string[] }[] = [
  {
    key: 'lyfta',
    name: 'Lyfta',
    how: [
      'In Lyfta, open your profile, then Settings.',
      'Choose Export data and save the CSV file.',
    ],
  },
  {
    key: 'fitnotes',
    name: 'FitNotes',
    how: [
      'In FitNotes, open Settings, then Backup / Export.',
      'Choose Spreadsheet Export (CSV) and save the file. On iPhone, FitNotes 2 has Export workouts as CSV.',
    ],
  },
  {
    key: 'jefit',
    name: 'JEFIT',
    how: [
      'In JEFIT, open Settings or your profile and look for Export data.',
      'Save the CSV file it gives. Its sections are read for you.',
    ],
  },
  {
    key: 'fitbod',
    name: 'Fitbod',
    how: [
      'In Fitbod, open Settings and look for Export workout data.',
      'Save the CSV file (WorkoutExport.csv).',
    ],
  },
  {
    key: 'boostcamp',
    name: 'Boostcamp',
    how: [
      'Boostcamp may not have an export button in its app.',
      'If you have your history as a CSV or Excel file (from Boostcamp’s website, a browser extension or a copy you made), choose it here.',
    ],
  },
  {
    key: 'stronglifts',
    name: 'StrongLifts',
    how: ['In StrongLifts, open Settings and look for Export.', 'Save the CSV file.'],
  },
  {
    key: 'gravl',
    name: 'Gravl',
    how: ['In Gravl, open your profile and look for Export data.', 'Save the CSV file.'],
  },
  {
    key: 'sheet',
    name: 'A spreadsheet',
    how: [
      'Any CSV or Excel file with a row for each set or each exercise.',
      'It needs a date, the exercise, and the weight and reps (or "100x5" in one cell).',
    ],
  },
  {
    key: 'other',
    name: 'Another app',
    how: [
      'In your app, look for Export, Backup or Download data in its settings or profile.',
      'Choose CSV or Excel if it asks, and save the file.',
    ],
  },
];

export const otherAppName = (key: OtherAppKey) =>
  key === 'other'
    ? 'another app'
    : key === 'sheet'
      ? 'your spreadsheet'
      : OTHER_APPS.find((a) => a.key === key)!.name;

export const KNOWN_NAME: Record<KnownApp, string> = {
  fitbod: 'Fitbod',
  fitnotes: 'FitNotes',
  jefit: 'JEFIT',
  stronglifts: 'StrongLifts',
  lyfta: 'Lyfta',
  boostcamp: 'Boostcamp',
};

/** The workouts the columns give, or why they give none. */
export function previewOf(
  file: GenericFile,
  map: ColumnMap,
  unit: 'kg' | 'lb',
  order: DateOrder,
  appName: string,
): { log: ImportedLog | null; error: string | null } {
  try {
    return {
      log: readGenericWorkouts({ ...file, map }, { unit, dateOrder: order, appName }),
      error: null,
    };
  } catch (e) {
    return {
      log: null,
      error: e instanceof GenericImportError ? e.message : 'These columns could not be read.',
    };
  }
}

/**
 * Every app we import from, in the order people move from them (December 2026): shown in setup
 * and on the import page so nobody thinks only Hevy and Strong work. `app` in the import link
 * opens that app's steps directly.
 */
export type ImportAppKey = 'hevy' | 'strong' | OtherAppKey;

export const IMPORT_APPS: { key: ImportAppKey; name: string }[] = [
  { key: 'hevy', name: 'Hevy' },
  { key: 'strong', name: 'Strong' },
  ...OTHER_APPS.filter((a) => a.key !== 'other' && a.key !== 'sheet').map((a) => ({
    key: a.key,
    name: a.name,
  })),
  { key: 'sheet', name: 'Spreadsheet' },
  { key: 'other', name: 'Any other app' },
];

/** The apps named in one line, for rows that open the import page. */
export const IMPORT_APPS_LINE = 'Hevy, Strong, Lyfta, FitNotes, JEFIT and more';

/** Reads `app` from an import link: Hevy and Strong have their own readers, the rest go through
 * the any-app reader with that app's steps. Anything unknown is ignored. */
export function importAppFromParam(
  value: string | null,
): { source: 'hevy' | 'strong' } | { source: 'other'; otherApp: OtherAppKey } | null {
  if (value === 'hevy' || value === 'strong') return { source: value };
  const other = OTHER_APPS.find((a) => a.key === value);
  return other ? { source: 'other', otherApp: other.key } : null;
}

export function importLink(next: string, opts: { app?: ImportAppKey; welcome?: boolean } = {}) {
  const q = new URLSearchParams();
  if (opts.welcome) q.set('welcome', '1');
  if (opts.app) q.set('app', opts.app);
  q.set('next', next);
  return `/import?${q.toString()}`;
}
