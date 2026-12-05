/**
 * The public home page's content (index.html, between the landing markers). The build writes it
 * into the page as plain HTML (fillLanding in marketing.ts), so search engines, link previews and
 * people on slow phones read every card, popup, testimonial and answer before any script runs.
 * src/app/landingMotion.ts only adds the motion and opens the popups.
 *
 * Rules (Project doc claude/landing-design-system.md):
 * - real numbers only: limits and prices come from the constants that enforce them;
 * - every review is a real person's own words, and each one appears once on the whole page;
 * - photos of people are illustrative, never presented as members; screens show the sample athlete.
 *
 * Only relative imports and no browser APIs here: the build reads this file from Node.
 */
import {
  AI_PHOTOS_PER_DAY,
  FREE_DUELS,
  FREE_GROUPS,
  FREE_PROGRESS_DAYS,
  FREE_ROUTINES,
  PRO_DUELS,
  PRO_GROUPS,
  TRIAL_DAYS,
} from '../domain/entitlement/limits';

export const LP = '/landing/v4';

const esc = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export interface Person {
  name: string;
  /** Shown under the name. */
  note: string;
  q: string;
  /** Instagram handle, for creators. */
  ig?: string;
  /** A round photo the creator sent for this page. */
  img?: string;
}

/**
 * Creators in the testimonials section, in the owner's priority order (December 2026). Their
 * words and photos were sent by the owner for this page.
 */
export const CREATORS: Person[] = [
  {
    name: 'Udayveer Oberoi',
    note: 'Fitness creator',
    ig: 'udayveer_10',
    img: 'udayveer',
    q: 'Macrotrophy makes calorie and workout tracking incredibly easy by providing quick and accurate nutritional information about your meals. It tracks your repetitions and previous personal records, helping you understand exactly what you need to achieve progressive overload. The ability to compete with lifters globally adds another layer of motivation and encourages you to break your own records. It brings everything you need to track your nutrition, progress and performance together in one app.',
  },
  {
    name: 'Om Lohana',
    note: 'Fitness creator',
    ig: 'om.mortal',
    img: 'om',
    q: 'Macrotrophy is genuinely an impressive initiative with tremendous potential. I really appreciate what the team is building and believe the application has the potential to become widely popular in the near future.',
  },
  {
    name: 'Dhaval Arora',
    note: 'Fitness creator',
    ig: 'dhaval.liftts',
    img: 'dhaval',
    q: 'Macrotrophy offers a clean user interface that makes fitness tracking a pleasant experience. I particularly enjoy the interesting insights it provides and the leaderboard feature, which adds an engaging competitive element to the application.',
  },
  {
    name: 'Shrehan Vanage',
    note: 'Fitness creator',
    ig: 'shrehanvanage2',
    img: 'shrehan',
    q: 'I have been using Macrotrophy for a while now, and I genuinely love the experience. The workout tracking is incredibly smooth, the food logging experience is impressive, and the user interface is exceptionally clean. It makes keeping track of everything so much easier and has quickly become one of my favourite fitness applications.',
  },
  {
    name: 'Rishi Kadam',
    note: 'Fitness creator',
    ig: 'rish.kadam',
    img: 'rishi',
    q: 'I love the AI integration and the flexibility to customise workouts and meal plans within Macrotrophy. Another standout feature is its incredibly supportive fitness community. Being able to ask questions and receive answers directly from fitness influencers makes the overall experience even more valuable.',
  },
  {
    name: 'Hammad',
    note: 'Fitness creator',
    ig: 'justhammadd',
    img: 'hammad',
    q: 'Macrotrophy is an exceptionally good fitness application that makes it easy to keep track of everything in one place. I use it every day to track my workouts, and it has become a regular part of my fitness routine.',
  },
  {
    name: 'Jai',
    note: 'Fitness creator',
    ig: 'yourtypejai',
    img: 'jai',
    q: 'Macrotrophy is incredibly easy to use, and I particularly love the Jain Mode feature for food logging. I appreciate having this option available within the application.',
  },
  {
    name: 'Jay Sapam',
    note: 'Fitness creator',
    ig: 'jayyysapam',
    img: 'jay',
    q: 'My experience with Macrotrophy has been amazing so far. Since I started using it, I have really appreciated the clean user interface and how simple it is to log everything and keep track of my fitness journey. The extensive Indian food database makes nutrition tracking much more convenient, and the community feature is another fantastic addition to the platform. I am really enjoying the overall experience and am excitedly looking forward to the store launch!',
  },
];

