# CLAUDE.md

Product source of truth: the Master Product Context in the claude.ai Project "workout logger".
Read README.md for setup, architecture and calculation rules.

## Conventions

- UI redesign in progress on `ui-premium`: read `docs/UI_REDESIGN_BRIEF.md` and
  `docs/UI_RULES.md` first. New UI uses the kit in `src/components/kit` only.
  Parts 1 to 9 are done (`docs/ui-redesign-report.md`); the owner merges into `phase-2-wip`. Pickers (`RestPicker`,
  `AnglePicker`, `RirPicker`) and haptics (`src/lib/haptics.ts`) replace the old wheels.
- Mobile-first. Test 390px wide and 1440px wide. Dark only (decision D3).
- Colors come from `src/styles/tokens.css` (`bg-surface`, `text-text-2`, `bg-lime`...). Never
  hardcode hex values in components. Legacy tokens (`text-muted`, `accent-text`...) stay only
  until each screen moves to the kit.
- Typography: self-hosted Inter (Latin subset, `public/fonts`), Inter Display for Display and
  Stat. Use the `type-*` utilities. Add `tabular` to any number that changes.
- Layout: Apple-style grouped lists (`components/ui/List.tsx`), large-title `PageHeader`, rings
  (`components/ui/Rings.tsx`). Tile and ring colours come from `--tile-*` and `--ring-*` tokens.
- Copy: sentence case, plain verbs, no ALL-CAPS labels, no em dashes, no emoji as icons.
- Components never touch Dexie directly. Read through `src/data/hooks.ts`, write through repositories.
- Analytics are pure functions in `src/domain/analytics` with unit tests. No AI for numbers.
- Never show invented numbers. Placeholders say what is coming (`PlannedFeature`).
- Schema changes: add a new Dexie version with a migration; never edit version 1.
- Every new record: client UUID, timestamps, `deletedAt`, `origin`.

## Writing data

- All domain writes go through `src/data/repositories/write.ts` (`putRecords`, `patchRecord`,
  `softDelete`). It stamps `updatedAt`, soft deletes, and queues the outbox for sync in the same
  transaction. Repositories that use it must include `db.outbox` in their transaction tables.
- The sync engine (`src/data/sync/engine.ts`) is the one exception: it writes records pulled
  from the server directly, because they must not be queued to go back.
- Only `origin: 'user'` records leave the device. Demo data exists only in development and e2e
  builds (Settings can load it there, `loadDemoData(..., { intoAccount })`); production accounts
  never get it.
- Server schema changes: add a new file in `supabase/migrations` (never edit an applied one),
  keep RLS on every user table, and extend `src/data/sync/rls.test.ts`.
- Never say data is backed up or synced unless the outbox is empty and the server confirmed
  (`describeSync` in `src/data/sync/describe.ts`).
- Pro gates go through `useFeature` / `hasFeature` only (`src/domain/entitlement`). Never read
  plan data anywhere else, never gate history, and never trust client state for access.
- Development-only code must sit behind `import.meta.env.DEV`; `pnpm build` verifies it is gone.
- Workouts snapshot exercise names and routine targets. Routine code never touches workout tables.
- Sheets: form state lives in a component mounted only while the sheet is open
  (`return open ? <Form/> : null`), so it starts fresh without reset effects.

## Testing

- `pnpm check` (typecheck, lint, unit tests, build) and `pnpm test:e2e` (mobile and desktop).
- RLS and sync tests run real Postgres (PGlite) with the migrations: `src/test/server.ts`.
- E2E runs against `tests/fake-supabase/server.ts` (vite `--mode e2e`, port 5175), which starts
  with early access ended (the launch state). Every test creates its own account through
  `tests/e2e/session.ts` (`signUpFresh`, `startWithDemo`, `expireTrial`). The `pwa`
  project tests the production build via `vite preview` on port 4175.
- The service worker must never cache cross-origin or API responses.
- Updates (October 2026, after two broken releases): `pnpm test:update` builds the deployed
  version (`origin/phase-2-wip`) and this code, signs in on the old one, ships the new one, taps
  Reload and checks the new version opens, then the same to a later version. CI runs it on every
  push. Any change to `build/sw-template.js`, `src/app/pwa.ts`, `index.html` or `src/main.tsx`
  must pass it. Old pages keep their old code: the worker must keep working with every
  `applyUpdate` already shipped (pages before Oct 28 send `skip-waiting` and wait for a
  controller change). The worker's version includes its own code. Never ship a change that
  needs people to reinstall.
- Start-up check (index.html `window.__overload`, `src/app/startup.ts`): if the app has not
  opened in 6 s it repairs the offline copy once, then shows Repair and open / Try again with the
  stalled step. The app counts as open when the router has drawn and the account is known.
- Full e2e takes about 10 minutes; in a sandbox with a 10 minute command limit, run it in the
  background and poll the log.
- CI splits the browser tests across 4 machines (`e2e-shard`, `--shard=n/4`); the `e2e` job is
  green only when all four passed. Each machine has its own fake Supabase.
- In a sandbox that cannot download Playwright's browser, point `PW_CHROMIUM_PATH` at a local
  Chromium, for example `/opt/pw-browsers/chromium-1194/chrome-linux/chrome`.

## Status

- Phase 1: tooling, tokens, primitives, shell, Home, data layer, analytics core, demo data.
- Phase 2: exercise library (91, with instructions), search and filters, custom exercises,
  routine builder with 7 templates.
- Phase 3: workout logger (sets, previous performance, suggestions, rest timer, pause, finish,
  discard, persistence) and the workout summary.
- Phase 4: history timeline with filters, workout detail with set correction and delete,
  records page (actual vs estimated, reps at each load), body metrics with trend chart.
- Charts: own SVG kit in `src/components/charts` (no library). Colours `--chart-1`, `--chart-2`
  are validated for contrast and colour-vision separation; use them for marks.
- Phase 5: Progress page from one engine (`domain/analytics/progress.ts`): strength (e1RM,
  top load, reps, relative strength), volume, muscle sets, consistency, body weight, records,
  insights, progression suggestions (also shown in the logger).
- Rules worth remembering: e1RM only for compound lifts; period comparisons only when history
  covers the whole previous period; partial periods are labelled.
- Phase 6: Supabase schema with RLS, local-first sync (outbox, push, pull, conflicts, retry),
  auth (sign up, sign in, sign out, reset), per-account local databases, guest data import.
- Phase 7: server trial (168 hours; 336 hours, 14 days, for accounts from migration 0033), `subscriptions` table with RPCs, central entitlement, Pro
  gates on Progress and the logger, admin guide in `docs/admin-pro-payments.md`,
  development-only access states. Manual UPI was removed (October 2026).
- Billing (migration 0008): Razorpay subscriptions. Plans and prices in `billing_plans`; logic in
  `supabase/functions/_shared/billing.ts`, shared by the `billing` Edge Function and the fake
  Supabase; only `billing_*` functions (service role) grant Pro, after a signature check. App side
  `src/app/billing.ts` and `features/pro/Plans.tsx`. Setup and going live: `docs/razorpay-setup.md`.
- Phase 8: PWA (manifest, icons, service worker precaching the build, update prompt, install),
  offline notice, route code splitting, security headers and CSP, Cloudflare Pages and Supabase
  deployment guide (`docs/deployment.md`), CI with e2e.
- Phase 9: QA audit (`docs/qa-report.md`): journey, integrity and accessibility e2e suites,
  performance on two years of data, profile editing, fixes listed in the report.
- Phase 10: polish (record celebration, page fade, whole-number chart axes, readable bar labels,
  theme-coloured status bar, stale-tab auto reload, account-safe empty states) and
  `docs/launch-readiness.md` (checklist, first-user testing, verdict).
- Phases 11 to 18: setup (`/setup`) and profile (sex, height, days, session length, equipment,
  activity), body science (`domain/analytics/body.ts`), measurements and goals tables (Dexie v3,
  migration `20261007000004_personal_training.sql`), personalised programmes
  (`data/library/programs.ts`), strength levels, plateaus and balance (`standards.ts`), weekly
  rings and check-in, journey page (goals, milestones, phone-only photos, recaps), gym tools
  (plates, warm-ups, supersets, swaps, readiness, session effort, wake lock), CSV and calendar
  export, account deletion, the premium redesign, and the preview tour (`/welcome`, sample data
  in memory only, shown once on a new install and after sign-up).
- Schedules plan nothing before the routine's `createdAt`, so a new routine has no missed days.
- Early access (migration 0005): `app_settings.early_access_ended_at` null means every account
  has Pro (plan `founding`, shown simply as "Pro is active"). Ending it is one SQL update
  (`docs/admin-pro-payments.md`). No founding member or early access copy remains in the app; the
  Pro page sells with a 14-day trial, a Free and Pro table and the person's own counts.
- Feedback (migration 0006): `submit_feedback` / `get_my_feedback` RPCs only, 10 a day, ids
  made on the phone so offline feedback is sent once (`src/app/feedback.ts`). Page `/feedback`,
  one-time prompt on the 3rd workout summary, links from Pro and the error screen. Reading and
  replying is SQL in `docs/admin-feedback.md` (tested in `feedback.test.ts`); no admin pages.
- Routine days: swipe left or long press (`SwipeRow`) to delete, with undo in the toast.
  Session length uses `WheelPicker`. Search understands gym words (`SYNONYMS` in search.ts).
