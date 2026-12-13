-- Adds the play history table used by Home / Analytics if it is missing.
-- Safe to run on an existing database.

create table if not exists public.play_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  track_id uuid not null references public.tracks(id) on delete cascade,
  played_at timestamptz not null default now(),
  duration_listened double precision not null default 0
);

alter table public.play_history enable row level security;

do $$
begin
  create policy "Users can view own history" on public.play_history
    for select using (auth.uid() = user_id);
exception when duplicate_object then null;
end $$;

do $$
begin
  create policy "Users can insert own history" on public.play_history
    for insert with check (auth.uid() = user_id);
exception when duplicate_object then null;
end $$;

create index if not exists play_history_user_id_played_at_idx
  on public.play_history(user_id, played_at desc);

grant select, insert, update, delete on public.play_history to authenticated;
grant select on public.play_history to anon;
