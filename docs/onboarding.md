# Onboarding v3 (December 2026)

The journey for a new person, and what each step saves. Plan: Project doc
`claude/onboarding-plan.md`.

## The journey

1. Landing page, Get started, Welcome (`/start`): I'm new, or Sign in.
2. Questions, one per screen: goal, why, what gets in the way, how the app helps, about you,
   experience, schedule, equipment, body, day of food, cycle (women 18+ only). Answers are a draft
   on the phone (`app/onboardingDraft.ts`, key `overload.onboarding.v1`, 14 days, checked on read),
   so a reload or a closed tab carries on.
3. Building the plan, the plan, commit (hold the ring), creator reviews, what Pro adds.
4. Save (`/start/save`): Google, or email and password with a 6-digit code. A taken email is sent
   to sign in and the draft is kept.
5. Finish (`/start/finish`): waits up to 8 s for the first sync, then applies the plan once
   (`applyPlan`): profile, measurement, targets, weight, routine. Each step is written to
   `overload.onboarding.applied.<user>` as it lands, so a crash halfway never applies a step
   twice. An account that already has a plan is asked which to keep.
6. Pro screen (`/plan-ready`): the plan, the real trial end date, plans; Continue with Free.
7. Cycle setup for women who said yes, then "Coming from another app?" (`/start/import`): Yes
   shows the apps, No opens the app.
8. The app guide on Home, once.

## The app guide

`features/onboarding/AppGuideGate.tsx` shows it when `overload.guide.pending.<user>` is set (by
Finish) and `profiles.guide_done_at` is empty. Stops: workouts, routines, food, Community (karma
for free Pro, the numbers from `forum_my_karma`), username (skipped if one exists), leaderboards,
Macrotrophy AI. Skip or the last button saves `guide_done_at`. The step reached is kept, so a
reload carries on. There is no way to replay it.

## Funnel

`record_onboarding_event` keeps which screens a visit reached (a random visit id, no answers),
linked to the account after sign-up (`link_onboarding_session`), kept 90 days. Owner reports:
`select * from public.onboarding_report(30);` and `select * from public.paywall_report(30);`.

## Switches

`app_settings.flags`: `onboarding_v2` false sends new visitors to the old welcome and setup;
`paywall_test`, `paywall_creator`, `paywall_default_plan` change the Pro screen.
