-- The most you can spend in a week, across your weekly categories.
alter table public.settings add column weekly_max bigint check (weekly_max is null or weekly_max >= 0);
