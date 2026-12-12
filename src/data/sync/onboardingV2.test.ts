import { createTestServer, type TestServer } from '@/test/server';

/** Onboarding v2, planned food on the leaderboards and store-review moderation (migration 0049). */
let server: TestServer;
const uuid = () => crypto.randomUUID();

const as = <T>(userId: string, sql: string, params: unknown[] = []) =>
  server
    .asUser(userId, (tx) => tx.query<{ r: T }>(`select ${sql} as r`, params))
    .then((res) => res.rows[0]!.r);

const anonEvent = (session: string, step: string, variant = 'b') =>
  server
    .asAnon((tx) =>
      tx.query<{ r: boolean }>('select public.record_onboarding_event($1, $2, $3, $4, $5) as r', [
        session,
        step,
        variant,
        'web',
        'ui-27',
      ]),
    )
    .then((res) => res.rows[0]!.r);

const fails = (p: Promise<unknown>) =>
  p.then(
    () => '',
    (e: Error) => e.message,
  );

async function user(email: string, days = 0) {
  const id = await server.createUser(email);
  await server.pg.query(
    `update auth.users set email_confirmed_at = now(), created_at = now() - make_interval(days => $2) where id = $1`,
    [id, days],
  );
  return id;
}

beforeAll(async () => {
  server = await createTestServer();
}, 120_000);
afterAll(() => server.close());

describe('onboarding steps', () => {
  it('records allowed step names before sign-in, and nothing else', async () => {
    const s = uuid();
    expect(await anonEvent(s, 'welcome_new')).toBe(true);
    expect(await anonEvent(s, 'ob_goal')).toBe(true);
    expect(await anonEvent(s, 'goal=lose fat')).toBe(false);
    expect(await anonEvent(s, 'ob_goal', 'z')).toBe(false);
    const rows = await server.pg.query<{ step: string; user_id: string | null }>(
      'select step, user_id from public.onboarding_events where session_id = $1 order by id',
      [s],
    );
    expect(rows.rows).toEqual([
      { step: 'welcome_new', user_id: null },
      { step: 'ob_goal', user_id: null },
    ]);
  });

  it('caps one session at 120 rows', async () => {
    const s = uuid();
    for (let i = 0; i < 120; i++) await anonEvent(s, 'ob_goal');
    expect(await anonEvent(s, 'ob_why')).toBe(false);
  });

  it('cannot be read by visitors or members', async () => {
    expect(
      await fails(server.asAnon((tx) => tx.query('select * from public.onboarding_events'))),
    ).toMatch(/permission denied/);
    const id = await user('ob-reader@example.com');
    expect(
      await fails(server.asUser(id, (tx) => tx.query('select * from public.onboarding_events'))),
    ).toMatch(/permission denied/);
    expect(
      await fails(server.asAnon((tx) => tx.query('select * from public.onboarding_report(30)'))),
    ).toMatch(/permission denied/);
    expect(
      await fails(server.asUser(id, (tx) => tx.query('select * from public.paywall_report(30)'))),
    ).toMatch(/permission denied/);
  });

  it('links a session to a new account once, never to a second account', async () => {
    const s = uuid();
    await anonEvent(s, 'welcome_new');
    await anonEvent(s, 'save_email');
    const a = await user('ob-a@example.com');
    const b = await user('ob-b@example.com');
    expect(await as<number>(a, 'public.link_onboarding_session($1)', [s])).toBe(2);
    expect(await as<number>(a, 'public.link_onboarding_session($1)', [s])).toBe(0);
    expect(await as<number>(b, 'public.link_onboarding_session($1)', [s])).toBe(0);
    const owners = await server.pg.query<{ user_id: string }>(
      'select distinct user_id from public.onboarding_events where session_id = $1',
      [s],
    );
    expect(owners.rows).toEqual([{ user_id: a }]);
  });

  it('never links for an account older than 14 days', async () => {
    const s = uuid();
    await anonEvent(s, 'welcome_new');
    const old = await user('ob-old@example.com', 30);
    expect(await as<number>(old, 'public.link_onboarding_session($1)', [s])).toBe(0);
  });

  it('gives the owner a funnel and a Pro screen report', async () => {
    const s = uuid();
    await anonEvent(s, 'welcome_new');
    await anonEvent(s, 'pw_free_clicked');
    const id = await user('ob-report@example.com');
    await server.asUser(id, (tx) =>
      tx.query(
        `insert into public.profiles (id, display_name, goal, experience, birth_date, onboarding_id,
           paywall_variant, motivation, created_at, updated_at)
         values ($1, 'Ria', 'fat_loss', 'beginner', null, $2, 'b', array['confidence'], now(), now())`,
        [uuid(), s],
      ),
    );
    const funnel = await server.pg.query<{ step: string; sessions: string }>(
      'select * from public.onboarding_report(30)',
    );
    expect(funnel.rows.find((r) => r.step === 'welcome_new')).toBeTruthy();
    const pw = await server.pg.query<{ variant: string; accounts: string; free_clicked: string }>(
      'select * from public.paywall_report(30)',
    );
    const b = pw.rows.find((r) => r.variant === 'b')!;
    expect(Number(b.accounts)).toBeGreaterThanOrEqual(1);
    expect(Number(b.free_clicked)).toBeGreaterThanOrEqual(1);
  });

  it('deletes linked steps with the account', async () => {
    const s = uuid();
    await anonEvent(s, 'welcome_new');
    const id = await user('ob-delete@example.com');
    await as(id, 'public.link_onboarding_session($1)', [s]);
    await as(id, 'public.delete_my_account()');
    const left = await server.pg.query(
      'select 1 from public.onboarding_events where session_id = $1',
      [s],
    );
    expect(left.rows).toHaveLength(0);
  });

  it('keeps the profile columns within their rules', async () => {
    const id = await user('ob-checks@example.com');
    const insert = (extra: string) =>
      server.asUser(id, (tx) =>
        tx.query(
          `insert into public.profiles (id, display_name, goal, experience, birth_date, created_at,
             updated_at, ${extra.split('=')[0]})
           values ($1, 'Ria', 'fat_loss', 'beginner', null, now(), now(), ${extra.split('=')[1]})`,
          [uuid()],
        ),
      );
    expect(await fails(insert(`paywall_variant='c'`))).toMatch(/profiles_onboarding_checks/);
    expect(await fails(insert(`motivation=array['Drop table']`))).toMatch(
      /profiles_onboarding_checks/,
    );
    expect(await fails(insert(`reminder_prefs='[1]'::jsonb`))).toMatch(
      /profiles_onboarding_checks/,
    );
    expect(await fails(insert(`reminder_prefs='{"workout":true,"time":"19:00"}'::jsonb`))).toBe('');
  });
});

