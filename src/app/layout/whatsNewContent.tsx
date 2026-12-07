import { FREE_ROUTINES } from '@/domain/entitlement/limits';
import type { ReactNode } from 'react';
import { BrainArt, FoodArt, LifeArt, NowArt, PlanArt, SocialArt, VoiceArt } from './whatsNewArt';
import { BoardArt, LookArt, PayArt } from './whatsNewArt2';
import {
  AnswerShot,
  AskShot,
  CycleShot,
  FeedShot,
  KarmaShot,
  MealsShot,
  MentionShot,
  QuickAddShot,
  SearchShot,
} from './whatsNewShots';
import { COMMUNITY_REWARD_DAYS, COMMUNITY_REWARD_KARMA } from '@/domain/entitlement/limits';

/**
 * What each release brings, part by part. The latest is shown as a walkthrough once after the
 * update; both stay on the "What is new" page in More.
 */
export interface ReleaseStep {
  id: string;
  kicker: string;
  title: string;
  lead: string;
  art: ReactNode;
  points: { strong: string; text: string }[];
  /** Free, Pro, or both, said plainly. */
  plan: string;
  /** Where to find it. */
  where: { label: string; to: string };
  /** Only for women who can use cycle and health (18 or over, or age not given). */
  forCycle?: true;
}

/** The Macrotrophy Brain (early November 2026). */
export const BRAIN_TITLE = 'Macrotrophy now learns you';

export const BRAIN_STEPS: ReleaseStep[] = [
  {
    id: 'brain',
    kicker: 'The biggest update yet',
    title: BRAIN_TITLE,
    lead: 'One brain inside the app. It reads your logs every week and gets to know how your body answers to food and training.',
    art: <BrainArt />,
    points: [
      { strong: 'No new tabs.', text: 'Everything lives in the screens you already know.' },
      {
        strong: 'Maths decides, AI explains.',
        text: 'Every number comes from tested rules and your own logs.',
      },
      {
        strong: 'Nothing changes without your yes.',
        text: 'The app proposes; you apply it or keep your plan.',
      },
    ],
    plan: 'For everyone',
    where: { label: 'See what is new', to: '/whats-new' },
  },
  {
    id: 'plan',
    kicker: 'The Brain',
    title: 'Your week and next week',
    lead: 'Your weekly report now ends with next week: calories, protein and sets, changed only as far as your results say.',
    art: <PlanArt />,
    points: [
      {
        strong: 'Your real maintenance.',
        text: 'Worked out from what you ate and how your weight moved, not from a formula alone.',
      },
      {
        strong: 'Small, safe steps.',
        text: 'At most 150 kcal and 2 sets per muscle a week, never under your safe calorie floor.',
      },
      {
        strong: 'A Why on every change.',
        text: 'One tap opens the reason and the research behind it.',
      },
      {
        strong: 'Try a different plan.',
        text: 'Slide calories and sets and see where 8 weeks would likely take you.',
      },
    ],
    plan: 'Pro',
    where: { label: 'Open your week', to: '/report' },
  },
  {
    id: 'life',
    kicker: 'Plans around your life',
    title: 'Exams, travel, fasts and pain',
    lead: 'Tell the app what is coming up or what hurts, and the plan bends around it, then goes back by itself.',
    art: <LifeArt />,
    points: [
      {
        strong: 'Coming up.',
        text: 'Exams, travel, a wedding, a festival, a vrat, Ramadan or being unwell. No deficit and nothing added while it lasts.',
      },
      {
        strong: 'Something hurts.',
        text: 'In a workout, open an exercise menu. The plan swaps the lifts that load the area and trims the work for a few weeks.',
      },
      {
        strong: 'Red flags stop it.',
        text: 'Sharp or lasting pain, swelling or numbness: the app tells you to see a professional. It is training guidance, not medical advice.',
      },
    ],
    plan: 'Free to log pain, Pro to adapt the plan',
    where: { label: 'Add what is coming up', to: '/report' },
  },
  {
    id: 'food',
    kicker: 'Food that plans itself',
    title: 'Eat next, meal plans and menus',
    lead: 'The Food tab now answers "what should I eat" from what is left of your day.',
    art: <FoodArt />,
    points: [
      {
        strong: 'Eat next.',
        text: 'Three foods that fit your remaining calories and protein, picked from what you actually eat. One tap logs them.',
      },
      {
        strong: 'Plan my week.',
        text: 'Seven days of Indian meals for home, hostel, mess or PG, your diet and your budget, with a grocery list.',
      },
      {
        strong: 'Read a menu.',
        text: 'Photograph a restaurant or mess menu and see which dishes fit. The AI reads the names; the numbers come from the food library.',
      },
    ],
    plan: 'Eat next is free. Meal plans and menus are Pro',
    where: { label: 'Open Food', to: '/food' },
  },
  {
    id: 'voice',
    kicker: 'Voice sets',
    title: 'Log a set by saying it',
    lead: 'Tap the mic in a workout and say the set, in English or Hinglish.',
    art: <VoiceArt />,
    points: [
      {
        strong: '"80 kilo 8 reps", "80 ke 8", "assi kilo aath".',
        text: 'All understood, with Indian accents in mind.',
      },
      { strong: '"Same again".', text: 'Repeats your last set.' },
      {
        strong: 'It waits for you.',
        text: 'A pause between the weight and the reps no longer cuts you off, in workouts and in food logging.',
      },
      {
        strong: 'Never guesses.',
        text: 'If it is not sure, it fills the set in and waits for your tap.',
      },
    ],
    plan: 'For everyone',
    where: { label: 'Start a workout', to: '/workout' },
  },
  {
    id: 'now',
    kicker: 'Every day',
    title: 'A Now card, and an AI that remembers',
    lead: 'Home shows the one thing that matters right now, and Macrotrophy AI stops asking you to repeat yourself.',
    art: <NowArt />,
    points: [
      {
        strong: 'Now card.',
        text: 'Weigh in, log a meal, start your session, close your protein gap. It changes through the day; the rest of Home stays put.',
      },
      {
        strong: 'Macrotrophy AI knows your week.',
        text: 'Your plan, what is coming up, what hurts and what you told it go into every answer.',
      },
      {
        strong: 'You are in charge of it.',
        text: 'See, edit or delete everything it knows in Settings.',
      },
      {
        strong: 'Sharper answers.',
        text: 'It answers the question first, from the numbers that matter for it.',
      },
    ],
    plan: 'Now card for everyone. Macrotrophy AI is Pro',
    where: { label: 'See what it knows', to: '/settings/memory' },
  },
  {
    id: 'social',
    kicker: 'With friends',
    title: 'Duels and Wrapped',
    lead: 'Challenge a friend for the week, and get your month in numbers on the 1st.',
    art: <SocialArt />,
    points: [
      {
        strong: 'Duels.',
        text: 'In any group, challenge a member. Most points by Sunday wins, on the same points as the board.',
      },
      {
        strong: 'Wrapped.',
        text: 'Your month as a story card: workouts, kilos lifted, records. A yearly one in December.',
      },
    ],
    plan: 'For everyone',
    where: { label: 'Open Groups', to: '/groups' },
  },
];

