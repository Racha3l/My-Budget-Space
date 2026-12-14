-- Bills you won't pay in a particular pay period ("Skip this pay period"
-- on the Bills view). A skipped bill isn't counted in "Still to come".
create table public.bill_skips (
  period_key text not null check (period_key ~ '^\d{4}-\d{2}$'),
  bill_key text not null check (length(bill_key) between 1 and 200),
  label text not null default '',
  created_at timestamptz not null default now(),
  primary key (period_key, bill_key)
);

alter table public.bill_skips enable row level security;
create policy "signed-in user can read" on public.bill_skips for select to authenticated using (true);

revoke all on public.bill_skips from anon, authenticated;
grant select on public.bill_skips to authenticated;
grant select, insert, update, delete on public.bill_skips to service_role;
