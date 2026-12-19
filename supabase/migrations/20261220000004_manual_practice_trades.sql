-- Your own practice trades, next to Kairos's.
-- They live in "manual" accounts, so they never mix into Kairos's honest record.

alter table public.paper_accounts
  add column kind text not null default 'auto' check (kind in ('auto', 'manual'));

alter table public.paper_trades
  add column source text not null default 'kairos' check (source in ('kairos', 'manual')),
  add column tp_fracs jsonb,                         -- share sold at each target (null = Kairos's split)
  add column time_limit_hours int default 72,         -- null = no time limit (your trades)
  add column close_requested_at timestamptz;          -- "Sell now" pressed at this moment

alter table public.paper_trades drop constraint paper_trades_exit_reason_check;
alter table public.paper_trades add constraint paper_trades_exit_reason_check
  check (exit_reason in ('stop', 'breakeven', 'tp5', 'time', 'manual'));

-- The website may open a trade only in your own manual account, and only open
create policy "owner can open manual trades" on public.paper_trades for insert to authenticated
  with check (
    owner_id = (select auth.uid()) and source = 'manual' and status = 'open'
    and exists (select 1 from public.paper_accounts a
                where a.id = account_id and a.owner_id = (select auth.uid()) and a.kind = 'manual'));

-- ... and may only ask to sell your own open manual trade (the worker does the selling)
create policy "owner can sell manual trades" on public.paper_trades for update to authenticated
  using (owner_id = (select auth.uid()) and source = 'manual' and status = 'open')
  with check (owner_id = (select auth.uid()) and source = 'manual');

create policy "owner can note manual trades" on public.trade_snapshots for insert to authenticated
  with check (
    owner_id = (select auth.uid()) and kind = 'entry'
    and exists (select 1 from public.paper_trades t
                where t.id = trade_id and t.owner_id = (select auth.uid()) and t.source = 'manual'));

grant insert (account_id, symbol, opened_at, entry, stop, tps, size_pct, confidence, setup, btc_mood,
              big_news, source, tp_fracs, time_limit_hours) on public.paper_trades to authenticated;
grant update (close_requested_at) on public.paper_trades to authenticated;
grant insert (trade_id, kind, taken_at, data) on public.trade_snapshots to authenticated;