/**
 * The latest walkthrough: the whole November revamp in one, the Brain and the fair-play release
 * together, only the parts that matter most. Shown full screen once after the update.
 */
export const FAIR_PLAY_TITLE = 'Macrotrophy, rebuilt';

const byId = (id: string) => BRAIN_STEPS.find((s) => s.id === id)!;

/** The November 14 release (the Brain and fair play), kept for reference. */
export const FAIR_PLAY_STEPS: ReleaseStep[] = [
  {
    id: 'revamp',
    kicker: 'The biggest update yet',
    title: FAIR_PLAY_TITLE,
    lead: 'A coach that plans your week from your training and your food, fairer leaderboards, and a fresh look across the app.',
    art: <BrainArt />,
    points: [
      {
        strong: 'It learns you.',
        text: 'Every week it reads your weight, food and lifts together.',
      },
      {
        strong: 'Maths decides, AI explains.',
        text: 'Every number comes from tested rules and your own logs.',
      },
      {
        strong: 'Nothing changes without your yes.',
        text: 'It proposes; you apply it or keep your plan.',
      },
    ],
    plan: 'For everyone, with more in Pro',
    where: { label: 'Open Home', to: '/' },
  },
  { ...byId('plan'), kicker: 'Macrotrophy Brain' },
  { ...byId('life'), kicker: 'Plans around your life' },
  { ...byId('food'), kicker: 'Food that plans itself' },
  {
    id: 'daily',
    kicker: 'Every day, faster',
    title: 'Say a set, see what matters now',
    lead: 'Log without typing, and let Home show the one thing worth doing right now.',
    art: <VoiceArt />,
    points: [
      {
        strong: 'Voice sets.',
        text: 'Say "80 kilo 8 reps" or "80 ke 8" between sets, in English or Hinglish.',
      },
      {
        strong: 'The Now card.',
        text: 'Weigh in, log a meal, start your session or close your protein gap, changing through the day.',
      },
      {
        strong: 'An AI that remembers.',
        text: 'Macrotrophy AI keeps what you tell it, and you can see and edit it in Settings.',
      },
    ],
    plan: 'Voice and the Now card for everyone. Macrotrophy AI is Pro',
    where: { label: 'Start a workout', to: '/workout' },
  },
  {
    id: 'fair',
    kicker: 'Leaderboards',
    title: 'Effort beats ego',
    lead: 'Points now reward showing up and getting stronger than you were, and they are much harder to game.',
    art: <BoardArt />,
    points: [
      {
        strong: 'New points.',
        text: 'Training three days in a week and beating your own lifts both score. One workout a day counts, logged as you train.',
      },
      {
        strong: 'See what the best train.',
        text: 'Tap anyone on a board for their split and exercises, never their weights. Copy it with Pro.',
      },
      {
        strong: 'Duels and Wrapped.',
        text: 'Challenge a friend for the week, and get your month as a story card on the 1st.',
      },
      {
        strong: 'Your choice.',
        text: "Your routine is shown by default. Turn it off in the board's privacy settings.",
      },
    ],
    plan: 'Boards, duels and Wrapped for everyone. Copying a routine is Pro',
    where: { label: 'See the board', to: '/groups/global' },
  },
  {
    id: 'look',
    kicker: 'A fresh look',
    title: 'Easier to read at a glance',
    lead: 'Small things across the app that make every screen clearer.',
    art: <LookArt />,
    points: [
      {
        strong: 'Muscles this week.',
        text: 'At the end of Home, a body map of what you trained this week.',
      },
      {
        strong: 'Templates show their week.',
        text: 'Every routine template shows its training days before you pick it.',
      },
      {
        strong: 'The science, with sources.',
        text: 'Every paper behind a number, with its year and a link, on one page anyone can read.',
      },
    ],
    plan: 'For everyone',
    where: { label: 'Open the science', to: '/science' },
  },
  {
    id: 'pro',
    kicker: 'Free and Pro',
    title: 'Pro, your way',
    lead: 'Free stays free for logging and your whole history. Pro is the coaching around it, paid the way you like.',
    art: <PayArt />,
    points: [
      {
        strong: 'Free.',
        text: `Unlimited workout logging, all your history and records, ${FREE_ROUTINES} routines, calories, a group and the global board.`,
      },
      {
        strong: 'Pro.',
        text: 'The weekly plan, protein and macros, Macrotrophy AI, meal plans, the weekly report, long trends and gym tools.',
      },
      {
        strong: 'Autopay or pay once.',
        text: 'Both on every plan, and paying early adds time after what you have. Have a code? Add it when you pay.',
      },
      {
        strong: 'Nothing is taken away.',
        text: 'Routines and groups you already have stay. On an earlier plan, your price changes only at your next renewal.',
      },
    ],
    plan: 'Pro from ₹149 a month',
    where: { label: 'See Pro', to: '/pro' },
  },
];

