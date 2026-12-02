import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseCsvRows } from './csv';
import {
  guessColumns,
  parseAnyDate,
  parseAnyDuration,
  parsePacked,
  readGenericRows,
  readGenericWorkouts,
  splitSections,
  GenericImportError,
} from './generic';
import { LB_TO_KG } from './formats';
import { planImport } from './plan';
import { SYSTEM_EXERCISES } from '@/data/library/exercises';

const rowsOf = (name: string) =>
  parseCsvRows(readFileSync(join(__dirname, 'fixtures', name), 'utf8'));
const read = (name: string, unit: 'kg' | 'lb' = 'kg', order: 'dmy' | 'mdy' = 'dmy') => {
  const file = readGenericRows(rowsOf(name), order);
  return { file, log: readGenericWorkouts(file, { unit, dateOrder: order, appName: 'Test' }) };
};
const lb = (n: number) => Math.round(n * LB_TO_KG * 10000) / 10000;

describe('dates and durations from other apps', () => {
  it('reads a time with a zone as that exact moment', () => {
    expect(parseAnyDate('2021-12-27 10:02:51 +0000')!.toISOString()).toBe(
      '2021-12-27T10:02:51.000Z',
    );
    expect(parseAnyDate('2026-11-03T04:02:51.000Z')!.toISOString()).toBe(
      '2026-11-03T04:02:51.000Z',
    );
    expect(parseAnyDate('2026-11-03 10:00:00 +05:30')!.toISOString()).toBe(
      '2026-11-03T04:30:00.000Z',
    );
  });
  it('reads year first with slashes, Unix seconds and milliseconds, and the usual forms', () => {
    expect(parseAnyDate('2026/09/01')!.getDate()).toBe(1);
    expect(parseAnyDate('1764547200')!.getUTCFullYear()).toBe(2025);
    expect(parseAnyDate('1764547200000')!.getUTCFullYear()).toBe(2025);
    expect(parseAnyDate('12 Oct 2026, 19:07')!.getMonth()).toBe(9);
    expect(parseAnyDate('not a date')).toBeNull();
    expect(parseAnyDate('123')).toBeNull();
  });
  it('reads durations in every common form', () => {
    expect(parseAnyDuration('0:15:00')).toBe(900);
    expect(parseAnyDuration('1:30')).toBe(90);
    expect(parseAnyDuration('90')).toBe(90);
    expect(parseAnyDuration('2', true)).toBe(120);
    expect(parseAnyDuration('1m 30s')).toBe(90);
    expect(parseAnyDuration('0')).toBeNull();
  });
});

describe('sets packed in one cell', () => {
  it('reads weight x reps lists, reps alone, and units in the cell', () => {
    expect(parsePacked('135x10,155x8')).toEqual([
      { weight: 135, reps: 10, unit: null },
      { weight: 155, reps: 8, unit: null },
    ]);
    expect(parsePacked('60kg x 8; 62,5 x 6')).toEqual([
      { weight: 60, reps: 8, unit: 'kg' },
      { weight: 62.5, reps: 6, unit: null },
    ]);
    expect(parsePacked('5')).toEqual([{ weight: null, reps: 5, unit: null }]);
    expect(parsePacked('0x0')).toEqual([]);
    expect(parsePacked('skipped')).toEqual([]);
  });
});

