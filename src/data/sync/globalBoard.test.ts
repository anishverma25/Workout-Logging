import { createTestServer, type TestServer } from '@/test/server';

/**
 * The global leaderboard on real Postgres with the migrations: everyone with points appears by
 * default under their profile name, the username only when they choose, the caller's own place
 * wherever it is, hidden accounts left out, and finished weeks frozen.
 */

let server: TestServer;
let exerciseId: string;
let n = 0;
const uuid = () => `00000000-0000-4000-a000-${String(++n).padStart(12, '0')}`;

const as = <T>(userId: string, sql: string, params: unknown[] = []) =>
  server
    .asUser(userId, (tx) => tx.query<{ r: T }>(`select ${sql} as r`, params))
    .then((res) => res.rows[0]!.r);

async function person(name: string | null, username?: string) {
  const id = await server.createUser(`${uuid()}@example.com`);
  if (name) {
    await server.asUser(id, (tx) =>
      tx.query(
        `insert into public.profiles (id, display_name, goal, experience, created_at, updated_at)
         values ($1, $2, 'strength', 'beginner', now(), now())`,
        [uuid(), name],
      ),
    );
  }
  if (username) await as(id, 'public.set_username($1)', [username]);
  return id;
}

/** A finished workout of `sets` working sets, logged live, this week. */
async function train(userId: string, sets = 3, at?: Date) {
  const start =
    at ??
    new Date(
      (
        await server.pg.query<{ t: string }>(
          `select greatest(now() - interval '40 minutes', from_ts + interval '1 minute') as t
           from public.community_bounds('week', 0)`,
        )
      ).rows[0]!.t,
    );
  const w = uuid();
  const we = uuid();
  const iso = start.toISOString();
  await server.asUser(userId, async (tx) => {
    await tx.query(
      `insert into public.workouts (id, name, status, started_at, ended_at, time_zone, created_at,
        updated_at) values ($1, 'Push', 'completed', $2, $3, 'Asia/Kolkata', $2, $2)`,
      [w, iso, new Date(start.getTime() + 30 * 60_000).toISOString()],
    );
    await tx.query(
      `insert into public.workout_exercises (id, workout_id, exercise_id, exercise_name,
        order_index, created_at, updated_at) values ($1, $2, $3, 'Bench', 0, $4, $4)`,
      [we, w, exerciseId, iso],
    );
    for (let i = 0; i < sets; i++) {
      await tx.query(
        `insert into public.sets (id, workout_id, workout_exercise_id, exercise_id, order_index,
          set_type, weight_kg, reps, rir, completed_at, created_at, updated_at)
         values ($1, $2, $3, $4, $5, 'working', 60, 8, 2, $6, $7, $7)`,
        [
          uuid(),
          w,
          we,
          exerciseId,
          i,
          new Date(start.getTime() + (i + 1) * 3 * 60_000).toISOString(),
          iso,
        ],
      );
    }
  });
}

interface Row {
  rank: number;
  name: string;
  username: string | null;
  avatar: string | null;
  me: boolean;
  score: number;
}
interface Board {
  rows: Row[];
  mine: Row | null;
  total: number;
  show_username: boolean;
  has_username: boolean;
  locked: boolean;
}
const board = (userId: string, period = 'week', offset = 0) =>
  as<Board>(userId, 'public.get_global_board($1, $2)', [period, offset]);

beforeAll(async () => {
  server = await createTestServer();
  await server.pg.query(
    'update public.app_settings set early_access_ended_at = now(), leaderboard_refresh_seconds = 0',
  );
  exerciseId = (
    await server.pg.query<{ id: string }>('select id from public.exercises order by id limit 1')
  ).rows[0]!.id;
}, 60_000);
afterAll(() => server.close());