- Evidence batch (migration 0007, Dexie unchanged, nullish fields): every number follows the
  Evidence Corner (Project doc `claude/evidence-corner.md`): Epley e1RM capped at 10 reps, hard
  sets at RIR 4 or closer, 7-day mean weight trend, pace verdict only for fat loss, 5% insight
  threshold, size-adjusted strength. The science page `/science` (`features/science/topics.tsx`)
  typesets formulas with KaTeX (`components/ui/Tex.tsx`) and cites `citations.ts`; Progress
  sections link to it with `EvidenceLink`. Change a rule and its topic in the same commit.
- Muscle shares per exercise (`data/library/muscleShares.ts`, `shares.ts`) show in the
  exercise sheet, list rows and the logger; they must sum to 100 in steps of 5 and cite sources.
- Bench angle (`angleDeg`) on routine and workout exercises; rest to the second
  (`DurationPicker`); `exerciseChangeRestSeconds` rest between exercises; long press and drag
  reorder (`useDragReorder`) in routines and the workout (`ReorderSheet`). Weight on dumbbell
  moves is per dumbbell; volume counts both. Non-beginners build their own routine in setup.
- Accounts are required (October 2026): `RequireAccount` gates every screen except `/welcome`,
  the sign-in screens and the policies. A first visit opens the public home page at `/` (the
  tour anywhere else), which leads to the tour, which ends in create
  account or sign in; a new account goes to setup. Pay once (migration 0009) sits next to
  subscriptions. Paying members get a membership view (`features/pro/ProMember.tsx`); free
  members get at most four spaced Pro reminders on Home, each from their own numbers
  (`domain/entitlement/nudge.ts`).
- Import from Hevy and Strong (`/import`, offered after sign-up and in More, Settings and the
  empty Home): pure readers in `domain/import` (CSV, dates, formats, exercise matching that only
  matches the same movement on the same equipment), saved by `data/repositories/importer.ts`
  through `putRecords` with ids from `stableId(account, source, workout)`, so importing twice
  adds nothing. Strong files do not say kg or lb; the person chooses. The routine they followed
  is rebuilt from the last six weeks (`domain/import/routine.ts`: each workout title is a day,
  exercises and sets from its latest session, weekdays from when they trained it), created
  active unless they already have one, described "Imported from Hevy", with imported workouts
  linked to their days; setup then skips its own routine step.
- Charts on a time axis pick labels by pixel distance (`pickAxisLabels`), add the year when the
  data is not all from this year (`dateAxisLabels`), and draw gaps over 4 weeks as a faint
  dashed line, never a trend (`splitAtGaps`). Callers pass no `formatX` for dates.
- Stalled lifts (`domain/analytics/stalls.ts`, science topic `stalls`): progress is a set that
  beats every earlier set on weight or reps (sets within 80% of the top weight), and each stall
  gets one cause in order: break, frequency, effort, volume, same load, then rep range, lighter
  week, named variation (`VARIATIONS`). Copy in `features/progress/stallCopy.ts`.
- Rest (`domain/analytics/rest.ts`, topic `rest-analysis`): measured from `completedAt` gaps less
  3 s a rep (or the logged duration), only 10 s to 15 min. Shown before each set in the logger
  and history, `RestCard` on the summary and detail, and a Progress section comparing rest
  with the evidence and with the reps the person keeps after each band of rest.
- Nutrition targets (migration 0010, `profiles.calorie_target`, `protein_target_g`): set on Body
  (`TargetsCard`), checked by `domain/analytics/targets.ts` (7,700 kcal per kg, goal rate range,
  real maintenance from the weight trend, protein per kg, lifts in a deficit), topic `targets`.
- Setup recommends for every level by days (`RECOMMENDED_TEMPLATES`): 6 upper/lower three times
  each, 5 upper/lower plus push/pull/legs, 4 full body every other day, 3 or fewer full body;
  every muscle group at least twice a week (tested). Beginners get the recommendation only;
  others choose it or build their own.
- Import also reads .xlsx (`domain/import/spreadsheet.ts`, fflate), UTF-16 and tab files, and
  dates Excel rewrote (`dateOrder` picks day or month first); old .xls asks for .xlsx or CSV.
- Three-dot menus are `ActionMenu` (`components/kit/menu.tsx`): a dropdown anchored to its
  button (fade and scale, portal, no <dialog>, no scroll lock), placed above the tab bar
  (`data-bottom-bar`), hints only on disabled items. `BottomSheet` (and every sheet built on
  it) is a centred panel on all widths that fades and scales in, with no slide-up or drag:
  iOS placed bottom-anchored dialogs partly off screen. While any sheet is open the page behind
  is held still (body fixed in place, scroll restored on close); `tall` sheets keep one height.
- A past workout starts again from its History page (`startWorkoutFromPast`: same exercises,
  order, set types and targets, linked to its routine day if it still exists), through
  `useStartWorkout({ fromWorkoutId })`. Tapping the current tab scrolls to the top
  (`useTabTap` in AppShell); from a page inside a tab it opens the tab at the top.
- Story cards (`features/share`): 1080 × 1920 canvas drawings (`draw.ts`) of data from
  `domain/share/cards.ts`: New PR, workout receipt, total lifted (vs `COMPARISONS`), streak.
  Content stays inside Instagram's safe area (y 250 to 1650). Fonts Inter Tight and JetBrains
  Mono from @fontsource, loaded only when sharing. `ShareSheet` on the summary and workout
  detail: Web Share with the PNG file only (no text, Instagram drops those), else Save image.
- Medals (October 2026, Hevy rules): PR types per tracking type in `prs.ts` (load, e1rm,
  set_volume, session_volume for weight and reps; reps, session_reps for bodyweight and
  assisted; added load for weighted; duration, distance). Live alerts during a workout
  (`domain/analytics/medals.ts`, `MedalAlert`, device setting `liveRecords`), gold `MedalIcon`
  on sets in history and the summary, set records (heaviest weight per rep count, no medal) on
  the exercise records sheet. Gold and tier colours are tokens (`--gold`, `--tier-*`).
- Badges (`domain/achievements/badges.ts`, page `/badges`, `BadgeMedallion`): workouts,
  streaks, medals, tonnage, plate club, body-weight lifts and habits, each with progress when
  locked; unlocked ones show on the workout summary. Story cards add Medals (all records of a
  workout) and Badge. The release announcement (`app/layout/WhatsNew.tsx`, `RELEASE_ID` in
  `whatsNewStore.ts`) shows once per device; e2e marks it seen through `storageState`. Change
  `RELEASE_ID` and the copy for the next announcement.
- Contact: `features/legal/contact.ts` (team email and Instagram, no personal details).
- Deployed on Cloudflare Pages from `phase-2-wip`. Each new Supabase migration must be applied
  in the SQL editor before the code that needs it is pushed.
- Custom domain `overloadgym.in` (October 2026): steps in `docs/deployment.md`. Share previews
  (Open Graph tags, `public/og-image.png`) and `robots.txt`. The old `overload-gym.pages.dev`
  moves to the new domain only when `VITE_CANONICAL_ORIGIN` is set for the build
  (`src/app/domain.ts`, `MoveToNewHome`), and only once the account's changes are synced.
  Turn it on after Razorpay approves the new domain.
- Search (October 2026): a public home page at `/` for visitors who are not signed in and have
  not finished the tour (static HTML in `index.html` between `landing` markers, shown by an
  inline head script allowed by CSP hash; rule in `src/app/landing.ts`, `<Landing />` in
  `RequireAccount`). Every count and feature on it is tested against the app. Public pages,
  titles, descriptions and canonicals live in `src/app/publicPages.ts`; the build
  (`build/seo.ts`) writes a page per entry, `sitemap.xml` and `_routes.json`. The old address
  also gets a server 301 (`functions/_middleware.ts`) when `VITE_CANONICAL_ORIGIN` is set,
  never for `/sw.js` or files.
- AI coach (Pro, October 2026, `docs/ai-coach.md`): Explain buttons on Progress sections, the
  check-in and targets, and the chat at `/coach`. The phone builds a brief of numbers the app
  already calculated (`features/coach/brief.ts`, no name or email); the `coach` Edge Function
  (`_shared/coach.ts`, shared with the fake Supabase) checks Pro on the server, asks Gemini
  then Groq, and drops answers quoting loads or calories not in the brief. Nothing stored on
  the server; chat kept on the phone 7 days (`app/coach.ts`); consent once per phone. The AI
  explains, it never calculates. Pro feature `ai_coach`. Users never see the provider names
  ("a third-party AI service"). A round button (`CoachLauncher`) opens the coach on every
  screen except `/coach` and the logger. Answers quoting none of the person's numbers are
  treated as generic and the next provider is tried (`isSpecific`).
- Food logging (October 2026, `docs/food-logging.md`): Food tab (`/food`) between Workout and
  Progress, Dexie v4 (`foodLogs`, `customFoods`), migration `20261021000011_food_logging.sql`,
  profile `dietType` and `katoriMl`. Ingredients are USDA SR28 (`data/library/ingredients.ts`,
  generated); dishes are our own recipes (`data/library/foods.ts`), every one tested in
  `domain/nutrition/library.test.ts`. Logs snapshot their numbers. Pro feature `food_insights`.
  The AI coach is shown to users as OverloadGPT (route `/coach`, feature `ai_coach` and the
  `coach` function keep their names).
- Food library (October 2026): pack labels for gym brands (`LABELS`), gym staples first in
  starters and protein help, and a lazy long tail (`moreFoods.ts`: USDA SR28 and Indian
  Nutrient Databank, curated foods rank first). AI food logging (Pro `ai_food`): the `coach`
  function's food mode with web search and checked numbers (`checkFoodItem`); AI foods are
  labelled "From the web" or "Estimated" and saved as the person's own foods when logged. This
  is the only place AI gives numbers. Details in `docs/food-logging.md`.
