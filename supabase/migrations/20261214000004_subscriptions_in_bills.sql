-- Subscriptions go in Bills: move categories in a "Subscriptions" group there.
update public.categories c
set bills = true
from public.category_groups g
where g.id = c.group_id
  and g.name ~* 'subscription'
  and not c.weekly
  and c.credit_card_account_id is null;