describe('planned food on the leaderboards', () => {
  async function food(userId: string, date: string, createdAt: string) {
    for (const meal of ['lunch', 'dinner']) {
      await server.asUser(userId, (tx) =>
        tx.query(
          `insert into public.food_logs (id, date, meal, food_id, food_name, amount, unit, grams,
            kcal, protein_g, carbs_g, fat_g, fibre_g, created_at, updated_at)
           values ($1, $2, $3, 'paneer', 'Paneer', 1, 'serving', 100, 300, 60, 5, 20, 0, $4, $4)`,
          [uuid(), date, meal, createdAt],
        ),
      );
    }
  }
  const proteinDays = async (userId: string, from: string, to: string) =>
    (
      await server.pg.query<{ protein_days: number }>(
        'select protein_days from public.community_scores(array[$1]::uuid[], $2::timestamptz, $3::timestamptz)',
        [userId, from, to],
      )
    ).rows[0]!.protein_days;
  const indiaDay = (offsetDays: number) => {
    const d = new Date(Date.now() + 5.5 * 3600_000 + offsetDays * 86_400_000);
    return d.toISOString().slice(0, 10);
  };

  it('counts a day logged as usual, and a planned day only after it has ended', async () => {
    const id = await user('planner@example.com', 60);
    await server.asUser(id, (tx) =>
      tx.query(
        `insert into public.profiles (id, display_name, goal, experience, birth_date,
           protein_target_g, created_at, updated_at)
         values ($1, 'Kiran', 'hypertrophy', 'beginner', null, 100, now(), now())`,
        [uuid()],
      ),
    );
    const today = indiaDay(0);
    const tomorrow = indiaDay(1);
    const from = `${indiaDay(-1)}T00:00:00+05:30`;
    const to = `${indiaDay(3)}T00:00:00+05:30`;
    // Tomorrow's food logged today: nothing yet.
    await food(id, tomorrow, new Date().toISOString());
    expect(await proteinDays(id, from, to)).toBe(0);
    // Today's food logged today counts at once, as it always has.
    await food(id, today, new Date().toISOString());
    expect(await proteinDays(id, from, to)).toBe(1);
    // A past day that was planned in advance counts, because it has ended.
    const twoAgo = indiaDay(-2);
    await food(id, twoAgo, `${indiaDay(-3)}T20:00:00+05:30`);
    expect(await proteinDays(id, `${indiaDay(-3)}T00:00:00+05:30`, to)).toBe(2);
  });
});