/**
 * Spotlights inside the card popups: the second group of creators and the best member reviews
 * from the November 2026 survey (first names only). Each is used by exactly one card.
 */
export const SPOTLIGHTS: Record<string, Person> = {
  gagan: {
    name: 'Gagan Verma',
    note: 'Fitness creator',
    ig: 'gagan_verma_indianobesetobeast',
    img: 'gagan',
    q: 'My experience with Macrotrophy has been great. It has made logging my workouts and tracking my progress much easier, helping me implement progressive overload effectively. The overall experience has been excellent, and I would say it is absolutely worth it!',
  },
  sai: {
    name: 'Sai Sobhan Das',
    note: 'Fitness creator',
    ig: 'sobh4nd',
    img: 'sai',
    q: 'I attribute the progress I have made with my physique to consistently tracking my diet and workouts. Macrotrophy has been a significant upgrade from using notes and other fitness tracking applications. Having both my workouts and nutrition in one place creates an incredibly seamless experience.',
  },
  kabir: {
    name: 'Kabir Save',
    note: 'Fitness creator',
    ig: 'kabir_is_sus',
    img: 'kabir',
    q: 'Macrotrophy is an all-in-one fitness app that has made tracking my workouts and meals significantly easier. What also stands out is how responsive the team is to user feedback and how quickly they implement new features. It is great to see a team that actively listens to its users and continuously improves the experience.',
  },
  shayaz: {
    name: 'Shayaz Ahmed Khan',
    note: 'Fitness creator',
    ig: 'shayazahmedkhan',
    img: 'shayaz',
    q: 'Its extensive Indian food database, accurate workout tracking and ability to monitor body weight make it one of the best fitness apps I have used. Previously, I had to rely on multiple applications to manage these aspects of my fitness journey.',
  },
  satyam: {
    name: 'Satyam',
    note: 'Macrotrophy member, moved from Hevy',
    q: 'Imported all my data from Hevy and the experience has been very smooth. Macrotrophy has every tracking feature that is necessary, and the best part is both workout and food tracking in the same app. The workout tracking is seamless, with data points and suggestions to decide how much to lift next workout. It has become my go‑to app.',
  },
  aryan: {
    name: 'Aryan',
    note: 'Macrotrophy member',
    q: 'Best possible app I could find in the market right now. It helps me track my RIR, calories and my 1 rep max, and even gives me a personalised plan for working out.',
  },
  priyanshu: {
    name: 'Priyanshu',
    note: 'Macrotrophy member',
    q: 'It makes it easy to keep track of exercises, monitor progress and manage daily food intake. I especially like having both fitness and nutrition tracking in one place. The interface is simple and everything is easy to navigate.',
  },
  prince: {
    name: 'Prince',
    note: 'Macrotrophy member',
    q: 'Whether it is tracking progress or calories, Macrotrophy makes it so convenient and easy. A solid 11/10 for those who want to step up their tracking game.',
  },
  tiyas: {
    name: 'Tiyas',
    note: 'Macrotrophy member',
    q: 'Really great features, very helpful for people who are serious about their training. You can track food, workouts, almost everything.',
  },
  mayukh: {
    name: 'Mayukh',
    note: 'Macrotrophy member',
    q: 'Excellent app! Smooth, user-friendly and packed with amazing features. Love the experience!',
  },
};

export interface Popup {
  /** A phone screen (720 × 1558) or a recording in the phone. */
  screen?: string;
  video?: string;
  avail: string;
  h: string;
  p: string;
  note?: string;
  /** A key of SPOTLIGHTS. */
  rev?: string;
}

export interface PhotoCard {
  title: string;
  img: string;
  pos: string;
  zoom?: string;
  white?: boolean;
  alt: string;
  m: Popup;
}