describe('global leaderboard', () => {
  it('shows everyone with points by name, never the username unless they choose', async () => {
    const asha = await person('Asha Rao', 'asha.lifts');
    const ravi = await person('Ravi K', 'ravi.k');
    const idle = await person('Idle One', 'idle.one');
    await train(asha, 6); // 10 + 6
    await train(ravi, 3); // 10 + 3
    const b = await board(ravi);
    const names = b.rows.map((r) => r.name);
    expect(names.indexOf('Asha Rao')).toBeLessThan(names.indexOf('Ravi K'));
    expect(names).not.toContain('Idle One');
    const ashaRow = b.rows.find((r) => r.name === 'Asha Rao')!;
    expect(ashaRow.username).toBeNull();
    expect(ashaRow.score).toBe(16);
    expect(b.mine).toMatchObject({ name: 'Ravi K', me: true, score: 13 });
    expect(Object.keys(ashaRow)).not.toContain('user_id');
    expect(b.has_username).toBe(true);
    expect(b.show_username).toBe(false);

    // Asha shows her username: it appears at once, without new scores.
    expect(await as(asha, 'public.set_show_username($1)', [true])).toBe(true);
    const after = await board(ravi);
    expect(after.rows.find((r) => r.name === 'Asha Rao')!.username).toBe('asha.lifts');
    expect((await board(asha)).show_username).toBe(true);
    await as(asha, 'public.set_show_username($1)', [false]);
    expect((await board(ravi)).rows.find((r) => r.name === 'Asha Rao')!.username).toBeNull();
    void idle;
  });

  it('includes people without a username or profile, and the Home standing', async () => {
    const noName = await person(null);
    await train(noName, 3);
    const b = await board(noName);
    expect(b.mine).toMatchObject({ name: 'Macrotrophy member', username: null });
    expect(b.has_username).toBe(false);
    const standing = await as<{ rank: number; total: number; score: number }>(
      noName,
      'public.get_my_global_standing()',
    );
    expect(standing.score).toBe(13);
    expect(standing.rank).toBe(b.mine!.rank);
    expect(standing.total).toBe(b.total);
  });

  it('leaves out accounts an administrator hides', async () => {
    const cheat = await person('Too Good', 'too.good');
    await train(cheat, 25);
    const viewer = await person('Viewer', 'viewer.v');
    expect((await board(viewer)).rows.map((r) => r.name)).toContain('Too Good');
    await server.pg.query('insert into public.leaderboard_hidden (user_id) values ($1)', [cheat]);
    expect((await board(viewer)).rows.map((r) => r.name)).not.toContain('Too Good');
  });

  it('sends photos only for the top 3 and the caller', async () => {
    const viewer = await person('Photo Viewer');
    const b = await board(viewer);
    for (const r of b.rows) if (r.rank > 3 && !r.me) expect(r.avatar).toBeNull();
  });

  it('cannot be read directly, and needs a signed-in person', async () => {
    const a = await person('Direct');
    for (const t of ['leaderboard_prefs', 'leaderboard_hidden', 'global_results']) {
      await expect(server.asUser(a, (tx) => tx.query(`select * from public.${t}`))).rejects.toThrow(
        /permission denied/,
      );
    }
    await expect(
      server.asAnon((tx) => tx.query("select public.get_global_board('week', 0)")),
    ).rejects.toThrow(/permission denied/);
    await expect(
      server.asUser(a, (tx) => tx.query('select public.community_global_compute(now(), now())')),
    ).rejects.toThrow(/permission denied/);
  });

  it('freezes last week the first time it is shown', async () => {
    const a = await person('Last Week', 'last.week');
    const last = (
      await server.pg.query<{ from_ts: string }>(
        "select from_ts from public.community_bounds('week', -1)",
      )
    ).rows[0]!.from_ts;
    const day = new Date(new Date(last).getTime() + 86_400_000);
    await train(a, 3, day);
    const first = await board(a, 'week', -1);
    expect(first.locked).toBe(true);
    expect(first.mine!.score).toBe(13);
    await train(a, 3, new Date(day.getTime() + 86_400_000));
    expect((await board(a, 'week', -1)).mine!.score).toBe(13);
  });

  it('keeps showing stored results until they are older than the refresh time', async () => {
    await server.pg.query('update public.app_settings set leaderboard_refresh_seconds = 600');
    const a = await person('Cached', 'cached.c');
    const before = await board(a, 'month', 0);
    await train(a, 3);
    const still = await board(a, 'month', 0);
    expect(still.total).toBe(before.total);
    await server.pg.query('update public.app_settings set leaderboard_refresh_seconds = 0');
    const now = await board(a, 'month', 0);
    expect(now.mine!.score).toBe(13);
  });

  it('each person chooses how they appear: name, username, initials or not at all (0030)', async () => {
    const viewer = await person('Viewer V', 'viewer.vv');
    const byName = await person('Neha Shah', 'neha.ss');
    const byUser = await person('Karan Mehta', 'karan.mm');
    const byInit = await person('Pooja Iyer', 'pooja.ii');
    const hidden = await person('Hidden Person', 'hidden.pp');
    for (const p of [byName, byUser, byInit, hidden]) await train(p, 25);
    await as(byUser, 'public.set_leaderboard_style($1)', ['username']);
    await as(byInit, 'public.set_leaderboard_style($1)', ['initials']);
    await as(hidden, 'public.set_leaderboard_style($1)', ['hidden']);
    const b = await board(viewer);
    const names = b.rows.map((r) => r.name);
    expect(names).toContain('Neha Shah');
    expect(names).toContain('karan.mm');
    expect(names).toContain('P. I.');
    expect(names).not.toContain('Pooja Iyer');
    expect(names.join(' ')).not.toMatch(/Hidden/);
    expect(b.rows.find((r) => r.name === 'P. I.')!.avatar).toBeNull();
    // Ranks close up around the hidden person.
    const ranks = b.rows.map((r) => r.rank);
    expect(ranks).toEqual([...ranks].sort((x, y) => x - y));
    // The hidden person still sees their own place, and nobody else sees them.
    const own = await board(hidden);
    expect(own.mine!.score).toBeGreaterThan(0);
    expect(own.rows.some((r) => r.me)).toBe(false);
    expect(
      (await as<{ rank: number }>(hidden, 'public.get_my_global_standing()')).rank,
    ).toBeGreaterThan(0);
    expect((own as unknown as { name_style: string }).name_style).toBe('hidden');
    await expect(as(viewer, 'public.set_leaderboard_style($1)', ['ghost'])).rejects.toThrow();
  });

  it('a removed member cannot rejoin with the same code (0030)', async () => {
    const admin = await person('Admin A', 'admin.groupa');
    const member = await person('Member M', 'member.m');
    const g = await as<{ id: string; code: string }>(admin, 'public.create_group($1)', ['Lifters']);
    await as(member, 'public.join_group($1)', [g.code]);
    expect(await as<boolean>(admin, 'public.remove_group_member($1, $2)', [g.id, 'member.m'])).toBe(
      true,
    );
    await expect(as(member, 'public.join_group($1)', [g.code])).rejects.toThrow(/removed/);
  });

  it('reports are stored for the owner only, at most 20 a day (0030)', async () => {
    const a = await person('Reporter R', 'reporter.r');
    expect(
      await as<boolean>(a, 'public.report_content($1, $2, $3, $4)', [
        'person',
        'bad.name',
        'name',
        'Rude username',
      ]),
    ).toBe(true);
    await expect(
      server.asUser(a, (tx) => tx.query('select * from public.content_reports')),
    ).rejects.toThrow(/permission denied/);
    const rows = await server.pg.query('select kind, target, reason from public.content_reports');
    expect(rows.rows).toContainEqual({ kind: 'person', target: 'bad.name', reason: 'name' });
    for (let i = 0; i < 19; i++)
      await as(a, 'public.report_content($1, $2, $3, $4)', ['group', 'g', 'other', '']);
    await expect(
      as(a, 'public.report_content($1, $2, $3, $4)', ['group', 'g', 'other', '']),
    ).rejects.toThrow(/Too many/);
  });

  it('blocked words are refused in usernames and group names (0030)', async () => {
    const a = await person('Clean C', 'clean.c');
    expect(await as<string>(a, 'public.check_username($1)', ['big_chutiya'])).toBe('reserved');
    expect(await as<string>(a, 'public.check_username($1)', ['sussex_lifts'])).toBe('ok');
    await expect(as(a, 'public.create_group($1)', ['F.u.c.k squad'])).rejects.toThrow(/different/);
    expect(
      (await as<{ id: string }>(a, 'public.create_group($1)', ['Campus Crew'])).id,
    ).toBeTruthy();
  });
});

