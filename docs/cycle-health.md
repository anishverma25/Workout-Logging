# Cycle and health (December 2026, pass 1A)

Part 1A of the Project plan "Macrotrophy for women". Women log their period privately, the app
learns their own pattern, and a period never makes the app cut calories by mistake.

## Before deploying

Run `supabase/migrations/20261207000047_cycle_health_mentions.sql` in the SQL editor first. It
adds the four tables below, `workouts.easy_day`, the Community mention functions, and turns the
`coach_monthly` plan off (1:1 coaching is retired). The tables are late tables (`late: true` in
`src/data/sync/mapping.ts`), so an app on a server without them still syncs everything else.

## Data

| Table (Dexie v7)                   | One row per           | Holds                                                                                      |
| ---------------------------------- | --------------------- | ------------------------------------------------------------------------------------------ |
| `cycle_entries` (`cycleEntries`)   | day                   | start or end, flow, pad and tampon counts by soak, clots, flooding, symptoms, note         |
| `health_context` (`healthContext`) | change of settings    | method, stated cycle length, hard days, products, discreet, prediction on, consent version |
| `health_labs` (`healthLabs`)       | test                  | haemoglobin or ferritin (pass 1B shows them)                                               |
| `exercise_tags` (`exerciseTags`)   | exercise in a workout | leak or pressure (pass 1B)                                                                 |

All four have RLS with own-row policies and no access for visitors. Writes go through
`src/data/repositories/health.ts`. A day's row id is stable per account and date, so two phones
logging the same day write one row.

## Who sees it (`audienceFor`, `src/domain/cycle/context.ts`)

- Women 18 and over: invited once after setup and once on Home (`NewCycleCard`).
- No birth date: asked "Are you 18 or over?" once.
- Under 18: education only, nothing logged.
- Sex not set: listed in More, no invitation.
- Men: not shown (it appears if sex is changed in Profile).

## Rules (`src/domain/cycle/cycles.ts`)

- A start within `SPOTTING_GAP_DAYS` (10) of the last start asks "Spotting or a new period?";
  spotting never starts a cycle.
- A period with no end logged is guessed to end after `GUESS_END_DAYS` (8).
- Prediction only for methods that have cycles to predict (regular periods, copper coil). It uses
  her last `CYCLES_IN_WINDOW` (6) cycles once `CYCLES_FOR_LOGS` (3) are logged, before that the
  length she stated. A window never spans more than `MAX_WINDOW_DAYS` (10); cycles over
  `MAX_CYCLE_DAYS` (45) are left out of it.
- Bleeding chart score (Higham 1990 PBAC): pads 1, 5, 20 and tampons 1, 5, 10 by soak, small clot
  1, large clot 5, flooding 5. A cycle at `PBAC_HEAVY` (100) or more suggests talking to a doctor.
- Pregnant or breastfeeding: symptoms only, nothing predicted, no calorie cut anywhere (setup plan,
  energy plan, Brain, typed targets below maintenance are refused).
- Around a period (a start in the last 3 days or a predicted window within 7), the Brain holds
  calories instead of cutting (`cycleSafety` in `src/domain/cycle/safety.ts`).

## Privacy

Cycle data never reaches Macrotrophy AI, Community, groups, leaderboards, share cards or the
weekly report. `src/features/cycle/copy.test.ts` fails if any of that code mentions the cycle
tables or hooks, and bans phase, hormone and fertility words and em dashes from the cycle copy.
Discreet mode names it "Health" in More and hides the Home line. "Download my cycle data" gives a
CSV; "Delete all" removes every row.

## Release

`RELEASE_ID` `2026-12-cycle`: the cycle page of the walkthrough shows only to women who can use it
(`useReleaseSteps`). `CACHE_EPOCH` `ui-25`. Science topic `cycle-health`.

## Tests

`src/domain/cycle/cycles.test.ts`, `src/features/cycle/copy.test.ts`, `src/data/sync/rls.test.ts`,
`src/data/db.upgrade.test.ts` and `tests/e2e/cycle.spec.ts` (set-up, pad counts and score,
spotting, pregnancy, discreet, under 18, men).
