-- PulseVault Supabase schema
-- Run this in the Supabase SQL editor.

create extension if not exists "pgcrypto";

-- Profiles (mirrors auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique not null,
  email text,
  avatar_url text,
  bio text,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "Profiles are viewable by everyone" on public.profiles
  for select using (true);
create policy "Users can insert own profile" on public.profiles
  for insert with check (auth.uid() = id);
create policy "Users can update own profile" on public.profiles
  for update using (auth.uid() = id);

-- Auto-create profile on signup
create or replace function public.handle_new_user()
returns trigger as $$
begin
  insert into public.profiles (id, username, email)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'username', split_part(new.email, '@', 1)),
    new.email
  );
  return new;
end;
$$ language plpgsql security definer;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- Tracks
create table if not exists public.tracks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  artist text,
  album text,
  genre text,
  duration double precision not null default 0,
  file_path text not null,
  file_url text not null,
  thumbnail_url text,
  format text not null default 'mp3',
  file_size bigint not null default 0,
  source text not null default 'upload' check (source in ('upload','youtube')),
  play_count integer not null default 0,
  bass_boost_db integer not null default 0,
  created_at timestamptz not null default now()
);

alter table public.tracks enable row level security;

create policy "Tracks are viewable by owner" on public.tracks
  for select using (auth.uid() = user_id);
create policy "Users can insert own tracks" on public.tracks
  for insert with check (auth.uid() = user_id);
create policy "Users can update own tracks" on public.tracks
  for update using (auth.uid() = user_id);
create policy "Users can delete own tracks" on public.tracks
  for delete using (auth.uid() = user_id);

create index if not exists tracks_user_id_created_at_idx on public.tracks(user_id, created_at desc);

-- Playlists
create table if not exists public.playlists (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  description text,
  cover_url text,
  is_public boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.playlists enable row level security;

create policy "Public playlists are viewable" on public.playlists
  for select using (is_public or auth.uid() = user_id);
create policy "Users can insert own playlists" on public.playlists
  for insert with check (auth.uid() = user_id);
create policy "Users can update own playlists" on public.playlists
  for update using (auth.uid() = user_id);
create policy "Users can delete own playlists" on public.playlists
  for delete using (auth.uid() = user_id);

create index if not exists playlists_user_id_idx on public.playlists(user_id);

-- Playlist tracks (join table)
create table if not exists public.playlist_tracks (
  id uuid primary key default gen_random_uuid(),
  playlist_id uuid not null references public.playlists(id) on delete cascade,
  track_id uuid not null references public.tracks(id) on delete cascade,
  position integer not null default 0,
  added_at timestamptz not null default now(),
  unique (playlist_id, track_id)
);

alter table public.playlist_tracks enable row level security;

create policy "Playlist tracks viewable if playlist viewable" on public.playlist_tracks
  for select using (
    exists (
      select 1 from public.playlists p
      where p.id = playlist_id and (p.is_public or p.user_id = auth.uid())
    )
  );
create policy "Users can manage own playlist tracks" on public.playlist_tracks
  for insert with check (
    exists (select 1 from public.playlists p where p.id = playlist_id and p.user_id = auth.uid())
  );
create policy "Users can update own playlist tracks" on public.playlist_tracks
  for update using (
    exists (select 1 from public.playlists p where p.id = playlist_id and p.user_id = auth.uid())
  );
create policy "Users can delete own playlist tracks" on public.playlist_tracks
  for delete using (
    exists (select 1 from public.playlists p where p.id = playlist_id and p.user_id = auth.uid())
  );

create index if not exists playlist_tracks_playlist_id_idx on public.playlist_tracks(playlist_id, position);

-- Play history (for analytics)
create table if not exists public.play_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  track_id uuid not null references public.tracks(id) on delete cascade,
  played_at timestamptz not null default now(),
  duration_listened double precision not null default 0
);

alter table public.play_history enable row level security;

create policy "Users can view own history" on public.play_history
  for select using (auth.uid() = user_id);
create policy "Users can insert own history" on public.play_history
  for insert with check (auth.uid() = user_id);

create index if not exists play_history_user_id_played_at_idx on public.play_history(user_id, played_at desc);

-- Increment play count helper
create or replace function public.increment_play_count(t_id uuid)
returns void as $$
begin
  update public.tracks set play_count = play_count + 1 where id = t_id;
end;
$$ language plpgsql security definer;

-- Table privileges for PostgREST roles (RLS still restricts rows)
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant select on all tables in schema public to anon;
grant usage, select on all sequences in schema public to anon;

alter default privileges in schema public
  grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public
  grant usage, select on sequences to authenticated;
alter default privileges in schema public
  grant select on tables to anon;
alter default privileges in schema public
  grant usage, select on sequences to anon;

-- Storage buckets (run these in Storage UI if SQL storage isn't enabled)
-- Create buckets: "tracks" (public) and "covers" (public)
-- Storage policies (for the "tracks" bucket):
--   allow authenticated users to upload to their own folder: (bucket_id = 'tracks' AND auth.uid()::text = (storage.foldername(name))[1])
--   allow public read
-- Same for "covers".