- Photo food logging (Pro `ai_food`, October 2026): `PhotoFoodLog` resizes on the phone, the
  `coach` function's `food_photo` mode checks Pro and a daily allowance of 15 photos
  (`claim_ai_use`, migration `20261022000012_ai_photo_quota.sql`), Gemini sees the image inline
  and Groq uses `qwen/qwen3.8-27b`; library names win over AI numbers (`aiMatch.ts`). Release
  `2026-10-food-ai` announces the new food logging. More protein powders (33) and cafe,
  dessert and global foods were added and cross-checked (`docs/food-verification.md`).
- Food profile and day analysis (October 2026): tapping a food while logging opens
  `FoodProfile` (nutrients for the portion, macro split, per 100 g, share of the day, then the
  amount); the + adds at the usual portion. A meal's + opens Add food for that meal only.
  Pro `DayAnalysisCard` from `domain/nutrition/dayAnalysis.ts` (energy against target and real
  maintenance, IOM macro ranges, protein per kg and 0.4 g/kg per meal, fibre 14 g per 1,000
  kcal, training-day carbs 4 to 7 g/kg), topic `day-analysis`. OverloadGPT answers use
  `type-answer` / `type-answer-lead`, `ai-surface` and `AiByline`; numbers with units are bold.
- Indian chains, street food and supplements (October 2026): `chain: true` labels (source `chain`,
  "From the chain's published nutrition") for McDonald's, KFC, Domino's, Burger King and Subway
  servings; Indian health drinks, biscuits, chocolates, soft drinks; four pea proteins, casein,
  mass gainers, creatine, BCAA; about 50 street food (incl. nine more chaats), regional, sweet and drink recipes; kiwi,
  lychee, sapota, custard apple, nuts and seeds from USDA (`scripts/usda-ingredients.mjs`).
  Tests in `data/library/indiaFoods.test.ts`; sources and what was left out in
  `docs/food-verification.md`.
- Sheets on newer iPhones (October 2026): the visual viewport is shorter than the window by the
  browser's toolbars, which `BottomSheet` once read as a keyboard and shrank to its header. The
  keyboard only counts while a field has focus and only beyond what was missing when the sheet
  opened (`viewportBaseline`, `isEditing` in `kit/keyboard.ts`); the content area uses an auto
  flex basis, never 0. `tests/e2e/sheets-iphone.spec.ts` fakes a short viewport.
- Clean UI release (October 2026): page headers keep the avatar and buttons top right and wrap
  long titles; the header starts lower on phones (iOS Safari blurs the top edge). Food: Today,
  Day analysis, meals, Water. Home: food and activity in one card, rings inside the week card
  ("This week"), top three strength trends. Activity lives in More (and the desktop sidebar);
  the phone bar is Home, Routines, Workout, Food, Progress, History. `devices.spec.ts` checks
  every main page at iPhone 16 and Galaxy widths.
- Round 2 (October 2026, migrations 0014 exercises and 0015 food units):
  - Own targets: macros are recommended from the typed calories and the goal
    (`macrosForCalories`), anything typed is kept and the rest re-balance.
  - Five exercises at the end of the library (seeded by position; `TRAINING_DETAILS_SIZE`);
    exercise search matches plurals and gym words; import treats seat or pin notes as machines.
  - Typed AI food: `parseStated`/`applyStated` in `_shared/coach.ts` make the person's grams,
    calories and macros win ("Your numbers", never swapped for library values); "web" only when
    the provider reports a real search (`onSearch`); every AI row is editable before logging.
  - From a pack (`LabelLog`): barcode from a photo (@zxing, free) looked up in Open Food Facts
    (`app/barcode.ts`, CSP connect-src), the label read by the `food_label` mode (AI copies
    printed values only, `gemini-3.5-flash` first) or typed; `labelPortion` does the maths.
  - Units `plate`, `bowl`, `ml` (`data/library/measures.ts` by food type); the amount box reads
    "half plate", "two rotis"; staples rank first in food search.
  - Logging a plate saves its new foods in one transaction (several saves froze phones).
- Round 3 (October 2026, no migration, Dexie unchanged):
  - Add food: + puts last time's amount on the plate and stays put (search and scroll kept);
    tapping again adds up on one line, − takes a step off (`putOnPlate`, `takeOne`). Rows say
    "Last time: 2 rotis · ..." so the amount + adds is visible. Lists from `mealFoods`
    (`domain/nutrition/analysis.ts`): Recently eaten (this meal, else any), then Usually at this
    meal (2+ days in 4 weeks), each food once. The sheet body has `data-sheet-body`.
  - Servings in grams: the AI card has a Serving box (`resize.ts`); custom foods take one
    serving's grams and numbers per serving or per 100 g, shown as "1 serving". Carbs and fat
    the person has not typed follow calories and protein (`fillMacros`: the reference food's
    split, else 60:40 of the non-protein energy).
  - Setup takes a target weight: `domain/analytics/goalPlan.ts` gives calories, protein and a
    date (mid evidence rate, floor 1,200 kcal or BMR), re-dated on every edit (`GoalTargets`);
    saved as own targets plus a body weight goal. Science topic `targets` explains it.
  - OverloadGPT: `replyLanguage` sets a "Reply in" line (English, Hinglish, Hindi) and
    `answerLanguageOk` rejects the wrong language; suggestions rotate (`suggestedQuestions`
    with a seed, asked ones left out). Speed: `hedged` asks the second provider after
    `HEDGE_MS` or at once on a failure, first answer that passes the checks wins (chat, food,
    photo); `{ kind: 'warm' }` starts the function early (`app/aiWarm.ts`); the edge function
    reads the subscription alongside the user check; the launcher loads the coach lazily.
  - Opening: `#boot` in index.html shows the mark from the first paint until the router has
    drawn (`main.tsx`); `initAccount` opens the saved account after `SESSION_WAIT_MS` without
    waiting for a slow refresh, and starts sync only once the session is confirmed.
  - Exercise notes are typed on the card (`ExerciseNote`, 16 px so iOS does not zoom), saved
    as typed, with last session's note and a Use button. More has a standing reload reminder.
- Round 4 (October 2026, migration `20261029000016_each_side.sql`, Dexie unchanged):
  - Left and right reps: `sets.repsLeft`/`repsRight`, `bySide` on workout and routine
    exercises (null: the library default, `EACH_SIDE_EXERCISE_IDS`, rules in
    `data/library/sides.ts`). `reps` is the weaker side (e1RM, records, suggestions); volume is
    load × (left + right) (`setVolumeLoad`, `repsDone`). Switch in the card menu and the
    routine slot sheet. New columns are late columns (`TableSpec.optional`): if the server lacks
    them, rows leaving them empty still sync (`missingLateColumn`).
  - Library: box squat plus ten one-arm and one-leg exercises (seeded by 0016, `ROUND_2_SIZE`).
  - Home: weight and water tiles in the food card (`DailyRow`); one weigh-in a day (a second
    corrects the first).
  - Routines share as links: `/r#code` (`domain/routines/share.ts`, compressed JSON with fflate,
    never sent to a server), public page `SharedRoutinePage`, the code waits in localStorage
    through sign-up. A workout in history saves as a routine or a new day (`saveWorkoutAsRoutine`).
  - AI foods: − and + on countable items (`itemCount`, `withCount` in `features/food/resize.ts`).
    Add food: slim Ask GPT / Snap / Label row on top; no barcode. Long food names wrap
    (`ListRow wrap`). Voice: live words and plain errors (`features/food/speech.ts`).
  - One tap with the keyboard open (`lib/tapThrough.ts`): pressing a button keeps the field's
    focus, then closes the keyboard unless `data-keep-keyboard`.
  - Muscle map (`domain/analytics/bodyMap.ts`, `components/body`, drawings MIT from
    @mjcdev/react-body-highlighter, loaded lazily): sets spread by muscle shares, on the summary
    and workout detail. Tokens `--muscle-*`.
  - Sign up with a taken email: `AccountExistsError` (Supabase answers with an identity-less
    user when confirmation is on); the Exercises and Body actions moved into the page header.
- UI v3 (October 2026, branch `ui-v3`, `docs/UI_V3_BRIEF.md`, `docs/ui-v3-report.md`, no
  migration): iOS grouped look (no card borders, `--fill`, `--divider`, SF Pro on Apple), kit
  `Metric`, `Delta`, `Section`, `TextButton`, `CapsuleButton` (`kit/v3.tsx`). Five phone tabs;
  `hidesTabBar` in `app/navigation.ts` hides the bar in the logger and on the summary
  (`--tabbar-h`). OverloadGPT opens from the sparkle `CoachButton` in every tab header (no
  floating button). Pro: `ProRow` on More and Profile with the real "from" price; the Pro page
  leads with the plans; reminders in `domain/entitlement/nudge.ts` (2 quiet days, gaps 0, 3, 4,
  5, 7 days, then every 10; "not now" a week; real facts only, rotating). `devices.spec.ts`
  also fails on overlapping buttons. Release `2026-10-fresh-look`, `CACHE_EPOCH` `ui-12`.
