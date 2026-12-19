# Store apps (App Store and Play Store)

The iPhone and Android apps are the same web app wrapped with Capacitor 8 (`capacitor.config.ts`,
bundle ID `in.macrotrophy.app`). Each app carries its own copy of the web files, built by
`pnpm build:store`, so it opens instantly and offline, and changes only through a store release.
The website (`pnpm build`, Cloudflare Pages) is not affected by any of this.

## What is different in the store apps

`IS_NATIVE` (`src/app/platform.ts`) is a build-time constant, true only in `vite build --mode store`.

- No service worker, no update prompt, no install card, no "reload the app" note
  (`registerServiceWorker`, Settings, More). New versions come from the store.
- No public home page: `index.html` loses the landing block and its head script
  (`build/native.ts`), and `wantsLanding` is false. A first open goes to the tour or sign in.
- Links that leave the phone use `https://macrotrophy.in` (`publicOrigin()`): sign-in and reset
  emails, shared routines. The app's own address (`capacitor://localhost` on iPhone,
  `https://localhost` on Android) means nothing outside the phone.
- Sign-in on iPhone (`src/app/nativeSignIn.ts`, `ios/App/App/NativeAuthPlugin.swift`, no
  third-party SDK): Continue with Apple first (the system sheet; the token carries the SHA-256 of
  a nonce made on the phone, `src/lib/sha256.ts`, and goes to Supabase `signInWithIdToken`),
  then Continue with Google when the owner's `google_sign_in` switch is on (Supabase's Google
  page in the phone's secure sign-in browser, `ASWebAuthenticationSession`, back to
  `in.macrotrophy.app://auth`, read by `parseAuthRedirect`). Both then pass through
  `/sign-in?via=google`, so a brand new account goes to setup as on the website. Entitlement in
  `ios/App/App/App.entitlements`. Android sign-in with Google comes with the Play setup.
  Supabase needs: Apple provider on with client ID `in.macrotrophy.app`, and
  `in.macrotrophy.app://auth` in Authentication, URL Configuration, Redirect URLs.
  Still to build: revoking Apple's tokens when an account that used Apple is deleted (Apple
  asks for it; needs a Sign in with Apple key on the server).
- The Edge Functions (`coach`, `billing`, `moderation`) always allow the two app origins
  (`NATIVE_ORIGINS`), whatever `APP_ORIGIN` says. Redeploy them before testing AI in the apps.
- The page never zooms (`minimum-scale`, `maximum-scale` and `user-scalable=no` added to the
  viewport by `build/native.ts`): iOS zoomed in on text boxes under 16 px and left the app
  zoomed and cut off at the side (owner's iPhone, 14 Dec 2026).
- A swipe from the left edge goes back a page on iPhone (`ios/App/App/MainViewController.swift`,
  used by `Main.storyboard`). WebKit's own back swipe did nothing for the app's pages, so it is
  our own edge gesture: the page follows the finger, and it goes back only within the app
  (`history.state.idx` above 0) and never while a `dialog` is open. The page-side check is
  tested in `store.spec.ts`, read from the Swift file.
- The policies show a Back button instead of "Open the app" (`NativeBack` in `LegalPage.tsx`).
- Haptics use the phone's own engine (`@capacitor/haptics` in `src/lib/haptics.ts`), so iPhones
  feel them; the website keeps the Vibration API and never loads the plugin.
- Website-only files are left out (`scripts/build-store.mjs`): the home page's pictures, share
  images, robots.txt, llms.txt, the manifest. The tour's creator photos (`landing/v4/r`) stay.

## Build on the Mac

One time:

1. `pnpm install`
2. Create `.env.store.local` in the project folder (git ignores it) with the two public values
   from Supabase, Project Settings, API: `VITE_SUPABASE_URL=...` and `VITE_SUPABASE_ANON_KEY=...`
   (the anon or publishable key, never the service role or secret key). The store build stops
   if they are missing.

Every build:

1. `pnpm cap:sync` (builds `dist-store/`, checks it, copies it into `ios/` and `android/`).
2. iPhone: `pnpm exec cap open ios`, choose the team in Signing & Capabilities, pick the phone,
   press Run.
3. Android: `pnpm exec cap open android` in Android Studio, then Run.

Icons and launch screens come from the brand mark: `node scripts/generate-store-assets.mjs`.

### Play Store build (Android, signed .aab)

The upload key is `~/macrotrophy-upload.jks` on the owner's Mac (alias `upload`, made 19 Dec
2026, upload SHA-1 `03:5D:56:67:20:68:53:BE:E4:36:0E:24:AE:94:FB:F0:D3:D1:A3:F8`). Play App
Signing holds the app signing key. Signing reads `android/keystore.properties`, which git
ignores (`android/.gitignore`), with `storeFile`, `storePassword`, `keyAlias`, `keyPassword`.
Without it a release build is unsigned. Raise `versionCode` in `android/app/build.gradle` for
every upload (Play refuses a code it has seen).

