import type { Food } from '@/domain/nutrition/calc';
import type { Meal } from '@/domain/nutrition/types';
import { BRAND_ALIASES } from '../branded/index';
import { CHAIN_ALIASES } from '../chains/index';

/**
 * Food additions, December 2026 (docs/food-additions.md): branded packs, chain menus (KFC,
 * Subway, Taco Bell, The Belgian Waffle Co., Naturals, Baskin Robbins) and Indian dishes from
 * the owner's file, written by scripts/food-additions/build.py after checking each row:
 * values present, possible, 4/4/9 within 15% (printed labels kept as printed and flagged),
 * diet against the name, servings against the per-100 values, and no repeat of a library food.
 */
export interface AdditionRow {
  id: string;
  name: string;
  brand: string | null;
  category: Food['category'];
  region: Food['region'];
  diet: Food['diet'];
  jain: boolean;
  source: Food['source'];
  /** Per 100 g, or per 100 ml when `ml`. */
  kcal: number;
  p: number;
  c: number;
  f: number;
  /** null: the source does not give it (shown as a dash, never 0 g). */
  fibre: number | null;
  units: Food['units'];
  amount: number;
  pieceG: number | null;
  piece: [string, string] | null;
  servingG: number | null;
  servingName: [string, string] | null;
  ml: boolean;
  aliases: string[];
  /** The source's servings that agree with the per-100 values, for reference. */
  servings: [string, number][];
  /** Printed calories differ from 4/4/9 of the printed macros by over 15%: kept as printed. */
  printed: boolean;
  /** An estimate the source made without a recipe or a table. */
  estimate: boolean;
  note: string | null;
}

/** Other names people type for the brands that are new with this file. */
export const NEW_BRAND_ALIASES: Record<string, string[]> = {
  KFC: ['kentucky'],
  'Taco Bell': ['tacobell'],
  'The Belgian Waffle Co.': ['belgian waffle', 'bwc', 'waffle co'],
  Naturals: ['natural ice cream', 'naturals ice cream'],
  'Baskin Robbins': ['baskin', 'baskin robins', 'baskinrobbins'],
  "Haldiram's": ['haldiram', 'haldirams'],
  'iD Fresh': ['id fresh', 'idfresh'],
  'ITC Master Chef': ['itc', 'master chef', 'masterchef'],
  "Kellogg's": ['kelloggs', 'kellogg'],
  McCain: ['mc cain'],
  "Lay's": ['lays'],
  "Venky's": ['venkys'],
  "Ching's Secret": ['chings', 'ching'],
  "Kwality Wall's": ['kwality walls', 'kwality'],
  'Balaji Wafers': ['balaji'],
  'Sunfeast YiPPee!': ['yippee', 'sunfeast yippee'],
  Nescafé: ['nescafe'],
};

const ALL: Meal[] = ['breakfast', 'lunch', 'snacks', 'dinner'];
const MEALS: Partial<Record<Food['category'], Meal[]>> = {
  breakfast: ['breakfast', 'snacks'],
  snack: ['snacks', 'breakfast'],
  sweet: ['snacks', 'dinner'],
  drink: ['breakfast', 'snacks'],
};

export function fromAddition(r: AdditionRow): Food {
  const brandAliases = r.brand
    ? (BRAND_ALIASES[r.brand] ?? CHAIN_ALIASES[r.brand] ?? NEW_BRAND_ALIASES[r.brand] ?? [])
    : [];
  return {
    id: r.id,
    name: r.name,
    aliases: [...r.aliases, ...brandAliases],
    ...(r.brand ? { brand: r.brand } : {}),
    category: r.category,
    region: r.region,
    meals: MEALS[r.category] ?? ALL,
    diet: r.diet,
    jain: r.jain,
    // ml is taken as g at 1 g/ml, as every drink in the library is.
    per100: { kcal: r.kcal, proteinG: r.p, carbsG: r.c, fatG: r.f, fibreG: r.fibre ?? 0 },
    fatPer100: null,
    units: r.units,
    defaultAmount: r.amount,
    density: 1,
    pieceG: r.pieceG,
    pieceName: r.piece,
    servingG: r.servingG,
    ...(r.servingName ? { servingName: r.servingName } : {}),
    source: r.source,
    recipe: null,
    ...(r.fibre === null ? { fibreUnknown: true } : {}),
    ...(r.printed ? { printedKcal: true } : {}),
    ...(r.estimate
      ? {
          check: {
            kind: 'estimate' as const,
            note: 'Estimated by the source, not weighed.',
          },
        }
      : {}),
  };
}