/** The Community launch (November 2026). */
export const COMMUNITY_TITLE = 'Community is here';

export const COMMUNITY_STEPS: ReleaseStep[] = [
  {
    id: 'community',
    kicker: 'Meet Community',
    title: COMMUNITY_TITLE,
    lead: 'Ask questions, share your journey and learn from lifters across India, with fitness creators in the conversation too.',
    art: <FeedShot />,
    points: [
      {
        strong: 'Ask anything.',
        text: 'Training, food, form, recovery or your first week in the gym.',
      },
      {
        strong: 'Share your journey.',
        text: 'Your progress, photos and a workout count from your own logs.',
      },
      {
        strong: 'Creators are here.',
        text: 'Fitness creators answer too, marked Macrotrophy Verified.',
      },
    ],
    plan: 'Free for everyone',
    where: { label: 'Open Community', to: '/community' },
  },
  {
    id: 'anonymous',
    kicker: 'Ask without the awkwardness',
    title: 'Post anonymously, any time',
    lead: 'One switch on any post or reply hides your name. Members only see \u201cAnonymous Lifter\u201d.',
    art: <AskShot />,
    points: [
      {
        strong: 'Your choice, every time.',
        text: 'Use your username or stay anonymous, post by post.',
      },
      {
        strong: 'Kept respectful.',
        text: 'Report or block anything, anonymous or not. The same rules apply to everyone.',
      },
      {
        strong: 'Photos made safe.',
        text: 'Location and camera details are removed before upload.',
      },
    ],
    plan: 'Free for everyone',
    where: { label: 'Ask a question', to: '/community/new?kind=question' },
  },
  {
    id: 'answers',
    kicker: 'Answers you can trust',
    title: 'The best answer rises to the top',
    lead: 'Tap Helpful on replies that help, and whoever asked picks the best answer for everyone to see.',
    art: <AnswerShot />,
    points: [
      {
        strong: 'Verified creators.',
        text: 'The lime badge means officially recognised by Macrotrophy.',
      },
      {
        strong: 'Support for journeys.',
        text: 'Cheer on someone\u2019s progress with one tap.',
      },
      {
        strong: 'Never miss a reply.',
        text: 'Follow a thread and new replies show up in Activity.',
      },
    ],
    plan: 'Free for everyone',
    where: { label: 'See the answers', to: '/community' },
  },
  {
    id: 'meal-macros',
    kicker: 'Food',
    title: 'Macros for every meal',
    lead: 'Breakfast, lunch, snacks and dinner now show carbs, fat and protein, and your meals sit right under today, so logging needs no scrolling.',
    art: <MealsShot />,
    points: [
      {
        strong: 'Every meal, in grams.',
        text: 'Calories, carbs, fat and protein for each meal, like the best food trackers.',
      },
      {
        strong: 'Quicker to log.',
        text: 'Meals first, then a quick-add Eat next, water and your day analysis.',
      },
    ],
    plan: 'Meal macros with Pro. Calories for everyone',
    where: { label: 'Open Food', to: '/food' },
  },
  {
    id: 'karma',
    kicker: 'Help others, get rewarded',
    title: `Earn ${COMMUNITY_REWARD_DAYS} days of Pro, free`,
    lead: `Every helpful answer earns karma. Reach ${COMMUNITY_REWARD_KARMA} and claim a full month of Macrotrophy Pro.`,
    art: <KarmaShot />,
    points: [
      {
        strong: '+5, +20, +3.',
        text: 'For a Helpful answer, a Best answer and a Helpful journey.',
      },
      {
        strong: 'Real help only.',
        text: 'Posting more earns nothing on its own. Points come from real members finding you helpful.',
      },
      {
        strong: 'Watch it grow.',
        text: 'Your karma and what is left to claim live in Community.',
      },
    ],
    plan: 'Anyone can earn it, free members too',
    where: { label: 'Join the community', to: '/community' },
  },
];

