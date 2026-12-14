-- The day of the month a bill category goes out (null = worked out from
-- your transactions).
alter table public.categories
  add column due_day int check (due_day is null or due_day between 1 and 31);

-- A weekly spending limit for a credit card, shown on the This week tab.
create table public.card_limits (
  account_id text primary key,
  weekly_limit bigint not null check (weekly_limit > 0),
  updated_at timestamptz not null default now()
);

alter table public.card_limits enable row level security;
create policy "signed-in user can read" on public.card_limits for select to authenticated using (true);

revoke all on public.card_limits from anon, authenticated;
grant select on public.card_limits to authenticated;
grant select, insert, update, delete on public.card_limits to service_role;
