-- Where Kairos would put the stop loss and targets if you bought now, for every
-- call (Kairos itself only trades it on a PUMP). Shown in "My practice".
alter table public.reports add column plan jsonb;

-- A view keeps the column list it was made with, so remake it to include plan
create or replace view public.latest_reports with (security_invoker = true) as
  select distinct on (symbol) * from public.reports order by symbol, created_at desc;
