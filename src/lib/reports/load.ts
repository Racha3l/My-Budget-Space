import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAll } from "@/lib/fetch-all";
import { getBudgetContext } from "@/lib/budget/load";
import { RTA, getStandingOrderIds, makeCategoryResolver } from "@/lib/budget/categories";
import { compareKeys, keysBetween, periodByKey, periodFor, shiftKey } from "@/lib/dates/pay-period";
import { UNCATEGORISED, spendingByPeriod, type SpendingPart } from "./spending";

/**
 * Loads spending for the `count` pay periods ending with `endKey`. Unlike the
 * budget, reports go back before your budget start (as far as YNAB has data).
 * Moves between your own budget accounts (including card payments and the
 * weekly standing order) aren't spending; income (Ready to Assign) isn't either.
 */
export async function loadSpending(db: SupabaseClient, endKeyRaw: string | undefined, count: number) {
  const ctx = await getBudgetContext(db);
  const { payConfig, settings, categories } = ctx;
  let endKey = endKeyRaw && /^\d{4}-\d{2}$/.test(endKeyRaw) ? endKeyRaw : ctx.current.key;
  if (compareKeys(endKey, ctx.current.key) > 0) endKey = ctx.current.key;
  const firstKey = shiftKey(endKey, -(count - 1));
  const keys = keysBetween(firstKey, endKey);
  const from = periodByKey(firstKey, payConfig).start;
  const to = periodByKey(endKey, payConfig).end;

  const { data: accounts } = await db.from("accounts").select("id").eq("on_budget", true).eq("deleted", false);
  const onBudget = new Set((accounts ?? []).map((a) => a.id as string));
  const paymentCats = new Set(categories.filter((c) => c.credit_card_account_id).map((c) => c.id));

  type Row = { id: string; account_id: string; date: string; amount: number; ynab_category_id: string | null; app_category_id: string | null; transfer_account_id: string | null };
  const txns = onBudget.size
    ? await fetchAll<Row>((a, b) =>
        db.from("transactions")
          .select("id,account_id,date,amount,ynab_category_id,app_category_id,transfer_account_id")
          .eq("deleted", false).gte("date", from).lte("date", to)
          .in("account_id", [...onBudget]).order("id").range(a, b))
    : [];
  type Sub = Omit<Row, "id" | "account_id" | "date"> & { transaction_id: string };
  const ids = txns.map((t) => t.id);
  const subs: Sub[] = [];
  for (let i = 0; i < ids.length; i += 200) {
    const { data } = await db.from("subtransactions")
      .select("transaction_id,amount,ynab_category_id,app_category_id,transfer_account_id")
      .eq("deleted", false).in("transaction_id", ids.slice(i, i + 200));
    subs.push(...((data ?? []) as Sub[]));
  }
  const subsByTxn = new Map<string, Sub[]>();
  for (const s of subs) subsByTxn.set(s.transaction_id, [...(subsByTxn.get(s.transaction_id) ?? []), s]);

  const resolve = makeCategoryResolver(categories, settings.rta_ynab_category_id);
  const standingOrders = await getStandingOrderIds(db, settings, from, to);
  const keyOf = new Map<string, string>();
  const parts: SpendingPart[] = [];
  for (const t of txns) {
    if (standingOrders.has(t.id)) continue;
    let key = keyOf.get(t.date);
    if (!key) keyOf.set(t.date, (key = periodFor(t.date, payConfig).key));
    for (const p of subsByTxn.get(t.id) ?? [t]) {
      if (p.transfer_account_id && onBudget.has(p.transfer_account_id)) continue;
      const cat = resolve(p);
      if (cat === RTA || (cat && paymentCats.has(cat))) continue;
      parts.push({ key, category: cat ?? UNCATEGORISED, amount: Number(p.amount) });
    }
  }

  return {
    keys,
    endKey,
    currentKey: ctx.current.key,
    period: periodByKey(endKey, payConfig),
    periods: keys.map((k) => periodByKey(k, payConfig)),
    byPeriod: spendingByPeriod(parts),
    groups: ctx.groups,
    categories: categories.filter((c) => !c.credit_card_account_id),
  };
}