- Round 5 (November 2026, migrations `20261031000017_profile_photo.sql` and
  `20261031000018_coaching.sql`, Dexie unchanged):
  - Foods: about 1,100 regional dishes (`data/library/regional/`, `group().add()` recipes,
    loaded with the long tail but ranked as recipes), IFCT 2017 ingredients (`IFCT_PICK` in
    `scripts/usda-ingredients.mjs`), Amul and 5 Star labels; sources in
    `docs/food-verification.md`. A search with no match says so and offers Ask OverloadGPT
    with the words typed (Pro), or the Pro page.
  - Smith machine presses take a bench angle (`SMITH_BENCH` in `domain/workout/angle.ts`).
  - AI foods are renamed before logging (`data-rename-ai-item`); own foods after
    (`renameOwnFood`, Name in `EditFoodSheet`).
  - Profile photo: `profiles.avatar`, a 256 px JPEG data URL (`lib/avatar.ts`), a late column
    dropped when the server lacks it (`dropWhenMissing`), `ProfileAvatar` in the header, More
    and Profile.
  - 1:1 coaching at ₹999 a month (`/coaching`, `features/coaching`, `app/coaching.ts`): plan
    `coach_monthly` (kind `coaching`), its own end date `coaching_expires_at` that also extends
    Pro, the coach's name and WhatsApp only for members (`get_my_coaching`), the intake
    (`submit_coaching_intake`). Admin steps in `docs/admin-coaching.md`.
  - Tour and landing show food logging and OverloadGPT. Release `2026-11-coaching` announces
    coaching only; `CACHE_EPOCH` `ui-13`.
- Early bird prices (November 2026, no migration): `REGULAR_PRICE_INR` in `app/billing.ts`
  (₹59, ₹149, ₹499) is shown crossed out next to the server's lower price, with an "Early bird
  offer" box on the Pro page. `regularPrice` hides both once the server price reaches the
  regular one, so raising prices needs only the SQL update.
- Groups and leaderboards (November 2026, migration `20261102000019_groups.sql`, Dexie unchanged,
  `docs/groups.md`): unique lower-case usernames (`set_username`, `check_username`), groups with a
  6-character code (`create_group`, `join_group`, admin `rename_group`, `new_group_code`,
  `remove_group_member`; last admin leaving passes it on, an empty group is deleted), 30 people,
  3 groups free and 10 Pro. Scores only on the server (`community_scores`): 10 a workout (10+
  min, 3+ working sets, logged live, 2 a day, 6 a week), 1 a hard set (25), 5 a record (2+
  earlier sessions, under +40%, 5), 3 a protein day (90% of target); finished periods frozen in
  `group_results`. New tables have RLS and no direct access; functions return usernames and
  points only to members. App `app/community.ts`, `features/groups` (`/groups`, `/groups/:id`,
  `GroupsHomeCard`), Pro feature `group_boards`, science topic `leaderboards`. E2E stretches
  workouts with `/__test/stretch-workouts`. Release `2026-11-groups` (three steps, buttons in the
  sheet footer), `CACHE_EPOCH` `ui-14`.
- Global leaderboard (November 2026, migration `20261102000020_global_leaderboard.sql`, Dexie
  unchanged, `docs/groups.md`): everyone with points this week or month, by the same
  `community_scores`, at `/groups/global` (`GlobalPage`), on Groups (`GlobalCard`) and Home
  (`GroupsHomeCard` "Leaderboards"). Everyone appears by profile name by default; the username
  only when they turn on `set_show_username` (`leaderboard_prefs`). `get_global_board` sends the
  top 100 plus the caller, photos only for the top 3 and the caller; `get_my_global_standing`
  feeds Home. Results cached in `global_results`, refreshed at most every
  `app_settings.leaderboard_refresh_seconds` (60; 0 in the fake server and tests), finished
  periods frozen. Admin hides an account with `leaderboard_hidden`. Release
  `2026-11-leaderboards` announces groups and the global board, `CACHE_EPOCH` `ui-15`.
- Brand, SEO and landing (November 2026, no migration, Dexie unchanged): the brand is "Overload Gym"
  (`APP_NAME`, manifest, titles); the logo is a dumbbell in a ring ending in a fork
  (`public/icon.svg`, `icons/*`, `landing/mark.svg`, `og-image.png`, `BrandMark`). The home page
  (index.html, `src/styles/landing.css`, motion in `app/landingMotion.ts`, never needed to read it)
  shows real prices (`PUBLIC_PRICES` in `app/marketing.ts`, tested against the plans migration
  and `REGULAR_PRICE_INR`: change them with the SQL update) and real member reviews (`REVIEWS`,
  `SURVEY_RATINGS` from the November survey; first names only, never invented). Reviews,
  questions and guide links are filled by `landingContent()` (build/seo.ts) in dev and build.
  `/science` and the guides (`GUIDES`: Indian food calorie counter, workout tracker, gym
  leaderboard) are public pages outside the account gate; guides are also written as plain HTML
  into `#root` by the build. The home page carries JSON-LD (Organization, WebSite,
  SoftwareApplication with prices, FAQPage; no ratings markup). `CACHE_EPOCH` `ui-16`.
- Macrotrophy (November 2026, no migration, Dexie unchanged, `docs/domain-move.md`): the brand
  is "Macrotrophy" at `macrotrophy.in`; the AI is "Macrotrophy AI" (food: Ask AI, AI snap,
  Label). The mark (an M holding a lime Y) is traced into `public/landing/mark.svg` and
  `src/app/brandPaths.ts`; `node scripts/generate-icons.mjs` builds `icon.svg`, `favicon.svg`
  (the tab icon, a new file so browsers drop the old one) and the PNG icons. Internal names stay
  `overload` (storage keys, database names, cache names, `window.__overload`): renaming them
  would wipe data. `overloadgym.in` is a legacy host: with `VITE_CANONICAL_ORIGIN` set, page
  requests get a 301 (never `/sw.js` or files: `verify-build` checks `_routes.json`), a browser
  tab moves after sync and after offering to save phone-only progress photos, and an installed
  app never moves (it keeps updating and shows how to install the new one, `MoveToNewHome`,
  `movePlan`). Both domains are one Pages deployment. `APP_ORIGIN` for the Edge Functions takes
  a comma-separated list. Release `2026-11-macrotrophy`, `CACHE_EPOCH` `ui-17`.
- SEO v3 (November 2026, no migration, Dexie unchanged, Project doc
  `claude/seo-audit-macrotrophy.md`): sign-in and sign-up carry `noindex, follow` (`noindex` on
  `PublicPage`, kept in step by `usePageMeta`) and are not in the sitemap; the science page and
  the four legal pages are written as plain HTML into `#root` at build (`src/app/staticPages.ts`;
  science topics are rendered by a short-lived Vite server in `build/seo.ts`), replaced by the
  app on start like the guides; guides and science carry BreadcrumbList JSON-LD
  (`breadcrumb`). No visible change.
