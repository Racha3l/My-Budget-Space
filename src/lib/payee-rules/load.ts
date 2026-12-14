import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

export type PayeeRules = Map<string, { categoryId: string; name: string }>;

/** Your payee rules, by payee key, with each category's name. */
export async function loadPayeeRules(db: SupabaseClient, categories: { id: string; name: string }[]): Promise<PayeeRules> {
  const { data } = await db.from("payee_rules").select("payee_key,category_id");
  const names = new Map(categories.map((c) => [c.id, c.name]));
  return new Map((data ?? []).map((r) => [r.payee_key as string,
    { categoryId: r.category_id as string, name: names.get(r.category_id as string) ?? "A category" }]));
}