1. `pnpm cap:sync`
2. `cd android && ./gradlew bundleRelease` (or Android Studio, Build, Generate Signed App Bundle)
3. Upload `android/app/build/outputs/bundle/release/app-release.aab` in Play Console.

Store countries (both stores): India, UAE, USA, Canada, Australia. The UK was removed on
16 Dec 2026.

## Checks

- `pnpm build:store` fails on a missing Supabase address, a service worker, website files,
  secret keys, source maps, or a page linking a missing file.
- `src/app/nativeShell.test.ts` checks the store page against the real `index.html`.
- `tests/e2e/store.spec.ts` (Playwright project `store`) serves the store build the way
  Capacitor does (`tests/store/serve.mjs`): first open, sign up, pages opened directly, website
  prompts gone, opening with the server unreachable, signing in again.
- Things only a real phone can check are listed in the spike report (Project doc
  `claude/store-launch-plan.md`).

## Settings chosen

- iOS: iPhone only (no iPad), portrait, minimum iOS 15, dark interface, Swift Package Manager
  (no CocoaPods), `ITSAppUsesNonExemptEncryption` false (HTTPS only), camera and photo library
  descriptions for the photo features.
- Android: minimum Android 8 (API 26, needed by Health Connect), target 36, portrait, dark theme, edge to edge with
  `env(safe-area-inset-*)` (`SystemBars.insetsHandling: 'native'`), camera permission.

## Pro in the iPhone app (App Store purchases)

Apple requires App Store purchases for Pro inside the iPhone app (guideline 3.1.1). The website
keeps Razorpay. Pro lives in one place, `subscriptions.pro_expires_at`, whichever way it was
bought, so every server check (AI, community, limits) works unchanged.

- Products (App Store Connect, group "Macrotrophy Pro"): `in.macrotrophy.app.pro.monthly`,
  `.quarterly`, `.yearly`. The ids live in `domain/entitlement/storePlans.ts` and
  `supabase/functions/_shared/storeBilling.ts` (`STORE_PRODUCTS`); a test keeps them equal.
- App (`app/storePurchases.ts`, `features/pro/store`, loaded only when `__NATIVE__`):
  `@capgo/native-purchases` 8.11.2 (StoreKit 2, no third-party SDK) with
  `autoFinishTransactions: false`. A purchase carries `appAccountToken` = the account id. The
  phone sends only the transaction id to `billing/store-verify`, and finishes the transaction
  only after the server confirmed it; unfinished ones are confirmed at the next launch or sign
  in. Prices are the store's own strings. Restore purchases, Redeem a code (offer codes), Terms
  and Privacy links and Apple's renewal words sit under every buy button. No Razorpay, codes or
  pay once in the app; web-paid Pro shows as active with nothing to buy.
- Server: `billing/store-verify` asks Apple's App Store Server API (`/inApps/v1/subscriptions`,
  production then sandbox) with an ES256 token signed by the In-App Purchase key, checks the
  bundle id, product and `appAccountToken`, then calls `billing_store_apply` (migration 0050).
  `billing/apple-notify` takes App Store Server Notifications V2, and looks the transaction up
  again with Apple before acting. A transaction belongs to the first account that verified it
  (`store_subscriptions`). Store Pro never shortens other Pro; a refund takes back only what
  the store gave. Grace periods count as Pro.
- Secrets for the `billing` function: `APPLE_IAP_KEY_ID`, `APPLE_IAP_ISSUER_ID`,
  `APPLE_IAP_PRIVATE_KEY` (the whole .p8 text), optionally `APPLE_BUNDLE_ID`. Without them the
  store routes answer 503 and nothing else changes.
- Tests: `src/data/sync/storeBilling.test.ts` (real Postgres, a stand-in Apple),
  `domain/entitlement/storePlans.test.ts`, and the `store` Playwright project, which fakes
  StoreKit through Capacitor's own bridge (`fakeStoreKit` in `tests/e2e/store.spec.ts`).
- Android (Play Billing) is not built yet: the Android build would show App Store wording.

## Sign in with Apple and account deletion

