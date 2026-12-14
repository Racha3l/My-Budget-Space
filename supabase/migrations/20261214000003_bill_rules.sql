-- Your changes to the Bills view, kept for every pay period:
-- - hidden: "Not a bill" (left out of Bills every pay period)
-- - label / amount / day_of_month: your own name, amount or day for a bill
-- - manual: a bill you added yourself (bill_key starts with "manual:")
create table public.bill_rules (
  bill_key text primary key check (length(bill_key) between 1 and 200),
  label text check (label is null or length(label) between 1 and 100),
  hidden boolean not null default false,
  amount bigint check (amount is null or amount > 0),
  day_of_month int check (day_of_month is null or day_of_month between 1 and 31),
  manual boolean not null default false,
  updated_at timestamptz not null default now(),
  check (not manual or (amount is not null and day_of_month is not null and label is not null))
);

alter table public.bill_rules enable row level security;
create policy "signed-in user can read" on public.bill_rules for select to authenticated using (true);

revoke all on public.bill_rules from anon, authenticated;
grant select on public.bill_rules to authenticated;
grant select, insert, update, delete on public.bill_rules to service_role;
