-- CinephileAtlas Supabase Schema Reference
-- Run this in your Supabase SQL Editor if your project tables are not yet provisioned.

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique,
  display_name text,
  avatar_url text,
  home_city text,
  xp integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.passport_entries (
  user_id uuid not null references public.profiles(id) on delete cascade,
  location_id text not null,
  is_visited boolean not null default false,
  is_bucket_list boolean not null default false,
  gps_verified boolean not null default false,
  recreated_photo_url text,
  city text not null default '',
  visited_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, location_id)
);

create table if not exists public.user_badges (
  user_id uuid not null references public.profiles(id) on delete cascade,
  badge_id text not null,
  earned_at timestamptz not null default now(),
  primary key (user_id, badge_id)
);

create table if not exists public.friendships (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.profiles(id) on delete cascade,
  addressee_id uuid not null references public.profiles(id) on delete cascade,
  status text not null check (status in ('pending', 'accepted', 'declined')) default 'pending',
  created_at timestamptz not null default now(),
  unique (requester_id, addressee_id)
);

-- Enable RLS
alter table public.profiles enable row level security;
alter table public.passport_entries enable row level security;
alter table public.user_badges enable row level security;
alter table public.friendships enable row level security;

-- Public read access for leaderboards & friend profiles
create policy "Public profiles readable by all" on public.profiles for select using (true);
create policy "Users manage own profile" on public.profiles for all using (auth.uid() = id);

create policy "Passport entries readable for city leaderboards & compare" on public.passport_entries for select using (true);
create policy "Users manage own passport entries" on public.passport_entries for all using (auth.uid() = user_id);

create policy "User badges readable by all" on public.user_badges for select using (true);
create policy "Users manage own badges" on public.user_badges for all using (auth.uid() = user_id);

create policy "Users see own friendships" on public.friendships for select using (auth.uid() = requester_id or auth.uid() = addressee_id);
create policy "Users create friend requests" on public.friendships for insert with check (auth.uid() = requester_id);
create policy "Users update own friendships" on public.friendships for update using (auth.uid() = requester_id or auth.uid() = addressee_id);
create policy "Users delete own friendships" on public.friendships for delete using (auth.uid() = requester_id or auth.uid() = addressee_id);

-- Daily Challenge (1 attempt per user per UTC day; XP added via DB trigger)
create table if not exists public.daily_challenge_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  challenge_date date not null,
  location_id text not null,
  distance_km numeric not null,
  xp_earned integer not null default 0,
  created_at timestamptz not null default now(),
  unique (user_id, challenge_date)
);

alter table public.daily_challenge_attempts enable row level security;
create policy "Daily attempt counts readable by all" on public.daily_challenge_attempts for select using (true);
create policy "Users insert own daily attempts" on public.daily_challenge_attempts for insert with check (auth.uid() = user_id);


-- Global Community Filming Locations & Screenshot Storage
create table if not exists public.community_locations (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  media_type text not null default 'movie' check (media_type in ('movie', 'tv', 'anime', 'game')),
  release_year integer,
  genre text not null default 'Drama',
  location_name text not null,
  fictional_location text,
  shot_differs_from_set boolean not null default false,
  city text,
  country text,
  continent text default 'Global',
  lat double precision not null,
  lng double precision not null,
  scene_description text,
  access_status text not null default 'public' check (access_status in ('public', 'ticketed', 'private_exterior')),
  visitor_tip text,
  youtube_url text,
  proof_image_url text not null,
  scene_verified boolean not null default false,
  is_hidden boolean not null default false,
  submitted_by uuid not null references public.profiles(id) on delete cascade,
  submitted_by_username text,
  created_at timestamptz not null default now()
);

-- Safe idempotent migration for existing databases
alter table public.community_locations add column if not exists genre text not null default 'Drama';
alter table public.community_locations add column if not exists shot_differs_from_set boolean not null default false;
alter table public.community_locations add column if not exists continent text default 'Global';
alter table public.community_locations add column if not exists scene_verified boolean not null default false;
alter table public.community_locations add column if not exists is_hidden boolean not null default false;

do $$
declare
  c record;
