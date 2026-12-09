import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AI_PHOTOS_PER_DAY } from '@/domain/entitlement/limits';
import {
  AI_LIMITS,
  aiTier,
  cacheKey,
  handleCoach,
  limitMessage,
  needsSearch,
  readLimits,
  type AiCount,
  type AiTier,
  type CoachDeps,
  type GenerateOptions,
} from '../../../supabase/functions/_shared/coach';

/** AI limits by plan (December 2026, Project doc claude/ai-limits-plan.md, migration 0048). */

const NOW = new Date('2026-12-10T12:00:00Z');
const at = (h: number) => new Date(NOW.getTime() + h * 3_600_000).toISOString();
const row = (over: Record<string, unknown>) => ({
  status: 'trialing',
  trial_started_at: at(-100),
  trial_expires_at: at(200),
  pro_started_at: null,
  pro_expires_at: null,
  server_now: NOW.toISOString(),
  early_access: false,
  ...over,
});

describe('aiTier', () => {
  it.each([
    ['trial', row({}), 'trial'],
    [
      'paid',
      row({
        status: 'active',
        trial_expires_at: at(-500),
        pro_started_at: at(-10),
        pro_expires_at: at(700),
      }),
      'paid',
    ],
    [
      'gifted Pro (no payment)',
      row({ trial_expires_at: at(-500), pro_expires_at: at(300) }),
      'paid',
    ],
    [
      'the Community 30-day reward',
      row({ trial_expires_at: at(-500), pro_started_at: at(-1), pro_expires_at: at(719) }),
      'paid',
    ],
    ['coaching member', row({ trial_expires_at: at(-500), coaching_expires_at: at(100) }), 'paid'],
    ['early access', row({ trial_expires_at: at(-500), early_access: true }), 'paid'],
    [
      'paid during the trial (Pro starts later)',
      row({ pro_started_at: at(150), pro_expires_at: at(900) }),
      'paid',
    ],
    ['trial over', row({ status: 'expired', trial_expires_at: at(-1) }), null],
    ['Pro over', row({ trial_expires_at: at(-500), pro_expires_at: at(-2) }), null],
    [
      'revoked',
      row({
        status: 'revoked',
        trial_expires_at: at(-5),
        early_access: true,
        pro_expires_at: at(700),
      }),
      null,
    ],
    ['nothing', null, null],
  ])('%s', (_name, raw, tier) => {
    expect(aiTier(raw)).toBe(tier);
  });
});

describe('limits', () => {
  it('the defaults are the numbers migration 0048 writes', () => {
    const sql = readFileSync('supabase/migrations/20261210000048_ai_limits_by_plan.sql', 'utf8');
    const json = /default\s+'(\{[\s\S]*?\})'::jsonb/.exec(sql)![1]!;
    expect(JSON.parse(json)).toEqual(AI_LIMITS);
  });

  it('the public photo number is the paid limit', () => {
    expect(AI_PHOTOS_PER_DAY).toBe(AI_LIMITS.paid.photo);
  });

  it('reads the owner’s setting, keeping defaults for anything missing or odd', () => {
    const l = readLimits({ trial: { photo: 6, chat: -1 }, paid: { food: 'x' } });
    expect(l.trial.photo).toBe(6);
    expect(l.trial.chat).toBe(AI_LIMITS.trial.chat);
    expect(l.paid.food).toBe(AI_LIMITS.paid.food);
    expect(readLimits(null)).toEqual(AI_LIMITS);
  });

  it('trial members are told, with real numbers, what Pro gets; paid members that it resets', () => {
    const t = limitMessage('photo', 'trial', AI_LIMITS, 'Type or say the meal instead.');
    expect(t).toMatchObject({ code: 'photo_limit', upgrade: true });
    expect(t.error).toContain('today’s 4 photos on your trial');
    expect(t.error).toContain('Pro members get 10 a day, with 3 on our most accurate model');
    expect(limitMessage('food', 'trial', AI_LIMITS, '').error).toContain(
      'Pro members get 25 a day',
    );
    expect(limitMessage('chat', 'trial', AI_LIMITS, '').error).toContain(
      'Pro members get 60 a day',
    );
    const p = limitMessage('photo', 'paid', AI_LIMITS, '');
    expect(p.upgrade).toBeUndefined();
    expect(p.error).toContain('More tomorrow');
    for (const m of [t, p]) expect(m.error).not.toMatch(/—/);
  });
});

describe('needsSearch: only for a specific product', () => {
  const NO = [
    '2 roti and dal',
    '4 eggs',
    'chicken curry with rice',
    '1 katori rajma chawal',
    'aloo paratha with curd',
    'poha',
    '2 idli 1 vada sambar',
    'dal makhani and 3 butter naan',
    'paneer bhurji 150 g',
    'half plate biryani',
    '250 ml milk',
    'banana and 10 almonds',
    'masala dosa',
    'do roti aur sabzi',
    'ek katori dahi',
    'chai with 2 marie biscuits at home',
    'oats with milk and honey',
    'grilled chicken breast 200g',
    'sprouts chaat',
    'protein 30 g, 400 kcal sandwich',
    'homemade rajma, about 500 calories',
    'khichdi',
    'fish curry and rice',
  ];
  const YES = [
    '1 Amul protein lassi',
    'amul kool',
    'Haldiram aloo bhujia 1 packet',
    'a McDonald’s McAloo Tikki burger',
    'mcaloo tikki from McDonalds',
    'KFC zinger',
    'Domino’s farmhouse medium',
    'Starbucks java chip frappuccino tall',
    'yoga bar protein bar',
    '1 scoop whey',
    'MuscleBlaze whey 1 scoop',
    'a can of red bull',
    'paneer tikka at Barbeque Nation',
    'sandwich from Subway',
    'maggi 1 packet',
    'the whole truth protein bar',
    'dark fantasy 4 biscuits',
    'thums up 300 ml bottle',
    'epigamia greek yogurt',
    'veg thali from Saravana Bhavan',
  ];
  it.each(NO)('no search: %s', (t) => expect(needsSearch(t)).toBe(false));
  it.each(YES)('search: %s', (t) => expect(needsSearch(t)).toBe(true));
});

