import feed from '@/assets/release/community-feed.jpg';
import ask from '@/assets/release/community-ask.jpg';
import answer from '@/assets/release/community-answer.jpg';
import karma from '@/assets/release/community-karma.jpg';
import meals from '@/assets/release/food-meal-macros.jpg';
import cycle from '@/assets/release/cycle-health.jpg';
import quickAdd from '@/assets/release/food-quick-add.jpg';
import search from '@/assets/release/food-search-honey.jpg';
import mention from '@/assets/release/community-mention.jpg';
import womenCheckin from '@/assets/release/women-checkin.jpg';
import womenOptions from '@/assets/release/women-options.jpg';
import womenPattern from '@/assets/release/women-pattern.jpg';
import womenSummary from '@/assets/release/women-summary.jpg';

/**
 * Real screens of the release (Community launch, November 2026), taken from the app with sample
 * members, shown in a phone-like frame with a soft lime glow. The pictures are part of the build,
 * so they show at once, also offline.
 */
function Shot({ src, alt, height = 22 }: { src: string; alt: string; height?: number }) {
  return (
    <div className="relative mx-auto w-full max-w-[20rem]">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-6 -bottom-4 h-16 rounded-full bg-lime/20 blur-2xl"
      />
      <div
        className="relative overflow-hidden rounded-[1.75rem] bg-black shadow-[0_24px_60px_-20px_rgb(0_0_0/0.9)] ring-1 ring-white/12"
        style={{ height: `${height}rem` }}
      >
        <img
          src={src}
          alt={alt}
          width={600}
          decoding="async"
          className="block w-full object-cover object-top"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black to-transparent"
        />
      </div>
    </div>
  );
}

export const FeedShot = () => (
  <Shot src={feed} alt="The Community feed: questions and journeys from members, with topics" />
);
export const AskShot = () => (
  <Shot src={ask} alt="Asking a question with Post anonymously switched on" />
);
export const AnswerShot = () => (
  <Shot src={answer} alt="A question with a best answer from a Macrotrophy Verified creator" />
);
export const KarmaShot = () => (
  <Shot src={karma} alt="Karma: 185 of 300 toward 30 days of Macrotrophy Pro" />
);
export const MealsShot = () => (
  <Shot
    src={meals}
    alt="Breakfast with its calories and carbs, fat and protein in grams"
    height={15}
  />
);

// December 2026 (cycle and health, quick add, search, mentions).
export const CycleShot = () => (
  <Shot src={cycle} alt="Cycle and health: day 1 of the period and the month's calendar" />
);
export const QuickAddShot = () => (
  <Shot src={quickAdd} alt="Quick add next to Eat next on the Food page" height={17} />
);
export const SearchShot = () => (
  <Shot src={search} alt="Searching honey: Honey first, at one tablespoon and 65 kcal" />
);
export const MentionShot = () => (
  <Shot
    src={mention}
    alt="Typing @priya in a reply lists @priya.lifts and @priyanka.trains"
    height={17}
  />
);

// December 2026: Macrotrophy for Women (pass 1B). Real screens from a sample account.
export const WomenCheckInShot = () => (
  <Shot
    src={womenCheckin}
    alt="The workout check-in: Strong picked, with cramps and back pain ticked in rose"
  />
);
export const WomenOptionsShot = () => (
  <Shot
    src={womenOptions}
    alt="Options for the day: Gentler swaps and Shorter, with Keep my plan always there"
  />
);
export const WomenPatternShot = () => (
  <Shot
    src={womenPattern}
    alt="Your pattern: cramps usually on day 1, 2 and 3, and about 1 kg above trend in the 4 days before"
  />
);
export const WomenSummaryShot = () => (
  <Shot
    src={womenSummary}
    alt="Summary for your doctor: cycle lengths, bleeding chart scores and symptom days"
  />
);
