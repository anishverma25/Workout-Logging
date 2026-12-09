import { describe, expect, it } from 'vitest';
import { AI_LIMITS } from '../../supabase/functions/_shared/coach';
import { leftLine, leftToday, parseAiLimits } from './aiLimits';

const raw = (tier: string, used: Record<string, number> = {}) => ({
  tier,
  limits: AI_LIMITS,
  used,
  day: '2026-12-10',
});

describe('AI limits on the screens', () => {
  it('shows what is left today from the server’s numbers', () => {
    expect(leftLine(parseAiLimits(raw('trial', { photo: 2 })), 'photo')).toBe(
      '2 of 4 photos left today',
    );
    expect(leftLine(parseAiLimits(raw('paid', { food: 30 })), 'food')).toBe(
      '0 of 25 Ask AI answers left today',
    );
    expect(leftToday(parseAiLimits(raw('free')), 'chat')).toBeNull();
  });

  it('shows nothing when the answer is missing or odd (never a guess)', () => {
    expect(parseAiLimits(null)).toBeNull();
    expect(parseAiLimits({ tier: 'trial', limits: { trial: { photo: 4 } } })).toBeNull();
    expect(parseAiLimits(raw('gold'))).toBeNull();
    expect(leftLine(null, 'photo')).toBeNull();
  });
});
