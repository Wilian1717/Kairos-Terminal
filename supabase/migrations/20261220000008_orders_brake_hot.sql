-- 1) "Buy at a price" orders for your practice account
-- 2) The news brake: big bad news turns a PUMP into SKIP, and each time is scored later
-- 3) Hot coins: the hourly list and its 24-hour scoreboard
--
-- New tables start with no rights for the website, then get exactly what it needs
-- (Supabase gives new tables broad default rights, so they are removed first).

-- ------------------------------------------------------------------ 1) buy at a price

-- A trade bought by an order gets its exact price (no slippage on the buy)
alter table public.paper_trades
  add column entry_kind text not null default 'market' check (entry_kind in ('market', 'limit'));

create table public.practice_orders (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  account_id uuid not null references public.paper_accounts(id) on delete cascade,
  symbol text not null check (symbol ~ '^[A-Z0-9]{2,15}USDT$'),
  limit_price double precision not null check (limit_price > 0),
  amount_usd double precision not null check (amount_usd > 0),
  stop double precision not null check (stop > 0),
  tps jsonb not null check (jsonb_typeof(tps) = 'array' and jsonb_array_length(tps) between 1 and 5),
  tp_fracs jsonb,
  placed_at timestamptz not null default now(),
  expires_at timestamptz not null,
  status text not null default 'waiting' check (status in ('waiting', 'filled', 'cancelled', 'expired')),
  checked_until timestamptz,       -- the worker has checked the price up to here
  filled_at timestamptz,
  fill_price double precision,
  trade_id uuid references public.paper_trades(id) on delete set null,
  cancelled_at timestamptz,
  note text,                       -- why an order ended without a buy
  kairos jsonb,                    -- what Kairos said when you placed it
  check (stop < limit_price)
);
create index practice_orders_status on public.practice_orders (status, placed_at);
create index practice_orders_account on public.practice_orders (account_id, status);
create index practice_orders_trade on public.practice_orders (trade_id);
-- One waiting order per coin (the website also refuses an order next to an open trade)
create unique index practice_orders_one_waiting_per_coin on public.practice_orders (account_id, symbol)
  where status = 'waiting';

alter table public.practice_orders enable row level security;
create policy "owner can read" on public.practice_orders for select to authenticated
  using (owner_id = (select auth.uid()));
-- Only into your own manual account, starting now, ending in 1 to 7 days
create policy "owner can place orders" on public.practice_orders for insert to authenticated
  with check (
    owner_id = (select auth.uid()) and status = 'waiting'
    and placed_at between now() - interval '5 minutes' and now() + interval '1 minute'
    and expires_at between placed_at + interval '23 hours' and placed_at + interval '7 days 1 hour'
    and exists (select 1 from public.paper_accounts a
                where a.id = account_id and a.owner_id = (select auth.uid()) and a.kind = 'manual'));
-- The only change the website can make: cancel a waiting order
create policy "owner can cancel orders" on public.practice_orders for update to authenticated
  using (owner_id = (select auth.uid()) and status = 'waiting')
  with check (owner_id = (select auth.uid()) and status = 'cancelled');

revoke all on public.practice_orders from anon, authenticated;
grant select on public.practice_orders to authenticated;
grant insert (account_id, symbol, limit_price, amount_usd, stop, tps, tp_fracs, expires_at, kairos)
  on public.practice_orders to authenticated;
grant update (status, cancelled_at) on public.practice_orders to authenticated;
grant all on public.practice_orders to service_role;

-- ------------------------------------------------------------------ 2) news brake

alter table public.reports add column news_brake jsonb;   -- the headline that stopped a buy

-- The view must be made again to include the new column
create or replace view public.latest_reports with (security_invoker = true) as
  select distinct on (symbol) * from public.reports order by symbol, created_at desc;

create table public.news_brakes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  report_id uuid references public.reports(id) on delete cascade,
  symbol text not null,
  created_at timestamptz not null default now(),
  candle_close timestamptz not null,
  entry double precision not null,
  atr double precision not null,
  horizon_hours int not null,
  headline jsonb not null default '{}'::jsonb,
  resolved_at timestamptz,
  -- after the horizon: would the stopped buy have lost (loss_avoided) or won (win_missed)?
  outcome text check (outcome in ('loss_avoided', 'win_missed', 'neither'))
);
create index news_brakes_open on public.news_brakes (created_at) where resolved_at is null;
create index news_brakes_report on public.news_brakes (report_id);

alter table public.news_brakes enable row level security;
create policy "owner can read" on public.news_brakes for select to authenticated
  using (owner_id = (select auth.uid()));
revoke all on public.news_brakes from anon, authenticated;
grant select on public.news_brakes to authenticated;
grant all on public.news_brakes to service_role;

-- ------------------------------------------------------------------ 3) hot coins

create table public.hot_lists (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  coins jsonb not null default '[]'::jsonb,
  scanned int,          -- big coins looked at
  headlines int         -- headlines read
);
create index hot_lists_created on public.hot_lists (created_at desc);

-- Every coin that joined the list, and its price 24 hours later (the scoreboard)
create table public.hot_picks (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  symbol text not null,
  listed_at timestamptz not null,
  price double precision not null,
  change_24h double precision,
  volume_ratio double precision,
  news_count int,
  call text,
  price_after double precision,
  change_after double precision,
  scored_at timestamptz
);
create index hot_picks_listed on public.hot_picks (listed_at desc);
create index hot_picks_unscored on public.hot_picks (listed_at) where scored_at is null;

alter table public.hot_lists enable row level security;
alter table public.hot_picks enable row level security;
create policy "owner can read" on public.hot_lists for select to authenticated
  using (owner_id = (select auth.uid()));
create policy "owner can read" on public.hot_picks for select to authenticated
  using (owner_id = (select auth.uid()));
revoke all on public.hot_lists, public.hot_picks from anon, authenticated;
grant select on public.hot_lists, public.hot_picks to authenticated;
grant all on public.hot_lists, public.hot_picks to service_role;

-- ------------------------------------------------------------------ realtime

alter publication supabase_realtime add table public.practice_orders, public.hot_lists;