/** Section 2: the photographic cards, each opening a popup with the real screen. */
export const CARDS: PhotoCard[] = [
  {
    title: 'Make every rep count.',
    img: 'train',
    pos: '40% 50%',
    alt: 'A lifter tightening his wrist wraps on a bench before a set.',
    m: {
      screen: 'logger',
      avail: 'Free',
      h: 'Make every rep count.',
      p: 'Build your routines, log every set and track your personal records. From your first workout to your next personal best, keep your entire training history in one place.',
      rev: 'gagan',
    },
  },
  {
    title: 'Fuel your progress.',
    img: 'thali',
    pos: '50% 50%',
    white: true,
    alt: 'A home-cooked Indian thali with dal, sabzi, roti, rice and salad.',
    m: {
      screen: 'food',
      avail: 'Free',
      h: 'Track the food you actually eat.',
      p: 'From homemade dal and roti to your favourite protein-rich meals, track your nutrition with an India-first food database, practical serving sizes and intelligent food logging tools.',
      note: 'Calories are free. Protein, carbs and fat against your targets come with Pro. The numbers on the card are a sample day, not this plate.',
      rev: 'shayaz',
    },
  },
  {
    title: 'Know how far you’ve come.',
    img: 'analytics',
    pos: '62% 50%',
    zoom: 'scale:1.24;transform-origin:0% 0%',
    alt: 'A woman checking her strength progress on her phone between sets.',
    m: {
      screen: 'strength',
      avail: 'Free and Pro',
      h: 'Understand the work behind your progress.',
      p: 'Go beyond sets and repetitions. Explore strength progression, training volume, muscle-specific insights and performance trends to make more informed training decisions.',
      note: `Free shows the last ${FREE_PROGRESS_DAYS} days. Pro opens 30 days, 90 days and all time.`,
      rev: 'aryan',
    },
  },
  {
    title: 'Guidance built around you.',
    img: 'focus',
    pos: '55% 50%',
    white: true,
    alt: 'A hand holding a phone showing the Macrotrophy Brain in a gym.',
    m: {
      screen: 'brain',
      avail: 'Pro',
      h: 'Intelligence that understands your journey.',
      p: 'Get personalized guidance informed by your fitness history, goals and relevant training and nutrition data. Ask better questions and understand what you can improve next.',
      note: 'Macrotrophy Brain plans with maths on your own logs. Macrotrophy AI explains it in plain words and never makes up numbers.',
      rev: 'satyam',
    },
  },
  {
    title: 'See what your effort adds up to.',
    img: 'reflect',
    pos: '58% 50%',
    alt: 'A woman resting on a gym bench after training, smiling.',
    m: {
      screen: 'report-made',
      avail: 'Pro and Free',
      h: 'Your effort. In perspective.',
      p: 'Reflect on your training, nutrition, consistency and achievements with personalized weekly and monthly reports that put your fitness journey into perspective.',
      note: 'The weekly report comes with Pro. Monthly Wrapped is for everyone.',
      rev: 'prince',
    },
  },
  {
    title: 'Get stronger together.',
    img: 'friends',
    pos: '50% 50%',
    alt: 'Three training partners talking and laughing in a sunlit gym.',
    m: {
      screen: 'forum-post',
      avail: 'Free',
      h: 'Progress is better together.',
      p: 'Ask questions, share your fitness journey, learn from other enthusiasts and creators, compete on leaderboards and challenge your friends.',
      note: `Free: ${FREE_GROUPS} group and ${FREE_DUELS} duel a week. Pro: ${PRO_GROUPS} groups and ${PRO_DUELS} duels a week.`,
      rev: 'kabir',
    },
  },
];

export interface MoreCard {
  k: string;
  h: string;
  bg: string;
  /** The picture in the card, as HTML (paths under LP). */
  vis: string;
  m: Popup;
}

const phone = (screen: string, alt = '') =>
  `<div class="phone"><div class="ph"><img src="${LP}/s/${screen}.webp" alt="${esc(alt)}" width="720" height="1558" loading="lazy" decoding="async"></div></div>`;
const card = (name: string, w: number, h: number, style = '') =>
  `<img src="${LP}/c/${name}.webp" alt="" width="${w}" height="${h}" loading="lazy" decoding="async"${style ? ` style="${style}"` : ''}>`;

