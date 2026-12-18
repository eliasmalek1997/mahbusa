-- Run this in your Supabase SQL editor to set up the Mahbusa schema.

create table if not exists public.games (
  id            uuid primary key default gen_random_uuid(),
  room_code     text unique not null,
  status        text not null default 'waiting' check (status in ('waiting', 'active', 'complete')),
  player1_name  text not null default '',
  player2_name  text not null default '',
  current_turn  smallint not null default 1,
  game_state    jsonb not null,
  winner        smallint,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table if not exists public.game_events (
  id         uuid primary key default gen_random_uuid(),
  game_id    uuid not null references public.games(id) on delete cascade,
  type       text not null,
  payload    jsonb not null default '{}',
  created_at timestamptz not null default now()
);

-- Enable Row Level Security
alter table public.games enable row level security;
alter table public.game_events enable row level security;

-- Allow anyone to read and write games (no auth required for MVP)
create policy "Public read" on public.games for select using (true);
create policy "Public insert" on public.games for insert with check (true);
create policy "Public update" on public.games for update using (true);

create policy "Public read events" on public.game_events for select using (true);
create policy "Public insert events" on public.game_events for insert with check (true);

-- Enable Realtime on games table
-- Go to Supabase dashboard → Database → Replication and enable "games" table,
-- or run:
-- alter publication supabase_realtime add table public.games;

-- ─── Card game "14" ──────────────────────────────────────────────────────────
-- (same as supabase/migrations/20260601000000_fourteen.sql)
create table if not exists public.fourteen_games (
  room_code   text primary key,
  status      text not null default 'waiting' check (status in ('waiting', 'active', 'complete')),
  state       jsonb not null,
  version     int not null default 1,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

alter table public.fourteen_games enable row level security;
create policy "Public select" on public.fourteen_games for select using (true);
create policy "Public insert" on public.fourteen_games for insert with check (true);
create policy "Public update" on public.fourteen_games for update using (true);

alter publication supabase_realtime add table public.fourteen_games;