- Share cards 2.0, weekly report and badges 2.0 (November 2026, migration
  `20261110000021_weekly_reports.sql`, Dexie unchanged):
  - Bench angle on the flat barbell bench press too (`angleStart`, starts at 0).
  - Story cards: one canvas renderer (`features/share/story/render.ts`, 1080 × 1920, designs A
    to G) for the editor preview and the saved PNG; content from `domain/share/story.ts`
    (workout, PR, streak, global and group rank, never other people's names); placement maths
    in `domain/share/layout.ts`; fonts in `share/story/fonts.ts` (lazy, `LAZY_FONTS` keeps them
    out of the precache). Rank cards from Groups and the global board (`RankShareSheet`).
  - Weekly report (Pro `weekly_report`, `docs/weekly-report.md`): engine
    `domain/analytics/weekly.ts`, one per week by `claim_weekly_report` on the server clock,
    page `/report`, Quick and Full, English and Hinglish, PDF in `features/report/pdf` (own
    pagination, vector charts, Dark and Print friendly). Science topic `weekly-report`.
  - Badges 2.0 (`BadgeMedallion`: a shape per family, metal per tier, `FIT` keeps numbers inside;
    `BadgeUnlock`: the unlock moment once per badge per phone, only after a workout finished in
    the last day; in the e2e build only where `overload.test.unlock` is `on`). Tier tokens
    `--tier-*-a/b/c/ink/glow/text`.
  - `build/seo.ts` uses its own Vite `cacheDir` so it never races the dev server's optimizer.
  - Release `2026-11-report` (three steps: story cards, badges, weekly report), `CACHE_EPOCH`
    `ui-18`.
- Macrotrophy Brain (November 2026, migrations `20261112000022_plan_items.sql` and
  `20261112000023_duels.sql`, Dexie v6 `planItems`, `docs/brain.md`): pure maths in
  `src/domain/brain` (`limits.ts`, `response.ts`, `engine.ts`, `rewrite.ts`, `whatIf.ts`,
  `life.ts`, `now.ts`) with simulation tests on generated people. Next week with Apply or Keep in
  the weekly review (`features/brain`, Pro `adaptive_plan`), Coming up, Something hurts in the
  logger menu, temporary changes that undo themselves (`data/repositories/plan.ts`). `plan_items`
  is a late table (`TableSpec.late`): a server without it never blocks sync. Food solver
  (`domain/nutrition/solver.ts`): Eat next (free), Plan my week with grocery list (Pro
  `meal_plan`, `/food/plan`), Read a menu (`coach` function mode `food_menu`, names only). Voice
  sets (`domain/workout/voice.ts`; `listenPatiently` in `features/food/speech.ts` listens through
  pauses, for food too). Now card on Home. AI memory (`features/coach/memory.ts`,
  `/settings/memory`) and the plan go into every brief; briefs are focused by the question
  (`questionFocus`). Wrapped (`/wrapped`), duels in groups. Science topic `adaptive-plan`.
  The update check also proves history survives an update, the app opens offline after it, and an
  update cut off halfway leaves the old version working. Release `2026-11-brain` (seven
  illustrated steps, page `/whats-new`), `CACHE_EPOCH` `ui-19`.
- Release 2 "fair play" (November 2026, migrations `20261113000024_pricing_coupons.sql`,
  `20261113000025_food_contributions.sql`, `20261113000026_fair_scores_routines.sql`,
  `20261113000027_groups_early_members.sql`, Dexie unchanged):
  - Prices ₹149, ₹399, ₹1,499 (nothing crossed out, no per-day lines); `REGULAR_PRICE_INR` and
    the early bird box are gone. Running subscriptions on the old prices get `legacy_price` and
    move at renewal (`billing` route `retire-legacy`). Autopay and pay once on every plan; paying
    with time left starts later or adds on.
  - Discounts only with a code (`coupons`, `coupon_uses`, report `coupon_report`, one per
    account): RISHI10; EARLY15 only for `subscriptions.early_member` (paid for Pro before 0027 ran,
    `billing_mark_early_members`; never gifted Pro).
    Food thank-you credits (`food_credits`) are the one discount without a code; never advertise.
  - Free and Pro: 2 routines, calories only, 7 days of Progress, 1 group free; Pro adds
    `macro_tracking`, `long_range`, `gym_tools`, `unlimited_routines`, `copy_routines`,
    `story_designs`, `body_measurements`, `usual_meals`. History is never locked.
  - Leaderboards v2 (`community_scores`): sets ticked live over 2+ minutes, one workout a day,
    +10 per 3-day week, progress points; Pro crown; routines visible (`share_routine`, on by
    default) and copyable with Pro.
  - Landing page rebuilt (index.html, `landing.css`, `landingMotion.ts`): real 3x screens in phone
    frames (`--lp-w` sizes the bezel from the phone, not the stage), the Brain as the flagship,
    a thali counter tested against the food library, tiles from real app cards. Share image
    `og-image.png?v=2`.
  - In app: template covers (`TemplateCover`), empty-screen art (`EmptyArt`), Home "Muscles this
    week", science sources band and `HeaderArt` on science groups and guides, `num-glow`, `shine`,
    `pulse-glow`. Tour shows the Brain after food. Release `2026-11-fair-play`, `CACHE_EPOCH`
    `ui-20`.
- Launch safety, stages A and B (November 2026, migrations `20261114000028_launch_safety.sql`
  and `20261114000029_retire_old_ai_claim.sql` (run 0029 only after the coach function is
  deployed), Dexie unchanged, Fable review batches 1, 2, 7, 17 and three items of 10, 13, 14):
  - First impressions: "What's new" never shows to accounts made after `RELEASE_AT`; the tour has
    Skip (to sign up) on every slide; sign up always opens setup; `SetupGate` sends a new,
    never set up account to setup once (email-confirm flow). Setup asks diet, waist and body fat
    (optional), then `BuildingPlan` (full screen, real numbers), then the plan, then the Pro
    offer page `/trial` (`TrialWelcomePage`: what Pro does, Free and Pro, reviews, `PlansSection`
    checkout) for everyone not already paying. Sign-in art is real screens (`AuthArt`); reviews
    are `RatingLaurel` and `QuoteSpotlight` (`features/tour/Reviews.tsx`).
  - Safe targets: no plan, typed intake or Brain week cuts toward a BMI under 18.5 or for anyone
    under 18 (`unsafeTarget` in `goalPlan.ts`, `energyPlan` age guard).
  - AI limits by kind (`ai_claim`/`ai_release`, service role only; chat 60, food 80, photo 15 a
    day; `app_settings.ai_daily_budget` for everyone, -2 means busy). Brand usernames reserved.
  - Billing: failed webhooks are forgotten so retries apply (`billing_forget_event`); a stored
    unpaid checkout is reused, found paid (`already_paid`) or cancelled before a new one
    (`settleCreated`); payments for a subscription no account stores are adopted
    (`billing_adopt`) or cancelled and recorded (`billing_orphans`, with refunds and disputes);
    no full period without Razorpay's end date except on a charge; cancel works for every live
    state; `delete_my_account` refuses while autopay can charge and the app cancels first.
  - App: sign-out counts the real outbox; deleting clears the account's device keys; a paid but
    unconfirmed checkout shows "Payment received" and blocks paying again for 30 minutes
    (`pendingPayment`); `unknown` entitlement (offline, nothing cached) never shows ended or
    reminders; switches in `app_settings.flags` (`get_app_flags`, `app/flags.ts`).
  - Report crash fixed (`repaired` for saved reports); label servings with no weight log as
    servings; temporary plan changes restore themselves for everyone (`restoreExpired`,
    `RestoreExpired` in AppShell); logged food rows show calories only.
- Launch safety, stage C (November 2026, migrations `20261114000030_privacy_community.sql`,
  `20261114000031_sync_pull.sql`, `20261114000032_client_errors.sql`, Dexie unchanged, Fable
  review batches 19, 12, 3, 18, 4):
  - AI safety in code (`_shared/coach.ts` Safety section): `unsafeAnswer` drops crash diets,
    fast loss, big deficits, risky doses, long fasts, water cuts and drugs (English, Hinglish,
    Devanagari numbers), and any cut or supplement for under 18s; `questionSafety` answers
    self-harm (Tele-MANAS 14416), eating disorder and weight-cut questions itself, without AI.
    Only server-signed AI turns go back into the history (`signAnswer`, `COACH_SIGNING_KEY`,
    else the service role key). Cases in `features/coach/safety.test.ts`.
  - Privacy and community: "Show me as" on the global board (name, username, initials, hidden),
    reports (`report_content`), group bans, blocked words; account JSON export; CSV cells
    starting `= + - @` are neutralised.
  - Sync: one request pull (`sync_pull`, `remote.pullAll`, per-table fallback); a round after a
    local change pushes only unless the last pull is older than `PULL_INTERVAL_MS`; refused
    changes and skipped rows get one more try per app version; "Download my account again" on
    Account (only with an empty outbox, never deletes); another tab upgrading the database shows
    a Reload notice (`onUpgradedElsewhere`); guest data is offered once per phone.
  - Rule: a new synced table is `late: true` unless listed in `tableRules.test.ts`
    `APPLIED_EVERYWHERE` (only once its migration is live and every app version knows it).
    Database history is pinned in `db.upgrade.test.ts`: add each new Dexie version there.
  - Error reports and the onboarding funnel (`app/errorReport.ts`, `report_client_error`, 20
    rows a person a day, kept 30 days, read with `docs/admin-errors.md`); scrubbed of food,
    notes, AI text, emails, tokens, queries and hashes. `/__crash` exists only in dev and e2e.
  - Source maps are hidden and moved to `sourcemaps/` by `verify-build` (never deployed).
    Daily encrypted database backup (`.github/workflows/backup.yml`, `docs/backup-restore.md`).
- Launch safety, stage D (November 2026, migration `20261115000033_trial_14_days.sql`, Dexie
  unchanged, Fable review batches 9, 8, 13):
  - First 14 days (`domain/onboarding/firstDays.ts`, in `NowCard` when the Now card has
    nothing): first workout, first food, first weight, then sets or protein against the
    research ranges, then the learning meter (also in the weekly review notes). First workout
    card on the summary (`FirstWorkoutCard`); `TrialEndingCard` on Home in the last 3 days
    (`domain/entitlement/trialEnding.ts`, `URGENCY` words tested out of it and the nudges).
  - Trial: 14 days for new accounts (`TRIAL_HOURS` 336, `TRIAL_DAYS`); each account's own
    length is `Entitlement.trialHours`. `landing.test.ts` checks every trial line on the home
    page against the migration. Run 0033 before deploying code that says 14 days.
  - Honest Brain (`domain/brain/response.ts`): each lift's own trend (log e1RM against the
    square root of weeks) is removed first, a finding must also hold on the review a week
    earlier, `CLEAR_GAP` 3.4; findings are worded as what happened in the logs. Simulation
    families in `simulate.test.ts` (slowing beginners, 12 muscles with no effect).
  - One protein day: `PROTEIN_DAY_SHARE` (90%) in `nutrition/analysis.ts`. The AI brief dates
    by the local day (`toDateKey`).
  - Stalls: weeks by experience (`STALL_WEEKS_BY_EXPERIENCE` 3, 4, 6); in a deficit
    (`inDeficit`) a lift is `holding`, not stalled, for up to `HOLD_WEEKS` (8), and holding
    never counts as a stall (`ProgressModel.holding` is separate from `plateaus`).
  - Equipment (`domain/workout/equipment.ts`, `equipmentFits`): programmes, stall variations,
    Brain swaps (`exercise.fits`, a `swap` hold when nothing fits) and the swap picker
    ("Needs other equipment" last) use one rule.
- Launch safety, stage E (November 2026, migration `20261115000034_fair_scores_rules.sql`,
  Dexie unchanged, Fable review batches 20 and 15):
  - Streaks follow the week target (`streakTarget`, `weeklyStreak(minSessions)`); streak badges
    reached before `STREAK_RULE_FROM` keep the old rule. Leaderboard records use the app's rule
    (`community_e1rm`, compound weight and reps lifts, Epley capped at 10 reps), paused time is
    left out. Every limit lives in `domain/entitlement/limits.ts` (`FREE_PROGRESS_DAYS` 7,
    `FREE_ROUTINES` 2, groups, duels, AI photos, trial), checked by `limits.test.ts`.
  - The science page takes its numbers from the constants that enforce them
    (`features/science/topics.test.ts` pairs a text fragment with each constant).
