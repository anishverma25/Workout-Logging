import { z } from 'zod';
import { RecipeLineRecord } from '@/domain/models/schemas';
import type { RecipeLine } from '@/domain/nutrition/recipe';

/**
 * The recipe being built, kept in this tab while the builder is open (December 2026): a phone
 * that suspends the app, or a reload, never loses the ingredients typed so far. Cleared on save
 * and on discard. sessionStorage can be missing or full; then the builder simply has no draft.
 */
export interface RecipeDraft {
  name: string;
  lines: RecipeLine[];
  servings: number;
  cookedG: number | null;
}

const Draft = z.object({
  v: z.literal(1),
  name: z.string().max(200),
  lines: z.array(RecipeLineRecord).max(60),
  servings: z.number().int().min(1).max(50),
  cookedG: z.number().positive().nullable(),
});

const keyFor = (recipeId: string | null) => `overload.recipe-draft.${recipeId ?? 'new'}`;

export function loadDraft(recipeId: string | null): RecipeDraft | null {
  try {
    const raw = sessionStorage.getItem(keyFor(recipeId));
    if (!raw) return null;
    const parsed = Draft.safeParse(JSON.parse(raw));
    if (!parsed.success) return null;
    const { name, lines, servings, cookedG } = parsed.data;
    return { name, lines: lines as RecipeLine[], servings, cookedG };
  } catch {
    return null;
  }
}

export function saveDraft(recipeId: string | null, draft: RecipeDraft): void {
  try {
    sessionStorage.setItem(keyFor(recipeId), JSON.stringify({ v: 1, ...draft }));
  } catch {
    // No room or no storage: the builder still works, only without a draft.
  }
}

export function clearDraft(recipeId: string | null): void {
  try {
    sessionStorage.removeItem(keyFor(recipeId));
  } catch {
    // Nothing to clear.
  }
}

/** Two drafts are the same recipe (to know whether there is anything to lose). */
export function sameDraft(a: RecipeDraft, b: RecipeDraft): boolean {
  return (
    a.name.trim() === b.name.trim() &&
    a.servings === b.servings &&
    a.cookedG === b.cookedG &&
    JSON.stringify(a.lines) === JSON.stringify(b.lines)
  );
}
