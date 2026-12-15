-- Planning ahead.
-- pay_plans: your expected pay for a coming pay period, and when the plan
-- was turned into real assignments (applied_at).
-- plan_amounts: how much of that pay you plan to give each category. Plans
-- don't touch Ready to Assign until you apply them.
create table public.pay_plans (
  period_key text primary key check (period_key ~ '^\d{4}-\d{2}$'),
  expected_income bigint check (expected_income is null or expected_income >= 0),
  applied_at timestamptz,
  updated_at timestamptz not null default now()
);

create table public.plan_amounts (
  period_key text not null check (period_key ~ '^\d{4}-\d{2}$'),
  category_id uuid not null references public.categories (id) on delete cascade,
  amount bigint not null check (amount >= 0),
  updated_at timestamptz not null default now(),
  primary key (period_key, category_id)
);
create index plan_amounts_category_idx on public.plan_amounts (category_id);

-- Future purchases: a category saving up for something (with a by-date target).
alter table public.categories add column purchase boolean not null default false;

alter table public.pay_plans enable row level security;
alter table public.plan_amounts enable row level security;
create policy "signed-in user can read" on public.pay_plans for select to authenticated using (true);
create policy "signed-in user can read" on public.plan_amounts for select to authenticated using (true);

revoke all on public.pay_plans, public.plan_amounts from anon, authenticated;
grant select on public.pay_plans, public.plan_amounts to authenticated;
grant select, insert, update, delete on public.pay_plans, public.plan_amounts to service_role;
