import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getCategoryTree } from "@/lib/budget/categories";

export type PayeeRules = Map<string, { categoryId: string; name: string }>;

/** Your payee rules, by payee key, with each category's name. */
export async function loadPayeeRules(db: SupabaseClient, categories: { id: string; name: string }[]): Promise<PayeeRules> {
  const { data } = await db.from("payee_rules").select("payee_key,category_id");
  const names = new Map(categories.map((c) => [c.id, c.name]));
  return new Map((data ?? []).map((r) => [r.payee_key as string,
    { categoryId: r.category_id as string, name: names.get(r.category_id as string) ?? "A category" }]));
}

/**
 * What a transaction list needs to show a category button on each payment:
 * every visible category (by group) and your payee rules.
 */
export async function loadCategoryEditing(db: SupabaseClient) {
  const tree = await getCategoryTree(db);
  const groups = tree.groups.filter((g) => !g.hidden);
  const choices = groups.flatMap((g) => tree.categories
    .filter((c) => c.group_id === g.id && !c.hidden)
    .map((c) => ({ id: c.id, name: c.name, group: g.name })));
  const rules = await loadPayeeRules(db, tree.categories);
  return { choices, rules };
}