/** Section 6: the Apple-style cards. */
export const MORE: MoreCard[] = [
  {
    k: 'Weekly report',
    h: 'Every week, understood.',
    bg: '#E8DFCF',
    vis: `<div class="layered mid stack">${card('report-win', 900, 483)}${card('report-next', 900, 681)}</div>`,
    m: {
      screen: 'report-made',
      avail: 'Pro',
      h: 'Every week, understood.',
      p: 'Each Monday to Sunday becomes one report: what went well, what slipped and three changes for next week, each with a check. Read it in English or Hinglish, or download it as a PDF.',
      rev: 'priyanshu',
    },
  },
  {
    k: 'Monthly Wrapped',
    h: 'Your month. Wrapped.',
    bg: '#DDDDE5',
    vis: phone('wrapped'),
    m: {
      screen: 'wrapped',
      avail: 'Free',
      h: 'Your month. Wrapped.',
      p: 'Your month in numbers: workouts, what you lifted, records and the lift you trained most, as a card you can move around and share.',
      rev: 'mayukh',
    },
  },
  {
    k: 'AI food photo',
    h: 'Snap it. Log it.',
    bg: '#DFE8DA',
    vis: `<div class="phone"><div class="ph rec"><video poster="${LP}/v/snap.webp" muted loop playsinline preload="none" aria-hidden="true"><source src="${LP}/v/snap.webm" type="video/webm"><source src="${LP}/v/snap.mp4" type="video/mp4"></video></div></div>`,
    m: {
      video: 'snap',
      avail: 'Pro',
      h: 'Snap it. Log it.',
      p: 'Take a photo of your plate and Macrotrophy AI fills it in with foods from the library. Every item can be renamed, resized or removed before you log it.',
      note: `AI estimates are labelled as estimates. Up to ${AI_PHOTOS_PER_DAY} photos a day.`,
    },
  },
  {
    k: 'Personal records',
    h: 'Make every milestone count.',
    bg: '#E7DBD4',
    vis: `<div class="layered">${card('story-1', 540, 960, 'left:3%;top:34%;width:46%;rotate:-6deg')}${card('story-2', 540, 960, 'right:3%;top:34%;width:46%;rotate:6deg')}${card('story-3', 540, 960, 'left:25%;top:28%;width:50%')}</div>`,
    m: {
      screen: 'records',
      avail: 'Free',
      h: 'Make every milestone count.',
      p: 'Heaviest set, best estimated one rep max, best set and session volume: every record is found for you, with a medal on the set and live alerts while you train. Share any workout as a story card on your own photo.',
      rev: 'sai',
    },
  },
  {
    k: 'Leaderboards',
    h: 'See where you stand.',
    bg: '#D6E1E8',
    vis: phone('group-board'),
    m: {
      screen: 'group-board',
      avail: 'Free',
      h: 'See where you stand.',
      p: 'Weekly and monthly boards for your groups and for everyone on Macrotrophy, from the same fair score. Choose how you appear: your name, username, initials or hidden.',
    },
  },
  {
    k: 'Duels',
    h: 'Challenge your limits.',
    bg: '#E4DBEB',
    vis: `<div class="layered mid">${card('duel-card', 900, 983)}</div>`,
    m: {
      screen: 'duel',
      avail: 'Free',
      h: 'Challenge your limits.',
      p: 'Challenge someone in your group to a week. Once they accept, points count from that moment, and the most points by Sunday wins.',
      note: `Free: ${FREE_DUELS} duel a week. Pro: ${PRO_DUELS}.`,
    },
  },
  {
    k: 'Routines',
    h: 'Your training. Your way.',
    bg: '#EDE4D2',
    vis: phone('routine'),
    m: {
      screen: 'routine',
      avail: 'Free',
      h: 'Your training. Your way.',
      p: 'Start from a programme built for your days and equipment, or build your own: sets, rep ranges, RIR targets and rest to the second. Share a routine with a link.',
      note: `Free keeps ${FREE_ROUTINES} routines; Pro has no limit.`,
    },
  },
  {
    k: 'Muscle analytics',
    h: 'Give every muscle its moment.',
    bg: '#DFDCD5',
    vis: `<div class="layered mid">${card('muscle-map-c', 900, 1053)}</div>`,
    m: {
      screen: 'volume',
      avail: 'Free and Pro',
      h: 'Give every muscle its moment.',
      p: 'Hard sets for every muscle group each week, spread by how much each exercise works each muscle, with a body map of what you trained. Muscle shares are estimates from published research, not measurements.',
      rev: 'tiyas',
    },
  },
];

