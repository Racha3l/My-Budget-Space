-- Phase 2: the app's own budget (categories, assigned money, settings).
-- Amounts are milliunits (1000 = £1.00).

create table public.settings (
  id                      int primary key default 1 check (id = 1),
  payday_day              int not null default 10 check (payday_day between 1 and 31),
  -- First pay period the budget covers (e.g. '2026-12'). Earlier history is ignored,
  -- and account balances at its start become money to assign.
  budget_start_period     text check (budget_start_period ~ '^\d{4}-\d{2}$'),
  bills_account_id        text,
  spending_account_id     text,
  credit_card_account_id  text,
  -- YNAB's "Inflow: Ready to Assign" category id.
  rta_ynab_category_id    text,
  updated_at              timestamptz not null default now()
);
insert into public.settings (id) values (1);

create table public.category_groups (
  id             uuid primary key default gen_random_uuid(),
  name           text not null,
  sort_order     int not null default 0,
  hidden         boolean not null default false,
  ynab_group_id  text unique,
  created_at     timestamptz not null default now()
);

create table public.categories (
  id                      uuid primary key default gen_random_uuid(),
  group_id                uuid not null references public.category_groups (id) on delete cascade,
  name                    text not null,
  sort_order              int not null default 0,
  hidden                  boolean not null default false,
  -- Linked YNAB category: categorising a transaction here also sets it in YNAB.
  ynab_category_id        text unique,
  -- Set for "Credit card payment" categories (used in phase 4).
  credit_card_account_id  text,
  created_at              timestamptz not null default now()
);
create index categories_group_idx on public.categories (group_id);

-- Money assigned to a category in a pay period.
create table public.assignments (
  period_key   text not null check (period_key ~ '^\d{4}-\d{2}$'),
  category_id  uuid not null references public.categories (id) on delete cascade,
  amount       bigint not null default 0,
  updated_at   timestamptz not null default now(),
  primary key (period_key, category_id)
);

-- Category chosen in the app for a category that has no YNAB equivalent.
-- When set, it wins over the YNAB category.
alter table public.transactions
  add column app_category_id uuid references public.categories (id) on delete set null;
alter table public.subtransactions
  add column app_category_id uuid references public.categories (id) on delete set null;

do $$
declare t text;
begin
  foreach t in array array['settings','category_groups','categories','assignments'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy "signed-in user can read" on public.%I for select to authenticated using (true)', t);
  end loop;
end $$;
