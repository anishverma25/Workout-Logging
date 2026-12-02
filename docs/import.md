# Importing workouts

`/import` reads exports from Hevy and Strong (their own readers in `src/domain/import`) and,
since December 2026, from any other app or a spreadsheet.

## Another app (December 2026)

The person picks the app (Lyfta, FitNotes, JEFIT, Fitbod, Boostcamp, StrongLifts, Gravl, a
spreadsheet or another app) and sees how to export from it (`features/import/otherApps.ts`).
No published layout was found for several of these apps, so the reader does not depend on one:

- `guessColumns` in `domain/import/generic.ts` recognises columns by name (date, exercise,
  weight, reps, sets, RPE or RIR, duration, distance, notes, workout name, unit) in English
  spellings the apps use.
- Files with several sections (JEFIT) are split (`splitSections`); exercise ids are joined to
  names, and a unit stated elsewhere in the file (a profile section) is used.
- Sets packed in one cell ("60x10, 60x8"), one column per set ("Set 1"), one row per set or one
  row per exercise with a sets count all read. Rows are grouped into workouts by title and day,
  or by a 3-hour gap. Dates in most formats, time zones and epoch seconds are read
  (`parseAnyDate`).
- "Check what was read" (`ColumnsStep`) shows the workouts, sets, date range and the latest
  workout, and lets the person change any column; the numbers follow at once. The unit is
  asked only when the file does not say.
- Then the same review, saving (`stableId`, so importing twice adds nothing) and routine rebuild
  as Hevy and Strong; the routine is described "Imported from <app>".

Fixtures for every app live in `src/domain/import/fixtures`; tests in `generic.test.ts`,
`importer.test.ts` and `tests/e2e/release-dec3.spec.ts`.
