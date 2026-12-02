-- Phase 1: local cache of YNAB data (accounts, payees, categories, transactions).
-- All amounts are stored in YNAB "milliunits": 1000 = £1.00.
--
-- Security model: only the server writes to these tables, using the service-role
-- key (which bypasses RLS). The signed-in user may read them. Sign-ups are
-- disabled in Supabase, so "authenticated" means you.

create table public.ynab_sync_state (
  budget_id         text primary key,
  server_knowledge  bigint,
  last_synced_at    timestamptz,
  last_attempt_at   timestamptz,
  last_error        text
);

-- One row per request sent to YNAB, so we can stay well under 200/hour.
create table public.ynab_api_calls (
  id         bigserial primary key,
  called_at  timestamptz not null default now(),
  method     text not null,
  path       text not null,
  status     int
);
create index ynab_api_calls_called_at_idx on public.ynab_api_calls (called_at);

create table public.accounts (
  id                 text primary key,           -- YNAB account id
  name               text not null,
  type               text not null,              -- checking, savings, creditCard, ...
  on_budget          boolean not null,
  closed             boolean not null default false,
  balance            bigint not null default 0,
  cleared_balance    bigint not null default 0,
  uncleared_balance  bigint not null default 0,
  transfer_payee_id  text,
  note               text,
  deleted            boolean not null default false,
  synced_at          timestamptz not null default now()
);

create table public.payees (
  id                   text primary key,
  name                 text not null,
  transfer_account_id  text,
  deleted              boolean not null default false
);

-- YNAB's own categories. Kept only so we can show them and write a category
-- back to YNAB; the app's real budget categories arrive in phase 2.
create table public.ynab_categories (
  id          text primary key,
  group_id    text,
  group_name  text,
  name        text not null,
  hidden      boolean not null default false,
  deleted     boolean not null default false
);

create table public.transactions (
  id                       text primary key,     -- YNAB transaction id
  account_id               text not null,
  date                     date not null,
  amount                   bigint not null,
  memo                     text,
  cleared                  text not null,        -- cleared | uncleared | reconciled
  approved                 boolean not null,
  flag_color               text,
  payee_id                 text,
  ynab_category_id         text,
  transfer_account_id      text,
  transfer_transaction_id  text,
  matched_transaction_id   text,
  import_id                text,
  import_payee_name        text,
  deleted                  boolean not null default false,
  synced_at                timestamptz not null default now()
);
create index transactions_account_date_idx on public.transactions (account_id, date desc);
create index transactions_date_idx on public.transactions (date desc);

create table public.subtransactions (
  id                   text primary key,
  transaction_id       text not null,
  amount               bigint not null,
  memo                 text,
  payee_id             text,
  ynab_category_id     text,
  transfer_account_id  text,
  deleted              boolean not null default false
);
create index subtransactions_transaction_idx on public.subtransactions (transaction_id);

-- Row level security: read-only for the signed-in user, no writes from the browser.
do $$
declare t text;
begin
  foreach t in array array[
    'ynab_sync_state','ynab_api_calls','accounts','payees',
    'ynab_categories','transactions','subtransactions'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy "signed-in user can read" on public.%I for select to authenticated using (true)', t);
  end loop;
end $$;