describe('photos and search by tier, end to end', () => {
  const item = {
    name: 'Aloo paratha',
    portion: '2 parathas',
    grams: 200,
    kcal: 520,
    protein_g: 11,
    carbs_g: 64,
    fat_g: 24,
    fibre_g: 5,
    diet: 'veg',
    basis: 'web',
    ref: 'Haldiram pack',
  };
  const image = btoa('not really a jpeg but base64');

  function deps(sub: unknown, caps: Record<AiTier, Partial<Record<AiCount, number>>>) {
    const used: Record<string, number> = {};
    const options: GenerateOptions[] = [];
    const released: AiCount[] = [];
    const cache = new Map<string, { items: unknown; checkedAt: string }>();
    let calls = 0;
    const d: CoachDeps = {
      subscription: async () => sub,
      providers: [
        {
          name: 'claude',
          async generate(_system, _messages, o) {
            calls++;
            options.push(o ?? {});
            o?.onSearch?.(!!o.search);
            return JSON.stringify([item]);
          },
        },
      ],
      quota: {
        async claim(kind, tier) {
          const cap = caps[tier][kind] ?? 99;
          const n = (used[kind] ?? 0) + 1;
          if (n > cap) return -1;
          used[kind] = n;
          return cap - n;
        },
        async release(kind) {
          released.push(kind);
          used[kind] = Math.max(0, (used[kind] ?? 0) - 1);
        },
      },
      cache: {
        get: async (k) => cache.get(k) ?? null,
        put: async (k, items) => {
          cache.set(k, { items, checkedAt: new Date().toISOString() });
        },
      },
    };
    return { d, options, released, cache, calls: () => calls };
  }

  it('trial: the 1st plate photo on the accurate model, then the lighter one, then the limit', async () => {
    const t = deps(row({}), { trial: AI_LIMITS.trial, paid: AI_LIMITS.paid });
    const purposes: string[] = [];
    for (let i = 0; i < 5; i++) {
      const r = await handleCoach(t.d, { kind: 'food_photo', image });
      if (r.status === 200) purposes.push(t.options.at(-1)!.purpose!);
      else {
        expect(r.status).toBe(429);
        expect(r.body).toMatchObject({ code: 'photo_limit', upgrade: true });
      }
    }
    expect(purposes).toEqual(['photo', 'photo_lite', 'photo_lite', 'photo_lite']);
  });

  it('paid: the first 3 plate photos on the accurate model, 10 in all', async () => {
    const p = deps(row({ trial_expires_at: at(-500), pro_expires_at: at(300) }), {
      trial: AI_LIMITS.trial,
      paid: AI_LIMITS.paid,
    });
    const purposes: string[] = [];
    let last = 0;
    for (let i = 0; i < 12; i++) {
      const r = await handleCoach(p.d, { kind: 'food_photo', image });
      last = r.status;
      if (r.status === 200) purposes.push(p.options.at(-1)!.purpose!);
    }
    expect(purposes.slice(0, 4)).toEqual(['photo', 'photo', 'photo', 'photo_lite']);
    expect(purposes).toHaveLength(10);
    expect(last).toBe(429);
  });

  it('search runs within the day’s allowance, then answers without one; a hit skips the AI', async () => {
    const t = deps(row({}), { trial: { ...AI_LIMITS.trial, food: 99 }, paid: AI_LIMITS.paid });
    const asks = ['1 Haldiram bhujia packet', '1 Amul kool', 'KFC zinger'];
    for (const text of asks) await handleCoach(t.d, { kind: 'food', text });
    expect(t.options.map((o) => o.search)).toEqual([true, true, false]);
    // Home food never searches and never claims a search.
    await handleCoach(t.d, { kind: 'food', text: '2 roti and dal' });
    expect(t.options.at(-1)!.search).toBe(false);
    // The same product again comes from the cache: no AI call at all.
    const before = t.calls();
    const r = await handleCoach(t.d, { kind: 'food', text: '1 Haldiram bhujia packet' });
    expect(r.status).toBe(200);
    expect(t.calls()).toBe(before);
    // The cache keeps product words and numbers only.
    expect([...t.cache.keys()]).toEqual([
      cacheKey('1 Haldiram bhujia packet'),
      cacheKey('1 Amul kool'),
    ]);
    expect(JSON.stringify([...t.cache.values()])).not.toMatch(/user|email|@/);
  });

  it('typed numbers are never cached for others', async () => {
    const t = deps(row({}), { trial: AI_LIMITS.trial, paid: AI_LIMITS.paid });
    await handleCoach(t.d, { kind: 'food', text: 'Amul lassi, 180 kcal' });
    expect(t.cache.size).toBe(0);
  });
});
