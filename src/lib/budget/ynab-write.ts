import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { serverEnv } from "@/lib/env";
import {
  createYnabCategory, createYnabCategoryGroup, renameYnabCategoryGroup, setYnabBudgeted, updateYnabCategory,
} from "@/lib/ynab/client";

/**
 * YNAB is in charge of the budget, so every change to assigned money or to
 * categories is made in YNAB first, then copied into the app's tables.
 */

const budgetId = () => serverEnv.ynabBudgetId;

/** Sets what's assigned to a category in a month ("2026-12"), in YNAB and here. */
export async function setAssignedEverywhere(db: SupabaseClient, month: string, categoryId: string, amount: number) {
  const { data: cat } = await db.from("categories").select("ynab_category_id").eq("id", categoryId).maybeSingle();
  const now = new Date().toISOString();
  if (cat?.ynab_category_id) {
    const ynabId = cat.ynab_category_id as string;
    const { data: old } = await db.from("ynab_month_categories").select("budgeted")
      .eq("month", month).eq("ynab_category_id", ynabId).maybeSingle();
    const res = await setYnabBudgeted(budgetId(), month, ynabId, amount);
    const saved = res.data.category;
    const change = saved.budgeted - Number(old?.budgeted ?? 0);
    await db.from("ynab_month_categories").upsert(
      { month, ynab_category_id: ynabId, budgeted: saved.budgeted, activity: saved.activity, balance: saved.balance },
      { onConflict: "month,ynab_category_id" },
    );
    if (change !== 0) {
      // As in YNAB: assigning in a month takes it from Ready to Assign in
      // that month and every month after. The next sync confirms the figures.
      const { data: months } = await db.from("ynab_months").select("month,budgeted,to_be_budgeted").gte("month", month);
      await Promise.all((months ?? []).map((m) => db.from("ynab_months").update({
        to_be_budgeted: Number(m.to_be_budgeted) - change,
        ...(m.month === month ? { budgeted: Number(m.budgeted) + change } : {}),
      }).eq("month", m.month)));
    }
    amount = saved.budgeted;
  }
  const { error } = await db.from("assignments")
    .upsert({ period_key: month, category_id: categoryId, amount, updated_at: now });
  if (error) throw new Error(error.message);
}

/** Makes sure an app group exists in YNAB; returns its YNAB id. */
export async function ensureYnabGroup(db: SupabaseClient, groupId: string): Promise<string> {
  const { data: group } = await db.from("category_groups").select("name,ynab_group_id").eq("id", groupId).single();
  if (!group) throw new Error("That group no longer exists.");
  if (group.ynab_group_id) return group.ynab_group_id as string;
  const res = await createYnabCategoryGroup(budgetId(), group.name as string);
  const ynabId = res.data.category_group.id;
  await db.from("category_groups").update({ ynab_group_id: ynabId }).eq("id", groupId);
  return ynabId;
}

/** Adds a group in YNAB and here. Returns the app group id. */
export async function addGroupEverywhere(db: SupabaseClient, name: string, sortOrder: number): Promise<string> {
  const res = await createYnabCategoryGroup(budgetId(), name);
  const { data, error } = await db.from("category_groups")
    .insert({ name, sort_order: sortOrder, ynab_group_id: res.data.category_group.id }).select("id").single();
  if (error) throw new Error(error.message);
  return data.id as string;
}

/** Adds a category in YNAB and here. Returns the app category id. */
export async function addCategoryEverywhere(
  db: SupabaseClient,
  groupId: string,
  name: string,
  extra: Record<string, unknown> = {},
): Promise<string> {
  const ynabGroupId = await ensureYnabGroup(db, groupId);
  const res = await createYnabCategory(budgetId(), ynabGroupId, name);
  const { data, error } = await db.from("categories")
    .insert({ group_id: groupId, name, ynab_category_id: res.data.category.id, ...extra }).select("id").single();
  if (error) throw new Error(error.message);
  return data.id as string;
}

export async function renameEverywhere(db: SupabaseClient, kind: "group" | "category", id: string, name: string) {
  const table = kind === "group" ? "category_groups" : "categories";
  const { data } = await db.from(table).select(kind === "group" ? "ynab_group_id" : "ynab_category_id").eq("id", id).maybeSingle();
  const row = data as { ynab_group_id?: string | null; ynab_category_id?: string | null } | null;
  if (!row) throw new Error("Not found.");
  if (kind === "group" && row.ynab_group_id) await renameYnabCategoryGroup(budgetId(), row.ynab_group_id, name);
  if (kind === "category" && row.ynab_category_id) await updateYnabCategory(budgetId(), row.ynab_category_id, { name });
  const { error } = await db.from(table).update({ name }).eq("id", id);
  if (error) throw new Error(error.message);
}

/** Moves a category to another group in YNAB (the app's table is updated by the caller). */
export async function moveCategoryInYnab(db: SupabaseClient, categoryId: string, groupId: string) {
  const { data: cat } = await db.from("categories").select("ynab_category_id").eq("id", categoryId).maybeSingle();
  if (!cat?.ynab_category_id) return;
  const ynabGroupId = await ensureYnabGroup(db, groupId);
  await updateYnabCategory(budgetId(), cat.ynab_category_id as string, { category_group_id: ynabGroupId });
}

/** A short message for a failed YNAB change. */
export function ynabFailure(e: unknown): string {
  const text = e instanceof Error ? e.message : String(e);
  return `YNAB didn't accept the change: ${text}`;
}
