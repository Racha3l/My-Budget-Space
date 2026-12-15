-- YNAB is in charge of the budget: the app copies YNAB's month figures
-- (Ready to Assign, and each category's assigned, activity and available)
-- and budgets by calendar month, like YNAB.

create table public.ynab_months (
  month           text primary key check (month ~ '^\d{4}-\d{2}$'),
  income          bigint not null default 0,
  budgeted        bigint not null default 0,
  activity        bigint not null default 0,
  to_be_budgeted  bigint not null default 0,
  deleted         boolean not null default false,
  synced_at       timestamptz not null default now()
);

create table public.ynab_month_categories (
  month             text not null check (month ~ '^\d{4}-\d{2}$'),
  ynab_category_id  text not null,
  budgeted          bigint not null default 0,
  activity          bigint not null default 0,
  balance           bigint not null default 0,
  primary key (month, ynab_category_id)
);

alter table public.ynab_months enable row level security;
alter table public.ynab_month_categories enable row level security;
create policy "signed-in user can read" on public.ynab_months for select to authenticated using (true);
create policy "signed-in user can read" on public.ynab_month_categories for select to authenticated using (true);

revoke all on public.ynab_months, public.ynab_month_categories from anon, authenticated;
grant select on public.ynab_months, public.ynab_month_categories to authenticated;
grant select, insert, update, delete on public.ynab_months, public.ynab_month_categories to service_role;

-- The next sync fetches everything once, so every month's figures come in.
update public.ynab_sync_state set server_knowledge = null;
