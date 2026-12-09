import { getFlags, PAUSED } from './flags';
import { supabase } from '@/data/sync/supabase';
import type { Food } from '@/domain/nutrition/calc';
import type { DietType } from '@/domain/nutrition/types';
import {
  FOOD_LIMITS,
  LABEL_LIMITS,
  PHOTO_LIMITS,
  PHOTOS_PER_DAY,
  type FoodItem,
  type LabelReading,
} from '../../supabase/functions/_shared/coach.ts';

/**
 * AI food logging (Pro): the person says what they ate, Macrotrophy AI splits it into foods with
 * weights and nutrients (looking up brands and restaurant items on the web), and the server
 * checks every item before it comes back. Nothing is stored on the server.
 */

export type { FoodItem, LabelReading };
export { FOOD_LIMITS, PHOTO_LIMITS, PHOTOS_PER_DAY };

export class FoodAiError extends Error {
  constructor(
    message: string,
    readonly code: string,
    /** A trial member at a limit: the screen offers the Pro page (higher limits, December 2026). */
    readonly upgrade = false,
  ) {
    super(message);
  }
}

export const AI_TIMEOUT_MS = 30_000;

async function invoke(body: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!supabase)
    throw new FoodAiError('Accounts are not set up in this version of the app.', 'off');
  const f = getFlags();
  const photo =
    body.kind === 'food_photo' || body.kind === 'food_label' || body.kind === 'food_menu';
  if (body.kind !== 'warm' && !(photo ? f.ai_photo : f.ai_food))
    throw new FoodAiError(PAUSED, 'paused');
  // Never "Thinking" forever (batch 10, D7): 30 s, then a plain message.
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new FoodAiError('That took too long. Try again.', 'timeout'));
    }, AI_TIMEOUT_MS);
  });
  let result: Awaited<ReturnType<NonNullable<typeof supabase>['functions']['invoke']>>;
  try {
    result = await Promise.race([
      supabase.functions.invoke('coach', { body, signal: controller.signal }),
      timeout,
    ]);
  } finally {
    clearTimeout(timer);
  }
  const { data, error } = result;
  if (error) {
    let message = 'Macrotrophy AI could not be reached. Check your connection and try again.';
    let code = 'network';
    let upgrade = false;
    try {
      const ctx = (error as { context?: Response }).context;
      const json = ctx
        ? ((await ctx.json()) as { error?: string; code?: string; upgrade?: boolean })
        : null;
      if (json?.error) message = json.error;
      if (json?.code) code = json.code;
      upgrade = json?.upgrade === true;
    } catch {
      // Keep the general message.
    }
    throw new FoodAiError(message, code, upgrade);
  }
  return (data ?? {}) as Record<string, unknown>;
}

export async function askFoodLog(text: string, diet: DietType | null): Promise<FoodItem[]> {
  const data = await invoke({
    kind: 'food',
    text: text.trim().slice(0, FOOD_LIMITS.text),
    diet: diet ?? '',
  });
  return Array.isArray(data.items) ? (data.items as FoodItem[]) : [];
}

/**
 * Sends one photo (already resized on the phone) with an optional note. The server checks Pro
 * and today's allowance, and returns checked foods and how many photos are left today.
 */
export async function askFoodPhoto(input: {
  image: string;
  mime: string;
  note: string;
  diet: DietType | null;
  known: string[];
}): Promise<{ items: FoodItem[]; left: number | null }> {
  const data = await invoke({
    kind: 'food_photo',
    image: input.image,
    mime: input.mime,
    note: input.note.trim().slice(0, PHOTO_LIMITS.note),
    diet: input.diet ?? '',
    known: input.known.slice(0, PHOTO_LIMITS.known),
  });
  return {
    items: Array.isArray(data.items) ? (data.items as FoodItem[]) : [],
    left: typeof data.left === 'number' ? data.left : null,
  };
}

/** Sends a photo of a nutrition label; the server reads it (and only reads it). */
export async function askFoodLabel(input: {
  image: string;
  mime: string;
}): Promise<{ label: LabelReading; left: number | null }> {
  if (input.image.length > LABEL_LIMITS.base64)
    throw new FoodAiError('That photo is too large. Try again a little further away.', 'too_large');
  const data = await invoke({ kind: 'food_label', image: input.image, mime: input.mime });
  return {
    label: data.label as LabelReading,
    left: typeof data.left === 'number' ? data.left : null,
  };
}

/**
 * Sends a photo of a menu; the server returns the dish names printed on it and nothing else.
 * The numbers come from the food library on the phone.
 */
