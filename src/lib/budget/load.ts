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
import { applyYnabFigures } from "./ynab-figures";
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
    // First visit: the budget starts with the current month.
    startKey = current.key;
    await createAdminClient().from("settings").update({ budget_start_period: startKey }).eq("id", 1);
  }
  let tree = await getCategoryTree(db);
  if (tree.categories.length > 0 && (await ensureCardPaymentCategories(db, tree.categories))) {
    tree = await getCategoryTree(db);
  }
  return { settings, payConfig, today, current, startKey, groups: tree.groups, categories: tree.categories };
}

/**
 * Every credit card needs a payment category. YNAB makes one named after the
 * card, and sync copies it here; this links it to its card. Returns true if
 * anything changed.
 */
async function ensureCardPaymentCategories(db: SupabaseClient, categories: AppCategory[]): Promise<boolean> {
  const { data: cards } = await db.from("accounts").select("id,name")
    .eq("type", "creditCard").eq("on_budget", true).eq("deleted", false);
  const missing = (cards ?? []).filter((c) => !categories.some((x) => x.credit_card_account_id === c.id));
  if (missing.length === 0) return false;
  const { data: group } = await db.from("category_groups").select("id").eq("name", "Credit Card Payments").maybeSingle();
  if (!group) return false;
  const admin = createAdminClient();
  let changed = false;
  for (const card of missing) {
    const sameName = categories.find((c) => c.group_id === group.id && c.name === card.name && !c.credit_card_account_id);
    if (!sameName) continue;
    await admin.from("categories").update({ credit_card_account_id: card.id }).eq("id", sameName.id);
    changed = true;
  }
  return changed;
}

export interface CardInfo {
  accountId: string;
  name: string;
  balance: number;
  paymentCategoryId: string | null;
}

export interface LoadedBudget {
  cards: CardInfo[];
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
    db.from("accounts").select("id,name,type,balance").eq("on_budget", true).eq("deleted", false),
    fetchAll<{ period_key: string; category_id: string; amount: number }>((a, b) =>
      db.from("assignments").select("period_key,category_id,amount").range(a, b)),
  ]);
  const onBudget = new Map((accountsRes.data ?? []).map((a) => [a.id as string, Number(a.balance)]));
  const onBudgetIds = [...onBudget.keys()];
  const cardAccounts = (accountsRes.data ?? []).filter((a) => a.type === "creditCard");
  const isCard = new Set(cardAccounts.map((a) => a.id as string));
  const paymentCategoryByCard = new Map(
    categories.filter((c) => c.credit_card_account_id).map((c) => [c.credit_card_account_id!, c.id]),
  );
  const paymentCategoryIds = new Set(paymentCategoryByCard.values());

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

  // Money in on-budget bank accounts when the budget started. Card debt isn't
  // subtracted: as in YNAB, you budget towards paying it off instead.
  let startingBalance = 0;
  for (const [id, balance] of onBudget) if (!isCard.has(id)) startingBalance += balance;
  for (const t of txns) if (!isCard.has(t.account_id)) startingBalance -= Number(t.amount);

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
  const cardActivity = new Map<string, Map<string, Map<string, number>>>();
  const cardPayments = new Map<string, Map<string, number>>();
  const uncategorised = { count: 0, amount: 0 };
  let lastKey = targetKey;

  for (const t of txns) {
    const key = keyFor(t.date);
    if (compareKeys(key, lastKey) > 0) lastKey = key;
    // The weekly standing order is a transfer between your own accounts.
    if (standingOrders.has(t.id)) continue;
    const parts = subsByTxn.get(t.id) ?? [t];
    for (const part of parts) {
      const amount = Number(part.amount);
      const onCard = isCard.has(t.account_id);
      if (part.transfer_account_id && onBudget.has(part.transfer_account_id)) {
        // A payment into a card from a bank account (seen from the card's side).
        if (onCard && !isCard.has(part.transfer_account_id)) {
          const byCard = cardPayments.get(key) ?? new Map<string, number>();
          byCard.set(t.account_id, (byCard.get(t.account_id) ?? 0) + amount);
          cardPayments.set(key, byCard);
        }
        // Any other move between your own budget accounts isn't spending.
        continue;
      }
      const cat = resolve(part);
      if (cat === RTA) inflows.set(key, (inflows.get(key) ?? 0) + amount);
      else if (cat && onCard && paymentCategoryByCard.has(t.account_id) && !paymentCategoryIds.has(cat)) {
        let byCat = cardActivity.get(key);
        if (!byCat) cardActivity.set(key, (byCat = new Map()));
        const byCard = byCat.get(cat) ?? new Map<string, number>();
        byCard.set(t.account_id, (byCard.get(t.account_id) ?? 0) + amount);
        byCat.set(cat, byCard);
      } else if (cat) addTo(activity, key, cat, amount);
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

  const computed = computeBudget(
    {
      periodKeys: keysBetween(startKey, lastKey),
      categoryIds: categories.map((c) => c.id),
      assigned,
      activity,
      inflows,
      startingBalance,
      cardActivity,
      cardPayments,
      paymentCategoryByCard,
    },
    targetKey,
  );

  // YNAB is in charge of the budget: use its figures where it has them.
  const [{ data: monthRows }, { data: monthCats }] = await Promise.all([
    db.from("ynab_months").select("month,income,budgeted,to_be_budgeted").gte("month", targetKey),
    db.from("ynab_month_categories").select("ynab_category_id,budgeted,activity,balance").eq("month", targetKey),
  ]);
  const month = (monthRows ?? []).find((m) => m.month === targetKey);
  const budget = applyYnabFigures(
    computed,
    new Map(categories.filter((c) => c.ynab_category_id).map((c) => [c.id, c.ynab_category_id!])),
    month ? { income: Number(month.income), to_be_budgeted: Number(month.to_be_budgeted) } : null,
    new Map((monthCats ?? []).map((m) => [m.ynab_category_id as string, {
      budgeted: Number(m.budgeted), activity: Number(m.activity), balance: Number(m.balance),
    }])),
    month ? (monthRows ?? []).filter((m) => m.month > targetKey).reduce((n, m) => n + Number(m.budgeted), 0) : null,
  );
  const cards: CardInfo[] = cardAccounts.map((a) => ({
    accountId: a.id as string,
    name: a.name as string,
    balance: Number(a.balance),
    paymentCategoryId: paymentCategoryByCard.get(a.id as string) ?? null,
  }));
  return { ctx, period: periodByKey(targetKey, payConfig), budget, uncategorised, cards };
}
