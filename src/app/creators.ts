/**
 * Fitness creators who use Macrotrophy, in their own words and with the photos they sent
 * (December 2026). Shared by the home page (landingPage.ts) and the app (tour and the Pro offer
 * after setup), so each quote has one source. Never edit their words. No imports: the build
 * reads this file from Node.
 */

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

/** A creator's photo on the site (public/landing/v4/r, not in the app's offline copy). */
export const creatorPhoto = (p: Person) => (p.img ? `/landing/v4/r/${p.img}.webp` : null);
