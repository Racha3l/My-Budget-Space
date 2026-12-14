-- "Always put this payee's payments in this category."
-- payee_key: "payee:<YNAB payee id>", or "import:<bank's payee name, lower case>"
-- for payments YNAB hasn't matched to a payee. Applied to new imports (and to
-- uncategorised payments) after each sync; approved payments are left alone.
create table public.payee_rules (
  payee_key text primary key check (payee_key ~ '^(payee|import):.' and length(payee_key) <= 220),
  category_id uuid not null references public.categories (id) on delete cascade,
  label text not null check (length(label) between 1 and 200),
  updated_at timestamptz not null default now()
);
create index payee_rules_category_idx on public.payee_rules (category_id);

alter table public.payee_rules enable row level security;
create policy "signed-in user can read" on public.payee_rules for select to authenticated using (true);

revoke all on public.payee_rules from anon, authenticated;
grant select on public.payee_rules to authenticated;
grant select, insert, update, delete on public.payee_rules to service_role;