export interface Topic {
  t: string;
  d: string;
  screen: string;
  card: string;
  alt: string;
}

/** Section 4: the four topics beside the phone and its floating chart. */
export const TOPICS: Topic[] = [
  {
    t: 'Understand your strength.',
    d: 'Follow your estimated one-rep max, personal records and strength progression across your training history. Understand how your performance changes from session to session.',
    screen: 'strength',
    card: 'e1rm-chart',
    alt: 'Estimated one rep max for Romanian deadlift over the last 30 days.',
  },
  {
    t: 'Know how much you’re training.',
    d: 'Explore training volume, working sets and consistency to understand the work you are putting into your fitness goals.',
    screen: 'volume',
    card: 'volume-chart',
    alt: 'Volume load per week, in kilograms.',
  },
  {
    t: 'See which muscles you’re training.',
    d: 'Understand your muscle-specific training distribution and identify which areas may need more attention. Shares come from published research and are estimates, not measurements.',
    screen: 'detail',
    card: 'muscle-map-c',
    alt: 'Muscles worked in one session, from each exercise’s muscle shares.',
  },
  {
    t: 'Recognize when progress slows.',
    d: 'Use your training history and performance trends to identify potential plateaus and make more informed decisions about your next sessions.',
    screen: 'strength',
    card: 'stall',
    alt: 'A stalled lift: what the sets show, and what to try.',
  },
];

export interface LandingFaq {
  q: string;
  /** Plain text, for the FAQPage structured data. */
  a: string;
  /** The answer with links, when it has any. */
  html?: string;
}

const link = (href: string, text: string) => `<a href="${href}">${text}</a>`;

export const LANDING_FAQ: LandingFaq[] = [
  {
    q: 'What is Macrotrophy?',
    a: 'One app for your training, your food and your progress. Log workouts and Indian meals, see what your numbers mean, plan next week from your own logs, and train with friends on fair leaderboards.',
  },
  {
    q: 'How do I get started?',
    a: 'Create a free account at macrotrophy.in. A few questions about your goal, days and equipment set up your targets and a routine. Coming from Hevy, Strong or another app? Import your history in the first step.',
    html: `Create a free account at ${link('/sign-up', 'macrotrophy.in')}. A few questions about your goal, days and equipment set up your targets and a routine. Coming from Hevy, Strong or another app? Import your history in the first step.`,
  },
  {
    q: 'Is Macrotrophy free to use?',
    a: `Yes. Workout logging, your full history, every personal record, ${FREE_ROUTINES} routines and Indian food logging with calories are free forever. Every new account also gets ${TRIAL_DAYS} days of Pro free, with no card needed.`,
  },
  {
    q: 'What is included in Macrotrophy Pro?',
    a: 'Macrotrophy Brain, Macrotrophy AI, protein, carbs and fat against your targets, the recipe builder, longer Progress with plateaus and strength levels, the weekly report, unlimited routines, gym tools, and more groups and duels. Pro is ₹149 a month, ₹399 for 3 months or ₹1,499 a year.',
  },
  {
    q: 'Can I track Indian food?',
    a: 'Yes. Dishes from every state are worked out from their ingredients, using USDA lab values and the Indian Food Composition Tables. Log by the katori, the plate or the roti. Packed foods use the numbers printed on the pack.',
  },
  {
    q: 'How does Macrotrophy Brain work?',
    a: 'It is maths, not AI. It reads your weight trend, your food and your lifts, learns how your body responds, and proposes next week’s calories, protein and sets for each muscle with the reason for every change. Nothing changes until you tap Apply.',
  },
  {
    q: 'Can I use Macrotrophy as a beginner?',
    a: 'Yes. Beginners get a recommended programme for their days and equipment, targets worked out for them, and suggestions for the next set based on the last one.',
  },
  {
    q: 'How are workout and strength analytics calculated?',
    a: 'From your logged sets only, with published methods: estimated one rep max uses the Epley formula on sets of 10 reps or fewer, and hard sets count at 4 reps in reserve or closer. Estimates are labelled. The science page shows every formula and its research.',
    html: `From your logged sets only, with published methods: estimated one rep max uses the Epley formula on sets of 10 reps or fewer, and hard sets count at 4 reps in reserve or closer. Estimates are labelled. The ${link('/science', 'science page')} shows every formula and its research.`,
  },
  {
    q: 'Which devices and platforms are supported?',
    a: 'Macrotrophy runs in the browser at macrotrophy.in on any phone or computer. On iPhone, add it to your Home Screen from Safari; on Android, install it from Chrome. It opens full screen like any app and logs workouts offline.',
  },
  {
    q: 'How can I manage or cancel my subscription?',
    a: 'From the Pro page in the app. Turn autopay off at any time and Pro stays on until the end of what you paid for; your history stays yours on the Free plan. See refunds and cancellation.',
    html: `From the Pro page in the app. Turn autopay off at any time and Pro stays on until the end of what you paid for; your history stays yours on the Free plan. See ${link('/refunds', 'refunds and cancellation')}.`,
  },
  {
    q: 'How is my fitness data handled?',
    a: 'Your data is kept on your phone and in your account. We do not sell it or show ads. When you use Macrotrophy AI, the numbers it needs, without your name or email, are sent to our AI provider to write the answer, and only after you agree. You can export your data or delete your account at any time. Read the privacy policy.',
    html: `Your data is kept on your phone and in your account. We do not sell it or show ads. When you use Macrotrophy AI, the numbers it needs, without your name or email, are sent to our AI provider to write the answer, and only after you agree. You can export your data or delete your account at any time. Read the ${link('/privacy', 'privacy policy')}.`,
  },
  {
    q: 'How can I contact the Macrotrophy team?',
    a: 'Email team@macrotrophy.in or message @macrotrophy.in on Instagram.',
    html: `Email <b>team@macrotrophy.in</b> or message ${link('https://www.instagram.com/macrotrophy.in/', '@macrotrophy.in')} on Instagram.`,
  },
];

