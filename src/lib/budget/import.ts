import "server-only";
import { serverEnv } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";
import { getYnabCategories } from "@/lib/ynab/client";
import { startsInBills } from "./homes";

const INTERNAL_GROUP = "Internal Master Category";
const CREDIT_CARD_GROUP = "Credit Card Payments";

/**
 * Copies YNAB's category groups and categories into the app, keeping YNAB's
 * order. Safe to run again: only categories not already linked are added.
 * Uses one YNAB request.
 */
export async function importCategoriesFromYnab(): Promise<{ groups: number; categories: number }> {
  const db = createAdminClient();
  const res = await getYnabCategories(serverEnv.ynabBudgetId);
  const groups = res.data.category_groups.filter((g) => !g.deleted);

  // Remember YNAB's "Inflow: Ready to Assign" category: income categorised there
  // becomes money to assign.
  const internal = groups.find((g) => g.name === INTERNAL_GROUP);
  const rta = internal?.categories.find((c) => /ready to assign|to be budgeted/i.test(c.name));
  if (rta) await db.from("settings").update({ rta_ynab_category_id: rta.id }).eq("id", 1);

  const [{ data: existingGroups }, { data: existingCats }, { data: accounts }] = await Promise.all([
    db.from("category_groups").select("id,ynab_group_id,sort_order"),
    db.from("categories").select("ynab_category_id"),
    db.from("accounts").select("id,name,type").eq("deleted", false),
  ]);
  const groupIdByYnab = new Map((existingGroups ?? []).map((g) => [g.ynab_group_id, g.id as string]));
  const linked = new Set((existingCats ?? []).map((c) => c.ynab_category_id));
  let nextGroupOrder = Math.max(0, ...(existingGroups ?? []).map((g) => g.sort_order + 1));

  let addedGroups = 0, addedCats = 0;
  for (const g of groups) {
    if (g.name === INTERNAL_GROUP) continue;
    const cats = g.categories.filter(
      // YNAB's "Split (Multiple Categories)..." is a placeholder, not a real category.
      (c) => !c.deleted && !linked.has(c.id) && !/^split \(multiple categories\)/i.test(c.name),
    );
    let groupId = groupIdByYnab.get(g.id);
    if (!groupId) {
      const { data, error } = await db
        .from("category_groups")
        .insert({ name: g.name, hidden: g.hidden, ynab_group_id: g.id, sort_order: nextGroupOrder++ })
        .select("id")
        .single();
      if (error) throw new Error(error.message);
      groupId = data.id as string;
      addedGroups++;
    }
    if (cats.length === 0) continue;
    const rows = cats.map((c) => ({
      group_id: groupId,
      name: c.name,
      hidden: c.hidden,
      ynab_category_id: c.id,
      sort_order: g.categories.indexOf(c),
      // Subscriptions go in Bills automatically.
      bills: startsInBills(g.name),
      // YNAB names each credit card payment category after its card account.
      credit_card_account_id:
        g.name === CREDIT_CARD_GROUP
          ? (accounts ?? []).find((a) => a.name === c.name && a.type === "creditCard")?.id ?? null
          : null,
    }));
    const { error } = await db.from("categories").insert(rows);
    if (error) throw new Error(error.message);
    addedCats += rows.length;
  }
  return { groups: addedGroups, categories: addedCats };
}
