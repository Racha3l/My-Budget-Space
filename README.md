# Pound Planner

A personal, zero-based ("give every pound a job") budgeting app for one person in
the UK. Bank transactions come from **YNAB** (so YNAB's UK bank sync keeps
working); the budget itself (categories, assigned money, pay periods) lives in
this app's own database.

**New here?** Follow [Put it online](#put-it-online-step-by-step) to get the
app on your phone (about 30 minutes, all free), then read [Using it](#using-it).

## Put it online (step by step)

You'll set up three free services. Nothing here costs money.

| Service | What it's for |
| --- | --- |
| **Supabase** | Stores your budget, and handles your login |
| **Vercel** | Runs the app on the internet |
| **YNAB** | Where your bank transactions come from (you already have this) |

Keep a private note open (for example, your password manager) to paste a few
values into as you go. **Some of them are secrets: never paste them into chats,
emails, GitHub, or anywhere public.**

### 1. Create the database (Supabase)

1. Go to [supabase.com](https://supabase.com), click **Start your project** and
   sign up (signing in with GitHub is easiest).
2. Click **New project**.
   - **Name:** `pound-planner`
   - **Database password:** click **Generate a password** and save it in your
     private note.
   - **Region:** *West EU (London)*, the closest to you.
   - Click **Create new project** and wait a minute or two.
3. Create the tables. In the left sidebar, open **SQL Editor**. Then, for each
   file below **in this order**:
   1. Open the file on GitHub (in your repository, folder `supabase/migrations`),
      click **Copy raw file** (the copy icon).
   2. In the SQL Editor, click **+** → **Create a new snippet**, paste, and
      click **Run**. You should see *Success. No rows returned*.

   | Order | File |
   | --- | --- |
   | 1 | `20261202000001_phase1_ynab_cache.sql` |
   | 2 | `20261203000001_phase2_budget.sql` |
   | 3 | `20261204000001_phase3_weekly.sql` |
   | 4 | `20261205000001_standing_order_monday.sql` |
   | 5 | `20261206000001_phase4_targets.sql` |
   | 6 | `20261213000001_table_grants.sql` |
   | 7 | `20261214000001_bill_skips.sql` |
   | 8 | `20261214000002_category_home.sql` |
   | 9 | `20261214000003_bill_rules.sql` |
   | 10 | `20261214000004_subscriptions_in_bills.sql` |
   | 11 | `20261214000005_due_days_card_limits.sql` |
   | 12 | `20261214000006_payee_rules.sql` |
   | 13 | `20261215000001_plans_purchases.sql` |
   | 14 | `20261216000001_ynab_months.sql` |
   | 15 | `20261216000002_weekly_max.sql` |
   | 16 | `20261216000003_show_activity.sql` |
   | 17 | `20261216000004_no_set_day.sql` |
   | 17 | `20261216000004_no_set_day.sql` |

   If a file says something *already exists*, you've run it before: skip it
   and carry on with the next one.

### 2. Lock down sign-in and create your login (Supabase)

1. In the sidebar, open **Authentication** → **Sign In / Providers**.
   Turn **off** *Allow new users to sign up*, then click **Save**. Now nobody
   can make an account, apart from the one you create next.
2. Open **Authentication** → **Users** → **Add user** → **Create new user**.
   Enter your email address and a strong password, tick **Auto Confirm User**,
   and click **Create user**. This is what you'll sign in to the app with.

### 3. Copy your Supabase keys

1. Click **Connect** at the top of the page (or open **Project Settings** →
   **Data API**) and copy the **Project URL**. It looks like
   `https://abcdefgh.supabase.co`. → your note, as `NEXT_PUBLIC_SUPABASE_URL`.
2. Open **Project Settings** → **API Keys**.
   - The **Publishable key** (starts `sb_publishable_`) → your note, as
     `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. This one isn't secret.
   - Under **Secret keys**, click the eye icon and copy the key (starts
     `sb_secret_`) → your note, as `SUPABASE_SERVICE_ROLE_KEY`. **Secret.**

   (Older projects may show *anon* and *service_role* keys under **Legacy API
   keys** instead. Those work too: anon → `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`,
   service_role → `SUPABASE_SERVICE_ROLE_KEY`.)

### 4. Get your YNAB token

1. Sign in at [app.ynab.com](https://app.ynab.com). Click your budget name
   (top left) → **Account Settings** → **Developer Settings**.
2. Under *Personal Access Tokens*, click **New Token**, type your YNAB
   password, and click **Generate**.
3. Copy the token straight away (YNAB only shows it once) → your note, as
   `YNAB_ACCESS_TOKEN`. **Secret:** it can read and change your YNAB.

The app uses the budget you last opened in YNAB. If you have more than one,
open the right one in YNAB and copy the long id from the address bar
(`app.ynab.com/`**`this-part`**`/budget`) → your note, as `YNAB_BUDGET_ID`.

### 5. Put the app online (Vercel)

1. Go to [vercel.com](https://vercel.com) and click **Sign Up** → **Hobby** →
   **Continue with GitHub**.
2. Click **Add New…** → **Project**. Find **My-Budget-Space** and click
   **Import**. (If it isn't listed, click **Configure GitHub App** and give
   Vercel access to that repository.)
3. Leave the framework (*Next.js*) and other build settings as they are.
   Open **Environment Variables** and add each of these (name on the left,
   value from your note on the right):

   | Name | Value |
   | --- | --- |
   | `NEXT_PUBLIC_SUPABASE_URL` | from step 3 |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | from step 3 |
   | `SUPABASE_SERVICE_ROLE_KEY` | from step 3 (secret) |
   | `ALLOWED_EMAIL` | the email you created your login with in step 2 |
   | `YNAB_ACCESS_TOKEN` | from step 4 (secret) |
   | `YNAB_BUDGET_ID` | only if you copied one in step 4 |

   Tip: you can paste all of them at once into the first *Key* box, in the
   format `NAME=value`, one per line.
4. Click **Deploy** and wait for the confetti (about two minutes). Click
   **Continue to Dashboard**: under **Domains** is your app's address, like
   `my-budget-space-abc.vercel.app`.
5. Back in Supabase: **Authentication** → **URL Configuration**. Set
   **Site URL** to your app's address (with `https://` in front) and
   **Save**.

### 6. Put it on your phone

1. On your phone, open your app's address and sign in.
2. Add it to your home screen, so it opens like an app:
   - **iPhone (Safari):** tap **Share** → **Add to Home Screen**.
   - **Android (Chrome):** tap **⋮** → **Add to Home screen** (or *Install app*).
3. The first sync starts by itself. Then set it up:
   1. **Settings:** check your payday (the 10th), and choose your Bills,
      Spending and credit card accounts. The standing order day is Monday.
   2. **Budget:** tap **Copy categories from YNAB**.
   3. **Budget → Edit categories:** tap **Weekly** on the categories you spend
      from week to week.
   4. Assign your money, and you're budgeting.

### Updating the app later

Whenever new code is pushed to the `main` branch on GitHub, Vercel updates
the app by itself within a couple of minutes. If an update adds a new file to
`supabase/migrations`, run that one file in the Supabase SQL Editor too (as in
step 1); its notes will say so.

### If something goes wrong

| What you see | What to do |
| --- | --- |
| *Pound Planner isn't set up yet…* | A Supabase variable is missing in Vercel. Add it (Project → **Settings** → **Environment Variables**), then **Deployments** → **⋯** → **Redeploy**. |
| *Email or password is incorrect* | Check the login you made in step 2, and that `ALLOWED_EMAIL` is exactly the same email. |
| A YNAB error on the home screen (401 / unauthorised) | The token is wrong or was revoked. Make a new one (step 4), update `YNAB_ACCESS_TOKEN` in Vercel and redeploy. |
| *Missing environment variable …* | Add the variable it names in Vercel and redeploy. |
| The app stopped working after a week or more unused | Free Supabase projects pause when idle. Open your project in Supabase and click **Restore project**. |
| Sync says to wait | That's the rate-limit protection: YNAB allows 200 requests an hour, and the app keeps itself well under that. Try again shortly. |

**If a secret leaks** (you pasted it somewhere public): for YNAB, delete the
token in Developer Settings and make a new one. For Supabase, open **API
Keys** and create a new secret key, then delete the old one. Then update the
value in Vercel and redeploy.

---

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
- **Security.** Every page requires login, and search engines are told not
  to index the site. Only the email in `ALLOWED_EMAIL` can
  sign in. In the database, the signed-in user can read; only the server
  (using the service-role key) can write.

---

## Running it on your computer (for developers)

You need **Node.js 22 or newer** and **Docker Desktop** (for a local database).

1. Install packages:
   ```bash
   npm install
   ```
2. Start a local Supabase (database + login) in Docker:
   ```bash
   npx supabase start
   ```
   It prints an `API URL`, a publishable key and a secret key. It also
   creates the tables from `supabase/migrations/`.
3. Copy the example settings file and fill it in:
   ```bash
   cp .env.example .env.local
   ```
   - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and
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
| `NEXT_PUBLIC_SUPABASE_URL` | no | Supabase → Connect (Project URL) |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | no | Supabase → Project Settings → API Keys (publishable, or legacy anon) |
| `SUPABASE_SERVICE_ROLE_KEY` | **yes** | Supabase → Project Settings → API Keys (secret, or legacy service_role) |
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