- Launch safety, stage F (November 2026, migrations `20261115000035_timed_targets.sql`,
  `20261115000036_duels_accept.sql`, `20261115000037_report_weeks.sql`, Dexie unchanged, Fable
  review batches 10, 11, 21, 14, 16):
  - Food: logged rows show calories, a food's page shows protein, carbs, fat and fibre to
    everyone; Pro tracks the day against targets. Hindi and spoken amounts, roti words, invalid
    portions disable Add, AI drafts kept 30 s, `fitToCalories` with a fat floor.
  - Training: timed targets up to 600 s, forgotten-workout prompt after 6 h, unfinished sets
    named at finish, lb rounded to 0.05, assisted records, same-session imports skipped.
  - Progress: adherence counts from the routine's start, one exercise twice in a workout is
    one session, chart e1RM equals the best e1RM, volume changes need 3 earlier sessions,
    weigh-ins older than 90 days are not used (`WEIGHT_MAX_AGE_DAYS`). Imports are capped at
    20 MB, 200 columns and 200,000 rows; others' photos must be small JPEG, PNG or WebP
    (`isSafeAvatar`); setup only follows same-app links (`safeNext`).
  - Weekly report: always Monday to Sunday, waits until the week has synced, numbered by the
    server (`number`, up to 60 read), overlapping weeks refused, the toggle says
    "Headline and actions in", PDF names fall back to the library name or "Lift".
  - Duels: accept first (`accept_duel`), points from `accepted_at`, no cancel after accepting,
    `forfeit_duel` is a loss, settled on read, last four weeks shown, leaving forfeits.
  - Cards: rank lines include consistency and progress and say "Last week" when shared late;
    design A shortens long titles; PR ordinal from all records; weekend badge counts weekends,
    early bird is 4 to 7 am (old badges kept); Wrapped rings capped, tonnage in the person's
    unit, "seen" per account.
  - Accessibility: `--text-3` raised to 4.5:1 and `--danger-fill` for white on red
    (`styles/tokens.test.ts`); confirm sheets focus Cancel; "Rest over" is announced; undo
    toasts stay 10 s and pause on hover or focus; a page change names the tab and focuses its
    h1 (`usePageAnnounce` in AppShell); keypad hints by `useId`, errors as alerts.
- Sign-in codes and food batch (November 2026, no migration, Dexie unchanged,
  `docs/sign-in-codes.md`):
  - Email codes: sign-up shows `CodeEntry` (`features/account/EmailCode.tsx`) and confirms with
    `verifyEmailCode` (Supabase `verifyOtp`, type `signup`); sign in offers "Use an email code
    instead" (`sendSignInCode`, `shouldCreateUser: false`, verified as `email`, then `signup` for
    an account never confirmed); a password sign-in before confirming offers "Send me a code to
    confirm" (`EmailNotConfirmedError`, `resendSignupCode`). `SpamHint` names `AUTH_SENDER`;
    resend waits `RESEND_WAIT_S`. Email templates carry `{{ .Token }}` (and the link for two
    weeks). The fake server issues codes (`/__test/last-code`).
  - Continue with Google (`GoogleSignIn`, `signInWithGoogle`, implicit flow back to
    `/sign-in?via=google`, `isBrandNew` sends a new account to setup): shown only when
    `app_settings.flags.google_sign_in` is true (the one flag that defaults off) and never in an
    iPhone home-screen app (`isIosHomeScreenApp`). Fake server `/authorize` stands in for Google.
  - Food: logged rows show protein with Pro `macro_tracking` (trial included); a saved label food
    can be suggested for everyone from Food settings or while editing it (`suggestionFrom`).
  - Logger: last time's RIR or RPE under its load and reps (`previousEffort`); Remove set is red
    (`TextButton tone="danger"`; `cn` does not merge classes, so colours go through props).
  - Wrapped: title is the month (sub "Month wrapped") so no design cuts it; the Lifted stat is
    short (`compact`, 93.3k); the caption design lowers only the first letter (`lowerFirst`).
- Claude first (November 2026, no migration, Dexie unchanged, `docs/ai-coach.md` "Claude"):
  `claudeProvider` in `_shared/coach.ts` is the first provider when `ANTHROPIC_API_KEY` is set,
  then Gemini, then Groq. A model per feature from `ANTHROPIC_CHAT_MODEL`, `_FOOD_`, `_LABEL_`,
  `_PHOTO_`, `_MENU_` secrets (defaults Haiku 5.5, photos Sonnet 5.5), chosen by
  `GenerateOptions.purpose`. Claude gets longer before the next provider is asked
  (`CLAUDE_HEDGE_MS`, `patience`); labels and menus are hedged too. Typed food searches with
  Claude's web search tool. The fake Supabase still uses stand-in providers.