/** The five phones that come together in section 3 (centre one becomes Home). */
export const CONVERGE: { screen: string; alt: string }[] = [
  { screen: 'logger', alt: 'Workout logging' },
  { screen: 'food', alt: 'Food' },
  { screen: 'ai', alt: 'Macrotrophy AI' },
  { screen: 'progress', alt: 'Progress' },
  { screen: 'forum-post', alt: 'Community' },
];

const PLUS =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>';
const IG =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5.2"/><circle cx="12" cy="12" r="4.1"/><circle cx="17.4" cy="6.6" r="1.1" fill="currentColor" stroke="none"/></svg>';

export const igUrl = (handle: string) => `https://www.instagram.com/${handle}/`;
const igLink = (p: Person) =>
  `<a class="ig" href="${igUrl(p.ig!)}" target="_blank" rel="noopener noreferrer" aria-label="${esc(p.name)} on Instagram (@${esc(p.ig!)})">${IG}</a>`;
const avatar = (p: Person, size: number) =>
  `<img class="av" src="${LP}/r/${p.img}.webp" alt="${esc(p.name)}" width="${size}" height="${size}" loading="lazy" decoding="async">`;

/** A popup's body, kept hidden inside its card for the script to show in the dialog. */
function popupHtml(m: Popup): string {
  const r = m.rev ? SPOTLIGHTS[m.rev] : undefined;
  if (m.rev && !r) throw new Error(`No spotlight ${m.rev}`);
  const media = m.video
    ? ` data-video="${LP}/v/${m.video}" data-poster="${LP}/v/${m.video}.webp"`
    : ` data-screen="${LP}/s/${m.screen}.webp"`;
  const spot = r
    ? `<div class="spot" data-spot><div class="k">${r.ig ? 'Creator spotlight' : 'Member spotlight'}</div><blockquote data-quote>“${esc(r.q)}”</blockquote><div class="who">${r.img ? `<img src="${LP}/r/${r.img}.webp" alt="" width="44" height="44" loading="lazy">` : ''}<div class="nm">${esc(r.name)}<span>${esc(r.note)}</span></div>${r.ig ? igLink(r) : ''}</div></div>`
    : '';
  return `<div class="m-src" hidden${media} data-avail="${esc(m.avail)}"><p data-m-title>${esc(m.h)}</p><p>${esc(m.p)}</p>${m.note ? `<p class="m-note">${esc(m.note)}</p>` : ''}${spot}</div>`;
}

