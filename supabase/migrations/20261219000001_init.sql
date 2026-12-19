-- Kairos Terminal schema (spec section 11).
-- Every table has owner_id and Row Level Security: a logged-in user can only
-- see their own rows. The worker uses the secret key, which bypasses RLS.
-- New tables get NO automatic API access, so access is granted explicitly below.

create extension if not exists pgcrypto;

-- ------------------------------------------------------------------ tables

create table public.settings (
  owner_id uuid primary key default auth.uid(),
  currency text not null default 'USD' check (currency in ('USD', 'IDR')),
  risk_pct double precision not null default 0.01 check (risk_pct > 0 and risk_pct <= 0.05),
  loss_limit_streak int not null default 3 check (loss_limit_streak between 1 and 20),
  pause_hours int not null default 48 check (pause_hours between 1 and 720),
  watchlist text[] not null default array['BTCUSDT','ETHUSDT','SOLUSDT','BNBUSDT','XRPUSDT'],
  updated_at timestamptz not null default now()
);

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  symbol text not null,
  interval text not null default '1h',
  candle_time timestamptz not null,
  created_at timestamptz not null default now(),
  call text not null check (call in ('PUMP', 'DUMP', 'SKIP')),
  p_up double precision,
  p_down double precision,
  confidence double precision,
  entry double precision,
  stop_loss double precision,
  tps jsonb not null default '[]'::jsonb,
  size_pct double precision,
  atr double precision,
  levels jsonb,
  indicators jsonb,
  tags jsonb,
  chart_explanation text,
  news_summary text,
  risk_notes jsonb,
  ai_ok boolean not null default false,
  model_version text,
  horizon_hours int,
  paused boolean not null default false,
  low_liquidity boolean not null default false,
  scheduled boolean not null default true
);

create table public.news_items (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  report_id uuid references public.reports(id) on delete cascade,
  symbol text not null,
  source text,
  title text not null,
  url text,
  published_at timestamptz,
  fetched_at timestamptz not null default now(),
  sentiment double precision,
  importance int,
  type text
);

create table public.analysis_requests (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  kind text not null check (kind in ('analyze', 'backtest')),
  symbol text,
  params jsonb not null default '{}'::jsonb,
  status text not null default 'queued' check (status in ('queued', 'running', 'done', 'error')),
  error text,
  result_id uuid,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz
);

create table public.paper_accounts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  name text not null,
  start_balance_usd double precision not null check (start_balance_usd > 0),
  risk_pct double precision not null default 0.01 check (risk_pct > 0 and risk_pct <= 0.05),
  start_at timestamptz not null default now(),
  status text not null default 'active' check (status in ('active', 'paused')),
  paused_until timestamptz,
  equity_multiplier double precision not null default 1,
  created_at timestamptz not null default now()
);

create table public.paper_trades (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  account_id uuid not null references public.paper_accounts(id) on delete cascade,
  report_id uuid references public.reports(id) on delete set null,
  symbol text not null,
  opened_at timestamptz not null,
  entry double precision not null,
  stop double precision not null,
  tps jsonb not null,
  size_pct double precision not null,
  confidence double precision,
  status text not null default 'open' check (status in ('open', 'closed')),
  fills jsonb not null default '[]'::jsonb,
  tp_hits jsonb not null default '[false,false,false,false,false]'::jsonb,
  closed_at timestamptz,
  exit_reason text check (exit_reason in ('stop', 'breakeven', 'tp5', 'time')),
  r_multiple double precision,
  pnl_pct double precision,
  setup text,
  btc_mood text,
  big_news boolean not null default false,
  cause_tags text[],
  why_text text
);

create table public.trade_snapshots (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  trade_id uuid not null references public.paper_trades(id) on delete cascade,
  kind text not null check (kind in ('entry', 'update', 'exit')),
  taken_at timestamptz not null default now(),
  data jsonb not null default '{}'::jsonb
);

create table public.dump_warnings (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  report_id uuid references public.reports(id) on delete cascade,
  symbol text not null,
  created_at timestamptz not null default now(),
  candle_close timestamptz not null,
  entry double precision not null,
  atr double precision not null,
  horizon_hours int not null,
  resolved_at timestamptz,
  success boolean
);

