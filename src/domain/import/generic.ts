import type { SetType } from '@/domain/models/schemas';
import { num, tableFromRows, type CsvTable } from './csv';
import { dateOrder, parseDuration, parseExportDate, type DateOrder } from './dates';
import { LB_TO_KG, type ImportedLog, type ImportedSet, type ImportedWorkout } from './formats';

/**
 * Import from any other app (December 2026): Lyfta, FitNotes, JEFIT, Fitbod, Boostcamp,
 * StrongLifts, a spreadsheet the person kept themselves. Their exports are not documented and
 * change between versions, so nothing here depends on one exact layout:
 *
 * 1. Columns are recognised by what they mean (a header that says date, exercise, weight in kg,
 *    reps), with the values checked too (a column of dates, a column of "100x5").
 * 2. The person sees what was recognised, can change any column, and sees their workouts before
 *    anything is saved (`features/import`).
 * 3. Sets can be one per row, packed in one cell ("100x5, 110x3", JEFIT and StrongLifts), or
 *    in "Set 1", "Set 2" columns. JEFIT writes a growing copy of the sets after every set; only
 *    the last copy is kept.
 * 4. A file in sections ("### EXERCISE LOGS ###", JEFIT) is split, and the section with the
 *    workouts is used, with exercise names joined from another section when it has only ids.
 *
 * Pure: rows in, workouts out.
 */

export type ColumnRole =
  | 'date'
  | 'time'
  | 'title'
  | 'exercise'
  | 'setIndex'
  | 'weight'
  | 'weightUnit'
  | 'reps'
  | 'rpe'
  | 'rir'
  | 'setType'
  | 'notes'
  | 'duration'
  | 'distance'
  | 'packed';

export type ColumnMap = Record<ColumnRole, string | null> & {
  /** "Set 1", "Set 2"... columns, each with one set (reps, or "100x5"). */
  setColumns: string[];
};

export interface GenericFile {
  table: CsvTable;
  map: ColumnMap;
  /** The weight unit the file says (a header like "Weight (kg)"), or null when it does not. */
  unit: 'kg' | 'lb' | null;
  distanceUnit: 'm' | 'km' | 'mi';
  /** The app it looks like, when its columns are recognised. */
  app: KnownApp | null;
  /** Sections the file had, when it was split ("EXERCISE LOGS"). */
  section: string | null;
}

export type KnownApp = 'fitbod' | 'fitnotes' | 'jefit' | 'stronglifts' | 'lyfta' | 'boostcamp';

export const ROLE_LABEL: Record<ColumnRole, string> = {
  date: 'Date',
  time: 'Time of day',
  title: 'Workout name',
  exercise: 'Exercise',
  setIndex: 'Set number',
  weight: 'Weight',
  weightUnit: 'Weight unit',
  reps: 'Reps',
  rpe: 'RPE',
  rir: 'RIR',
  setType: 'Set type or warm-up',
  notes: 'Notes',
  duration: 'Duration',
  distance: 'Distance',
  packed: 'Sets in one cell (100x5)',
};

/** The columns a person can change on the review screen, in this order. */
export const EDITABLE_ROLES: ColumnRole[] = [
  'date',
  'exercise',
  'weight',
  'reps',
  'title',
  'packed',
  'setType',
  'rpe',
  'rir',
  'duration',
  'distance',
  'notes',
];

export class GenericImportError extends Error {}

