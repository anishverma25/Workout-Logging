# App Store submission (December 2026)

Everything App Store Connect asks for, answered from what the app really does, and the notes to
paste for the reviewer. Recheck each answer against the build you submit. Google Play has its own
section at the end.

## 1. App information

| Field | Value |
| --- | --- |
| Name | Macrotrophy |
| Subtitle (30 characters) | Gym log and Indian food |
| Bundle ID | in.macrotrophy.app |
| Primary category | Health and Fitness |
| Secondary category | Food and Drink |
| Support URL | https://macrotrophy.in/contact |
| Marketing URL | https://macrotrophy.in |
| Privacy policy URL | https://macrotrophy.in/privacy |
| Copyright | 2026 Anish Verma |

Promotional text (170 characters, can change without a new build):

> Log every set, see last time's numbers, and track Indian food in katoris and rotis. Macrotrophy Brain learns how your body responds and plans your next week.

Keywords (100 characters, commas, no spaces):

> workout,gym,tracker,calorie,protein,indian,food,diet,fat loss,strength,lifting,macros,log,weight

Description:

> Macrotrophy is a gym log and Indian food tracker that learns how your body responds.
>
> TRAIN
> - A routine built for your days and your gym, or your own
> - Last time's weight and reps on every set, and a medal the moment you set a record
> - Rest timer, supersets, plate calculator and warm-up sets
> - Over 200 exercises with steps and the muscles they work
> - Log sets by voice
>
> EAT
> - Indian food the way you eat it: katoris, rotis, plates and thali
> - Thousands of Indian dishes, packaged foods and restaurant meals
> - Snap your plate and Macrotrophy AI finds each food for you to check
> - Calories and protein set for your goal and checked against your real weight trend
>
> GET BETTER EVERY WEEK
> - Macrotrophy Brain reads how your body responds and plans next week's training and food. You approve every change
> - A weekly report: what moved, what didn't, and one thing to change
> - Ask Macrotrophy AI about your own numbers, in English or Hinglish
>
> STAY WITH IT
> - Weekly rings and streaks, reminders on your training days
> - Groups, leaderboards and duels with friends
> - A Community to ask questions and share your journey
>
> FOR WOMEN
> - Cycle and health: log your period and symptoms, see your own pattern, and train around it
>
> APPLE HEALTH
> - Steps, active calories and workouts from Apple Health fill in your day. Read only.
>
> Every number comes from your own logs through published formulas. The science page shows each formula and its sources.
>
> Macrotrophy Pro: 14 days free, then monthly, quarterly or yearly. Payment is charged to your Apple ID. Subscriptions renew automatically unless cancelled at least 24 hours before the end of the period, and can be managed in your App Store account settings.
> Terms: https://macrotrophy.in/terms
> Privacy: https://macrotrophy.in/privacy

Fitness information only, not medical advice.

## 2. Pro subscriptions (In-App Purchase)

- Three auto-renewable subscriptions in one group: monthly, quarterly, yearly
  (`in.macrotrophy.app.pro.monthly`, `.quarterly`, `.yearly`). India ₹199, ₹499, ₹1,799.
- Each needs a display name, a description and a review screenshot of the Pro screen in the app
  (More, Pro). Submit them with the first build ("In-App Purchases and Subscriptions" on the
  version page).
- The 14-day trial is Macrotrophy's own (every new account), not an App Store introductory offer.
- Restore purchases: Pro screen, "Restore purchases". Manage: "Manage subscription" opens the
  App Store's own page.
- Razorpay, coupon codes and the website's prices never appear in the iPhone app.

## 3. App privacy (the privacy "nutrition label")

Tracking: **No.** The app does not track people across other companies' apps or websites, has no
advertising and no advertising identifiers.

Data collected, all **linked to the person** and used for **App Functionality** only (also
**Analytics** where marked):

| Apple category | What | Why |
| --- | --- | --- |
| Contact info: Email address | Account email | Sign-in, account emails |
| Contact info: Name | Display name | Shown in the app, leaderboards |
| Health and fitness: Health | Body weight, measurements, cycle and health entries, weigh-ins read from Apple Health | The plan, trends, Cycle and health |
| Health and fitness: Fitness | Workouts, sets, food logs, water, steps typed | The core of the app |
| User content: Photos or videos | Profile photo, Community photos | Shown to the person and, for Community, other members |
| User content: Other user content | Community posts and replies, feedback | Community, support |
| User content: Customer support | Feedback messages | Support |
| Sensitive info | Pregnancy status, only if she picks "Pregnant or breastfeeding" in Cycle and health setup | App Functionality (no calorie cut) |
| Identifiers: User ID | Account id | Sync, purchases |
| Identifiers: Device ID | Push notification token of the phone, stored with the account | Delivering Community notifications |
| Purchases: Purchase history | Pro plan and dates | Pro access |
| Diagnostics: Crash data and other diagnostic data | Error reports (scrubbed of food, notes, AI text, emails) | App Functionality, Analytics |
| Usage data: Product interaction | Onboarding steps reached | Analytics |