Apple requires an app with Sign in with Apple to end that link when the account is deleted
(guideline 5.1.1(v)). After an Apple sign-in, the iPhone app sends Apple's one-time code to
`account/apple-link`; the `account` function trades it for a refresh token (client secret signed
with the Sign in with Apple key), checks the Apple account is the one this Macrotrophy account
signs in with, and keeps the token in `apple_sign_in_tokens` (migration 0051, service role only).
Deleting goes through `account/delete` on the website and in the apps: it deletes as the person
(`delete_my_account`, so the autopay rule still applies), then revokes the token with Apple. If
Apple cannot be reached the account is still deleted. Where `account` is not deployed (404) the
app falls back to the database call. The delete card tells App Store and Google Play subscribers
that deleting does not cancel the store subscription. Secrets: `APPLE_SIWA_KEY_ID`,
`APPLE_SIWA_PRIVATE_KEY` (the AuthKey .p8 text), optional `APPLE_TEAM_ID`, `APPLE_SIWA_CLIENT_ID`.
Tests: `src/data/sync/appleAccount.test.ts`.

## Apple Health (iPhone app) and Health Connect (Android app)

`@capgo/capacitor-health` 8.14.1 (HealthKit on iPhone, Health Connect on Android), loaded only in the
store build (`app/health.ts` behind `__NATIVE__`). Read only: steps, active calories
(`calories` = active energy), workouts and weight; nothing is written. Entitlement
`com.apple.developer.healthkit` and `NSHealthShareUsageDescription` in `ios/App/App`.

- Connect on Activity (`HealthCard`); "connected" is a per-phone setting
  (`overload.health.connected`), because Apple never says whether reading was refused. On
  Android it is set only when Health Connect allowed at least one type; when Health Connect is
  missing or too old, Connect opens its Play Store page.
