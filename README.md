# Pound Planner

A personal, zero-based ("give every pound a job") budgeting app for one person in
the UK. Bank transactions come from **YNAB** (so YNAB's UK bank sync keeps
working); the budget itself (categories, assigned money, pay periods) lives in
this app's own database.

> **Status: Phase 2 of 5.** YNAB sync, transactions, pay periods and the budget
> screen work. The weekly view (phase 3), credit cards, targets, split editing
> and reports (phase 4) come next. A complete beginner's deployment guide will
> be added in Phase 5.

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
  approval (`updateYnabTransactions`).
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
    (app)/                 Signed-in pages: home, budget, accounts,
                           transactions, settings
    actions.ts             "Sync now" server action
    manifest.ts            PWA manifest (installable on your phone)
  lib/
    ynab/                  YNAB client, delta sync, rate limiting (server-only)
    dates/                 Pay periods and bank holidays (pure, fully tested)
    budget/                Budget maths (pure, tested), loading, category import
    supabase/              Database clients
    data.ts                Reads accounts/transactions for the pages
supabase/migrations/       Database tables
tests/                     Unit tests (Vitest)
```