describe('Fitbod', () => {
  const { file, log } = read('fitbod.csv');
  it('is recognised, with its columns and kg from the header', () => {
    expect(file.app).toBe('fitbod');
    expect(file.unit).toBe('kg');
    expect(file.map).toMatchObject({
      date: 'date',
      exercise: 'exercise',
      reps: 'reps',
      weight: 'weight(kg)',
      setType: 'iswarmup',
      notes: 'note',
    });
  });
  it('groups sets close in time into workouts, splitting a day 6 hours apart', () => {
    expect(log.workouts.map((w) => w.exercises.map((e) => e.name))).toEqual([
      ['Barbell Bench Press', 'Dumbbell Fly', 'Running'],
      ['Back Squat'],
      ['Plank'],
    ]);
  });
  it('keeps warm-ups apart, the notes, and timed and distance sets', () => {
    const bench = log.workouts[0]!.exercises[0]!;
    expect(bench.sets.map((s) => [s.setType, s.weightKg, s.reps])).toEqual([
      ['warmup', 40, 10],
      ['working', 70, 8],
      ['working', 70, 8],
    ]);
    expect(bench.sets[2]!.notes).toBe('felt strong');
    expect(log.workouts[0]!.exercises[2]!.sets[0]).toMatchObject({
      durationSec: 600,
      distanceM: 1500,
    });
    expect(log.workouts[2]!.exercises[0]!.sets[0]).toMatchObject({ durationSec: 60, reps: null });
  });
});

describe('FitNotes', () => {
  const { file, log } = read('fitnotes.csv', 'kg');
  it('takes pounds from the header, whatever the person chose', () => {
    expect(file.app).toBe('fitnotes');
    expect(file.unit).toBe('lb');
    expect(log.workouts[0]!.exercises[0]!.sets[0]!.weightKg).toBe(lb(135));
  });
  it('reads a date-only file as one workout a day, with body-weight and cardio sets', () => {
    expect(log.workouts).toHaveLength(2);
    const [day1] = log.workouts;
    expect(day1!.exercises.map((e) => e.name)).toEqual([
      'Flat Barbell Bench Press',
      'Pull Up',
      'Treadmill',
    ]);
    expect(day1!.exercises[1]!.sets[0]).toMatchObject({ weightKg: null, reps: 12 });
    // FitNotes's "Time" is how long, not the time of day.
    expect(day1!.exercises[2]!.sets[0]).toMatchObject({ durationSec: 900, distanceM: 2000 });
    expect(day1!.endedAt).toBeNull();
  });
});

describe('StrongLifts', () => {
  const { file, log } = read('stronglifts.csv');
  it('reads one set from each "Set N" column, with the row weight', () => {
    expect(file.app).toBe('stronglifts');
    expect(file.map.setColumns).toHaveLength(5);
    const squat = log.workouts[0]!.exercises[0]!;
    expect(squat.sets).toHaveLength(5);
    expect(squat.sets.every((s) => s.weightKg === 60 && s.reps === 5)).toBe(true);
    expect(log.workouts[0]!.title).toBe('Workout A');
  });
  it('keeps a set with its own weight, and leaves empty set columns out', () => {
    const [deadlift, ohp] = log.workouts[1]!.exercises;
    expect(deadlift!.sets).toHaveLength(1);
    expect(ohp!.sets[0]).toMatchObject({ weightKg: 62.5, reps: 3 });
    expect(ohp!.sets[1]).toMatchObject({ weightKg: 30, reps: 5 });
  });
});

describe('JEFIT', () => {
  it('finds the exercise logs section and keeps only the last copy of the sets', () => {
    const { file, log } = read('jefit.csv', 'kg');
    expect(file.app).toBe('jefit');
    expect(file.section).toBe('EXERCISE LOGS');
    // Its profile section says lbs, so the person is not asked.
    expect(file.unit).toBe('lb');
    expect(log.workouts).toHaveLength(2);
    const bench = log.workouts[0]!.exercises[0]!;
    expect(bench.sets.map((s) => s.reps)).toEqual([10, 8, 7]);
    expect(bench.sets[1]!.weightKg).toBe(lb(155));
    // "0x0" placeholders are dropped.
    expect(log.workouts[0]!.exercises[1]!.sets).toHaveLength(1);
  });
  it('joins exercise names from their own section when the logs have only ids', () => {
    const { log } = read('jefit-ids.csv', 'lb');
    expect(log.workouts[0]!.exercises.map((e) => e.name)).toEqual([
      'Barbell Bench Press',
      'Lat Pulldown',
    ]);
  });
  it('splits a file at its section lines', () => {
    const sections = splitSections(rowsOf('jefit.csv'));
    expect(sections.map((s) => s.name)).toEqual(['PROFILE', 'EXERCISE LOGS']);
  });
});

