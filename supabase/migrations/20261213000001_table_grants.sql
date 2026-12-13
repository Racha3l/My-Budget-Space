-- Newer Supabase projects don't grant table access to the API roles
-- automatically, so grant exactly what the app needs:
--   authenticated (you, signed in): read only (row level security still applies)
--   service_role (the app's server): read and write
--   anon (not signed in): nothing
do $$
declare t text;
begin
  foreach t in array array[
    'ynab_sync_state','ynab_api_calls','accounts','payees','ynab_categories',
    'transactions','subtransactions','settings','category_groups','categories','assignments'
  ] loop
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to service_role', t);
  end loop;
end $$;

grant usage, select on sequence public.ynab_api_calls_id_seq to service_role;
