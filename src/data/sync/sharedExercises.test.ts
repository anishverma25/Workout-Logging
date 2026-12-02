import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createTestServer, PGliteRemote, type TestServer } from '@/test/server';
import { WorkoutDatabase } from '../db';
import { createCustomExercise } from '../repositories/exercises';
import { syncOnce } from './engine';
import { adoptSharedExercises, adoptedId, readSharedRows } from '@/app/sharedExercises';
import { EXERCISE_GROUPS, legacyOf } from '@/domain/muscles/custom';

/** Migration 0044 (December 2026): own exercises' muscle groups, and the shared library. */
let server: TestServer;
let a: string;
let b: string;
const open: WorkoutDatabase[] = [];

beforeAll(async () => {
  server = await createTestServer();
  a = await server.createUser('a@example.com');
  b = await server.createUser('b@example.com');
}, 30_000);
afterAll(async () => {
  for (const db of open) await db.delete();
  await server.close();
});

const exercise = (name: string, extra: object = {}) => ({
  name,
  primaryGroup: 'forearms',
  primaryMuscle: 'biceps',
  secondaryGroups: ['biceps'],
  secondaryMuscles: [],
  equipment: 'dumbbell',
  category: 'isolation',
  trackingType: 'weight_reps',
  loadMode: 'per_hand',
  instructions: 'Wrists over the knees.',
  ...extra,
});

const share = (user: string, ex: object) =>
  server.asUser(user, async (tx) => {
    const r = await tx.query<{ r: { id: string; existing: boolean } }>(
      'select public.share_exercise($1::jsonb) as r',
      [JSON.stringify(ex)],
    );
    return r.rows[0]!.r;
  });
const list = (user: string) =>
  server.asUser(user, async (tx) => {
    const r = await tx.query<{ r: unknown }>('select public.get_shared_exercises() as r');
    return readSharedRows(r.rows[0]!.r);
  });

describe('the shared library', () => {
  it('a member adds an exercise and everyone sees it at once, without who added it', async () => {
    const r = await share(a, exercise('Seated wrist curl'));
    expect(r.existing).toBe(false);
    const seen = await list(b);
    expect(seen.map((x) => x.name)).toContain('Seated wrist curl');
    const raw = await server.asUser(b, (tx) =>
      tx.query<{ r: Record<string, unknown>[] }>('select public.get_shared_exercises() as r'),
    );
    expect(Object.keys(raw.rows[0]!.r[0]!)).not.toContain('createdBy');
  });

  it('one exercise per name, whatever the spelling', async () => {
    const first = await share(
      a,
      exercise('Cable Y-Raise', { primaryGroup: 'delts', primaryMuscle: 'shoulders' }),
    );
    const again = await share(
      b,
      exercise('cable y raise', { primaryGroup: 'delts', primaryMuscle: 'shoulders' }),
    );
    expect(again).toEqual({ id: first.id, existing: true });
  });

  it('refuses bad names, unknown muscles and visitors', async () => {
    await expect(share(a, exercise('x'))).rejects.toThrow(/2 to 80/);
    await expect(share(a, exercise('bhenchod press'))).rejects.toThrow(/different name/);
    await expect(share(a, exercise('Strange move', { primaryGroup: 'wings' }))).rejects.toThrow();
    await expect(
      server.asAnon((tx) => tx.query('select public.share_exercise($1::jsonb)', ['{}'])),
    ).rejects.toThrow();
  });

  it('nobody reads or writes the table directly', async () => {
    await expect(
      server.asUser(a, (tx) => tx.query('select * from public.shared_exercises')),
    ).rejects.toThrow(/permission/);
    await expect(
      server.asUser(a, (tx) => tx.query(`update public.shared_exercises set hidden = true`)),
    ).rejects.toThrow(/permission/);
  });

  it('allows 10 a day for each member', async () => {
    const c = await server.createUser('c@example.com');
    for (let i = 0; i < 10; i++) await share(c, exercise(`Limit move ${i}`));
    await expect(share(c, exercise('Limit move 10'))).rejects.toThrow(/10 exercises/);
    // An existing name still answers, even at the limit.
    expect((await share(c, exercise('Seated wrist curl'))).existing).toBe(true);
  });

  it('every query in the owner guide runs', async () => {
    const doc = readFileSync(join(process.cwd(), 'docs/admin-shared-exercises.md'), 'utf8');
    const blocks = [...doc.matchAll(/```sql\n([\s\S]*?)```/g)].map((m) => m[1]!);
    expect(blocks.length).toBeGreaterThanOrEqual(6);
    for (const sql of blocks) await server.pg.query(sql);
    // The guide hides "Cable Y Raise", shows it again, then renames it.
    const names = (await list(a)).map((x) => x.name);
    expect(names).toContain('Cable Y-raise');
  });

  it('a hidden exercise disappears, and its name can be used again', async () => {
    await server.pg.query(
      `update public.shared_exercises set hidden = true where name_key = public.shared_exercise_key('Seated wrist curl')`,
    );
    expect((await list(b)).map((x) => x.name)).not.toContain('Seated wrist curl');
    expect((await share(b, exercise('Seated wrist curl'))).existing).toBe(false);
  });

  it('the server takes exactly the app’s muscle groups', async () => {
    const defs = await server.pg.query<{ d: string }>(
      `select pg_get_constraintdef(oid) as d from pg_constraint
        where conrelid = 'public.shared_exercises'::regclass and contype = 'c'`,
    );
    const text = defs.rows.map((r) => r.d).join(' ');
    for (const g of EXERCISE_GROUPS) expect(text).toContain(`'${g.id}'`);
    for (const g of EXERCISE_GROUPS) expect(text).toContain(`'${legacyOf(g.id)}'`);
  });
});

