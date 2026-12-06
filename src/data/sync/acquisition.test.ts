import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createTestServer, type TestServer } from '@/test/server';

/** Where new members come from (migration 0046). */
let server: TestServer;
let fresh: string;
let old: string;

const visit = (category: string, source: string, landing = '/', referrer = '') =>
  server.asAnon((tx) =>
    tx.query<{ r: boolean }>('select public.record_visit($1, $2, $3, $4, $5, $6) as r', [
      category,
      source,
      '',
      '',
      referrer,
      landing,
    ]),
  );

const setMine = (user: string, category: string, source: string, landing = '/') =>
  server.asUser(user, (tx) =>
    tx.query<{ r: boolean }>('select public.set_my_acquisition($1, $2, $3, $4, $5, $6, $7) as r', [
      category,
      source,
      'bio',
      '',
      '',
      landing,
      '2026-12-01',
    ]),
  );

beforeAll(async () => {
  server = await createTestServer();
  fresh = await server.createUser('acq-new@example.com');
  old = await server.createUser('acq-old@example.com');
  await server.pg.query(
    `update auth.users set created_at = now() - interval '30 days' where id = $1`,
    [old],
  );
}, 30_000);
afterAll(() => server.close());

describe('record_visit', () => {
  it('adds to the day total, for visitors who are not signed in', async () => {
    await visit('organic', 'google');
    await visit('organic', 'google');
    await visit('ai', 'chatgpt', '/guides/indian-food-calorie-counter', 'chatgpt.com');
    const rows = await server.pg.query<{ category: string; visits: number }>(
      'select category, visits from public.acquisition_visits order by category',
    );
    expect(rows.rows).toEqual([
      { category: 'ai', visits: 1 },
      { category: 'organic', visits: 2 },
    ]);
  });

  it('refuses anything the app would never send', async () => {
    for (const [cat, src, landing, ref] of [
      ['direct', 'google', '/', ''],
      ['organic', 'Google Search', '/', ''],
      ['organic', 'google', '/?q=me', ''],
      ['organic', 'google', '/', 'https://evil.example/path'],
      ['organic', 'google', '', ''],
      ['organic', 'x'.repeat(81), '/', ''],
      ['organic', 'google', 'person@example.com', ''],
    ]) {
      expect((await visit(cat!, src!, landing, ref)).rows[0]!.r).toBe(false);
    }
  });

  it('cannot be filled with made-up rows', async () => {
    await server.pg.query(
      `insert into public.acquisition_visits (category, source, landing)
       select 'referral', 'site' || g, '/' from generate_series(1, 2000) g`,
    );
    expect((await visit('referral', 'one-more-site')).rows[0]!.r).toBe(false);
    // An existing row still counts.
    expect((await visit('organic', 'google')).rows[0]!.r).toBe(true);
    await server.pg.query(`delete from public.acquisition_visits where source like 'site%'`);
  });

  it('forgets days older than 400', async () => {
    await server.pg.query(
      `insert into public.acquisition_visits (day, category, source, landing)
       values ((now() at time zone 'utc')::date - 401, 'organic', 'bing', '/')`,
    );
    await visit('social', 'instagram');
    const left = await server.pg.query(
      `select 1 from public.acquisition_visits where source = 'bing'`,
    );
    expect(left.rows).toHaveLength(0);
  });
});

describe('set_my_acquisition', () => {
  it('keeps the first touch of a new account, once', async () => {
    expect((await setMine(fresh, 'social', 'instagram')).rows[0]!.r).toBe(true);
    await setMine(fresh, 'organic', 'google');
    const rows = await server.pg.query<{ category: string; source: string; medium: string }>(
      'select category, source, medium from public.acquisition where user_id = $1',
      [fresh],
    );
    expect(rows.rows).toEqual([{ category: 'social', source: 'instagram', medium: 'bio' }]);
  });

  it('ignores accounts older than 14 days and visitors', async () => {
    expect((await setMine(old, 'organic', 'google')).rows[0]!.r).toBe(false);
    await expect(
      server.asAnon((tx) =>
        tx.query(`select public.set_my_acquisition('organic', 'google', '', '', '', '/', null)`),
      ),
    ).rejects.toThrow();
  });

  it('nobody reads the tables or the report from the app', async () => {
    for (const sql of [
      'select * from public.acquisition',
      'select * from public.acquisition_visits',
      'select * from public.acquisition_report(30)',
    ]) {
      const asMember = await server.asUser(fresh, (tx) => tx.query(sql).catch((e: Error) => e));
      expect(asMember).toBeInstanceOf(Error);
      const asVisitor = await server.asAnon((tx) => tx.query(sql).catch((e: Error) => e));
      expect(asVisitor).toBeInstanceOf(Error);
    }
  });
});

describe('acquisition_report', () => {
  it('joins visits with sign-ups, activation and payment', async () => {
    const paid = await server.createUser('acq-paid@example.com');
    await setMine(paid, 'social', 'instagram');
    await server.pg
      .query(
        `insert into public.food_logs (id, user_id, date, meal, food_id, food_name, amount, unit,
         grams, kcal, protein_g, carbs_g, fat_g, created_at, updated_at)
       values (gen_random_uuid(), $1, current_date, 'lunch', 'roti', 'Roti', 2, 'piece', 80,
         240, 8, 40, 6, now(), now())`,
        [paid],
      )
      .catch(async () => {
        // Columns differ between releases: a finished workout activates just the same.
        await server.pg.query(
          `insert into public.workouts (id, user_id, name, status, started_at, ended_at, time_zone,
           created_at, updated_at)
         values (gen_random_uuid(), $1, 'Push', 'completed', now(), now(), 'Asia/Kolkata', now(), now())`,
          [paid],
        );
      });
    await server.pg.query(
      `insert into public.billing_orders (id, user_id, plan, amount_inr, status, paid_at)
       values ('order_test_acq', $1, 'monthly', 149, 'paid', now())`,
      [paid],
    );
    await visit('social', 'instagram');
    const rows = await server.pg.query<Record<string, unknown>>(
      `select category, source, landing, visits::int, signups::int, activated::int, paid::int,
              signup_to_paid_pct::float as paid_pct
         from public.acquisition_report(30) where source = 'instagram'`,
    );
    expect(rows.rows).toEqual([
      {
        category: 'social',
        source: 'instagram',
        landing: '/',
        visits: 2,
        signups: 2,
        activated: 1,
        paid: 1,
        paid_pct: 50,
      },
    ]);
  });

  it('every query in docs/admin-acquisition.md runs', async () => {
    const guide = readFileSync(join(process.cwd(), 'docs', 'admin-acquisition.md'), 'utf8');
    const blocks = [...guide.matchAll(/```sql\n([\s\S]*?)```/g)].map((m) => m[1]!);
    expect(blocks.length).toBe(4);
    for (const sql of blocks) await server.pg.query(sql);
  });
});
