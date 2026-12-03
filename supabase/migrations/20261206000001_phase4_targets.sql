-- Phase 4: category targets.
alter table public.categories
  add column target_type   text check (target_type in ('set_aside', 'refill', 'by_date')),
  add column target_amount bigint check (target_amount >= 0),
  add column target_date   date,
  add constraint categories_target_complete check (
    (target_type is null and target_amount is null and target_date is null)
    or (target_type in ('set_aside', 'refill') and target_amount is not null and target_date is null)
    or (target_type = 'by_date' and target_amount is not null and target_date is not null)
  );
