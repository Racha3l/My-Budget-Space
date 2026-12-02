import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAll } from "@/lib/fetch-all";

export interface AppCategory {
  id: string;
  group_id: string;
  name: string;
  sort_order: number;
  hidden: boolean;
  ynab_category_id: string | null;
  credit_card_account_id: string | null;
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
      .select("id,group_id,name,sort_order,hidden,ynab_category_id,credit_card_account_id")
      .order("sort_order")
      .order("name"),
  ]);
  if (groups.error) throw new Error(groups.error.message);
  if (categories.error) throw new Error(categories.error.message);
  return { groups: (groups.data ?? []) as AppGroup[], categories: (categories.data ?? []) as AppCategory[] };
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
