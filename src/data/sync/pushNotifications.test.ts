import { createTestServer, type TestServer } from '@/test/server';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/**
 * Push notifications (migration 0052) on real Postgres with every migration: a phone registers
 * its token, Community replies and mentions, duels and weekly results land in the outbox only
 * for people with a phone and that kind on, members can never read the tables, the sender
 * takes each message once, and a push problem never blocks the action that caused it.
 */

let server: TestServer;
let n = 0;
const uuid = () => `00000000-0000-4000-c000-${String(++n).padStart(12, '0')}`;
const TOKEN = (i: number) => `a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0c1d2e3f4a5b6c7d8e9f0${i}`;

const as = <T>(userId: string, sql: string, params: unknown[] = []) =>
  server
    .asUser(userId, (tx) => tx.query<{ r: T }>(`select ${sql} as r`, params))
    .then((res) => res.rows[0]!.r);
const owner = <T>(sql: string, params: unknown[] = []) =>
  server.pg.query<{ r: T }>(`select ${sql} as r`, params).then((res) => res.rows[0]!.r);
const outbox = (recipient: string) =>
  server.pg
    .query<{ kind: string; title: string; body: string; route: string }>(
      'select kind, title, body, route from public.push_outbox where recipient = $1 order by id',
      [recipient],
    )
    .then((r) => r.rows);

async function member(username: string) {
  const id = await server.createUser(`${username}@example.com`);
  await server.pg.query(
    `update auth.users set email_confirmed_at = now(), created_at = now() - interval '60 days' where id = $1`,
    [id],
  );
  await as(id, 'public.set_username($1)', [username]);
  await as(id, 'public.forum_accept_rules()');
  return id;
}

beforeAll(async () => {
  server = await createTestServer();
}, 120_000);
afterAll(async () => {
  await server.close();
});

