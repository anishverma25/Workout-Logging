# Store review notes (December 2026)

What Apple App Review and Google Play review look for in an app with user content, and where
Macrotrophy meets each point. Paste the "Notes for the reviewer" section into App Store Connect
(App Review Information) and Play Console (App access) when submitting.

## User-generated content (Apple guideline 1.2, Google Play UGC policy)

| Requirement                                                                               | Where it is                                                                                                                                                                                                                          |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Terms the user agrees to, with zero tolerance for objectionable content and abusive users | Terms, "Community and what you post" (`/terms`); Community rules card asks for an explicit tick on "I agree to the Community rules and the Terms" before the first post (`features/community/gate.tsx`)                              |
| A way to filter objectionable content                                                     | Blocked words and contact or drug sourcing refused by the server; photos from accounts in their first 7 days held for review (`forum_hold_new_photos`, migration 0049); 3 reports from different members hold any item automatically |
| A way to report content and users                                                         | Report on every post, reply, photo and member (menu on each), reasons listed (`REPORT_REASONS` in `app/forum.ts`)                                                                                                                    |
| A way to block abusive users                                                              | Block on every post and member; anonymous authors can be blocked without being revealed                                                                                                                                              |
| The developer acts on reports within 24 hours                                             | The `moderation` Edge Function emails each new report and held photo to the team once (`docs/community-owner-sql.md`, "The moderation email"); owner tools to hide, restore, mute and ban                                            |
| Anonymous posting cannot be used to evade bans                                            | Anonymous only for accounts 7 days or older (or verified); anonymous content is still tied to the account for the owner; bans apply to it                                                                                            |
| Under 18                                                                                  | The same filters, reports and blocks apply. Cycle and health is only for women 18 and over                                                                                                                                           |

## Accounts (Apple 5.1.1(v), Google account deletion policy)

- Account deletion inside the app: More, Account, Delete my account (type DELETE). Autopay is
  stopped first.
- Public web page for deletion (Google asks for a URL): `https://macrotrophy.in/delete-account`.
- Sign in with Apple is required by Apple only when a third-party sign-in is offered on iOS.
  Continue with Google is hidden in the iPhone home-screen app today (`isIosHomeScreenApp`); keep
  it hidden in the iOS build, or add Sign in with Apple, before submitting.

## Health and fitness

- Fitness information, not medical advice (Terms). No calorie cut for anyone pregnant or under
  18; targets never aim below BMI 18.5.
- Cycle data never reaches the AI, Community, groups, cards or reports.
- Macrotrophy AI drops unsafe answers (crash diets, drugs, water cuts) and answers self-harm
  questions with Tele-MANAS 14416, without AI.

## Payments

- Pro is sold with Razorpay on the web. Apps from the stores must follow each store's rules for
  digital purchases (Apple In-App Purchase, Google Play Billing) unless an exception applies.
  Decide this before submitting the store builds; the web app is unaffected.

## Notes for the reviewer (paste)

Macrotrophy is a workout and Indian food tracker with a fitness Community. To review:

1. Create an account with any email; a 6-digit code is emailed. Or use the demo account below.
2. Community: More, Leaderboards & Community. Each post and reply has a menu with Report and
   Block. The rules and Terms must be accepted with a tick before posting.
3. Photos from accounts in their first 7 days are held for review before others see them.
   Reports are emailed to the team and handled within 24 hours.
4. Delete the account: More, Account, Delete my account.

Demo account: (create one before submitting and put its email and password here; never commit the
password to this file).
