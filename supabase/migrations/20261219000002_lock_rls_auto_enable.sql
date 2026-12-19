-- The auto-RLS event trigger fires on its own; nobody needs to call it through the API.
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