begin
  for c in
    select conname
    from pg_constraint
    where conrelid = 'public.community_locations'::regclass
      and contype = 'c'
      and (
        pg_get_constraintdef(oid) ilike '%media_type%'
        or pg_get_constraintdef(oid) ilike '%category%'
        or pg_get_constraintdef(oid) ilike '%access_status%'
      )
  loop
    execute format('alter table public.community_locations drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.community_locations
  add constraint community_locations_media_type_check
  check (media_type in ('movie', 'tv', 'anime', 'game'));

alter table public.community_locations
  add constraint community_locations_access_status_check
  check (access_status in ('public', 'ticketed', 'private_exterior'));

notify pgrst, 'reload schema';

alter table public.community_locations enable row level security;
create policy "Community locations readable by all" on public.community_locations for select using (true);
create policy "Authenticated users insert own community locations" on public.community_locations for insert with check (auth.uid() = submitted_by);
create policy "Authors delete own community locations" on public.community_locations for delete using (auth.uid() = submitted_by);

-- Storage bucket for proof screenshots (public read, authenticated upload/delete in own folder)
insert into storage.buckets (id, name, public)
values ('location-proofs', 'location-proofs', true)
on conflict (id) do nothing;

create policy "Public read access for location proofs" on storage.objects for select using (bucket_id = 'location-proofs');
create policy "Authenticated users upload own location proofs" on storage.objects for insert with check (bucket_id = 'location-proofs' and auth.uid()::text = (storage.foldername(name))[1]);
create policy "Users delete own location proofs" on storage.objects for delete using (bucket_id = 'location-proofs' and auth.uid()::text = (storage.foldername(name))[1]);

-- Moderation & Admin Controls (added for pre-launch)
alter table public.profiles add column if not exists is_admin boolean not null default false;
alter table public.community_locations add column if not exists is_hidden boolean not null default false;

create policy "Admins update community locations" on public.community_locations
  for update using (
    exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin = true)
  );

create policy "Admins delete any community location" on public.community_locations
  for delete using (
    exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin = true)
  );

create table if not exists public.location_reports (
  id uuid primary key default gen_random_uuid(),
  location_id text not null,
  location_title text not null,
  is_community boolean not null default false,
  reported_by uuid not null references public.profiles(id) on delete cascade,
  reason text not null,
  details text,
  status text not null check (status in ('open', 'reviewed', 'dismissed')) default 'open',
  created_at timestamptz not null default now(),
  unique (location_id, reported_by)
);

alter table public.location_reports enable row level security;
create policy "Users create own location reports" on public.location_reports
  for insert with check (auth.uid() = reported_by);
create policy "Admins read location reports" on public.location_reports
  for select using (
    auth.uid() = reported_by
    or exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin = true)
  );
create policy "Admins update location reports" on public.location_reports
  for update using (
    exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin = true)
  );

-- Autonomous Pin Verification Agent Audit Table
create table if not exists public.pin_verifications (
  location_id text primary key,
  source_type text not null default 'seed' check (source_type in ('community', 'seed')),
  status text not null check (status in ('pending', 'verified', 'needs_review', 'flagged', 'unverifiable')),
  location_relation text not null default 'unknown' check (
    location_relation in ('shot_on_location', 'real_life_inspiration', 'set_here_filmed_elsewhere', 'unknown')
  ),
  confidence numeric(4,3) not null default 0.0,
  reasoning text not null default '',
  suggested_fixes jsonb not null default '{}'::jsonb,
  checks_json jsonb not null default '{}'::jsonb,
  evidence_urls text[] not null default '{}',
  reviewed_by_admin boolean not null default false,
  admin_note text,
  last_checked_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.pin_verifications add column if not exists admin_note text;

do $$
declare
  c record;
begin
  for c in
    select conname
    from pg_constraint
    where conrelid = 'public.pin_verifications'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%status%'
  loop
    execute format('alter table public.pin_verifications drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.pin_verifications
  add constraint pin_verifications_status_check
  check (status in ('pending', 'verified', 'needs_review', 'flagged', 'unverifiable'));

create index if not exists idx_pin_verifications_queue
  on public.pin_verifications (status, reviewed_by_admin, last_checked_at desc);

alter table public.pin_verifications enable row level security;

create policy "Pin verifications readable by all" on public.pin_verifications
  for select using (true);

create policy "Admins insert pin verifications" on public.pin_verifications
  for insert with check (
    exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin = true)
  );

create policy "Admins update pin verifications" on public.pin_verifications
  for update using (
    exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin = true)
  );

create policy "Admins delete pin verifications" on public.pin_verifications
  for delete using (
    exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin = true)
  );

-- Optional Pin Verification Agent Run Heartbeat Log
create table if not exists public.agent_runs (
  id uuid primary key default gen_random_uuid(),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  trigger_source text not null default 'manual',
  llm_provider text,
  batch_size integer not null default 15,
  processed_count integer not null default 0,
  verified_count integer not null default 0,
  needs_review_count integer not null default 0,
  flagged_count integer not null default 0,
  unverifiable_count integer not null default 0,
  error_count integer not null default 0,
  status text not null default 'running' check (status in ('running', 'completed', 'failed')),
  notes text
);

create index if not exists idx_agent_runs_started_at
  on public.agent_runs (started_at desc);

alter table public.agent_runs enable row level security;

create policy "Admins read agent runs" on public.agent_runs
  for select using (
    exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin = true)
  );

notify pgrst, 'reload schema';
