-- Hourly news watch for coins in open trades (warning only: it never sells).
-- Every headline the AI scored is kept, so the same headline is never scored
-- or shown twice. `level` is set only for news big enough to warn about.

create table public.watched_news (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  symbol text not null,
  title text not null,
  url text,
  source text,
  published_at timestamptz not null,
  sentiment double precision,       -- -1 (very bad) to 1 (very good), from the AI
  importance smallint,              -- 1 (minor) to 5 (huge), from the AI
  type text,                        -- listing, hack, regulation, partnership, macro, other
  level text check (level in ('bad', 'big', 'good')),
  unique (owner_id, symbol, title)
);
create index watched_news_alerts on public.watched_news (published_at desc) where level is not null;

alter table public.watched_news enable row level security;
create policy "owner can read" on public.watched_news for select to authenticated
  using (owner_id = (select auth.uid()));
revoke all on public.watched_news from anon, authenticated;
grant select on public.watched_news to authenticated;
grant all on public.watched_news to service_role;

-- The dashboard refreshes by itself when a warning arrives
alter publication supabase_realtime add table public.watched_news;
