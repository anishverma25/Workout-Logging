import type { Food } from '@/domain/nutrition/calc';

/**
 * The December 2026 food audit (docs/food-additions.md), applied to the long tail as it loads.
 * Nothing here deletes a food: ids stay, so past logs, usual meals and recipes that use them
 * keep working. Curated foods in `foods.ts` were corrected in place instead.
 */

/**
 * Repeats of a food the library already has, from a second source with close values (within
 * about 15% of the calories). Search shows the curated or tested one; these stop appearing.
 */
const SAME_FOOD: Record<string, string> = {
  'indb-ASC219': 'Avial: repeat of the library recipe',
  'indb-ASC242': 'Butter chicken: repeat of the library recipe',
  'indb-ASC240': 'Chicken curry: repeat of the library recipe',
  'indb-ASC028': 'Chicken sandwich: repeat of the library recipe',
  'indb-ASC244': 'Chilli chicken: repeat of the library recipe',
  'indb-ASC420': 'Chocolate cake: repeat of the library recipe',
  'indb-ASC051': 'Cornflakes with milk: repeat of the library recipe',
  'indb-ASC144': 'Idli: repeat of the library recipe',
  'indb-ASC150': 'Makki ki roti: repeat of the library recipe',
  'indb-ASC146': 'Masala dosa: repeat of the library recipe',
  'masala-omelette': 'Masala omelette: second recipe of the same dish as `omelette`',
  'indb-OSR104': 'Methi thepla: repeat of the library recipe',
  'indb-BFP205': 'Mushroom matar: repeat of the library recipe',
  'indb-ASC142': 'Naan: repeat of the library recipe',
  'indb-ASC195': 'Paneer curry: repeat of the library recipe',
  'usda-42200': 'Papad: repeat of the library recipe',
  'usda-20137': 'Quinoa, cooked: same USDA values as the library entry',
  'indb-ASC217': 'Sarson ka saag: repeat of the library recipe',
  'indb-ASC221': 'Shahi paneer: repeat of the library recipe',
  'usda-11658': 'Spinach souffle: repeat of the databank entry',
};

/**
 * Values that cannot be right for the food named: kept for old logs, out of search.
 */
const FAILED_CHECKS: Record<string, string> = {
  'indb-ASC378': 'Masala vada: 89 g fat and 4 g carbs per 100 g is oil, not a lentil fritter',
  'indb-OSR102': 'Khakhra: 179 kcal per 100 g is far below a dry roasted wheat cracker',
  'indb-BFP148': 'Plain dosa: 381 kcal per 100 g is the value of dry batter, not a cooked dosa',
  'indb-BFP153': 'Appam: 23 g fat and 13 g carbs per 100 g does not fit a rice pancake',
  'indb-ASC056': 'Boiled egg: 45 kcal and 4 g protein per 100 g is a third of an egg',
  'indb-BFP439': 'Khaman: 55 kcal per 100 g is far below a steamed besan cake',
};

/** Different recipes of a dish (calories over 15% apart): renamed so the two can be told apart. */
const RENAMED: Record<string, string> = {
  'indb-OSR139': 'Dal makhani, databank recipe',
  'indb-ASC474': 'Dhokla, databank recipe',
  'indb-BFP011': 'Hot chocolate, databank recipe',
  'usda-01238': 'Ice cream sandwich, packaged (USDA)',
  'indb-BFP044': 'Poha, databank recipe',
  'indb-BFP392': 'Rasgulla, databank recipe',
  'indb-BFP393': 'Rasmalai, databank recipe',
  'indb-ASC167': 'Sambar, databank recipe',
  'indb-OSR002': 'Sattu drink, thin (databank recipe)',
  'indb-BFP152': 'Uttapam, databank recipe',
};

/**
 * Regional, Hindi and other everyday names (and the spellings people type), each checked
 * against the food's state: raw seeds, cooked dal, oil, fruit.
 */