- Every screen names the store through `app/healthBrand.ts` ("Health Connect", "phone" on
  Android) and draws it with `HealthIcon` (Apple's icon on iPhone, a heart tile on Android).
  Android weigh-ins are noted "From Health Connect"; `isHealthWeight` accepts both notes.
- Android permissions: the app manifest removes every Health permission but
  READ_STEPS, READ_ACTIVE_CALORIES_BURNED, READ_EXERCISE and READ_WEIGHT, and the exact alarm
  permission; `src/app/androidManifest.test.ts` fails if a plugin update adds one. Health
  Connect's "why" page is the privacy policy (`health_connect_privacy_policy_url`).
- Android Back (`MainActivity.java`): closes an open sheet, else goes back a page, else leaves
  to the home screen; the script is tested from the Java file in `store.spec.ts`.
- Steps, active calories and workouts are read live for a day (`useHealthDay`), never stored.
  `domain/activity/health.ts` (`healthBurn`): the day's burn is Health's active calories plus
  Macrotrophy's own weight workouts, except one a Health workout covers for at least half its
  time (`COVERED_SHARE`), counted once inside Health. Cardio and steps typed into Macrotrophy on
  a day Health covers are shown and left out. `burnView` feeds Home's today card and Activity;
  `BurnSources` ("Where from?") lists each number's source.
- Weight: the last 30 days of Health weigh-ins become ordinary synced weigh-ins
  (`data/repositories/healthImport.ts`), one a day, only on days with none typed, ids from
  `stableId` so a sample is added once (never again after the person deletes it), note
  "From Apple Health". Owner's decision (15 December): these count like typed weigh-ins,
  AI answers included; the privacy policy says so. Synced on sign-in and when the app comes
  back to the front, at most hourly (`startHealthSync`), and at once on connecting.
- Android: Health Connect needs API 26, so the app's minimum is Android 8; the plugin's extra
  Health Connect permissions are removed in the app manifest (`tools:node="remove"`), keeping
  read steps, active calories, exercise and weight.
- Tests: `domain/activity/health.test.ts`, `features/activity/burnView.test.ts`, and the store
  Playwright tests with `fakeHealthKit` (Capacitor's bridge).

## Reminders (iPhone and Android apps)

Local notifications (`@capacitor/local-notifications`), worked out and scheduled on the phone, so
nothing about the person leaves it and they arrive offline. The website never loads any of it.

- Engine: `src/domain/notifications/plan.ts` (`planReminders`, tests in `plan.test.ts`). Each
  reminder is picked from scenarios that are true for this person, the most specific first, and
  close ones take turns by date: first workout, back after 5+ days (no guilt), a record one rep
  away (latest top set is their heaviest and most reps at that weight, 3+ logged sets), the
  session that completes the week, a streak of 2+ weeks, a rematch with last time's top set;
  meals: their usual meal by name, a food-logging run, protein still to go at dinner (numbers
  logged today), diet-aware breakfast lines. Weekly report Monday 9:30 (Pro), one trial note two
  days before the end with real counts, and "where were we" notes 4 and 10 days ahead that move
  forward every time the app opens.
- Rules: nothing between 22:00 and 07:00, at most two meal nudges a day, no reminder on a day
  already trained or for a meal already logged, no emoji or em dashes, short enough for a lock
  screen (tested over four weeks of six personas).
- Where it is chosen: the commitment screen in onboarding (`reminderTime` in the draft, saved as
  `profiles.reminderPrefs` by `reminderPrefsFrom`), Settings, Notifications
  (`features/reminders/NotificationsSection.tsx`), and a one-time Home card for members from
  before the app (`RemindersHomeCard`, only after the Apple Health card is gone).
- Scheduling: `ReminderScheduler` (AppShell, store build only) re-plans on data changes, on
  coming back to the app and every 15 minutes; `app/reminders.ts` clears this app's ids and
  schedules the new plan. The plugin would ask for permission by itself on `schedule`, so it
  schedules only once permission is granted; permission is asked only from a tap (commit, the
  Home card, Settings). Signing out clears the phone's reminders. A tap opens the reminder's page.
- Android: reminders are inexact (`isExactNotification: false`) and `SCHEDULE_EXACT_ALARM` is
  removed from the manifest, so Android never opens the "Alarms & reminders" screen.
- Community, duel and group pushes come from the server: see "Push notifications".

## Push notifications (iPhone app)

Community replies and mentions, duels (challenge, accepted, result) and weekly group results.
Migration `20261216000052_push_notifications.sql`, Edge Function `push`
(`supabase/functions/push`, sending in `_shared/push.ts`), app side `src/app/push.ts`.

- The phone registers its token (`register_push_device`) only once notifications are allowed;
  signing out removes it (`unregister_push_device`). iPhone only until Android has Firebase.
- Triggers on `forum_activity`, `group_duels` and `group_results` put messages in `push_outbox`
  through `push_enqueue`, only for people with a phone registered and that kind on
  (`push_prefs`, Settings, Notifications). A trigger never blocks the action that caused it.
- The `push` function sends the outbox every minute (each message taken once, retried up to 5
  times); `/push/sweep` every hour settles last week's duels and freezes weekly results (which
  queue their pushes) and clears messages older than 30 days. Tokens Apple no longer knows are
  removed; an Xcode build's token is moved to Apple's sandbox service.
- Tests: `src/data/sync/pushNotifications.test.ts` (database), `pushSend.test.ts` (sending),
  `tests/e2e/store.spec.ts` (registration, switches, tap).

Setup, once (owner):

1. Run the migration in the Supabase SQL editor.
2. In Xcode, Signing and Capabilities: check that Push Notifications is listed (the entitlement
   file has it; with automatic signing Xcode adds it to the App ID).
3. Secrets, from Terminal in the project folder. The push key is the "Macrotrophy server" key
   (B85V25R63M); its .p8 file is the one downloaded when the key was made:
   ```
   PUSH_SECRET=$(openssl rand -hex 32); echo "$PUSH_SECRET"
   supabase secrets set PUSH_SECRET="$PUSH_SECRET" APPLE_PUSH_KEY_ID=B85V25R63M APPLE_PUSH_PRIVATE_KEY="$(cat ~/Downloads/AuthKey_B85V25R63M.p8)"
   supabase functions deploy push --no-verify-jwt
   ```
   Keep the printed PUSH_SECRET for step 4 (never paste it into a chat).
4. Schedules, in the SQL editor (Database, Extensions: turn on pg_cron and pg_net first). Put the
   secret in Vault, then add the two jobs:
   ```sql
   select vault.create_secret('PASTE_PUSH_SECRET_HERE', 'push_secret');

   select cron.schedule('push-send', '* * * * *', $$
     select net.http_post(
       url := 'https://mppxwhdvczzgfqevdwgi.supabase.co/functions/v1/push',
       headers := jsonb_build_object('content-type', 'application/json', 'x-push-secret',
         (select decrypted_secret from vault.decrypted_secrets where name = 'push_secret')),
       body := '{}'::jsonb)
   $$);

   select cron.schedule('push-sweep', '5 * * * *', $$
     select net.http_post(
       url := 'https://mppxwhdvczzgfqevdwgi.supabase.co/functions/v1/push/sweep',
       headers := jsonb_build_object('content-type', 'application/json', 'x-push-secret',
         (select decrypted_secret from vault.decrypted_secrets where name = 'push_secret')),
       body := '{}'::jsonb)
   $$);
   ```
5. Check: `select kind, title, sent_at, last_error from public.push_outbox order by id desc
   limit 20;` after someone replies to your post from another account.