describe('Macrotrophy Verified on the leaderboards (0042)', () => {
  it('shows the tick on the global and group boards, follows the owner SQL, never on initials', async () => {
    const email = `verified.${uuid().slice(-6)}@example.com`;
    const creator = await server.createUser(email);
    await server.asUser(creator, (tx) =>
      tx.query(
        `insert into public.profiles (id, display_name, goal, experience, created_at, updated_at)
         values ($1, 'Coach Arjun', 'strength', 'advanced', now(), now())`,
        [uuid()],
      ),
    );
    await as(creator, 'public.set_username($1)', [`coach.${uuid().slice(-5)}`]);
    const plain = await person('Plain Member', `plain.${uuid().slice(-5)}`);
    const viewer = await person('Viewer W', `viewer.${uuid().slice(-5)}`);
    for (const p of [creator, plain]) await train(p, 25);

    const tick = async (who: string) => {
      const rows = (await board(viewer)).rows as (Row & { verified?: boolean })[];
      return rows.find((r) => r.name === who)?.verified;
    };
    expect(await tick('Coach Arjun')).toBe(false);
    await server.pg.query(`select public.community_owner_verify($1)`, [email]);
    expect(await tick('Coach Arjun')).toBe(true);
    expect(await tick('Plain Member')).toBe(false);

    // Initials never carry the tick: it would point at who they are.
    await as(creator, 'public.set_leaderboard_style($1)', ['initials']);
    expect(await tick('C. A.')).toBe(false);
    await as(creator, 'public.set_leaderboard_style($1)', ['name']);

    // Group boards, by username.
    const g = await as<{ id: string; code: string }>(plain, 'public.create_group($1)', ['Gym']);
    await as(creator, 'public.join_group($1)', [g.code]);
    const groupRows = async () =>
      (
        await as<{ rows: { username: string; verified: boolean; me: boolean }[] }>(
          plain,
          'public.get_group_board($1, $2, $3)',
          [g.id, 'week', 0],
        )
      ).rows;
    const rows = await groupRows();
    expect(rows.find((r) => !r.me)!.verified).toBe(true);
    expect(rows.find((r) => r.me)!.verified).toBe(false);

    // The owner removes it with the same SQL as Community.
    await server.pg.query(`select public.community_owner_unverify($1)`, [email]);
    expect(await tick('Coach Arjun')).toBe(false);
    expect((await groupRows()).every((r) => r.verified === false)).toBe(true);
  });
});