describe('push notifications', () => {
  it('a phone registers its token; members cannot read the tables', async () => {
    const a = await member('push_a');
    await as(a, 'public.register_push_device($1, $2)', [TOKEN(1), 'ios']);
    expect(await owner<number>('(select count(*)::int from public.push_devices where user_id = $1)', [a])).toBe(1);
    await expect(
      server.asUser(a, (tx) => tx.query('select * from public.push_devices')),
    ).rejects.toThrow(/permission denied/);
    await expect(as(a, 'public.register_push_device($1, $2)', ['bad token!', 'ios'])).rejects.toThrow(
      /Not a push token/,
    );
    // The same phone signed into another account moves to it.
    const b = await member('push_b');
    await as(b, 'public.register_push_device($1, $2)', [TOKEN(1), 'ios']);
    expect(await owner<string>('(select user_id::text from public.push_devices where token = $1)', [TOKEN(1)])).toBe(b);
    await as(b, 'public.unregister_push_device($1)', [TOKEN(1)]);
    expect(await owner<number>('(select count(*)::int from public.push_devices where token = $1)', [TOKEN(1)])).toBe(0);
  });

  it('a reply and a mention reach the author with a phone, and open the post', async () => {
    const author = await member('push_author');
    const helper = await member('push_helper');
    const quiet = await member('push_quiet');
    await as(author, 'public.register_push_device($1, $2)', [TOKEN(2), 'ios']);
    const postId = await as<string>(author, 'public.forum_create_post($1, $2, $3, $4, $5, $6, $7, $8)', [
      uuid(), 'question', 'training', 'How many sets for chest?', 'Beginner, three days a week. How many sets?', false, '[]', null,
    ]);
    await as(helper, 'public.forum_reply($1, $2, $3, $4, $5)', [
      uuid(), postId, 'Start with 10 hard sets a week and add a few as you recover.', false, null,
    ]);
    const box = await outbox(author);
    expect(box).toHaveLength(1);
    expect(box[0]!.kind).toBe('community');
    expect(box[0]!.title).toBe('@push_helper replied to your post');
    expect(box[0]!.body).toContain('10 hard sets');
    expect(box[0]!.route).toBe(`/community/p/${postId}`);
    // No phone registered: nothing queued.
    expect(await outbox(quiet)).toHaveLength(0);
    expect(await outbox(helper)).toHaveLength(0);
  });

  it('Community pushes can be turned off', async () => {
    const author = await member('push_off');
    const helper = await member('push_off_helper');
    await as(author, 'public.register_push_device($1, $2)', [TOKEN(3), 'ios']);
    await as(author, 'public.set_push_prefs($1, $2, $3)', [false, true, true]);
    expect(await as<{ community: boolean }>(author, 'public.get_push_prefs()')).toEqual({
      community: false,
      duels: true,
      boards: true,
    });
    const postId = await as<string>(author, 'public.forum_create_post($1, $2, $3, $4, $5, $6, $7, $8)', [
      uuid(), 'question', 'nutrition', 'Paneer or soya?', 'Which one helps more on a vegetarian cut?', false, '[]', null,
    ]);
    await as(helper, 'public.forum_reply($1, $2, $3, $4, $5)', [
      uuid(), postId, 'Soya has more protein per calorie.', false, null,
    ]);
    expect(await outbox(author)).toHaveLength(0);
  });

  it('a duel challenge and an accepted duel each reach the other side', async () => {
    const a = await member('duel_push_a');
    const b = await member('duel_push_b');
    await as(a, 'public.register_push_device($1, $2)', [TOKEN(4), 'ios']);
    await as(b, 'public.register_push_device($1, $2)', [TOKEN(5), 'ios']);
    const g = await as<{ id: string; code: string }>(a, 'public.create_group($1)', ['Iron Crew']);
    await as(b, 'public.join_group($1)', [g.code]);
    const made = await as<{ id: string }>(a, 'public.create_duel($1, $2)', [g.id, 'duel_push_b']);
    const toB = await outbox(b);
    expect(toB.map((m) => m.title)).toContain('@duel_push_a challenged you to a duel');
    expect(toB[0]!.body).toContain('Iron Crew');
    expect(toB[0]!.route).toBe(`/groups/${g.id}`);
    await as(b, 'public.accept_duel($1)', [made.id]);
    expect((await outbox(a)).map((m) => m.title)).toContain('Game on. @duel_push_b accepted');
  });

  it('a frozen weekly result tells each member where they finished', async () => {
    const a = await member('board_push_a');
    const b = await member('board_push_b');
    await as(a, 'public.register_push_device($1, $2)', [TOKEN(6), 'ios']);
    const g = await as<{ id: string; code: string }>(a, 'public.create_group($1)', ['Morning Lifters']);
    await as(b, 'public.join_group($1)', [g.code]);
    await server.pg.query(
      `insert into public.group_results (group_id, period, starts_on, rows) values ($1, 'week', '2026-12-07', $2)`,
      [
        g.id,
        JSON.stringify([
          { rank: 1, user_id: b, username: 'board_push_b', score: 64 },
          { rank: 2, user_id: a, username: 'board_push_a', score: 52 },
        ]),
      ],
    );
    const box = await outbox(a);
    expect(box).toHaveLength(1);
    expect(box[0]!.title).toBe('You finished #2 of 2 in Morning Lifters');
    expect(box[0]!.body).toBe('52 points this week. A new week has started.');
    // Only those with a phone: b has none.
    expect(await outbox(b)).toHaveLength(0);
  });

  it('the sender takes each message once and marks it sent; a dead token is removed', async () => {
    const pending = await owner<{ id: number; devices: { token: string }[] }[]>(
      'public.push_pending(500)',
    );
    expect(pending.length).toBeGreaterThan(0);
    expect(pending[0]!.devices.length).toBeGreaterThan(0);
    // Taken: a second call right away finds none of them.
    const again = await owner<{ id: number }[]>('public.push_pending(500)');
    for (const p of pending) await owner('public.push_done($1, $2)', [p.id, null]);
    expect(
      await owner<number>('(select count(*)::int from public.push_outbox where sent_at is null)'),
    ).toBe(again.length);
    await owner('public.push_device_update($1, $2)', [TOKEN(6), null]);
    expect(await owner<number>('(select count(*)::int from public.push_devices where token = $1)', [TOKEN(6)])).toBe(0);
  });

  it('only the server can run the sender functions', async () => {
    const a = await member('push_nosy');
    for (const sql of ['public.push_pending(10)', 'public.push_sweep()', 'public.push_clean()'])
      await expect(as(a, sql)).rejects.toThrow(/permission denied/);
  });

  it('the hourly sweep runs over every group without failing', async () => {
    await expect(owner('public.push_sweep()')).resolves.not.toThrow();
  });
});
