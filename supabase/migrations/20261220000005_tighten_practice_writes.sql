-- Keep the practice record honest:
-- 1) the website may only change an account's name, start balance, risk and pause,
--    never its kind or its results (equity), which only the worker writes
-- 2) your own trades must start now: no back-dating a trade to use hindsight

revoke update on public.paper_accounts from authenticated;
grant update (name, start_balance_usd, risk_pct, status) on public.paper_accounts to authenticated;

drop policy "owner can open manual trades" on public.paper_trades;
create policy "owner can open manual trades" on public.paper_trades for insert to authenticated
  with check (
    owner_id = (select auth.uid()) and source = 'manual' and status = 'open'
    and opened_at between now() - interval '5 minutes' and now() + interval '1 minute'
    and exists (select 1 from public.paper_accounts a
                where a.id = account_id and a.owner_id = (select auth.uid()) and a.kind = 'manual'));
