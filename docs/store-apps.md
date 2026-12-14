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
- Android: minimum Android 7 (API 24), target 36, portrait, dark theme, edge to edge with
  `env(safe-area-inset-*)` (`SystemBars.insetsHandling: 'native'`), camera permission.
