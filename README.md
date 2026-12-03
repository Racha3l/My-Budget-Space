# Pound Planner

A personal, zero-based ("give every pound a job") budgeting app for one person in
the UK. Bank transactions come from **YNAB** (so YNAB's UK bank sync keeps
working); the budget itself (categories, assigned money, pay periods) lives in
this app's own database.

> **Status: Phase 4 of 5.** YNAB sync, transactions, pay periods, the budget,
> the weekly view, credit cards, targets, splits and reports work. Deployment
> (and a complete beginner's guide to it) comes in Phase 5.

## Using it

- **Budget tab.** The first time, tap **Copy categories from YNAB**. Your
  assigned amounts are *not* copied: you assign money here, per pay period.
  Tap a category to assign money, move money, or cover overspending.
- **Pay periods** run from payday to the day before the next payday. If payday
  is a weekend or an England & Wales bank holiday, the period starts on the
  working day before. Set your payday in **Settings** (default: the 10th).
- **Budget start.** The budget starts with the pay period you first open it in
  (change it in Settings). Your account balances on that day become money to
  assign; older transactions are ignored.
- **Rolling over.** Money left in a category carries into the next period.
  Overspending doesn't: as in YNAB, it's taken from next period's Ready to Assign.
- **Transactions.** Tap one to set its category or memo. Saving also approves
  it. All three (category, memo, approval) are written back to YNAB.
  "New imports" has an **Approve all** button. Categories you create only in
  this app aren't sent to YNAB; the transaction keeps its YNAB category there.
- **Weekly view** (Budget → *This week*). Set up once:
  1. **Settings:** choose your Bills, Spending and credit card accounts, and
     the day your standing order arrives (weeks start on that day).
  2. **Budget → Edit categories:** tap **Weekly** on the categories you spend
     from week to week. Leave bills and savings unmarked.

  Each pay period, the money you assign to weekly categories × 12 ÷ 52 is your
  weekly allowance (and what to set your standing order to). Unspent money
  rolls into the next week; overspending comes off it. Spending counts if it's
  in a weekly category (on the Spending account, credit card, or elsewhere), or
  uncategorised on the Spending account. The weekly standing order is
  recognised as a transfer, even when YNAB hasn't linked the two halves: a
  Bills outflow and a Spending inflow of the same amount within 3 days.
  Periods with 5 standing-order days get a warning to keep an extra week in Bills.
- **Nudges.** The home screen warns when you're over pace or over the week's
  allowance, and for the first week after payday shows a summary of the last
  pay period (spent, left, weeks within budget).
- **Credit cards** work like YNAB. Each card gets a category under *Credit Card
  Payments* (created for you). When you buy something on the card in a category
  that has money, that money moves into the card's payment category, ready to
  pay the bill. If the category didn't have enough, the shortfall is card debt:
  it isn't taken from Ready to Assign, and the card row shows how much of the
  balance isn't covered. Paying the card from a bank account (a transfer in
  YNAB) uses up the payment category.
- **Targets.** Tap a category → *Target*. Three kinds:
  *set aside* an amount every pay period; *refill up to* an amount (tops up
  whatever is left over); or *have an amount by a date* (spread over the pay
  periods until then). Categories short of their target get an amber "under"
  pill. **Assign to targets** fills them all from Ready to Assign, in budget
  order, until the money runs out.
- **Splits.** On a transaction, tap **Split across categories**, then enter
  the parts. The parts must add up to the total. The split is saved to YNAB.
  YNAB's API can't change a split that already exists, so after that you can
  change each part's category here, but those changes are kept in this app only.
- **Reports** tab. *Spending by category* for any pay period, and *spending over
  time* for the last 6 or 12 pay periods (all spending or one category, with a
  table view). Spending is money out minus refunds; card purchases count when
  you buy, and card payments, the standing order and income don't count.
  Reports go back before your budget start, as far as YNAB has data.