export async function askFoodMenu(input: {
  image: string;
  mime: string;
}): Promise<{ dishes: string[]; left: number | null }> {
  if (input.image.length > LABEL_LIMITS.base64)
    throw new FoodAiError('That photo is too large. Try again a little further away.', 'too_large');
  let data: Record<string, unknown>;
  try {
    data = await invoke({ kind: 'food_menu', image: input.image, mime: input.mime });
  } catch (e) {
    // A server from before menus were added does not know the request.
    if (
      e instanceof FoodAiError &&
      e.code === 'bad_request' &&
      /request could not be read/i.test(e.message)
    )
      throw new FoodAiError(
        'Reading menus is being set up. Search for the dish for now.',
        'not_configured',
      );
    throw e;
  }
  return {
    dishes: Array.isArray(data.dishes)
      ? data.dishes.filter((d): d is string => typeof d === 'string').slice(0, 40)
      : [],
    left: typeof data.left === 'number' ? data.left : null,
  };
}

const newId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

/**
 * A food made from one AI item, measured as the portion the person ate ("1 serving" is that
 * many grams), so it can be adjusted on the plate like any other food.
 */
export function foodFromItem(item: FoodItem): Food {
  const per = (v: number) => Math.round((v / item.grams) * 1000) / 10;
  return {
    id: `ai-${newId()}`,
    name: item.name,
    aliases: [],
    category: 'basic',
    region: 'all',
    meals: ['breakfast', 'lunch', 'snacks', 'dinner'],
    diet: item.diet,
    jain: false,
    per100: {
      kcal: Math.min(900, per(item.kcal)),
      proteinG: per(item.proteinG),
      carbsG: per(item.carbsG),
      fatG: per(item.fatG),
      fibreG: per(item.fibreG),
    },
    fatPer100: null,
    units: ['serving', 'g'],
    defaultAmount: 1,
    density: 1,
    pieceG: null,
    pieceName: null,
    servingG: item.grams,
    source: 'ai',
    recipe: null,
    ai: {
      basis: item.basis,
      ref: item.ref,
      portion: item.portion,
      ...(item.confidence ? { confidence: item.confidence } : {}),
    },
  };
}

/** The numbers a person sets for one food on the AI screen, for the portion they ate. */
export interface EditedNumbers {
  grams: number;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fibreG: number;
}

/**
 * A food with the person's own numbers for the amount they ate: logged as "1 serving" of that
 * many grams, marked as theirs, and adjustable on the plate like any other food.
 */
/** Numbers for a portion counted in servings, when no gram weight is known. */
export type ServingNumbers = Omit<EditedNumbers, 'grams'> & { grams: null; servings: number };

export function editedPortion(
  name: string,
  diet: Food['diet'],
  n: EditedNumbers | ServingNumbers,
  basis: 'yours' | 'label' = 'yours',
  ref = 'Your numbers',
): {
  food: Food;
  unit: 'serving';
  amount: number;
  size: null;
  oilLevel: null;
} {
  if (n.grams === null) {
    // No weight on the pack: one serving is the unit, with the label's per-serving numbers,
    // and the amount is the servings they ate. The serving's weight is only bookkeeping, set so
    // the numbers per 100 g stay inside the library's limits; it is never shown as grams.
    const servings = n.servings > 0 ? n.servings : 1;
    const each = (v: number) => Math.round((v / servings) * 10) / 10;
    const kcal = Math.round(n.kcal / servings);
    const macroG = each(n.proteinG) + each(n.carbsG) + each(n.fatG) + each(n.fibreG);
    const nominalG = Math.max(100, Math.ceil(kcal / 8), Math.ceil(macroG));
    const food = foodFromItem({
      name,
      portion: '1 serving',
      grams: nominalG,
      kcal,
      proteinG: each(n.proteinG),
      carbsG: each(n.carbsG),
      fatG: each(n.fatG),
      fibreG: each(n.fibreG),
      diet: diet === 'egg' || diet === 'nonveg' ? diet : 'veg',
      basis,
      ref,
    });
    return { food, unit: 'serving', amount: servings, size: null, oilLevel: null };
  }
  const food = foodFromItem({
    name,
    portion: `${Math.round(n.grams)} g`,
    grams: Math.round(n.grams),
    kcal: Math.round(n.kcal),
    proteinG: n.proteinG,
    carbsG: n.carbsG,
    fatG: n.fatG,
    fibreG: n.fibreG,
    diet: diet === 'egg' || diet === 'nonveg' ? diet : 'veg',
    basis,
    ref,
  });
  return { food, unit: 'serving', amount: 1, size: null, oilLevel: null };
}
