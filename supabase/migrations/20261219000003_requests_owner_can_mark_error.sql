-- The website marks its own request as failed when GitHub refuses to start the worker.
-- Only these three columns can be changed by the logged-in owner.
grant update (status, error, finished_at) on public.analysis_requests to authenticated;
create policy "owner can update requests" on public.analysis_requests for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