create table public.performance_snapshots (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  account_id uuid not null references public.paper_accounts(id) on delete cascade,
  created_at timestamptz not null default now(),
  metrics jsonb not null default '{}'::jsonb,
  patterns jsonb not null default '{}'::jsonb
);

create table public.backtest_runs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  request_id uuid,
  params jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  metrics jsonb not null default '{}'::jsonb,
  equity_curve jsonb not null default '[]'::jsonb
);

create table public.model_versions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  version text not null,
  created_at timestamptz not null default now(),
  storage_path text not null,
  metrics jsonb not null default '{}'::jsonb,
  active boolean not null default false,
  edge_status text not null default 'not_proven' check (edge_status in ('proven', 'not_proven'))
);

create table public.fx_rates (
  date date primary key,
  owner_id uuid not null default auth.uid(),
  usd_idr double precision not null
);

create table public.runs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  workflow text not null,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null default 'running' check (status in ('running', 'ok', 'error')),
  details jsonb not null default '{}'::jsonb
);

create table public.monthly_summaries (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  month date not null,
  account_id uuid references public.paper_accounts(id) on delete cascade,
  text text,
  created_at timestamptz not null default now(),
  unique (account_id, month)
);

-- ------------------------------------------------------------------ indexes

create index reports_symbol_created on public.reports (symbol, created_at desc);
create index reports_created on public.reports (created_at desc);
create index news_items_report on public.news_items (report_id);
create index news_items_symbol_published on public.news_items (symbol, published_at desc);
create index analysis_requests_owner_created on public.analysis_requests (owner_id, created_at desc);
create index paper_trades_account_status on public.paper_trades (account_id, status);
create index paper_trades_report on public.paper_trades (report_id);
-- Safety rule 6.9: max one open paper trade per coin, enforced by the database too
create unique index paper_trades_one_open_per_coin on public.paper_trades (account_id, symbol) where status = 'open';
create index trade_snapshots_trade on public.trade_snapshots (trade_id, taken_at);
create index dump_warnings_report on public.dump_warnings (report_id);
create index dump_warnings_open on public.dump_warnings (created_at) where resolved_at is null;
create index performance_snapshots_account on public.performance_snapshots (account_id, created_at desc);
create index runs_workflow_started on public.runs (workflow, started_at desc);
create index monthly_summaries_account on public.monthly_summaries (account_id, month desc);

-- Latest report per coin. security_invoker makes the view respect RLS.
create view public.latest_reports with (security_invoker = true) as
  select distinct on (symbol) * from public.reports order by symbol, created_at desc;

-- ------------------------------------------------------------------ row level security

do $$
declare t text;
begin
  foreach t in array array['settings','reports','news_items','analysis_requests','paper_accounts',
    'paper_trades','trade_snapshots','dump_warnings','performance_snapshots','backtest_runs',
    'model_versions','fx_rates','runs','monthly_summaries']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "owner can read" on public.%I for select to authenticated using (owner_id = (select auth.uid()))', t);
  end loop;
end $$;

-- What the website may change (everything else is written only by the worker)
create policy "owner can insert settings" on public.settings for insert to authenticated
  with check (owner_id = (select auth.uid()));
create policy "owner can update settings" on public.settings for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "owner can insert accounts" on public.paper_accounts for insert to authenticated
  with check (owner_id = (select auth.uid()));
create policy "owner can update accounts" on public.paper_accounts for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "owner can delete accounts" on public.paper_accounts for delete to authenticated
  using (owner_id = (select auth.uid()));
create policy "owner can insert requests" on public.analysis_requests for insert to authenticated
  with check (owner_id = (select auth.uid()));

-- ------------------------------------------------------------------ grants

revoke all on all tables in schema public from anon;
grant select on all tables in schema public to authenticated;
grant insert, update on public.settings to authenticated;
grant insert, update, delete on public.paper_accounts to authenticated;
grant insert on public.analysis_requests to authenticated;
grant all on all tables in schema public to service_role;

-- ------------------------------------------------------------------ realtime

alter publication supabase_realtime add table public.reports, public.analysis_requests,
  public.paper_trades, public.performance_snapshots;

-- ------------------------------------------------------------------ storage (model files)

insert into storage.buckets (id, name, public) values ('models', 'models', false)
  on conflict (id) do nothing;