/**
 * December 2026: cycle and health for women, quick add, the plain food first in search, and
 * tagging people in Community. What members see once after the update. The cycle page shows only
 * to women who can use it (`forCycle`), so nobody else is told about a feature they cannot open.
 */
export const RELEASE_TITLE = 'Cycle and health';

export const RELEASE_STEPS: ReleaseStep[] = [
  {
    id: 'cycle',
    kicker: 'New for women',
    title: RELEASE_TITLE,
    lead: 'Log your period privately. The app learns your own pattern, and a period no longer cuts your calories by mistake.',
    art: <CycleShot />,
    points: [
      {
        strong: 'Private to you.',
        text: 'Never shared with Macrotrophy AI, Community, groups or story cards. Discreet mode shows only \u201cHealth\u201d.',
      },
      {
        strong: 'Your own pattern.',
        text: 'The next window comes from your own logs and what you told us, never from an average.',
      },
      {
        strong: 'Water weight is not fat.',
        text: 'With Pro\u2019s weekly plan, your calories hold around your period instead of being cut.',
      },
    ],
    plan: 'Free for everyone. The weekly plan is Pro',
    where: { label: 'Set it up', to: '/cycle/setup?intro=1&next=/cycle' },
    forCycle: true,
  },
  {
    id: 'quick-add',
    kicker: 'Food',
    title: 'Quick add, just the calories',
    lead: 'Ate something you cannot find? Type the calories and you are done. A name, macros and the meal are optional.',
    art: <QuickAddShot />,
    points: [
      {
        strong: 'Right on Food.',
        text: 'Next to Eat next, one tap away.',
      },
      {
        strong: 'Your own foods first.',
        text: 'Create your own food or recipe now sits at the top of Add food.',
      },
    ],
    plan: 'Free for everyone',
    where: { label: 'Open Food', to: '/food' },
  },
  {
    id: 'search',
    kicker: 'Food',
    title: 'The food you meant, first',
    lead: 'Type honey and you get honey, not honey chilli potato. Every result sits in its own box.',
    art: <SearchShot />,
    points: [
      {
        strong: 'Plain food first.',
        text: 'Then the dishes and packs made with it.',
      },
      {
        strong: 'Sensible portions.',
        text: 'Honey, oils, ketchup and spreads start at a spoon, not a cup.',
      },
    ],
    plan: 'Free for everyone',
    where: { label: 'Log a food', to: '/food' },
  },
  {
    id: 'mentions',
    kicker: 'Community',
    title: 'Tag people with @',
    lead: 'Type @ and a few letters in a post or reply, then pick who you mean. They see it in Activity.',
    art: <MentionShot />,
    points: [
      {
        strong: 'Names link to profiles.',
        text: 'Tap any @username in a thread to see who it is.',
      },
      {
        strong: 'Blocks still hold.',
        text: 'Someone who blocked you is never offered and never told.',
      },
    ],
    plan: 'Free for everyone',
    where: { label: 'Open Community', to: '/community' },
  },
];
