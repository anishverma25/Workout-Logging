# Food additions and audit, December 2026

The owner's file `food_database_with_servings_1.csv` (1,548 proposed foods, kept as
`scripts/food-additions/source.csv`) was checked row by row and the existing library was audited
for wrong aliases, repeated names and impossible values. Nothing was deleted: every existing id
still resolves, so past logs, usual meals and recipes keep working.

## How to rebuild

1. Dump the library as the app loads it:
   `DUMP=/tmp/library.json npx vitest run src/data/library/additions/dump.test.ts`
2. `python3 scripts/food-additions/build.py scripts/food-additions/source.csv /tmp/library.json`

The build writes `src/data/library/additions/rows.json` (the foods), `aliases.json` (names merged
into existing foods) and `scripts/food-additions/report.json` (every row's outcome, with the
reason). The additions load with the long tail (`moreFoods.ts`), after the library's own foods and
before the USDA and databank tables.

Backup: the library as it was before this work is commit `a0c8a45` (for example
`git show a0c8a45:src/data/library/foods.ts`).

## Checks on every row

| Check          | Rule                                                                                                     | Outcome                                                            |
| -------------- | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Values present | calories, protein, carbs and fat                                                                         | 1 left out (Kissan Chilli Tomato Sauce: no values)                 |
| Possible       | 0 to 900 kcal, protein + carbs + fat at most 102 g per 100 g                                             | none failed                                                        |
| 4/4/9          | within 15% (or 12 kcal), fibre at 2 kcal/g either way                                                    | 8 printed labels kept as printed and flagged; no recipe row failed |
| Servings       | each serving's calories against the per-100 values (5%)                                                  | 1 serving dropped (ber, from the old estimate)                     |
| Diet           | meat words need a vegetarian word (soya, veg, paneer, falafel, cooking paste); egg words make a dish egg | 2 fixed (almond croissant and cinnamon roll are egg)               |
| Jain           | only vegetarian rows without onion, garlic or root vegetables in the name                                | applied                                                            |
| Repeats        | same brand and name (ignoring piece counts), or the same dish by name and aliases                        | 25 already in the library, 28 repeated inside the file             |

Printed values kept as printed: Cadbury Cocoa Powder, Havmor Vanilla Sugar Free, KFC Spicy Mix
Seasoning, Subway Green Capsicum, Olives and Jalapenos, and two Baskin Robbins no added sugar
ice creams (polyols and rounding on small servings explain the gaps).

## What was added

1,446 foods: 671 menu items (Subway 171, The Belgian Waffle Co. 163, KFC 134, Taco Bell 104,
Naturals 81, Baskin Robbins 18), 569 packs from 34 brands, 205 Indian dishes, fruit and drinks,
and one food the brief asked for that nothing had as a loggable food: Rice flakes, dry (poha).

- KFC orders of 2, 3, 4 ... 12 pieces are one food by the piece; where the library already had the
  food (Hot & Crispy, Hot Wings, Boneless Strips) the file's rows were not added.
- Servings: a piece (sub, scoop, taco, waffle, pack) or a named serving (katori, glass, handful)
  plus grams, or ml for drinks (1 g per ml, as for every drink in the library).
- Dishes say "Calculated from a home recipe" on the food's page, like the library's own recipes.
  Missing fibre is shown as a dash, never 0 g (376 rows).

### Actions in the file

