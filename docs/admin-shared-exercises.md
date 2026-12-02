# Shared exercises: owner's SQL

Members can add their own exercises to the library for everyone (December 2026, migration
`20261202000044_exercise_groups_shared.sql`). They appear for every member straight away. Nobody
can touch the table directly: members go through `share_exercise` (checked names, 10 a day, one
exercise per name) and read through `get_shared_exercises`. Who added an exercise is never shown
in the app.

Run these in the Supabase SQL editor. Each block works on its own. Hiding is the safe way to take
an exercise down: members who already use it keep their own copy, and their logs are untouched.

## See what was added recently

```sql
select id, name, primary_group, equipment, tracking_type, created_at, hidden
from public.shared_exercises
order by created_at desc
limit 50;
```

## Find exercises by name

```sql
select id, name, primary_group, secondary_groups, equipment, hidden
from public.shared_exercises
where name ilike '%curl%'
order by name;
```

## Hide an exercise (by name)

```sql
update public.shared_exercises
set hidden = true, owner_note = 'Duplicate of a library exercise'
where name_key = public.shared_exercise_key('Cable Y Raise');
```

## Show it again

```sql
update public.shared_exercises
set hidden = false, owner_note = null
where name_key = public.shared_exercise_key('Cable Y Raise');
```

## Fix a name or its muscles

The name and muscle groups must be valid; the table refuses anything else. Muscle group ids are
listed at the end.

```sql
update public.shared_exercises
set name = 'Cable Y-raise', primary_group = 'delts', primary_muscle = 'shoulders',
    secondary_groups = '["traps"]'::jsonb, secondary_muscles = '["back"]'::jsonb
where name_key = public.shared_exercise_key('cable y raise');
```

## Who added the most this week

```sql
select created_by, count(*) as added
from public.shared_exercises
where created_at > now() - interval '7 days'
group by created_by
order by added desc
limit 20;
```

## Hide everything one account added

```sql
update public.shared_exercises
set hidden = true, owner_note = 'Spam'
where created_by = (select id from auth.users where email = 'someone@example.com');
```

## Muscle group ids

`primary_group` and `secondary_groups` use these ids, and `primary_muscle` the nearest of the 12
groups older app versions read:

| Group           | id              | 12-group field |
| --------------- | --------------- | -------------- |
| Chest           | pecs            | chest          |
| Lats            | lats            | back           |
| Upper back      | upper-back      | back           |
| Traps           | traps           | back           |
| Serratus        | serratus        | back           |
| Lower back      | spinal-erectors | back           |
| Delts           | delts           | shoulders      |
| Rotator cuff    | rotator-cuff    | shoulders      |
| Biceps          | biceps          | biceps         |
| Triceps         | triceps         | triceps        |
| Forearms        | forearms        | biceps         |
| Abs             | abs             | abs            |
| Obliques        | obliques        | abs            |
| Deep core       | deep-core       | abs            |
| Glutes          | glutes          | glutes         |
| Abductors       | abductors       | glutes         |
| Hip flexors     | hip-flexors     | abs            |
| Adductors       | adductors       | adductors      |
| Hip rotators    | hip-rotators    | glutes         |
| Quads           | quads           | quads          |
| Hamstrings      | hamstrings      | hamstrings     |
| Calves          | calves          | calves         |
| Shins           | shins           | calves         |
| Ankles and feet | ankles          | calves         |
| Neck, front     | neck-flexors    | back           |
| Neck, back      | neck-extensors  | back           |
| Cardio          | cardio          | cardio         |
