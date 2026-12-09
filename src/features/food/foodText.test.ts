import { describe, expect, it } from 'vitest';
import { FOODS } from '@/data/library/foods';
import type { Food } from '@/domain/nutrition/calc';
import { pieceNamesFood } from './foodText';

const food = (name: string, pieceName: [string, string] | null) =>
  ({ ...FOODS[0]!, name, pieceName }) as Food;

describe('plate chips', () => {
  it('drop the name only when the piece already says it', () => {
    expect(pieceNamesFood(food('Roti', ['roti', 'rotis']), 'piece')).toBe(true);
    expect(pieceNamesFood(food('Boiled egg', ['egg', 'eggs']), 'piece')).toBe(true);
    expect(pieceNamesFood(food('KFC Hot & Crispy Leg', ['leg piece', 'leg pieces']), 'piece')).toBe(
      false,
    );
    expect(pieceNamesFood(food('Pyaaz kachori', ['piece', 'pieces']), 'piece')).toBe(false);
    expect(pieceNamesFood(food("Domino's Margherita pizza", ['slice', 'slices']), 'piece')).toBe(
      false,
    );
    expect(pieceNamesFood(food('Roti', ['roti', 'rotis']), 'g')).toBe(false);
    expect(pieceNamesFood(food('Dal', ['serving', 'servings']), 'piece')).toBe(false);
  });
});
