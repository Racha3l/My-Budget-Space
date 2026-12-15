-- Show or hide the Activity column on the budget screens.
alter table public.settings add column show_activity boolean not null default true;
