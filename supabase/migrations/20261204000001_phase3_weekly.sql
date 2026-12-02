-- Phase 3: weekly view.

-- Categories you spend from week to week (e.g. groceries, eating out).
-- Money assigned to these makes up the weekly allowance.
alter table public.categories add column weekly boolean not null default false;

-- Day the standing order moves money into the Spending account (0 = Sunday … 6 = Saturday).
-- Weeks start on this day.
alter table public.settings
  add column standing_order_weekday int check (standing_order_weekday between 0 and 6);
