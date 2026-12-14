import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAll } from "@/lib/fetch-all";
import type { IsoDate } from "@/lib/dates/iso";
import { makeCategoryResolver, type AppCategory } from "@/lib/budget/categories";

/**
 * Dates money went out of each of `categoryIds` since `since` (split parts
 * included), for working out the day a bill category goes out.
 */
export async function paymentDatesByCategory(
  db: SupabaseClient,
  categories: AppCategory[],
  rtaYnabId: string | null,
  categoryIds: string[],
  since: IsoDate,
): Promise<Map<string, IsoDate[]>> {
  const out = new Map<string, IsoDate[]>();
  if (categoryIds.length === 0) return out;
  const wanted = new Set(categoryIds);
  const resolve = makeCategoryResolver(categories, rtaYnabId);
  type Row = { id: string; date: string; amount: number; app_category_id: string | null; ynab_category_id: string | null };
  const rows = await fetchAll<Row>((a, b) =>
    db.from("transactions")
      .select("id,date,amount,app_category_id,ynab_category_id")
      .eq("deleted", false).is("transfer_account_id", null).lt("amount", 0).gte("date", since)
      .order("id").range(a, b));
  const dateById = new Map(rows.map((r) => [r.id, r.date]));
  const add = (cat: string | null, date: string) => {
    if (!cat || !wanted.has(cat)) return;
    out.set(cat, [...(out.get(cat) ?? []), date]);
  };
  const ids = rows.map((r) => r.id);
  const splitParents = new Set<string>();
  for (let i = 0; i < ids.length; i += 200) {
    const { data } = await db.from("subtransactions")
      .select("transaction_id,amount,app_category_id,ynab_category_id")
      .eq("deleted", false).in("transaction_id", ids.slice(i, i + 200));
    for (const s of data ?? []) {
      splitParents.add(s.transaction_id as string);
      if (Number(s.amount) < 0) add(resolve({ app_category_id: s.app_category_id, ynab_category_id: s.ynab_category_id }), dateById.get(s.transaction_id as string)!);
    }
  }
  for (const r of rows) if (!splitParents.has(r.id)) add(resolve(r), r.date);
  return out;
}
