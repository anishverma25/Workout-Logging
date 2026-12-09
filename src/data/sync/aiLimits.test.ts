import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestServer, type TestServer } from '@/test/server';

/** Migration 0048 on real Postgres: AI limits by plan, the search cache, the member's counts. */
let server: TestServer;
beforeAll(async () => {
  server = await createTestServer();
});
afterAll(() => server.close());

const asService = async <T>(sql: string, params: unknown[] = []) =>
  server.pg.transaction(async (tx) => {
    await tx.exec('set local role service_role');
    return (await tx.query<{ r: T }>(sql, params)).rows[0]!.r;
  });
const claim = (user: string, kind: string, tier: string) =>
  asService<number>('select public.ai_claim($1, $2, $3) as r', [user, kind, tier]);
const myLimits = (user: string) =>
  server.asUser(
    user,
    async (tx) =>
      (
        await tx.query<{
          r: {
            tier: string;
            limits: Record<string, Record<string, number>>;
            used: Record<string, number>;
          };
        }>('select public.get_my_ai_limits() as r')
      ).rows[0]!.r,
  );
const endEarlyAccess = () =>
  server.pg.exec(`update public.app_settings set early_access_ended_at = now() - interval '1 day'`);

describe('AI limits by plan (0048)', () => {
  it('trial and paid caps come from ai_limits, kind by kind', async () => {
    const user = await server.createUser('ai-tier@example.com');
    const trial = { chat: 20, food: 8, photo: 4, snap: 1, search: 2 };
    for (const [kind, cap] of Object.entries(trial)) {
      let left = -9;
      for (let i = 0; i < cap; i++) left = await claim(user, kind, 'trial');
      expect(left, kind).toBe(0);
      expect(await claim(user, kind, 'trial'), kind).toBe(-1);
    }
    // The same day on paid limits (upgraded during the day): more of each, counted from the same uses.
    expect(await claim(user, 'photo', 'paid')).toBe(10 - 5);
    expect(await claim(user, 'snap', 'paid')).toBe(3 - 2);
  });

  it('the owner changes a limit with one update, and unknown tiers or kinds are refused', async () => {
    const user = await server.createUser('ai-setting@example.com');
    await server.pg.exec(
      `update public.app_settings set ai_limits = jsonb_set(ai_limits, '{trial,photo}', '1')`,
    );
    expect(await claim(user, 'photo', 'trial')).toBe(0);
    expect(await claim(user, 'photo', 'trial')).toBe(-1);
    await server.pg.exec(
      `update public.app_settings set ai_limits = jsonb_set(ai_limits, '{trial,photo}', '4')`,
    );
    expect(await claim(user, 'photo', 'trial')).toBe(2);
    await expect(claim(user, 'photo', 'free')).rejects.toThrow();
    await expect(claim(user, 'video', 'paid')).rejects.toThrow();
  });

  it('snap and search never count towards the app budget', async () => {
    const user = await server.createUser('ai-budget-parts@example.com');
    await server.pg.exec('update public.app_settings set ai_daily_budget = 0');
    expect(await claim(user, 'snap', 'paid')).toBe(2);
    expect(await claim(user, 'search', 'paid')).toBe(4);
    expect(await claim(user, 'chat', 'paid')).toBe(-2);
    await server.pg.exec('update public.app_settings set ai_daily_budget = 3000');
  });

  it('members never claim for themselves, and the cache is the service role only', async () => {
    const user = await server.createUser('ai-member@example.com');
    for (const sql of [
      `select public.ai_claim('${user}', 'chat', 'paid')`,
      `select public.ai_cap('paid', 'chat')`,
      `select * from public.food_search_cache`,
      `insert into public.food_search_cache (product_key, items) values ('amul lassi', '[]')`,
    ])
      await expect(
        server.asUser(user, (tx) => tx.query(sql)),
        sql,
      ).rejects.toThrow();
    await asService(
      `insert into public.food_search_cache (product_key, items) values ('amul lassi 250 ml', '[]') returning 1 as r`,
    );
  });

  it('get_my_ai_limits: tier, limits and today’s uses, judged on the server', async () => {
    await endEarlyAccess();
    const user = await server.createUser('ai-mine@example.com');
    await claim(user, 'photo', 'trial');
    let me = await myLimits(user);
    expect(me.tier).toBe('trial');
    expect(me.limits.trial!.photo).toBe(4);
    expect(me.used.photo).toBe(1);
    // A Pro end date in the future (paid, gifted or the reward) makes it paid, even during the trial.
    await server.pg.exec(
      `update public.subscriptions set pro_started_at = now() + interval '5 days', pro_expires_at = now() + interval '35 days' where user_id = '${user}'`,
    );
    me = await myLimits(user);
    expect(me.tier).toBe('paid');
  });
});
