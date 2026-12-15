-- A bill's day can be 0, meaning "no set day" (N/A): it doesn't always go
-- out on the same day of the month.
alter table public.bill_rules drop constraint bill_rules_day_of_month_check;
alter table public.bill_rules add constraint bill_rules_day_of_month_check
  check (day_of_month is null or day_of_month between 0 and 31);
alter table public.categories drop constraint categories_due_day_check;
alter table public.categories add constraint categories_due_day_check
  check (due_day is null or due_day between 0 and 31);