export function cardsHtml(cards: PhotoCard[] = CARDS): string {
  return cards
    .map((c) => {
      const big = `${LP}/p/${c.img}-1086.webp`;
      const small = `${LP}/p/${c.img}-640.webp`;
      return `<div class="pcard" role="button" tabindex="0" aria-haspopup="dialog" aria-label="${esc(c.title)} Open details"><img class="pcimg" src="${big}" srcset="${small} 640w, ${big} 1086w" sizes="(min-width:900px) 24vw, 82vw" alt="${esc(c.alt)}" loading="lazy" decoding="async" width="1086" height="1448" style="object-position:${c.pos};${c.zoom ?? ''}"><h3${c.white ? ' class="w"' : ''}>${esc(c.title)}</h3>${c.white ? '<span class="shade" aria-hidden="true"></span>' : ''}<span class="circle plus" aria-hidden="true">${PLUS}</span>${popupHtml(c.m)}</div>`;
    })
    .join('\n');
}

export function moreHtml(cards: MoreCard[] = MORE): string {
  return cards
    .map(
      (c) =>
        `<div class="acard" style="background:${c.bg}" role="button" tabindex="0" aria-haspopup="dialog" aria-label="${esc(c.k)} ${esc(c.h)} Open details"><div class="top"><div class="k">${esc(c.k)}</div><h3>${esc(c.h)}</h3></div><div class="vis">${c.vis}</div><span class="circle plus" aria-hidden="true">${PLUS}</span>${popupHtml(c.m)}</div>`,
    )
    .join('\n');
}

export function topicsHtml(topics: Topic[] = TOPICS): string {
  return topics
    .map(
      (t, i) =>
        `<li class="topic" aria-current="${i === 0}" data-screen="${LP}/s/${t.screen}.webp" data-card="${LP}/c/${t.card}.webp" data-alt="${esc(t.alt)}"><button type="button" aria-expanded="${i === 0}" aria-controls="td${i}"><span class="n">0${i + 1}</span><span class="t">${esc(t.t)}</span></button><div class="d" id="td${i}"><div><p>${esc(t.d)}</p></div></div></li>`,
    )
    .join('\n');
}

export function convergeHtml(phones = CONVERGE): string {
  return phones
    .map(
      (p, i) =>
        `<div class="cv-phone phone"><div class="ph"><img src="${LP}/s/${p.screen}.webp" alt="${esc(p.alt)}" width="720" height="1558" loading="lazy" decoding="async">${i === 2 ? `<div class="layer"><img src="${LP}/s/home.webp" alt="Macrotrophy Home" width="720" height="1558" loading="lazy" decoding="async"></div>` : ''}</div></div>`,
    )
    .join('\n');
}

/** The lead quote and the creator cards, in priority order (the script balances the columns). */
export function creatorsHtml(creators: Person[] = CREATORS): string {
  const [lead, ...rest] = creators;
  if (!lead) return '';
  const leadHtml = `<figure class="cr-lead">${avatar(lead, 136)}<div><blockquote>“${esc(lead.q)}”</blockquote><figcaption class="person"><div class="nm">${esc(lead.name)}<span>@${esc(lead.ig!)}</span></div>${igLink(lead)}</figcaption></div></figure>`;
  const cards = rest
    .map(
      (c) =>
        `<figure class="cr" data-review><div class="top">${avatar(c, 60)}<div class="person"><div class="nm">${esc(c.name)}<span>@${esc(c.ig!)}</span></div></div>${igLink(c)}</div><blockquote>“${esc(c.q)}”</blockquote></figure>`,
    )
    .join('\n');
  return `${leadHtml}\n<div class="cr-grid" id="crGrid">${cards}</div>`;
}

export function landingFaqHtml(faq: LandingFaq[] = LANDING_FAQ): string {
  return faq
    .map(
      (f) =>
        `<details><summary><span data-faq-q>${esc(f.q)}</span><span class="pm" aria-hidden="true"></span></summary><div class="a">${f.html ?? esc(f.a)}</div></details>`,
    )
    .join('\n');
}