const clean = (h: string) =>
  h
    .toLowerCase()
    .replace(/[_\-./]+/g, ' ')
    .replace(/[()[\]#:]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** Header words for each role. Checked in order; the first column that matches wins. */
const HEADERS: [ColumnRole, RegExp][] = [
  [
    'date',
    /^(workout )?(date|day|datetime|date time|timestamp|start time|start|started at|start date|performed at|performed on|created at|log date|session date|mydate|time stamp|workout start|completed at)( utc)?$/,
  ],
  ['time', /^(time of day|start clock|clock)$/],
  [
    'title',
    /^(workout|workout name|workout title|title|session|session name|routine|routine name|day name|program day|template|template name|workout day|plan day)$/,
  ],
  [
    'exercise',
    /^(exercise|exercise name|exercise title|exercisename|ename|movement|lift|lift name|name|exercise type)$/,
  ],
  ['setIndex', /^(set|sets order|set order|set number|set no|set index|set nr|setno|set num)$/],
  [
    'weight',
    /^(weight|weights|load|weight kg|weight kgs|weight lb|weight lbs|kg|kgs|lb|lbs|weight in kg|weight in lbs|weight value)$/,
  ],
  ['weightUnit', /^(weight unit|unit|units|weight units|unit of weight)$/],
  ['reps', /^(reps|rep|repetitions|reps count|rep count|no of reps|number of reps)$/],
  ['rpe', /^(rpe|rate of perceived exertion)$/],
  ['rir', /^(rir|reps in reserve)$/],
  ['setType', /^(set type|type|is warmup|iswarmup|warmup|warm up|set kind|tag)$/],
  ['notes', /^(note|notes|comment|comments|exercise notes|set notes|remarks)$/],
  [
    'duration',
    /^(duration|duration s|duration sec|duration secs|duration seconds|seconds|time s|time|time sec|time seconds|duration min|duration mins)$/,
  ],
  [
    'distance',
    /^(distance|distance m|distance km|distance mi|distance miles|distance meters|distance metres)$/,
  ],
  [
    'packed',
    /^(logs|log|set details|sets detail|results|performance|sets done|completed sets|set data)$/,
  ],
];

const PACKED = /^\s*\d+(?:[.,]\d+)?\s*(?:kg|kgs|lb|lbs)?\s*[x×*]\s*\d+/i;
const SET_COLUMN = /^set ?(\d{1,2})$/;

/** Weight unit from a header like "Weight (kg)" or "weight_lbs". */
function unitInHeader(h: string): 'kg' | 'lb' | null {
  if (/\b(kg|kgs|kilo|kilos|kilograms)\b/.test(h)) return 'kg';
  if (/\b(lb|lbs|pound|pounds)\b/.test(h)) return 'lb';
  return null;
}

/** Share of the non-empty sample values that pass a test. */
function share(values: string[], test: (v: string) => boolean): number {
  const v = values.filter((x) => x.trim() !== '');
  return v.length === 0 ? 0 : v.filter(test).length / v.length;
}

/**
 * The columns of a table, by what they mean. Header words first, then the values: a column of
 * dates becomes the date, cells like "100x5" the packed sets, a text column that repeats the
 * same names the exercise.
 */
export function guessColumns(table: CsvTable, order: DateOrder = 'dmy'): ColumnMap {
  const map: ColumnMap = {
    date: null,
    time: null,
    title: null,
    exercise: null,
    setIndex: null,
    weight: null,
    weightUnit: null,
    reps: null,
    rpe: null,
    rir: null,
    setType: null,
    notes: null,
    duration: null,
    distance: null,
    packed: null,
    setColumns: [],
  };
  const sample = table.rows.slice(0, 200);
  const values = (h: string) => sample.map((r) => r[h] ?? '');
  const taken = new Set<string>();
  const set = (role: ColumnRole, h: string) => {
    if (map[role] === null && !taken.has(h)) {
      map[role] = h;
      taken.add(h);
    }
  };

  for (const h of table.headers) {
    const c = clean(h);
    const n = SET_COLUMN.exec(c);
    if (n && Number(n[1]) >= 1) {
      map.setColumns.push(h);
      taken.add(h);
      continue;
    }
    // "Weight (kg)" and "Weight(lbs)" are weights; "Distance (m)" a distance.
    const bare = c
      .replace(/\b(kg|kgs|lb|lbs|km|mi|miles|m|meters|metres|s|sec|secs|min|mins)\b/g, '')
      .trim();
    for (const [role, re] of HEADERS) {
      if (
        re.test(c) ||
        (bare && re.test(bare) && (role === 'weight' || role === 'distance' || role === 'duration'))
      ) {
        set(role, h);
        break;
      }
    }
  }

  // A "time" column holding 1:30 or 90 is a duration (FitNotes); one with 18:30 next to a date
  // without a time is the time of day.
  if (map.duration) {
    const v = values(map.duration);
    const clockLike = share(v, (x) => /^\d{1,2}:\d{2}(:\d{2})?\s*(am|pm)?$/i.test(x.trim()));
    const dateHasClock = map.date ? share(values(map.date), (x) => /\d:\d\d/.test(x)) > 0.5 : true;
    if (clean(map.duration) === 'time' && clockLike > 0.8 && !dateHasClock) {
      const v2 = v.filter((x) => x.trim());
      // Times of day are spread over hours; durations are mostly short.
      const hours = v2.map((x) => Number(x.split(':')[0]));
      if (hours.some((hh) => hh >= 5)) {
        map.time = map.duration;
        map.duration = null;
      }
    }
  }

  // By values, for columns the headers did not name.
  const free = () => table.headers.filter((h) => !taken.has(h));
  if (!map.date) {
    const best = free().find((h) => share(values(h), (x) => parseAnyDate(x, order) !== null) > 0.9);
    if (best) set('date', best);
  }
  if (!map.packed) {
    const best = free().find((h) => share(values(h), (x) => PACKED.test(x)) > 0.6);
    if (best) set('packed', best);
  }
  if (!map.exercise) {
    const best = free()
      .map((h) => {
        const v = values(h).filter((x) => x.trim());
        const textual = share(v, (x) => /[a-z]{3}/i.test(x) && num(x) === null && !PACKED.test(x));
        const distinct = new Set(v).size;
        return { h, ok: textual > 0.9 && distinct >= 1 && distinct <= Math.max(3, v.length * 0.6) };
      })
      .find((x) => x.ok);
    if (best) set('exercise', best.h);
  }
  return map;
}

/** The weight unit for the whole file, from its weight header, else null (ask the person). */
export function unitOf(map: ColumnMap): 'kg' | 'lb' | null {
  return map.weight ? unitInHeader(clean(map.weight)) : null;
}

function distanceUnitOf(map: ColumnMap): 'm' | 'km' | 'mi' {
  const h = map.distance ? clean(map.distance) : '';
  if (/\b(mi|miles)\b/.test(h)) return 'mi';
  if (/\b(m|meters|metres)\b/.test(h)) return 'm';
  return 'km';
}

/** Which app a file comes from, by columns only that app writes. */
export function detectApp(headers: string[], section: string | null): KnownApp | null {
  const h = new Set(headers.map(clean));
  if (section) return 'jefit';
  if (h.has('iswarmup') && h.has('multiplier')) return 'fitbod';
  if (
    h.has('category') &&
    [...h].some((x) => /^weight (kg|kgs|lb|lbs)$/.test(x)) &&
    h.has('distance unit')
  )
    return 'fitnotes';
  if ([...h].some((x) => SET_COLUMN.test(x)) && (h.has('program name') || h.has('workout name')))
    return 'stronglifts';
  return null;
}

/**
 * A date from any of these exports: what `parseExportDate` reads, plus a time zone after the
 * clock ("2021-12-27 10:02:51 +0000", "…T10:02:51.000Z", Fitbod and ISO), "2026/12/01", and
 * Unix timestamps in seconds or milliseconds.
 */
export function parseAnyDate(text: string | undefined, order: DateOrder = 'dmy'): Date | null {
  const s = (text ?? '').trim();
  if (!s) return null;
  if (/^\d{10}$/.test(s) || /^\d{13}$/.test(s)) {
    const ms = s.length === 10 ? Number(s) * 1000 : Number(s);
    const d = new Date(ms);
    return d.getFullYear() >= 1990 && d.getFullYear() <= 2100 ? d : null;
  }
  const zoned =
    /^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?\s*(Z|UTC|GMT|[+-]\d{2}:?\d{2})$/i.exec(
      s,
    );
  if (zoned) {
    const [, y, mo, d, hh, mm, ss, zone] = zoned;
    let offsetMin = 0;
    if (zone && /^[+-]/.test(zone)) {
      const z = zone.replace(':', '');
      offsetMin = (z[0] === '-' ? -1 : 1) * (Number(z.slice(1, 3)) * 60 + Number(z.slice(3, 5)));
    }
    const ms =
      Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(hh), Number(mm), Number(ss ?? 0)) -
      offsetMin * 60_000;
    const date = new Date(ms);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  const ymdSlash = /^(\d{4})\/(\d{1,2})\/(\d{1,2})(?:[ T](.+))?$/.exec(s);
  if (ymdSlash)
    return parseExportDate(
      `${ymdSlash[1]}-${ymdSlash[2]!.padStart(2, '0')}-${ymdSlash[3]!.padStart(2, '0')}${ymdSlash[4] ? ` ${ymdSlash[4]}` : ''}`,
      order,
    );
  return parseExportDate(s, order);
}

/** "1:30", "01:02:03", "90", "45s", "1m 30s", "2 min" as seconds. */
export function parseAnyDuration(text: string | undefined, minutes = false): number | null {
  const s = (text ?? '').trim().toLowerCase();
  if (!s || s === '0' || s === '0:00' || s === '00:00:00') return null;
  const c = /^(?:(\d+):)?(\d{1,2}):(\d{2})$/.exec(s);
  if (c) return Number(c[1] ?? 0) * 3600 + Number(c[2]) * 60 + Number(c[3]);
  if (/^\d+(\.\d+)?$/.test(s)) return Math.round(Number(s) * (minutes ? 60 : 1));
  const words = s
    .replace(/mins?|minutes?/g, 'm')
    .replace(/secs?|seconds?/g, 's')
    .replace(/hours?|hrs?/g, 'h');
  return parseDuration(words);
}

const WARMUP = /^(w|wu|warm ?up|warmup|warm-up|true|yes|1|warm)$/i;
const DROP = /^(d|drop|dropset|drop set|drop-set)$/i;
const FAILURE = /^(f|failure|fail)$/i;

function setTypeOf(value: string | undefined, header: string | null): SetType {
  const v = (value ?? '').trim();
  if (!v) return 'working';
  const h = header ? clean(header) : '';
  // "isWarmup" columns hold true or false.
  if (/warm/.test(h)) return /^(true|yes|1|y)$/i.test(v) ? 'warmup' : 'working';
  if (WARMUP.test(v) && !/^(true|yes|1)$/i.test(v)) return 'warmup';
  if (DROP.test(v)) return 'drop';
  if (FAILURE.test(v)) return 'working';
  return 'working';
}

interface PackedSet {
  weight: number | null;
  reps: number | null;
  unit: 'kg' | 'lb' | null;
}

/** "100x5, 110 x 3", "60kg x 8", "5" (reps only), "135x10,155x8". Zero sets ("0x0") are dropped. */
export function parsePacked(text: string): PackedSet[] {
  const raw = text
    .split(/[,;|/\n]+/)
    .map((p) => p.trim())
    .filter(Boolean);
  // "62,5 x 6": a comma after a bare number, followed by "5 x 6", is a decimal comma.
  const parts: string[] = [];
  for (let i = 0; i < raw.length; i++) {
    const p = raw[i]!;
    const next = raw[i + 1];
    if (/^\d+$/.test(p) && next && /^\d{1,2}\s*(?:kg|kgs|lb|lbs)?\s*[x×*]/i.test(next)) {
      parts.push(`${p}.${next}`);
      i++;
    } else parts.push(p);
  }
  return parts.flatMap((p): PackedSet[] => {
    const m = /^(\d+(?:[.,]\d+)?)\s*(kg|kgs|lb|lbs)?\s*[x×*]\s*(\d+)(?:\s*(kg|kgs|lb|lbs))?$/i.exec(
      p,
    );
    if (m) {
      const weight = Number(m[1]!.replace(',', '.'));
      const reps = Number(m[3]);
      const u = (m[2] ?? m[4] ?? '').toLowerCase();
      if (weight === 0 && reps === 0) return [];
      return [
        {
          weight: weight > 0 ? weight : null,
          reps: reps > 0 ? reps : null,
          unit: u.startsWith('kg') ? 'kg' : u.startsWith('lb') ? 'lb' : null,
        },
      ];
    }
    if (/^\d{1,3}$/.test(p) && Number(p) > 0)
      return [{ weight: null, reps: Number(p), unit: null }];
    return [];
  });
}

/** Rows split at "### NAME ###" lines, as tables named by their section. */
export function splitSections(rows: string[][]): { name: string | null; table: CsvTable }[] {
  const isHead = (r: string[]) => /^#{2,}\s*[A-Za-z]/.test((r[0] ?? '').trim());
  if (!rows.some(isHead)) return [{ name: null, table: tableFromRows(rows) }];
  const out: { name: string | null; table: CsvTable }[] = [];
  let name: string | null = null;
  let chunk: string[][] = [];
  const flush = () => {
    if (chunk.length > 1) out.push({ name, table: tableFromRows(chunk) });
    chunk = [];
  };
  for (const r of rows) {
    const first = (r[0] ?? '').trim();
    if (isHead(r)) {
      flush();
      name = first.replace(/#/g, '').trim().toUpperCase();
      continue;
    }
    // A line of only hashes closes a table.
    if (/^#+$/.test(first) && r.slice(1).every((c) => !c.trim())) {
      flush();
      continue;
    }
    chunk.push(r);
  }
  flush();
  return out;
}

/** How well a table holds workouts: it needs a date, an exercise and some sets. */
function score(map: ColumnMap): number {
  return (
    (map.date ? 4 : 0) +
    (map.exercise ? 4 : 0) +
    (map.packed || map.setColumns.length ? 3 : 0) +
    (map.reps ? 2 : 0) +
    (map.weight ? 2 : 0) +
    (map.title ? 1 : 0)
  );
}

/** A file's rows, read into the table that holds the workouts and its columns. */
export function readGenericRows(rows: string[][], order: DateOrder = 'dmy'): GenericFile {
  const sections = splitSections(rows);
  const scored = sections
    .map((s) => ({ ...s, map: guessColumns(s.table, order) }))
    .sort((a, b) => score(b.map) - score(a.map) || b.table.rows.length - a.table.rows.length);
  const best = scored[0];
  if (!best || best.table.rows.length === 0)
    throw new GenericImportError('That file is empty. Export it again and choose the CSV file.');
  let { table, map } = best;
  // Exercise names in another section, joined by an id (JEFIT keeps them apart).
  if (!map.exercise && sections.length > 1) {
    const idCol = table.headers.find((h) =>
      /^(eid|exercise ?id|exerciseid|ex ?id)$/.test(clean(h)),
    );
    if (idCol) {
      for (const other of sections) {
        if (other.table === table) continue;
        const key = other.table.headers.find((h) =>
          /^(id|eid|exercise ?id|exerciseid)$/.test(clean(h)),
        );
        const name = other.table.headers.find((h) =>
          /^(name|ename|exercise ?name|exercise)$/.test(clean(h)),
        );
        if (!key || !name) continue;
        const names = new Map(other.table.rows.map((r) => [r[key] ?? '', r[name] ?? '']));
        if (!table.rows.some((r) => names.has(r[idCol] ?? ''))) continue;
        const joined = '__exercise';
        table = {
          headers: [...table.headers, joined],
          rows: table.rows.map((r) => ({ ...r, [joined]: names.get(r[idCol] ?? '') ?? '' })),
        };
        map = { ...map, exercise: joined };
        break;
      }
    }
  }
  // A unit stated elsewhere in the file (JEFIT's profile section says "lbs" or "kg").
  let stated: 'kg' | 'lb' | null = null;
  for (const other of sections) {
    if (other.table === best.table) continue;
    const col = other.table.headers.find((h) =>
      /^(unit|units|weight unit|weightunit)$/.test(clean(h)),
    );
    const v = col ? (other.table.rows[0]?.[col] ?? '').toLowerCase() : '';
    if (/^(lb|lbs|pounds?)$/.test(v.trim())) stated = 'lb';
    else if (/^(kg|kgs|kilograms?)$/.test(v.trim())) stated = 'kg';
  }
  return {
    table,
    map,
    unit: unitOf(map) ?? stated,
    distanceUnit: distanceUnitOf(map),
    app: detectApp(table.headers, best.name),
    section: best.name,
  };
}

const round = (n: number, places = 4) => Math.round(n * 10 ** places) / 10 ** places;
const MAX_GAP_MS = 3 * 60 * 60 * 1000;
const dayKeyOf = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * Workouts from a file read by `readGenericRows`, with the columns the person confirmed.
 * `unit` is the weight unit when the file does not say it.
 */
export function readGenericWorkouts(
  file: Pick<GenericFile, 'table' | 'map' | 'distanceUnit'> & { unit?: GenericFile['unit'] },
  options: { unit: 'kg' | 'lb'; dateOrder?: DateOrder; appName: string },
): ImportedLog {
  const { table, map } = file;
  if (!map.date) throw new GenericImportError('Choose which column has the date.');
  if (!map.exercise) throw new GenericImportError('Choose which column has the exercise.');
  if (!map.reps && !map.packed && map.setColumns.length === 0 && !map.duration && !map.distance)
    throw new GenericImportError('Choose which column has the reps.');
  const order = dateOrder(
    table.rows.map((r) => r[map.date!]),
    options.dateOrder,
  );
  const fileUnit = unitOf(map) ?? file.unit ?? options.unit;
  const toKg = (w: number, unit: 'kg' | 'lb' | null) =>
    round((unit ?? fileUnit) === 'lb' ? w * LB_TO_KG : w);
  const toM = (d: number) =>
    Math.round(file.distanceUnit === 'm' ? d : d * (file.distanceUnit === 'mi' ? 1609.344 : 1000));
  const durationInMinutes = map.duration ? /\bmins?\b/.test(clean(map.duration)) : false;

  interface Row {
    at: Date;
    title: string | null;
    exercise: string;
    sets: ImportedSet[];
    notes: string | null;
    packed: string | null;
    line: number;
  }
  let skipped = 0;
  const rows: Row[] = [];
  table.rows.forEach((r, line) => {
    let at = parseAnyDate(r[map.date!], order);
    const exercise = (r[map.exercise!] ?? '').trim();
    if (!at || !exercise) {
      skipped++;
      return;
    }
    if (map.time) {
      const t = /^(\d{1,2}):(\d{2})/.exec((r[map.time] ?? '').trim());
      if (t)
        at = new Date(at.getFullYear(), at.getMonth(), at.getDate(), Number(t[1]), Number(t[2]));
    }
    const rowUnitText = map.weightUnit ? (r[map.weightUnit] ?? '').toLowerCase() : '';
    const rowUnit: 'kg' | 'lb' | null = /lb/.test(rowUnitText)
      ? 'lb'
      : /kg/.test(rowUnitText)
        ? 'kg'
        : null;
    const setType = setTypeOf(map.setType ? r[map.setType] : undefined, map.setType);
    const rpeRaw = map.rpe ? num(r[map.rpe]) : null;
    const rirRaw = map.rir ? num(r[map.rir]) : null;
    const rpe =
      rpeRaw !== null && rpeRaw >= 1 && rpeRaw <= 10
        ? rpeRaw
        : rirRaw !== null && rirRaw >= 0 && rirRaw <= 9
          ? 10 - rirRaw
          : null;
    const notes = map.notes ? (r[map.notes] ?? '').trim() || null : null;
    const sets: ImportedSet[] = [];
    const packedCells = [
      ...(map.packed ? [r[map.packed] ?? ''] : []),
      ...map.setColumns.map((c) => r[c] ?? ''),
    ].filter((x) => x.trim());
    const rowWeight = map.weight ? num(r[map.weight]) : null;
    if (packedCells.length) {
      for (const cell of packedCells)
        for (const p of parsePacked(cell)) {
          const w = p.weight ?? rowWeight;
          sets.push({
            setType,
            weightKg: w !== null && w > 0 ? toKg(w, p.unit ?? rowUnit) : null,
            reps: p.reps,
            durationSec: null,
            distanceM: null,
            rpe,
            notes: null,
          });
        }
    } else {
      const reps = map.reps ? num(r[map.reps]) : null;
      const duration = map.duration ? parseAnyDuration(r[map.duration], durationInMinutes) : null;
      const distance = map.distance ? num(r[map.distance]) : null;
      const set: ImportedSet = {
        setType,
        weightKg: rowWeight !== null && rowWeight > 0 ? toKg(rowWeight, rowUnit) : null,
        reps: reps !== null && reps > 0 ? Math.round(reps) : null,
        durationSec: duration !== null && duration > 0 ? Math.round(duration) : null,
        distanceM: distance !== null && distance > 0 ? toM(distance) : null,
        rpe,
        notes,
      };
      if (
        set.reps !== null ||
        set.durationSec !== null ||
        set.distanceM !== null ||
        set.weightKg !== null
      )
        sets.push(set);
    }
    if (sets.length === 0) {
      skipped++;
      return;
    }
    rows.push({
      at,
      title: map.title ? (r[map.title] ?? '').trim() || null : null,
      exercise: exercise.slice(0, 80),
      sets,
      notes: packedCells.length ? notes : null,
      packed: packedCells.length ? packedCells.join('|') : null,
      line,
    });
  });

  // Workouts: by day and name when the file names them; else sets of one day close in time.
  const hasClock = rows.some((r) => r.at.getHours() !== 0 || r.at.getMinutes() !== 0);
  const sorted = [...rows].sort((a, b) => a.at.getTime() - b.at.getTime() || a.line - b.line);
  const groups = new Map<string, { key: string; rows: Row[] }>();
  let current: { key: string; rows: Row[]; last: number; day: string } | null = null;
  for (const row of sorted) {
    const day = dayKeyOf(row.at);
    let key: string;
    if (row.title) key = `${day}|${row.title}`;
    else if (!hasClock) key = `${day}|`;
    else {
      const t = row.at.getTime();
      if (!current || current.day !== day || t - current.last > MAX_GAP_MS) {
        current = { key: `${day}|${row.at.toISOString()}`, rows: [], last: t, day };
      }
      current.last = t;
      key = current.key;
    }
    let g = groups.get(key);
    if (!g) {
      g = { key, rows: [] };
      groups.set(key, g);
    }
    g.rows.push(row);
  }

  const workouts: ImportedWorkout[] = [];
  for (const g of groups.values()) {
    const inOrder = [...g.rows].sort((a, b) => a.line - b.line);
    const exercises: ImportedWorkout['exercises'] = [];
    let previousPacked: { name: string; packed: string } | null = null;
    for (const row of inOrder) {
      const last = exercises[exercises.length - 1];
      // JEFIT writes the sets so far after every set: a row whose sets start with the last row's
      // sets replaces it.
      if (
        last &&
        last.name === row.exercise &&
        row.packed &&
        previousPacked &&
        previousPacked.name === row.exercise &&
        row.packed.startsWith(previousPacked.packed)
      ) {
        last.sets = row.sets;
        previousPacked = { name: row.exercise, packed: row.packed };
        continue;
      }
      if (last && last.name === row.exercise) last.sets.push(...row.sets);
      else
        exercises.push({
          name: row.exercise,
          notes: row.notes,
          supersetKey: null,
          sets: [...row.sets],
        });
      previousPacked = row.packed ? { name: row.exercise, packed: row.packed } : null;
    }
    const times = g.rows.map((r) => r.at.getTime());
    const start = new Date(Math.min(...times));
    const end = Math.max(...times);
    const title = g.rows.find((r) => r.title)?.title ?? 'Workout';
    workouts.push({
      key: g.key,
      title: title.slice(0, 80),
      startedAt: start,
      // Per-set times give a real end; a date alone gives none.
      endedAt: hasClock && end > start.getTime() ? new Date(end) : null,
      notes: null,
      exercises,
    });
  }
  workouts.sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime());
  if (workouts.length === 0)
    throw new GenericImportError(
      'No workouts could be read with these columns. Check the date, exercise and reps columns.',
    );
  return { source: 'other', appName: options.appName, workouts, body: [], skippedRows: skipped };
}
