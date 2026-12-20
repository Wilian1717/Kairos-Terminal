-- Supabase's own timer starts the GitHub runs on time.
-- Why: GitHub's free timer often runs late or skips runs (on the first day, only
-- 2 of about 10 hourly checks ran). pg_cron is exact to the minute, and pg_net
-- sends the "start this workflow" request to GitHub. GitHub's own schedule stays
-- on as a backup; the worker skips a run that was already done.
--
-- The GitHub token is NOT in this file: the owner adds it in the Supabase
-- dashboard (Vault, secret name github_dispatch_token). Until then the jobs
-- do nothing and GitHub's timer keeps working alone.

create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

-- Not exposed through the website API: only the database itself can use it
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create or replace function private.start_workflow(workflow text, inputs jsonb default '{}'::jsonb)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  token text;
begin
  if workflow !~ '^[a-z]+\.yml$' then
    raise exception 'bad workflow name';
  end if;
  select decrypted_secret into token from vault.decrypted_secrets where name = 'github_dispatch_token' limit 1;
  if coalesce(token, '') = '' then
    raise notice 'github_dispatch_token is not in Vault yet: skipped';
    return null;
  end if;
  return net.http_post(
    url := 'https://api.github.com/repos/Wilian1717/kairos-terminal/actions/workflows/' || workflow || '/dispatches',
    body := jsonb_build_object('ref', 'main', 'inputs', inputs),
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || token,
      'Accept', 'application/vnd.github+json',
      'X-GitHub-Api-Version', '2022-11-28',
      'User-Agent', 'kairos-supabase-timer',
      'Content-Type', 'application/json'),
    timeout_milliseconds := 10000);
end;
$$;

revoke all on function private.start_workflow(text, jsonb) from public, anon, authenticated;

-- Same times as the GitHub schedules (UTC)
select cron.schedule('kairos-paper', '17 * * * *', $$select private.start_workflow('paper.yml')$$);
select cron.schedule('kairos-analyze', '7 */4 * * *', $$select private.start_workflow('analyze.yml')$$);
select cron.schedule('kairos-retrain', '23 2 * * 1', $$select private.start_workflow('retrain.yml')$$);
-- Keep the timer's own log small
select cron.schedule('kairos-cron-cleanup', '41 3 * * *',
  $$delete from cron.job_run_details where end_time < now() - interval '7 days'$$);
