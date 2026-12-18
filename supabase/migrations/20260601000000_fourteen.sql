-- Card game "14" (Lebanese rummy). One row per room; the whole game lives in `state`.
-- `version` is bumped on every write so clients can use optimistic concurrency
-- (update ... where version = <the version they last saw>).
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

create index if not exists fourteen_games_updated_at_idx on public.fourteen_games(updated_at desc);

alter publication supabase_realtime add table public.fourteen_games;