describe('Community moderation for store review', () => {
  async function member(username: string, days: number) {
    const id = await user(`${username}@example.com`, days);
    await as(id, 'public.set_username($1)', [username]);
    await as(id, 'public.forum_accept_rules()');
    return id;
  }
  const JPEG = `data:image/jpeg;base64,/9j/${'A'.repeat(40)}`;
  const post = (id: string, opts: { anonymous?: boolean; media?: unknown[] } = {}) =>
    as<string>(id, 'public.forum_create_post($1, $2, $3, $4, $5, $6, $7, $8)', [
      uuid(),
      'question',
      'training',
      'How many sets for chest?',
      'How many sets should I do for chest each week as a beginner?',
      opts.anonymous ?? false,
      JSON.stringify(opts.media ?? []),
      null,
    ]);
  const photo = { full: JPEG, thumb: JPEG, w: 100, h: 100 };

  it('holds photos from accounts younger than 7 days for the owner', async () => {
    const fresh = await member('freshlifter', 2);
    const postId = await post(fresh, { media: [photo] });
    const media = await server.pg.query<{ status: string; held_new: boolean }>(
      'select status, held_new from public.forum_media where post_id = $1',
      [postId],
    );
    expect(media.rows).toEqual([{ status: 'held', held_new: true }]);
    const pending = await server.pg.query('select * from public.community_owner_pending_photos');
    expect(pending.rows.length).toBe(1);
    // Approved by the owner, it shows to everyone.
    const id = (
      await server.pg.query<{ id: string }>(
        'select id from public.forum_media where post_id = $1',
        [postId],
      )
    ).rows[0]!.id;
    await server.pg.query(
      `select public.community_owner_restore_content('media', $1, 'approved')`,
      [id],
    );
    const after = await server.pg.query<{ status: string }>(
      'select status from public.forum_media where id = $1',
      [id],
    );
    expect(after.rows[0]!.status).toBe('visible');
  });

  it('shows photos from established members at once', async () => {
    const vet = await member('veteranlifter', 30);
    const postId = await post(vet, { media: [photo] });
    const media = await server.pg.query<{ status: string }>(
      'select status from public.forum_media where post_id = $1',
      [postId],
    );
    expect(media.rows).toEqual([{ status: 'visible' }]);
  });

  it('needs an account 7 days old to post or reply anonymously', async () => {
    const fresh = await member('newanon', 1);
    expect(await fails(post(fresh, { anonymous: true }))).toMatch(/Community: anonymous new/);
    const vet = await member('oldanon', 20);
    expect(await fails(post(vet, { anonymous: true }))).toBe('');
  });

  it('hands each open report and waiting photo to the email once', async () => {
    const reporter = await member('reporter', 40);
    const author = await member('authorx', 40);
    await server.pg.query(
      `update public.forum_posts set created_at = created_at - interval '5 minutes'`,
    );
    const target = await post(author);
    await as(reporter, 'public.forum_report($1, $2, $3, $4, $5)', [
      'post',
      target,
      null,
      'spam',
      '',
    ]);
    type Pending = { r: { reports: { id: number }[]; photos: { id: string }[] } };
    const first = await server.pg.query<Pending>('select public.moderation_unnotified() as r');
    const ids = first.rows[0]!.r.reports.map((x) => x.id);
    expect(ids.length).toBeGreaterThanOrEqual(1);
    // Not marked until the email went: reading again lists the same reports.
    const again = await server.pg.query<Pending>('select public.moderation_unnotified() as r');
    expect(again.rows[0]!.r.reports.map((x) => x.id)).toEqual(ids);
    await server.pg.query('select public.moderation_mark_notified($1::bigint[], $2::uuid[])', [
      ids,
      [],
    ]);
    const second = await server.pg.query<Pending>('select public.moderation_unnotified() as r');
    expect(second.rows[0]!.r.reports).toEqual([]);
    expect(second.rows[0]!.r.photos).toEqual([]);
    expect(
      await fails(
        server.asUser(reporter, (tx) => tx.query('select public.moderation_unnotified()')),
      ),
    ).toMatch(/permission denied/);
    expect(
      await fails(
        server.asUser(reporter, (tx) =>
          tx.query("select public.moderation_mark_notified('{}'::bigint[], '{}'::uuid[])"),
        ),
      ),
    ).toMatch(/permission denied/);
  });
});