| Action                  | Rows  | Done                                                                                                                                                                                       |
| ----------------------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| (none: packs and menus) | 1,291 | 1,240 added, 50 repeats, 1 without values                                                                                                                                                  |
| add_after_review        | 207   | 203 added, 3 already in the library (misal pav, tandoori and Afghani chicken momos), 1 replaced by the table value (ber) and added                                                         |
| hold_for_validation     | 40    | kept out (below)                                                                                                                                                                           |
| update_existing_aliases | 6     | names merged into the existing foods (dal paratha, matar paratha, mulberry, raw egg, egg white, egg yolk)                                                                                  |
| review_existing_match   | 4     | bread poha, homemade full-fat curd and sa rep merged as names (identical values); whole masoor dal added as its own food (120 kcal home-style dal against the databank's 54 kcal thin dal) |

Four rows matched a library name but are different foods and were added: plain toor dal without
tadka, Indian chicken breast curry, ber (Ziziphus mauritiana, not the Chinese jujube) and raw
mango (green, not ripe).

### Held rows

The 40 rows marked hold_for_validation stay out: they are recipe estimates (ker sangri, rabodi,
peanut and raw mango rice, aloo and milk poha, ragi idli, podi, three chivdas, egg white bhurji,
sprouts dishes, low-fat curd, two makhanas with identical numbers, bajra rabdi, chire bhaja,
jhinge posto, banana flower, kopra and gond pak, fruit cream, makhana ladoo, singhara halwa,
Biscoff cheesecake and shake), juices with no published Indian value (mosambi, beetroot, guava,
jamun, ABC, peach iced tea), and fruit estimates (dragon fruit, coconut malai, singhara, elaichi
and nendran banana). The NIN table below was checked for each fruit: it lists none of these.

## Sources used to resolve rows

Gopalan, Rama Sastri and Balasubramanian, _Nutritive Value of Indian Foods_, National Institute of
Nutrition (ICMR), 2004, as tabled by TNAU Agritech:

- Rice flakes: 346 kcal, protein 7 g, fat 1 g, carbs 77 g, fibre 1 g per 100 g.
- Zizyphus (ber): 74 kcal, protein 1 g, fat 0 g, carbs 17 g per 100 g (replaces the file's
  estimate of 63 kcal; fibre not given, shown as a dash).
- Bael 137 kcal and phalsa 72 kcal agree with the file's 136 and 71.5, so those rows stand.

## Audit of the existing library

### Aliases that named a different food (19 names on 14 foods)

Misal pav and usal from Misal (without pav); dal baati churma from Dal baati; batata vada from Vada pav
(Aloo bonda keeps it); lachha paratha from Plain paratha; chivda, aval and avalakki from cooked
Poha (now on Rice flakes, dry); badam milk from Almond milk (badam milk is a sweet dairy drink);
pyaaz kachori from Khasta kachori; basundi from Rabri; gajak from Peanut chikki; milk cake from
Tres leches cake; usal pav and bhaji pav from Sabji pav; fish tikka and machli tikka from Fish
kebab; masala peanut from Peanut masala; chocolate pastry from Chocolate cake. Moong sprouts and
ankurit moong moved from Sprouts chaat to raw moong sprouts.

The foods those names belong to are found by them now: Pyaaz kachori, Gajak, Complete dal baati
churma and Misal pav are their own entries.

### Repeated names (41)

- 20 are the same dish from a second source within about 15% of the calories (for example idli,
  naan, butter chicken, quinoa): the second one is kept by id and left out of search
  (`retired` in `src/data/library/corrections.ts`).
- 6 carry values that cannot be right for the food and are kept by id, out of search: masala vada
  (89 g fat, 4 g carbs per 100 g), khakhra (179 kcal for a dry cracker), plain dosa (381 kcal, dry
  batter), appam (23 g fat, 13 g carbs), boiled egg (45 kcal) and khaman (55 kcal).
- 10 are different recipes of a dish and are renamed so both can be found: Poha, Dhokla, Dal
  makhani, Hot chocolate, Rasgulla, Rasmalai, Sambar, Uttapam, "databank recipe"; Sattu drink,
  thin; Ice cream sandwich, packaged (USDA).
- 7 Starbucks and Pizza Hut names are portions of one menu item; search already shows each once
  and the food page offers the portions.

### Other corrections

- Four Starbucks items whose printed weight cannot hold their own macros (Hazelnut Triangle,
  Parmesan Pesto Swirl, Brownie Cup cake, Pistachio Mawa Croissant) are logged by the piece at the
  menu's numbers, and the two pastries listed as drinks are sweet and snack.
- Syrups, chutneys and spreads on chain menus are a serving, not a cup.
- Four packs whose printed protein, carbs and fat add up to more than the weight (Cadbury 5 Star,
  Alpino Super Bar Cookies n' Cream, two RiteBite Mini Protein Bytes) ask people to check the pack.
- About 50 regional, Hindi and everyday names were added to staples in the right state: arhar,
  toor, tur (raw and boiled pigeon peas), lobia and chawli, moong, urad, matki, masoor and chana
  (raw and boiled), sarson ka tel, mungfali ka tel, til ka tel, nariyal tel, sooji and rava, bajra
  and jowar atta, rajgira, imli, moong sprouts and ankurit moong.

## Still open

- The four packs above need their labels read again.
- USDA entries whose calories do not follow 4/4/9 (139, mostly alcohol, sweeteners, cocoa and
  bran) are USDA's own values and correct: alcohol gives 7 kcal/g and USDA uses food-specific
  factors.
- The 40 held rows need a published value or a weighed recipe.
