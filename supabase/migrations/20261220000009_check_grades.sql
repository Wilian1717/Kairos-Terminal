-- The live report card: every regular check is marked 16 hours later.
-- outcome: did the price rise 1R first (1), fall 1R first (-1), or neither (0)?
-- R = 1.5 x ATR at the check, the same rule as the model's labels, so the live
-- numbers can be compared with the exam. Written by the hourly worker run.
alter table public.reports
  add column outcome smallint check (outcome in (-1, 0, 1)),
  add column graded_at timestamptz;

-- The hourly run looks for regular checks that aren't marked yet
create index reports_to_grade_idx on public.reports (candle_time)
  where scheduled and graded_at is null;

-- Totals for the website, per call and per "chance of up" group (a few rows, so the
-- page never has to load thousands of checks). security_invoker: the view runs with
-- the reader's rights, so the owner-only row security of reports still applies.
create view public.check_grades with (security_invoker = true) as
  with once as (
    -- One mark per coin per candle: if a check was ever saved twice, keep the first
    select distinct on (symbol, interval, candle_time) call, p_up, outcome, candle_time
    from public.reports
    where outcome is not null
    order by symbol, interval, candle_time, created_at
  )
  select call,
         case when p_up < 0.30 then 0 when p_up < 0.40 then 1 when p_up < 0.50 then 2
              when p_up < 0.55 then 3 when p_up < 0.60 then 4 else 5 end as bucket,
         count(*)::int as n,
         avg(p_up)::float8 as predicted,
         avg((outcome = 1)::int)::float8 as went_up,
         avg((outcome = -1)::int)::float8 as went_down,
         min(candle_time) as first_at,
         max(candle_time) as last_at
  from once
  group by 1, 2;

grant select on public.check_grades to authenticated;
grant select on public.check_grades to service_role;
