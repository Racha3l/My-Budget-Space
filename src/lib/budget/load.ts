import "server-only";
import { io } from "next/cache";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAll } from "@/lib/fetch-all";
import { createAdminClient } from "@/lib/supabase/admin";
import { getPayConfig, getSettings, type Settings } from "@/lib/settings";
import { todayInLondon } from "@/lib/dates/iso";
import {
  compareKeys, keysBetween, periodByKey, periodFor, type PayConfig, type PayPeriod,
} from "@/lib/dates/pay-period";
import { computeBudget, type AmountsByCategory, type PeriodBudget } from "./compute";
import { getCategoryTree, getStandingOrderIds, makeCategoryResolver, RTA, type AppCategory, type AppGroup } from "./categories";

export interface BudgetContext {
  settings: Settings;
  payConfig: PayConfig;
  today: string;
  current: PayPeriod;
  startKey: string;
  groups: AppGroup[];
  categories: AppCategory[];
}

/** Settings, pay calendar and categories. Fixes the budget start the first time. */
export async function getBudgetContext(db: SupabaseClient): Promise<BudgetContext> {
  // "Today" must be worked out per request, never baked into a prerender.
  await io();
  const settings = await getSettings(db);
  const payConfig = await getPayConfig(settings);
  const today = todayInLondon();
  const current = periodFor(today, payConfig);

  let startKey = settings.budget_start_period;
  if (!startKey) {
    // First visit: the budget starts with the current pay period.
    startKey = current.key;
    await createAdminClient().from("settings").update({ budget_start_period: startKey }).eq("id", 1);
  }
  const { groups, categories } = await getCategoryTree(db);
  return { settings, payConfig, today, current, startKey, groups, categories };
}

export interface LoadedBudget {
  ctx: BudgetContext;
  period: PayPeriod;
  budget: PeriodBudget;
  uncategorised: { count: number; amount: number };
}

function addTo(map: Map<string, AmountsByCategory>, period: string, cat: string, amount: number) {
  let byCat = map.get(period);
  if (!byCat) map.set(period, (byCat = new Map()));
  byCat.set(cat, (byCat.get(cat) ?? 0) + amount);
}

export async function loadBudget(db: SupabaseClient, requestedKey?: string): Promise<LoadedBudget> {
  const ctx = await getBudgetContext(db);
  const { payConfig, startKey, categories, settings } = ctx;

  let targetKey = requestedKey && /^\d{4}-\d{2}$/.test(requestedKey) ? requestedKey : ctx.current.key;
  if (compareKeys(targetKey, startKey) < 0) targetKey = startKey;
  const startDate = periodByKey(startKey, payConfig).start;

  const [accountsRes, assignmentRows] = await Promise.all([
    db.from("accounts").select("id,balance").eq("on_budget", true).eq("deleted", false),
    fetchAll<{ period_key: string; category_id: string; amount: number }>((a, b) =>
      db.from("assignments").select("period_key,category_id,amount").range(a, b)),
  ]);
  const onBudget = new Map((accountsRes.data ?? []).map((a) => [a.id as string, Number(a.balance)]));
  const onBudgetIds = [...onBudget.keys()];

  type TxnRow = {
    id: string; account_id: string; date: string; amount: number;
    ynab_category_id: string | null; app_category_id: string | null; transfer_account_id: string | null;
  };
  const txns = onBudgetIds.length
    ? await fetchAll<TxnRow>((a, b) =>
        db.from("transactions")
          .select("id,account_id,date,amount,ynab_category_id,app_category_id,transfer_account_id")
          .eq("deleted", false)
          .gte("date", startDate)
          .in("account_id", onBudgetIds)
          .order("id")
          .range(a, b))
    : [];
  type SubRow = { transaction_id: string; amount: number; ynab_category_id: string | null; app_category_id: string | null; transfer_account_id: string | null };
  const subs = await fetchAll<SubRow>((a, b) =>
    db.from("subtransactions")
      .select("transaction_id,amount,ynab_category_id,app_category_id,transfer_account_id")
      .eq("deleted", false)
      .order("id")
      .range(a, b));
  const subsByTxn = new Map<string, SubRow[]>();
  for (const s of subs) subsByTxn.set(s.transaction_id, [...(subsByTxn.get(s.transaction_id) ?? []), s]);

  // Money in on-budget accounts when the budget started.
  let startingBalance = [...onBudget.values()].reduce((n, b) => n + b, 0);
  for (const t of txns) startingBalance -= Number(t.amount);

  const resolve = makeCategoryResolver(categories, settings.rta_ynab_category_id);
  const standingOrders = await getStandingOrderIds(db, settings, startDate);
  const periodOf = new Map<string, string>();
  const keyFor = (date: string) => {
    let k = periodOf.get(date);
    if (!k) periodOf.set(date, (k = periodFor(date, payConfig).key));
    return k;
  };

  const activity = new Map<string, AmountsByCategory>();
  const inflows = new Map<string, number>();
  const uncategorised = { count: 0, amount: 0 };
  let lastKey = targetKey;

  for (const t of txns) {
    const key = keyFor(t.date);
    if (compareKeys(key, lastKey) > 0) lastKey = key;
    // The weekly standing order is a transfer between your own accounts.
    if (standingOrders.has(t.id)) continue;
    const parts = subsByTxn.get(t.id) ?? [t];
    for (const part of parts) {
      // Moving money between your own budget accounts isn't spending.
      if (part.transfer_account_id && onBudget.has(part.transfer_account_id)) continue;
      const amount = Number(part.amount);
      const cat = resolve(part);
      if (cat === RTA) inflows.set(key, (inflows.get(key) ?? 0) + amount);
      else if (cat) addTo(activity, key, cat, amount);
      else if (key === targetKey) {
        uncategorised.count++;
        uncategorised.amount += amount;
      }
    }
  }

  const assigned = new Map<string, AmountsByCategory>();
  for (const a of assignmentRows) {
    addTo(assigned, a.period_key, a.category_id, Number(a.amount));
    if (compareKeys(a.period_key, lastKey) > 0) lastKey = a.period_key;
  }
  if (compareKeys(ctx.current.key, lastKey) > 0) lastKey = ctx.current.key;

  const budget = computeBudget(
    {
      periodKeys: keysBetween(startKey, lastKey),
      categoryIds: categories.map((c) => c.id),
      assigned,
      activity,
      inflows,
      startingBalance,
    },
    targetKey,
  );
  return { ctx, period: periodByKey(targetKey, payConfig), budget, uncategorised };
}