describe('files laid out one set to a row (Lyfta, Boostcamp, a spreadsheet)', () => {
  it('reads set types, RPE and notes, by workout name and day', () => {
    const { log } = read('lyfta-like.csv');
    expect(log.workouts.map((w) => w.title)).toEqual(['Push Day', 'Pull Day']);
    const press = log.workouts[0]!.exercises[0]!;
    expect(press.sets.map((s) => s.setType)).toEqual(['warmup', 'working', 'working']);
    expect(press.sets[2]).toMatchObject({
      weightKg: 27.5,
      reps: 7,
      rpe: 9,
      notes: 'last rep slow',
    });
    expect(log.workouts[0]!.exercises[1]!.sets[0]!.setType).toBe('drop');
  });
  it('takes the unit on each row, and turns RIR into RPE', () => {
    const { file, log } = read('boostcamp-like.csv', 'kg', 'mdy');
    expect(file.map.weightUnit).toBe('unit');
    expect(file.map.rir).toBe('rir');
    const [squat, pulldown] = log.workouts[0]!.exercises;
    expect(squat!.sets[0]).toMatchObject({ weightKg: lb(185), rpe: 8 });
    expect(pulldown!.sets[0]).toMatchObject({ weightKg: 80, rpe: null });
    expect(log.workouts[0]!.startedAt.getMonth()).toBe(10);
  });
  it('reads a semicolon spreadsheet with a Kg column and day-first dates', () => {
    const { file, log } = read('own-sheet.csv', 'lb', 'dmy');
    expect(file.unit).toBe('kg');
    expect(log.workouts).toHaveLength(2);
    expect(log.workouts[0]!.startedAt.getDate()).toBe(1);
    expect(log.workouts[0]!.startedAt.getMonth()).toBe(11);
    expect(log.workouts[0]!.exercises[0]!.sets).toHaveLength(2);
  });
});

describe('guessing columns', () => {
  it('finds unnamed columns by their values', () => {
    const map = guessColumns({
      headers: ['a', 'b', 'c'],
      rows: [
        { a: '2026-12-01', b: 'Squat', c: '100x5,110x3' },
        { a: '2026-12-01', b: 'Bench', c: '70x8' },
        { a: '2026-12-03', b: 'Squat', c: '105x5' },
      ],
    });
    expect(map).toMatchObject({ date: 'a', exercise: 'b', packed: 'c' });
  });
  it('a time column of clock times next to a date-only column is the time of day', () => {
    const map = guessColumns({
      headers: ['date', 'time', 'exercise', 'reps'],
      rows: [
        { date: '2026-12-01', time: '18:30', exercise: 'Squat', reps: '5' },
        { date: '2026-12-01', time: '18:40', exercise: 'Squat', reps: '5' },
      ],
    });
    expect(map.time).toBe('time');
    expect(map.duration).toBeNull();
  });
});

describe('what the person is told', () => {
  it('asks for a date, an exercise and reps column when they are missing', () => {
    const file = readGenericRows([
      ['x', 'y'],
      ['1', '2'],
    ]);
    expect(() => readGenericWorkouts(file, { unit: 'kg', appName: 'Test' })).toThrow(
      GenericImportError,
    );
  });
  it('an empty file says so', () => {
    expect(() => readGenericRows([['date', 'exercise']])).toThrow(/empty/);
  });
});

describe('after reading', () => {
  it('matches exercises to the library like a Hevy import, and stays an "other" import', () => {
    const { log } = read('lyfta-like.csv');
    expect(log.source).toBe('other');
    expect(log.appName).toBe('Test');
    const plan = planImport(log, SYSTEM_EXERCISES);
    expect(plan.exercises.length).toBe(3);
  });
});