export const EXTRA_ALIASES: Record<string, string[]> = {
  // Pulses, raw and boiled.
  'usda-16101': [
    'arhar',
    'arhar dal raw',
    'toor dal raw',
    'tur dal raw',
    'tuvar dal raw',
    'red gram',
  ],
  'usda-16102': ['arhar dal boiled', 'toor dal boiled', 'tur dal boiled', 'tuvar dal boiled'],
  // Lobia and chawli are the white cowpea with a black eye.
  'usda-16062': ['lobia', 'chawli', 'lobia raw', 'chawli raw', 'karamani', 'black eyed beans'],
  'usda-16063': ['lobia boiled', 'chawli boiled', 'boiled lobia', 'black eyed beans boiled'],
  'usda-11043': ['moong sprouts', 'ankurit moong', 'sprouted moong', 'mung sprouts', 'sprouts raw'],
  'usda-11044': ['moong sprouts boiled', 'boiled sprouts', 'ankurit moong boiled'],
  'usda-16080': ['moong raw', 'sabut moong', 'green gram', 'whole moong raw', 'mung raw'],
  'usda-16081': ['moong boiled', 'boiled moong', 'whole moong boiled', 'green gram boiled'],
  'usda-16083': ['urad raw', 'sabut urad', 'black gram', 'whole urad raw', 'urad dal raw'],
  'usda-16084': ['urad boiled', 'black gram boiled', 'whole urad boiled'],
  'usda-16078': ['moth beans', 'matki', 'math dal raw', 'moth bean raw'],
  'usda-16079': ['matki boiled', 'moth beans boiled'],
  'usda-16069': ['masoor raw', 'sabut masoor raw', 'whole masoor raw', 'lentils raw'],
  'usda-16144': ['masoor dal raw', 'red lentils raw', 'lal masoor raw'],
  'usda-16070': ['masoor boiled', 'lentils boiled', 'boiled masoor'],
  'usda-16056': ['kabuli chana raw', 'safed chana raw', 'chickpeas raw', 'chole raw'],
  'usda-16057': ['kabuli chana boiled', 'safed chana boiled', 'chickpeas boiled', 'chole boiled'],
  'usda-16032': ['rajma raw', 'red kidney beans raw'],
  'usda-16033': ['rajma boiled plain', 'red kidney beans boiled'],
  'usda-16067': ['val', 'avarai', 'field beans raw', 'lablab beans raw'],
  'usda-16108': ['soybean raw', 'soya bean raw', 'bhatmas raw'],
  'usda-16157': ['besan', 'gram flour', 'chana atta'],
  // Oils.
  'usda-04583': ['sarson ka tel', 'sarso ka tel', 'kadugu ennai'],
  'usda-04042': [
    'groundnut oil',
    'mungfali ka tel',
    'moongphali tel',
    'kadalai ennai',
    'shengdana tel',
  ],
  'usda-04058': ['til ka tel', 'gingelly oil', 'nallennai', 'til oil'],
  'usda-04047': ['nariyal tel', 'velichenna', 'coconut oil'],
  'usda-04060': ['sunflower oil', 'surajmukhi tel'],
  'usda-04037': ['rice bran oil'],
  'usda-04044': ['soybean oil', 'soya oil', 'refined soyabean oil'],
  // Grains, flours and millets.
  'usda-20466': ['sooji', 'suji', 'rava', 'semolina raw'],
  'usda-20647': ['bajra atta', 'millet flour', 'bajre ka atta'],
  'usda-20648': ['jowar atta', 'sorghum flour', 'jonna pindi'],
  'usda-20001': ['rajgira raw', 'ramdana raw', 'amaranth seeds raw'],
  'usda-20002': ['rajgira cooked', 'ramdana cooked'],
  'usda-20003': ['arrowroot', 'arrowroot powder'],
  // Fruit.
  'usda-09144': ['kathal raw fruit', 'ripe kathal'],
  'usda-09164': ['litchi raw', 'lichi'],
  'usda-09322': ['imli', 'tamarind pulp', 'puli'],
  // Prepared dishes from the databank with their everyday names.
  'indb-ASC052': ['soaked poha', 'chiwda soaked', 'aval soaked'],
  'indb-ASC469': ['sprouted moong poha', 'ankurit moong poha'],
  'indb-ASC170': ['ankurit moong chaat', 'moong sprouts chaat'],
  'indb-ASC259': ['ankurit moong salad', 'moong sprouts salad'],
  'indb-ASC163': ['lobia curry', 'chawli curry', 'chawli usal'],
};

/** Menu items whose printed weight cannot hold their printed macros: logged by the piece only. */
const WEIGHT_DOUBTFUL: Record<string, Food['category']> = {
  'c-starbucks-hazelnut-triangle': 'sweet',
  'c-starbucks-parmesan-pesto-swirl': 'snack',
  'c-starbucks-brownie-cup-cake': 'sweet',
  'c-starbucks-pistachio-mawa-croissant': 'snack',
};

/** Packs whose printed protein, carbs and fat add up to more than 100 g per 100 g. */
const OVER_100: string[] = [
  'cadbury-five-star',
  'b-alpino-super-bar-cookies-n-cream',
  'b-ritebite-mini-protein-bytes-5g-protein-choco-almond',
  'b-ritebite-mini-protein-bytes-5g-protein-choco-berry',
];

const SMALL_CUP = /\b(syrup|chutney|pickled|spread|sauce|dip)\b/i;

export const AUDIT = { SAME_FOOD, FAILED_CHECKS, RENAMED, WEIGHT_DOUBTFUL, OVER_100 };

/** One food with the audit applied; the same object when nothing applies. */
export function corrected(food: Food): Food {
  const retired = SAME_FOOD[food.id] ?? FAILED_CHECKS[food.id];
  const name = RENAMED[food.id];
  const extra = EXTRA_ALIASES[food.id];
  const cat = WEIGHT_DOUBTFUL[food.id];
  const over = OVER_100.includes(food.id);
  // A pump of syrup or a spoon of chutney is not a "cup".
  const cup = food.source === 'chain' && food.pieceName?.[0] === 'cup' && SMALL_CUP.test(food.name);
  if (!retired && !name && !extra && !cat && !over && !cup) return food;
  const known = new Set(food.aliases.map((a) => a.toLowerCase()));
  return {
    ...food,
    ...(retired ? { retired } : {}),
    ...(name ? { name, aliases: [...food.aliases] } : {}),
    ...(extra ? { aliases: [...food.aliases, ...extra.filter((a) => !known.has(a))] } : {}),
    ...(cat
      ? {
          category: cat,
          units: ['piece'] as Food['units'],
          pieceName: ['piece', 'pieces'] as [string, string],
          servingOnly: true,
          check: {
            kind: 'check' as const,
            note: 'The menu’s weight for this item is too small for its own numbers, so it is logged by the piece.',
          },
        }
      : {}),
    ...(over
      ? {
          check: {
            kind: 'conflict' as const,
            note: 'The printed protein, carbs and fat add up to more than the weight.',
          },
        }
      : {}),
    ...(cup ? { pieceName: ['serving', 'servings'] as [string, string] } : {}),
  };
}
