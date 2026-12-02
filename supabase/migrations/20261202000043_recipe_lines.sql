-- December release 3: the recipe builder. A recipe's ingredients can now be any food in the
-- database (and foods the person typed or Macrotrophy AI looked up), each kept with its own
-- numbers so the recipe never changes when the library does. They live in a new column; the
-- older `ingredients` column stays for app versions that read it.
--
-- Safe to run more than once. Run it in the SQL editor before the app version that needs it is
-- deployed. Until it runs, recipes still sync their name and numbers (the app leaves the new
-- column out), so nothing breaks either way.

alter table public.custom_foods add column if not exists recipe_lines jsonb;

alter table public.custom_foods drop constraint if exists custom_foods_recipe_lines_check;
alter table public.custom_foods add constraint custom_foods_recipe_lines_check
  check (
    recipe_lines is null
    or (
      jsonb_typeof(recipe_lines) = 'array'
      and jsonb_array_length(recipe_lines) <= 40
      and pg_column_size(recipe_lines) <= 65536
    )
  );
