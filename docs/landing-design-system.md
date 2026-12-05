# Macrotrophy landing page: design system and how it was built

Approved by Anish on 5 December 2026 ("perfect work"). Every future change to the public home
page follows this format. Copy of this file: Project doc `claude/landing-design-system.md`.

## Where it lives

| Part                                                                             | File                                                                                               |
| -------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Markup (between `landing:start` and `landing:end`)                               | `index.html`                                                                                       |
| Cards, popups, creators, questions, phones (written into the HTML at build time) | `src/app/landingPage.ts`                                                                           |
| Marker filling, guides, structured data                                          | `src/app/marketing.ts` (`fillLanding`, `structuredData`)                                           |
| Styles, all scoped to `#landing`                                                 | `src/styles/landing.css`                                                                           |
| Motion, popups, carousels                                                        | `src/app/landingMotion.ts`                                                                         |
| Who sees it (first visit at `/`, not signed in, tour not finished)               | `src/app/landing.ts` + the first inline script in `index.html`                                     |
| Assets                                                                           | `public/landing/v4/` (`p` photos, `s` phone screens, `c` app cards, `v` video, `r` creator photos) |
| Font                                                                             | `public/fonts/figtree-latin.woff2`, `figtree-latin-ext.woff2` (variable 300 to 900, OFL)           |
| Tests                                                                            | `src/app/landing.test.ts`, `tests/e2e/landing.spec.ts`                                             |

Changed a picture? Give it a new file name (or a new `v5` folder): browsers keep landing files
for hours. Never edit a file in place under the same name.

## The look (WHOOP and Apple)

- **Type:** Figtree. Headlines mix a bold lead with a regular or light finish:
  `<b>Everything you need</b> to make progress.` Bold 700, finish 400 (hero finish 300).
  - Section headline `.h-xl`: `clamp(38px, 4.9vw, 78px)`, letter-spacing about -0.03em.
  - Hero `.h-hero`: `clamp(48px, 7vw, 104px)`.
  - Lede: `clamp(18px, 1.5vw, 22px)`.
  - Card titles: weight 600.
  - Eyebrows and buttons: uppercase, letter-spaced.
- **Colour:** black and white sections alternate, plus Apple grey `#f5f5f7` for the card rail.
  - Champagne gold `#D8BE8A` with ink `#1A1408` is the only accent: buttons, the Pro card, badges, ticks, Brain lines.
  - Headline finish colour: grey `#6e6e73` on light sections, 70% white on dark.
- **Layout:**
  - Headline left, intro right on wide screens (`.head`), so no half-empty rows.
  - Section padding `clamp(64px, 7.2vw, 116px)`. Max width 1600 px, side gutters 20 px on phones and 56 px from 900 px.
  - Cards have 22 to 32 px corners.
- **Buttons:** pill shaped, gold or white or black. The text is optically centred: the right padding gives back the letter-spacing.
- **Nothing on people's faces or bodies:** no overlays on photos. Screens go inside phones or on their own cards.
- **Copy:** sentence case, plain verbs, no em dashes, no emoji. Real numbers only, with every limit and price taken from the constants that enforce them.

## Sections, in order

1. **Hero:** full-bleed video (watermark removed, graded) with a poster image.
   - Headline: "One app. Everything fitness."
   - Gold "Get started free" button.
   - Pause button.
2. **"Everything you need to make progress."** A rail of 6 photo cards (3:4).
   - Each card's + opens a popup: a real phone screen, plan line, heading, text, note and a spotlight review.
3. **"Your fitness. Finally connected."**
   - Desktop: five phones fan in on scroll and the centre one becomes Home, with the headline "**Five experiences.** One Macrotrophy." above them.
   - Phones: the trio photo.
   - Then 3 editorial columns.
4. **"Know more. Train better."** Four numbered topics. Each swaps the phone screen and a floating chart that draws in.
5. **"Intelligence built around you."** The Macrotrophy Brain animation:
   - Four input cards arrive and gold lines draw into the ring.
   - The cards fold into the ring.
   - Then the Brain phone and the "Next week, from your own logs" card appear.
   - Below it: "Not just answers." with the AI answer revealing top to bottom.
6. **"More ways to move forward."** Eight Apple-style cards on tinted backgrounds, each with a popup.
   - Pictures sit centred in the space under the title, never touching the + button.
7. **Community:** a banner photo, then "Find your people. Learn from the best." with 4 numbered points (creators first) and the forum screen in a phone.
8. **"The creators you follow log here."**
   - One large lead quote, then cards in balanced columns: round photo, name, @handle and an Instagram button. No follower counts.
   - On phones the cards swipe sideways.
9. **Membership:**
   - Free and Pro cards: plan label, "14 days free" badge, big price, other plans as chips, full-width button and ticked lists.
   - Then three assurances: UPI or card, the free trial, cancelling.
10. **FAQ:** sticky headline on the left, questions on the right.
11. **"Your next level starts here."** A photo, then the footer: Product, Guides, Community and Legal links, plus the founder line.

## Reviews: the rules

- Only real people's own words.
  - Creators: words and photos sent by the owner.
  - Members: the November 2026 survey, first names only.
- Each review appears **once** on the whole page. The test checks this.
- Priority 1 creators fill the testimonials section, in the owner's order.
- Priority 2 creators and the best member reviews go in the card popups ("Creator spotlight" or "Member spotlight").
- Campaign photos of people are illustrative: never presented as members. The note under section 2 says so.

## How the pictures were made

- **Phone screens:** real app screens from the e2e fake Supabase with demo data.
  - Captured with Playwright at 390 × 797, device scale 3, with the demo badges and tab bar hidden by CSS.
  - Saved as 720 × 1558 WebP and shown in CSS phone frames (`.phone > .ph`, sized in `cqw`).
  - A screen is never stretched. To fit a frame, a strip is removed at a plain background row.
- **App cards:** single cards cut at their own rounded edges from the same captures.
- **Phones inside photos (the trio and the bench):**
  - Find the screen's four edges by fitting lines with OpenCV, then apply a homography.
  - Mask from the dark screen area, restore the camera hole, add a light glass reflection.
  - Check the edges at full size.
- **Hero video:**
  - Cropped to remove the watermark (ffmpeg crop 1680x945+20+67), scaled to 1080p, lightly graded.
  - Desktop encodes are about 3.5 MB (WebM and MP4); the 720 × 1280 phone encodes are about 2 MB; posters are WebP.
- **Creator photos:** square crops around the face (320 px WebP), shown as circles with a thin gold ring.

## Speed (first impression)

- Every word, card, popup text, testimonial and answer is in the HTML. The page reads in full before any script.
- Reveal animations hide nothing until the motion script runs (`html[data-lp-motion]`).
- The head script preloads only for landing visitors: the right poster (phone or desktop) and the Figtree latin file. The installed app never downloads them.
- Every image is `loading="lazy"` with its width and height set, so nothing jumps.
- The hero video starts after the page has loaded, in an idle moment, and never with reduced motion or data saver.
- The service worker does not precache landing files.

## Checks before any landing release

1. `pnpm check`, `pnpm test:e2e`, `pnpm test:update`.
2. Stitched full-page screenshots at 1440 px and 390 px, compared with the last approved ones.
3. Every popup opens and closes with Escape, the carousels scroll, and nothing scrolls sideways at 360 px.
4. The owner sees the desktop and phone screenshots before deploy.
