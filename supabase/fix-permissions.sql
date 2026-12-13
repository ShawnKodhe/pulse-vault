-- Fixes "permission denied for table ..." errors (Postgres code 42501).
-- Run this once in the Supabase SQL editor.
--
-- The app's tables exist, but the `authenticated` / `anon` roles were never
-- granted table privileges. RLS policies only filter rows; the role still
-- needs GRANTs before PostgREST can touch the table.

grant usage on schema public to anon, authenticated;

-- Signed-in users need full access to their own rows (RLS still restricts rows).
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- Anonymous visitors only need read access, and RLS decides what is visible.
grant select on all tables in schema public to anon;
grant usage, select on all sequences in schema public to anon;

-- Make sure tables/sequences created later also get the same privileges.
alter default privileges in schema public
  grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public
  grant usage, select on sequences to authenticated;
alter default privileges in schema public
  grant select on tables to anon;
alter default privileges in schema public
  grant usage, select on sequences to anon;