- Branded foods and arena (November 2026, migration `20261121000038_pro_tag_trial.sql`, Dexie
  unchanged, `docs/branded-foods.md`):
  - 849 packs from the Branded Food Macro Database (`data/library/branded/`, generated by
    `scripts/branded-foods/`): lazy `rows.json`, and `replaced.ts` for 53 that replace an older
    label of the same product and keep its id (main bundle). `Food.brand`, `fibreUnknown`
    (a dash, never 0 g), `printedKcal` (kept as printed), `check` (the food page asks to check
    the pack; `estimate` says some numbers were worked out, for the 21 rows the source left a value
    out, added at the owner's request). Get-A-Way cups are `servingOnly` (by the cup, no grams).
  - Search: prefix index per food list, brand typed ranks first (`namesBrand`, `BRAND_ALIASES`),
    packs after the everyday food for a plain word, typo fallback (never outside the diet),
    usual foods +2 at most, shared duplicates once; `groupResults` shows 4 packs (10 for a
    brand) before "Show more".
  - Pro tag (`ProTag`, `.pro-tag`) replaces the crown on boards, for paid and trial members
    (`community_is_paid` includes the trial, 0038); free members see "N of the top 10 are Pro".
    Podium with metal rings and steps (`.podium`), duel arena (`DuelArena`), the challenge
    moment (`DuelStage`), duel record. Tokens `--pro-*`, `--rival*`.
  - Water undo toasts last `QUICK_UNDO_MS` (4 s), a repeated message replaces the last, and
    only a mouse (not a finger) holds a toast. A new page opens at its top (`useTopOnNewPage`).
- Muscles in detail (November 2026, no migration, Dexie unchanged, `docs/muscles.md`): taxonomy in
  `domain/muscles/taxonomy.ts` (8 regions, 26 groups, 88 muscles, one record each, `alsoIn` for
  a second group, `legacy` maps to the 12 stored groups), reviewed targets for all 120 library
  exercises in `targets.ts` (`targetsFor`, `worksMuscle`; custom exercises use their groups),
  `detailedVolume` (same 1 and 0.5 rule; heads get direct sets only; the 12-group numbers are
  unchanged). Exercises page: `MuscleDetailButton`/`MuscleDetailSheet` (filter `detail`),
  search by muscle names (`musclesNamed`, below any name match), "Muscles worked" in the
  exercise sheet; Progress "Muscles in detail". A fieldset no longer grows to its widest child
  (sheets scrolled sideways).

- November 24 batch (migration `20261124000039_exercise_targeting.sql`, Dexie unchanged,
  `docs/muscles.md`, `docs/food-logging.md`):
  - Exercise library 201: the 165-row muscle sheet (120 updated, 42 added) and the 42 researched
    additions (39 added, 3 same as existing), both read by `scripts/exercise-library/import.py`
    into `targeting.json` (shares, laterality, `aliases` for search, sheet `citations`). Shares
    drive body maps only; sets stay 1 direct and 0.5 indirect. `EACH_SIDE_SINCE` keeps old logs.
  - Chain menus (`data/library/chains`, `scripts/chain-foods`): pizza by size, crust and slices,
    Starbucks cups, variants collapsed in search (`VariantPicker`). Top 300 (`top300.ts`).
  - Simple food search: `EVERYDAY` picks for the most typed words, USDA behind "Show more", packs
    first only when their own name says the word, one line per name (`everyday.test.ts`).
  - Home: slim weekly report banner (`ReportReadyBanner`), Brain pill above the greeting
    (`BrainButton`, `PageHeader lead`), Brain page `/brain`. Leaderboard ring (`ScoreBreakdown`).
  - Progress: Ready to train (Overview) and Training quality (Strength) from
    `domain/analytics/quality.ts`, topics `recovery-map` and `training-quality`; the acute to
    chronic load flag was removed. Colours on Progress: lime good, `--info` sky for information,
    `--warning` amber for attention, the rest grey; section icons are neutral.
- Deploy safety (November 24, 2026, after the November 24 batch failed to open on every device):
  while a Pages deploy spreads, a new file name can be answered by the old deployment with the
  page (HTML, 200), which phones then kept for a year. Now: `dist/assets/404.html` makes a
  missing app file a real 404; `/assets/*` is `max-age=0, must-revalidate`; file names are
  `[name]-[hash:10]` (`FILE_NAMES`, so no name from the failed release returns); the worker
  downloads every file with `cache: 'no-cache'`, checks its type (`looksRight`) and that `/`
  links only its own files, and fails the install otherwise, so the old version keeps working;
  cached hits and network answers of the wrong type are never used; Repair also re-downloads any
  app file the browser saved wrongly. `pnpm test:update` covers a deploy still spreading and a
  first visit during one (`UPDATE_ONLY`, `UPDATE_REUSE`, `UPDATE_KEEP` for working on it).
- Community launch (November 2026, migrations `20261125000040_community_forum.sql` and
  `20261125000041_reusable_codes.sql`, Dexie unchanged, `docs/community.md`,
  `docs/community-owner-sql.md`):
  - Community (`/community`, `features/community`, `app/forum.ts`): questions and journeys, one-level
    replies, Helpful and Support, Best Answer, photos (phone-resized JPEG in `forum_media`),
    anonymity per post and reply (thread-scoped "Anonymous Lifter N", never the account), blocks
    (anonymous blocks hide anonymous content only), reports with automatic holds, Activity, karma
    (append-only `forum_karma`) and the 30-day Pro reward (`forum_reward_rules`, held while autopay
    runs). Tables `forum_*` have no grants; members call `forum_*` functions only. Owner tools are
    `community_owner_*` (SQL editor only), including Macrotrophy Verified by email
    (`community_owner_verify` / `_unverify`); every query in the owner doc is tested.
    `/community` and `/groups` share `HubSwitch`; More and Home say "Leaderboards & Community".
    The thread and composer hide the tab bar and dock their own bar (`useDockHeight`).
  - Food: each meal shows C, F, P grams (`data-meal-macros`, Pro `macro_tracking` only; free
    members get no macro numbers in the page). Order: Today, Meals, slim Eat next, Water, Day
    analysis, settings.
  - Codes work on every payment (`coupons.reusable`, default true; EARLY15 stays once per
    account); `coupon_payments` lists each payment with its code, owner note and member.
  - Release `2026-11-community` (five cards with real screens in `src/assets/release`),
    `CACHE_EPOCH` `ui-21`.
- December releases 1 and 2 (migration `20261201000042_community_fonts_verified.sql` in release
  1, none in release 2, Dexie unchanged):
  - Release 1: Community for all ages, photo viewer closes with X and Back, Macrotrophy Verified
    tick on leaderboards (SQL), 5 s undo, `/profile/edit`, full-page share editor
    (`FullScreenSheet`, Back closes it), welcome screen before sign in and sign up (`AuthWelcome`).
  - Muscle map: real illustrations (`src/assets/body/*.webp`, bundled and precached) toned red
    inside traced masks (`realMasks.ts`, `heat.ts`, `RealBodyMap`), same sets as before.
  - Brain stage: the ring fills by days of logged weeks (`domain/brain/progress.ts`
    `learningProgress`); "It knows you" when the sixth logged week ends. Engine maths unchanged.
  - Why on each Next week change (`domain/brain/why.ts`): the engine's own reason, the change's
    numbers and steps by cause; never a new estimate.
  - Story cards: design H Muscle map and an Add the muscle map switch; the map is its own box
    (`mapPlacement`, `mapArt.ts`). Share and Save live in `FullScreenFooter`. No size
    comparisons. Positions are fractions of a safe frame (`FRAME_X`, `FRAME_TOP`,
    `FRAME_BOTTOM` in `domain/share/layout.ts`); dragging still reaches 85% off the card.
    Headers wrap the subtitle instead of cutting (`headRow`); two stats use two columns.
- December release 3 (migrations `20261202000043_recipe_lines.sql` and
  `20261202000044_exercise_groups_shared.sql`, Dexie unchanged):
  - Recipe builder: a full page (`/food/recipe/new`, `/food/recipe/:id`, `features/food/recipe`),
    any library food by grams or its measures, typed or Macrotrophy AI (Pro `ai_food`) ingredients,
    people it feeds and cooked weight; maths in `domain/nutrition/recipe.ts`; lines in the late
    column `custom_foods.recipe_lines`, legacy `ingredients` kept when possible
    (`docs/food-logging.md`). Back walks the steps; leaving unsaved asks first.
  - Import from any other app (`domain/import/generic.ts`, `features/import/OtherApp.tsx`,
    `docs/import.md`): column recognition, sections, packed sets, and a column check the person
    can correct.
  - Own exercises take any of the 26 muscle groups (`primaryGroup`, `secondaryGroups`, late
    columns; the 12-group fields kept for older versions) and can be added to the library for
    everyone (`shared_exercises`, `share_exercise`, `get_shared_exercises`, owner SQL in
    `docs/admin-shared-exercises.md`), tagged Member in pickers and adopted with a per-account id
    (`docs/muscles.md`).
- December release 4 (migration `20261202000045_science_powerlifting_exercises.sql`, Dexie
  unchanged):
  - Food: macro rings (`MacroRing`, tokens `--macro-*`), each meal its own tile; the whole tile
    opens Add food (`data-meal-tile`, an aria-hidden overlay button; the + stays the labelled
    control), the Last time chip shows its calories. Add food rows are slim boxes: name, then a
    clock for last time's amount, kcal and a protein pill (`data-row-protein`) on one line.
  - Calories burned and Rest cards restyled at the same size (`RestRing`).
  - Story sharing: `ShareStoryPrompt` on the workout summary and Share as a story
    (`data-share-story`) under Start this workout.
  - Own exercises made before sharing existed can be added to the library: `ShareOwnRow` and
    `ShareOwnSheet` on Exercises, a button in the exercise sheet; `shareableExercises` and
    `shareGroups` in `domain/exercises/sharing.ts` (legacy muscles map through `GROUP_FOR_LEGACY`).
  - Muscle map: `--heat-1` orange-red (few sets), `--heat-2` red, `--heat-3` deep dark red (most).
  - Workout page: Routines is a lime `CapsuleButton`.
  - 28 powerlifting and science-based exercises (paused, tempo and pin variations, Spoto, Larsen,
    floor and board press, safety bar squat, rack pull, snatch-grip and deficit deadlift, pendulum
    and belt squat, seal and Meadows row, JM press, cable Y-raise and others) with targets and
    shares derived from the parent movement's sources (`TARGETING_SIZE` 201 in `seed.ts`).
- Champagne gold (December 2026, no migration, Dexie unchanged): the accent is `#D8BE8A` with ink
  `#1A1408`; the tokens keep their `lime` names (`bg-lime`, `--lime`, `--on-lime`) so components
  did not change. Cards are darker and nearly neutral (`--surface` `#171716`, `--surface-2`
  `#252524`), text `#FAFAF8`. Canvas and PDF colours follow (`share/draw.ts`, story `render.ts`
  ACCENTS and backgrounds, `report/pdf/theme.ts`, `recapImage.ts`); the mark's Y and every icon are
  champagne (`node scripts/generate-icons.mjs`); landing screenshots and `og-image.png?v=3` were
  recoloured in place until the landing redesign. Record medals keep their brighter `--gold`.
  Setup starts with "Used another app before?" (`features/setup/ImportOffer.tsx`, every app in
  `IMPORT_APPS`, `importLink(next, { app })` opens that app's steps; back in setup with
  `from=import` the questions start at the name); More and Settings say "Import your data". The
  weekly report banner stays away once the report page has been opened
  (`features/home/reportBannerSeen.ts`). `CACHE_EPOCH` `ui-22`.
- Landing v4 and SEO pass (December 2026, no migration, Dexie unchanged, design rules in
  `docs/landing-design-system.md`, follow them for every landing change): the WHOOP and
  Apple style home page approved on 5 December. Markup in `index.html`; cards, popups, creators
  and questions written in at build time from `src/app/landingPage.ts` (`LP_` markers,
  `fillLanding`); styles scoped to `#landing` in `landing.css` (Figtree, self-hosted); motion
  and popups in `landingMotion.ts`; assets in `public/landing/v4` (new file names for changed
  pictures). Every review appears once (tested); creators link to Instagram, no follower counts.
  The head script preloads the poster and font only for visitors. The build's CSS minifier drops
  `translate` marked `!important`: win by specificity. The old-domain 301 skips the service
  worker's downloads (`WORKER_HEADER` only: some crawlers send `Sec-Fetch-Mode: cors` on everything), so apps installed on overloadgym.in
  update again; the worker never answers a file path (robots.txt, sitemap.xml, llms.txt) with the
  shell. `robots.txt` blocks training-only crawlers (GPTBot, ClaudeBot, CCBot,
  Applebot-Extended) and nothing else; `llms.txt` is tested against prices and limits. Share
  image `og-image.jpg?v=4`. `CACHE_EPOCH` `ui-23`.
- Fast landing, attribution and SEO finish (December 2026, migration
  `20261206000046_acquisition.sql`, Dexie unchanged, Project doc `claude/seo-implementation-report.md`):
  - `src/main.tsx` is a tiny entry: a first-time visitor on the home page (`startsLight` in
    `app/startPath.ts`: `data-landing` set, the landing rule holds, no sign-in token in the hash
    or query) runs only `app/landingStart.ts` (motion at idle or first touch, the offline copy);
    everyone else loads `app/appStart.tsx` (the old main). Landing links are plain links, so the
    app loads when they go on. `registerServiceWorker` registers at once if the page has already
    loaded. A failed import pushes "Could not load /assets/" so the start-up check still repairs.
    The head script preloads Inter only for app visitors and Figtree and the poster only for
    landing visitors. Mobile Lighthouse (lab) 58 to 99, LCP 7.3 s to 2.0 s.
  - Attribution (`app/acquisition.ts`, no imports, used by the entry): first touch kept in
    localStorage until sign-up (`markSignedUp`, then `flushAcquisition` once signed in), visit
    totals by `record_visit` (anon, daily totals only, never for automated browsers). Categories
    include `unattributed`, never "direct". Owner reports `acquisition_report()` in
    `docs/admin-acquisition.md` (every query tested). Kept 400 days; privacy policy updated.
  - Server 404 for made-up addresses (`app/appPaths.ts` `APP_PATHS`, used by
    `functions/_middleware.ts`; `appPaths.test.ts` fails when a router path is missing). The
    installed app never sees it (the worker answers navigations). `/welcome` is `noindex` and out
    of the sitemap; `PublicPage.updated` gives a sitemap lastmod only where the date is known.
    The daily live check runs from `seo-live-daily.yml` on the default branch. `CACHE_EPOCH`
    `ui-24`.
- Women 1A and December fixes (December 2026, migration `20261207000047_cycle_health_mentions.sql`,
  Dexie v7, `docs/cycle-health.md`):
  - Cycle and health (`/cycle`, `/cycle/setup`, `features/cycle`, `domain/cycle`): set-up by
    method, day log with pad and tampon counts and the bleeding chart score, calendar, own-pattern
    prediction, spotting question, pregnancy rule (no calorie cut anywhere), Brain holds calories
    around a period (`cycleSafety`), discreet mode, CSV and delete. Four late tables
    (`cycle_entries`, `health_context`, `health_labs`, `exercise_tags`). Cycle data never reaches
    the AI, Community, groups, cards or reports (`features/cycle/copy.test.ts`). Topic
    `cycle-health`.
  - 1:1 coaching retired: `coach_monthly` inactive, `features/coaching` removed, `/coaching` opens
    `/pro`; entitlement still honours `coaching_expires_at` for members who paid.
  - Food: Quick add (`QuickAddSheet`), Create your own at the top of Add food, results in separate
    boxes, plain food first in search, spoon foods start at a spoon (`spoonMeasure`), recipe
    builder is Pro (`recipe_builder`). Details in `docs/food-logging.md`.
  - Community @mentions (`forum_mention_suggest`, `forum_notify_mentions`, `useMentions`,
    `MentionText`, Activity kind `mention`), `docs/community.md`.
  - Reviews in the tour and the Pro offer are the landing page's creators with photos
    (`app/creators.ts`, `CreatorReviews`); no stars or ratings in the app.
  - Story editor: a finger on the card scrolls unless it starts on the stats or map box; the main
    action sits at the right of the footer with "Scroll to edit the card".
  - Layout: `Delta` never runs out of its card; `tests/e2e/layoutAudit.ts` now checks the visible
    `<main>` (it had been reading the landing's hidden one) and fails on anything sticking out of
    a `.rounded-card`. Playwright reads `RELEASE_ID` from the app for the seen announcement.
  - Release `2026-12-cycle` (cycle page only for women who can use it, `useReleaseSteps`),
    `CACHE_EPOCH` `ui-25`.
- December 10 batch (migration `20261210000048_ai_limits_by_plan.sql`, Dexie unchanged):
  - Women 1B (`docs/cycle-health.md`): workout check-in with Shorter, Lighter, Gentler and Undo
    (`changesFor`, `cycleSession.ts`, `easyDay`), her pattern, warning cards and doctor summary,
    Home heads-up, weigh-ins around a period left out of the trend (`protectTrend`), appetite
    allowance, Brain inputs behind flag `cycle_brain` (`cycleForBrain`; never in the AI brief),
    topics `cycle-training` and `cycle-weight`. Release `2026-12-women`, `CACHE_EPOCH` `ui-26`.
  - AI limits by plan (`docs/ai-coach.md` "Limits by plan"): `app_settings.ai_limits` for trial
    and paid, `ai_claim(user, kind, tier)`, `get_my_ai_limits`, kinds `snap` and `search`, a
    30-day `food_search_cache`; screens show what is left and trial members are told Pro gives
    higher limits. Run 0048, deploy `coach`, then merge.
  - Design: Community header tighter, recipe page title first with Your foods and Edit a recipe
    beside it (`PageHeader` `titleAside`), Add food splits Create your own and Your own foods.
  - Food additions and audit (`docs/food-additions.md`, `scripts/food-additions/`): 1,446 foods
    from the owner's file in `data/library/additions` (checked: values, 4/4/9, servings, diet,
    repeats), names merged into existing foods (`aliases.json`), misleading aliases removed,
    repeats and impossible values `retired` (kept by id, out of search and AI matching) and
    different recipes renamed in `corrections.ts`, Indian names for staples (`EXTRA_ALIASES`).
    Never delete a food id: logs, usual meals and recipes look foods up by id.
- Onboarding v3 and store readiness (December 2026, migration `20261213000049_onboarding_v2.sql`,
  Dexie unchanged, `docs/onboarding.md`, `docs/store-review-notes.md`):
  - New sign-ups answer questions first (`/start`, `features/onboarding`, draft on the phone in
    `overload.onboarding.v1` for 14 days), save with an account (`/start/save`), the plan is
    applied once (`/start/finish`, `applyPlan` in `data/repositories/onboarding.ts`, plan maths in
    `features/setup/plan.ts`, same as setup over 2,352 people), then the Pro screen
    (`/plan-ready`), cycle questions for women 18+, and "Coming from another app?"
    (`/start/import`). Flag `onboarding_v2` (on unless false). Existing members never see any of it.
  - App guide (`AppGuideGate`, lazy `AppGuide`): 7 stops (workouts, routines, food, Community with
    karma for free Pro, username, leaderboards, Macrotrophy AI), shown once to accounts onboarding
    marked on this phone, done on every phone through `profiles.guide_done_at`. No replay link.
    Pages hold their own first prompts while it runs (`anyGuidePending`).
  - Each symptom has its own level (`symptomLevels`, `domain/cycle/levels.ts`; old days use
    `overall`). Macros for meals and the day are free; Pro keeps `eat_next` and the day analysis.
    Food can be planned for tomorrow (`useDayParam(now, { ahead: 1 })`, only the Food page);
    leaderboard points for it count once that day has ended (0049).
  - Store moderation: zero tolerance terms and an explicit tick before the first post, photos from
    accounts under 7 days held (`forum_hold_new_photos`), anonymous only from 7 days
    (`features/community/anonymous.ts`), the `moderation` Edge Function emails reports and held
    photos (Brevo, `_shared/moderation.ts`, marks only after sending), public `/delete-account`.
    Community search is a round icon by the bell. `CACHE_EPOCH` `ui-27`.
- Store apps, spike (December 2026, branch `store-apps`, no migration, Dexie unchanged,
  `docs/store-apps.md`): Capacitor 8.6.3 wraps the app for the App Store and Play Store
  (`capacitor.config.ts`, `in.macrotrophy.app`, `ios/` with Swift Package Manager, `android/`).
  `pnpm build:store` (`vite build --mode store`, `build/native.ts`, `scripts/build-store.mjs`)
  makes `dist-store/`; `pnpm cap:sync` copies it in. `IS_NATIVE` (`app/platform.ts`) is a
  build-time constant: no service worker, home page, install card or reload note in the apps,
  email and share links use `publicOrigin()`, Continue with Google hidden. Edge Functions always
  allow `NATIVE_ORIGINS`. Icons and launch screens: `scripts/generate-store-assets.mjs`. Tests:
  `nativeShell.test.ts` and the Playwright project `store` (`tests/store/serve.mjs`). After the
  first iPhone test: no zoom in the apps (viewport), left-edge swipe back
  (`MainViewController.swift`), a Back button on the policies, native haptics
  (`@capacitor/haptics`, imported behind `__NATIVE__` so the website never ships it). File names
  must never differ only by letter case (`src/fileNames.test.ts`; Macs mix them up). iPhone
  sign-in: `ContinueWithApple` and native `ContinueWithGoogle` (`app/nativeSignIn.ts`,
  `NativeAuthPlugin.swift`, `parseAuthRedirect`), details in `docs/store-apps.md`.
- Store purchases (December 2026, migration `20261214000050_store_purchases.sql`, Dexie
  unchanged, `docs/store-apps.md` "Pro in the iPhone app"): App Store subscriptions through
  `@capgo/native-purchases` (native only), verified by the `billing` function's `store-verify`
  and `apple-notify` routes with the App Store Server API (`_shared/storeBilling.ts`), written by
  `billing_store_apply` into `pro_expires_at` (never shortening other Pro). `Entitlement.store`
  and `storeRenews`; the website shows store-billed Pro as managed in the store.
- Sign in with Apple link and Apple Health (December 2026, migration
  `20261215000051_apple_sign_in_tokens.sql`, Dexie unchanged, `docs/store-apps.md`): the `account`
  Edge Function keeps the Apple refresh token after an Apple sign-in and revokes it when the
  account is deleted (`account/delete`, used by the website and the apps, falling back to
  `delete_my_account` where not deployed); Apple and Google accounts show their sign-in method,
  not Change password. Apple Health (iPhone, read only): live steps, active calories and workouts
  in the day's burn (`domain/activity/health.ts`, `burnView`, `BurnSources`), weigh-ins imported
  once into empty days (`healthImport.ts`). Android minimum is API 26.
- Reminders in the store apps (December 2026, no migration, Dexie unchanged, `docs/store-apps.md`
  "Reminders"): local notifications planned on the phone by `domain/notifications/plan.ts`
  (scenarios from the person's own logs, quiet hours 22:00 to 07:00, tested personas), chosen on
  the onboarding commitment screen (`reminderTime`), in Settings (`NotificationsSection`) or a
  one-time Home card, scheduled by `ReminderScheduler` only once permission is granted (the
  plugin would otherwise ask on its own). Remote push for Community comes later.
- App Store batch (December 2026, migration `20261216000052_push_notifications.sql`, Dexie
  unchanged): aperture `AiIcon` and the M+ `ProIcon` (`components/ui/BrandIcons.tsx`), onboarding
  "How we help" cards from the answers, native voice (`app/nativeSpeech.ts`) and share sheet
  (`app/nativeShare.ts`), push (`push_*` tables, `push` Edge Function, APNs). The iOS privacy
  manifest `ios/App/App/PrivacyInfo.xcprivacy` must match the App Store privacy answers (14 data
  types, `privacyManifest.test.ts`); change both together, and the privacy policy too.