- **Bank holidays** come from gov.uk's official list (cached daily). If gov.uk
  can't be reached, the app uses the standard England & Wales rules.

---

## How it works

| Piece | What it does |
| --- | --- |
| **Next.js** (App Router, TypeScript) | The web app. Runs on Vercel. |
| **Supabase** | Postgres database + login. |
| **YNAB API** | Source of accounts and transactions. |

- **Your YNAB token never leaves the server.** It is only read in
  `src/lib/ynab/client.ts`, which is marked `server-only`, so the build fails
  if any browser code tries to import it.
- **One request per sync.** The app calls `GET /budgets/{id}` with YNAB's
  `last_knowledge_of_server`, so after the first sync it only downloads what
  changed.
- **Rate limit safety.** Every YNAB request is logged. Automatic syncs (when you
  open the app or switch back to it) happen at most every 5 minutes; "Sync now"
  is allowed every 20 seconds; and the app stops at 150 requests an hour (YNAB
  allows 200).
- **Writes to YNAB** are limited to a transaction's category, memo and
  approval, and splitting an unsplit transaction (`updateYnabTransactions`).
- **Security.** Every page requires login. Only the email in `ALLOWED_EMAIL` can
  sign in. In the database, the signed-in user can read; only the server
  (using the service-role key) can write.

---

## Running it on your computer

You need **Node.js 22 or newer** and **Docker Desktop** (for a local database).

1. Install packages:
   ```bash
   npm install
   ```
2. Start a local Supabase (database + login) in Docker:
   ```bash
   npx supabase start
   ```
   It prints an `API URL`, an `anon key` and a `service_role key`. It also
   creates the tables from `supabase/migrations/`.
3. Copy the example settings file and fill it in:
   ```bash
   cp .env.example .env.local
   ```
   - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` and
     `SUPABASE_SERVICE_ROLE_KEY` come from step 2.
   - `ALLOWED_EMAIL` is your email address.
   - `YNAB_ACCESS_TOKEN`: in YNAB, open **Account Settings → Developer
     Settings → New Token**. Copy it straight into `.env.local`.
     (`.env.local` is ignored by git, so it will not be committed.)
4. Create your login. Open the local Supabase dashboard (the `Studio URL` from
   step 2), go to **Authentication → Users → Add user**, and enter your email
   and a password. Tick **Auto Confirm User**.
5. Start the app:
   ```bash
   npm run dev
   ```
   Open http://localhost:3000, sign in, and your YNAB accounts and transactions
   appear after the first sync.

### Tests

```bash
npm test
```

```bash
npm run lint
```

```bash
npm run typecheck
```

---

## Environment variables

| Name | Secret? | Where it comes from |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | no | Supabase → Project Settings → API |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | no | Supabase → Project Settings → API |
| `SUPABASE_SERVICE_ROLE_KEY` | **yes** | Supabase → Project Settings → API |
| `ALLOWED_EMAIL` | no | Your email address |
| `YNAB_ACCESS_TOKEN` | **yes** | YNAB → Account Settings → Developer Settings |
| `YNAB_BUDGET_ID` | no | Optional. Defaults to `last-used` |

---

## Project layout

```
src/
  proxy.ts                 Redirects anyone not signed in to /login
  app/
    login/                 Sign-in page
    (app)/                 Signed-in pages: home, budget, reports,
                           accounts, transactions, settings
    actions.ts             "Sync now" server action
    manifest.ts            PWA manifest (installable on your phone)
  lib/
    ynab/                  YNAB client, delta sync, rate limiting (server-only)
    dates/                 Pay periods and bank holidays (pure, fully tested)
    weeks/                 Weeks, allowance, pace, standing-order detection
    budget/                Budget maths incl. credit cards and targets (pure,
                           tested), loading, category import
    reports/               Spending by category / over time (maths tested)
    supabase/              Database clients
    data.ts                Reads accounts/transactions for the pages
supabase/migrations/       Database tables
tests/                     Unit tests (Vitest)
```
