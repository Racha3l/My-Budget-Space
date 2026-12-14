-- Where a category shows in the budget: This week (weekly = true),
-- Bills (bills = true) or, if neither, Pay period.
alter table public.categories add column bills boolean not null default false;
alter table public.categories
  add constraint categories_one_home check (not (weekly and bills));
