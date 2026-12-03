-- The weekly standing order arrives on Monday (1). Weeks run Monday–Sunday.
alter table public.settings alter column standing_order_weekday set default 1;
update public.settings set standing_order_weekday = 1 where standing_order_weekday is null;