Not collected: precise or coarse location, contacts, browsing history, search history, audio,
financial info (Apple and Razorpay keep payment details), advertising data.

Progress photos stay on the phone and are not collected. Steps, active calories and workouts
read from Apple Health are not stored on the server. Food photos are sent to the AI service to
read and not kept.

## 4. Age rating

Answer the questionnaire honestly; Apple works out the rating:

- Medical or treatment information: **Infrequent or mild** (fitness and nutrition guidance,
  a cycle tracker; not medical advice).
- Health or wellness topics: **Yes**.
- User-generated content: **Yes**, with moderation, reporting and blocking (section 6).
- Messaging and chat between users: **No** private messaging; replies are public in Community.
- Unrestricted web access: **No**.
- Everything else (violence, sexual content, profanity, gambling, alcohol, drugs, contests):
  **None**.

Expect 13+ under Apple's age groups because of user posts; check the result App Store Connect
shows before submitting.

## 5. Permissions the app asks for, and when

| Permission | When it is asked | Text (Info.plist) |
| --- | --- | --- |
| Notifications | After holding to commit in onboarding, the reminders card on Home, or Settings | System prompt |
| Apple Health (read) | Tapping Connect Apple Health | NSHealthShareUsageDescription |
| Camera | Taking a photo of a meal, label, menu or progress | NSCameraUsageDescription |
| Photos | Choosing a picture | NSPhotoLibraryUsageDescription |
| Add to Photos | Saving a story card or image | NSPhotoLibraryAddUsageDescription |
| Microphone and Speech | Tapping the mic to say a meal or a set | NSMicrophoneUsageDescription, NSSpeechRecognitionUsageDescription |

Nothing is asked at first launch.

## 6. User-generated content (guideline 1.2)

| Requirement | Where it is |
| --- | --- |
| Terms with zero tolerance for objectionable content and abusive users | Terms, "Community and what you post"; an explicit tick on the Community rules and Terms before the first post |
| Filtering | Blocked words and contact or drug sourcing refused by the server; photos from accounts in their first 7 days held for review; 3 reports from different members hold any item |
| Report | On every post, reply, photo and member |
| Block | On every post and member; anonymous authors can be blocked without being revealed |
| Acting within 24 hours | Each report and held photo is emailed to the team (`moderation` function); owner tools hide, restore, mute and ban |
| Anonymous posting | Only for accounts 7 days or older; still tied to the account for the team |

## 7. Notes for the reviewer (paste into App Review Information)

> Macrotrophy is a workout and Indian food tracker with a fitness Community.
>
> Sign in: use the demo account below (email and password). Tap "Continue with email", then "Sign in", and enter the email and password. Sign in with Apple also works.
>
> Pro: every new account has 14 days of Pro free, and the demo account has Pro, so every feature can be tried. The subscriptions are on More, Pro (Restore purchases and Manage subscription are on that screen).
>
> Macrotrophy AI (More, Macrotrophy AI, or the aperture icon at the top of each tab) asks for permission once before anything is sent. Questions and the numbers the app has calculated are sent to a third-party AI service to write the answer; nothing is stored on our server. Unsafe answers are blocked, and questions about self-harm are answered by the app itself with a helpline, without AI.
>
> Apple Health: Activity (More, Activity), Connect Apple Health. Read only: steps, active calories, workouts and weight.
>
> Community: More, Leaderboards and Community. Every post and reply has a menu with Report and Block. The rules and Terms must be accepted with a tick before posting. Reports are emailed to the team and handled within 24 hours.
>
> Delete the account: More, Account, Delete my account. An App Store subscription must be cancelled in the App Store; the app says so on that screen.
>
> Demo account: (email) / (password)

## 8. The demo account (do this before submitting)

1. In the app or on macrotrophy.in, create an account with an email you control and a password
   (Continue with email, then Create account). Confirm it with the code.
2. Finish setup and log one workout and a few foods, so the screens have something in them.
3. Give it Pro so it does not lapse during review: in the Supabase SQL editor run the
   "Grant Pro by hand" query in `docs/admin-pro-payments.md` for that email, for 90 days.
4. Put the email and password in App Store Connect (App Review Information, Sign-in required). Never
   commit them to this repository.

## 9. Before pressing Submit

- [ ] Build uploaded from Xcode (Product, Archive, Distribute, App Store Connect) and processed
- [ ] TestFlight build installed on your iPhone and checked: sign in, a workout, a food snap, Pro
      screen prices, Apple Health, notifications, voice, Share a story card
- [ ] Screenshots (6.9 inch, 1320 × 2868) uploaded
- [ ] Subscriptions attached to the version, each with its review screenshot
- [ ] App privacy answered (section 3), age rating answered (section 4)
- [ ] Paid Apps Agreement active
- [ ] Demo account in App Review Information
- [ ] Migration 0052 run and the `push` function deployed with its secrets and schedules
      (`docs/store-apps.md`, "Push notifications")

## Google Play (later)

- Data safety form: the same data as section 3.
- Account deletion URL: https://macrotrophy.in/delete-account
- App access: the same demo account and notes.
