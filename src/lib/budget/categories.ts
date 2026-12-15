import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAll } from "@/lib/fetch-all";
import { addDays } from "@/lib/dates/iso";
import { findStandingOrderPairs, type SOCandidate } from "@/lib/weeks/standing-order";

export interface AppCategory {
  id: string;
  group_id: string;
  name: string;
  sort_order: number;
  hidden: boolean;
  ynab_category_id: string | null;
  credit_card_account_id: string | null;
  weekly: boolean;
  bills: boolean;
  due_day: number | null;
  /** A future purchase you're saving up for. */
  purchase: boolean;
  target_type: "set_aside" | "refill" | "by_date" | null;
  target_amount: number | null;
  target_date: string | null;
}
export interface AppGroup {
  id: string;
  name: string;
  sort_order: number;
  hidden: boolean;
}

export async function getCategoryTree(db: SupabaseClient) {
  const [groups, categories] = await Promise.all([
    db.from("category_groups").select("id,name,sort_order,hidden").order("sort_order").order("name"),
    db
      .from("categories")
      .select("id,group_id,name,sort_order,hidden,ynab_category_id,credit_card_account_id,weekly,bills,due_day,purchase,target_type,target_amount,target_date")
      .order("sort_order")
      .order("name"),
  ]);
  if (groups.error) throw new Error(groups.error.message);
  if (categories.error) throw new Error(categories.error.message);
  const cats = ((categories.data ?? []) as AppCategory[]).map((c) => ({
    ...c,
    target_amount: c.target_amount == null ? null : Number(c.target_amount),
  }));
  return { groups: (groups.data ?? []) as AppGroup[], categories: cats };
}

/** Special value meaning "income to assign" when categorising. */
export const RTA = "rta";

/**
 * Works out which app category a transaction belongs to:
 * an app-only choice wins, otherwise the linked YNAB category.
 */
export function makeCategoryResolver(categories: AppCategory[], rtaYnabId: string | null) {
  const byYnab = new Map(categories.filter((c) => c.ynab_category_id).map((c) => [c.ynab_category_id!, c.id]));
  return (row: { app_category_id: string | null; ynab_category_id: string | null }): string | null => {
    if (row.app_category_id) return row.app_category_id;
    if (!row.ynab_category_id) return null;
    if (row.ynab_category_id === rtaYnabId) return RTA;
    return byYnab.get(row.ynab_category_id) ?? null;
  };
}

/** Transactions (and split parts) whose category is `categoryId`. */
export async function transactionIdsInCategory(
  db: SupabaseClient,
  category: { id: string; ynab_category_id: string | null },
): Promise<string[]> {
  const filter = category.ynab_category_id
    ? `app_category_id.eq.${category.id},and(app_category_id.is.null,ynab_category_id.eq.${category.ynab_category_id})`
    : `app_category_id.eq.${category.id}`;
  const [txns, subs] = await Promise.all([
    fetchAll<{ id: string }>((a, b) =>
      db.from("transactions").select("id").eq("deleted", false).or(filter).range(a, b)),
    fetchAll<{ transaction_id: string }>((a, b) =>
      db.from("subtransactions").select("transaction_id").eq("deleted", false).or(filter).range(a, b)),
  ]);
  return [...new Set([...txns.map((t) => t.id), ...subs.map((s) => s.transaction_id)])];
}

/** Ids of standing-order transfers that YNAB didn't link as transfers. */
export async function getStandingOrderIds(
  db: SupabaseClient,
  settings: { bills_account_id: string | null; spending_account_id: string | null },
  from?: string,
  to?: string,
): Promise<Set<string>> {
  const { bills_account_id: bills, spending_account_id: spending } = settings;
  if (!bills || !spending) return new Set();
  const rows = await fetchAll<SOCandidate>((a, b) => {
    let q = db.from("transactions").select("id,account_id,date,amount,transfer_account_id")
      .eq("deleted", false).in("account_id", [bills, spending]).is("transfer_account_id", null);
    // Look 3 days either side so pairs at the edges of the range are found.
    if (from) q = q.gte("date", addDays(from, -3));
    if (to) q = q.lte("date", addDays(to, 3));
    return q.order("id").range(a, b);
  });
  return findStandingOrderPairs(rows.map((r) => ({ ...r, amount: Number(r.amount) })), bills, spending);
}