describe('own exercises with detailed groups', () => {
  it('sync with their groups, and keep the 12-group fields older versions read', async () => {
    const phone = new WorkoutDatabase('groups-phone', { syncEnabled: true });
    const laptop = new WorkoutDatabase('groups-laptop', { syncEnabled: true });
    open.push(phone, laptop);
    await phone.open();
    await laptop.open();
    const made = await createCustomExercise(phone, {
      name: 'Cable woodchop',
      primaryMuscle: 'chest',
      secondaryMuscles: [],
      primaryGroup: 'obliques',
      secondaryGroups: ['abs', 'delts', 'obliques'],
      equipment: 'cable',
      category: 'compound',
      trackingType: 'weight_reps',
      loadMode: 'total',
      instructions: null,
    });
    expect(made).toMatchObject({
      primaryGroup: 'obliques',
      primaryMuscle: 'abs',
      secondaryGroups: ['abs', 'delts'],
      secondaryMuscles: ['shoulders'],
    });
    const remote = new PGliteRemote(server, a);
    await syncOnce(phone, remote, a);
    await syncOnce(laptop, remote, a);
    expect(await laptop.exercises.get(made.id)).toMatchObject({
      primaryGroup: 'obliques',
      secondaryGroups: ['abs', 'delts'],
      primaryMuscle: 'abs',
    });
  });

  it('a shared exercise becomes the person’s own once, with an id only their account uses', async () => {
    const db = new WorkoutDatabase('adopt', { syncEnabled: true });
    open.push(db);
    await db.open();
    const shared = await list(a);
    const target = shared.find((x) => x.name === 'Cable Y-raise')!;
    const id = adoptedId(target.id, a);
    expect(adoptedId(target.id, b)).not.toBe(id);
    const [got] = await adoptSharedExercises(db, [id], shared, a);
    expect(got).toBe(id);
    const again = await adoptSharedExercises(db, [id], shared, a);
    expect(again).toEqual([id]);
    expect(await db.exercises.where('name').equals('Cable Y-raise').count()).toBe(1);
    expect(await db.exercises.get(id)).toMatchObject({ isCustom: true, primaryGroup: 'delts' });
    // It syncs like any other own exercise.
    await syncOnce(db, new PGliteRemote(server, a), a);
    const there = await server.pg.query('select id from public.user_exercises where id = $1', [id]);
    expect(there.rows).toHaveLength(1);
  });
});
