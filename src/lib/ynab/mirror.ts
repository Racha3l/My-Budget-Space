import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { serverEnv } from "@/lib/env";
import { startsInBills } from "@/lib/budget/homes";
import { updateYnabTransactions } from "./client";
import type { YnabCategory, YnabCategoryGroup } from "./types";

/**
 * YNAB is in charge of the budget. After each sync these keep the app's
 * categories and assigned amounts the same as YNAB's.
 */

const INTERNAL_GROUP = "Internal Master Category";
const CREDIT_CARD_GROUP = "Credit Card Payments";
const isPlaceholder = (name: string) => /^split \(multiple categories\)/i.test(name);

type AppGroupRow = { id: string; name: string; sort_order: number; ynab_group_id: string | null };
type AppCatRow = { id: string; group_id: string; name: string; hidden: boolean; sort_order: number; ynab_category_id: string | null };

/**
 * Adds, links, renames, moves, hides and removes app categories to match the
 * YNAB categories in this sync. `before` is what we knew about each YNAB
 * category before this sync (its hidden flag and group name).
 */
export async function mirrorCategories(
  db: SupabaseClient,
  ynabGroups: YnabCategoryGroup[],
  ynabCats: YnabCategory[],
  before: Map<string, { hidden: boolean; group_name: string | null }>,
  rtaYnabId: string | null,
): Promise<number> {
  if (ynabGroups.length === 0 && ynabCats.length === 0) return 0;
  const [{ data: g }, { data: c }, { data: accounts }] = await Promise.all([
    db.from("category_groups").select("id,name,sort_order,ynab_group_id"),
    db.from("categories").select("id,group_id,name,hidden,sort_order,ynab_category_id"),
    db.from("accounts").select("id,name,type").eq("deleted", false),
  ]);
  const groups = (g ?? []) as AppGroupRow[];
  const cats = (c ?? []) as AppCatRow[];
  const groupName = new Map(ynabGroups.map((x) => [x.id, x.name]));
  const nameOfGroup = (ynabGroupId: string, catId: string) =>
    groupName.get(ynabGroupId) ??
    groups.find((x) => x.ynab_group_id === ynabGroupId)?.name ??
    before.get(catId)?.group_name ??
    null;
  let changes = 0;

  // Groups: rename the linked one, or link one with the same name.
  for (const yg of ynabGroups) {
    if (yg.deleted || yg.name === INTERNAL_GROUP) continue;
    const linked = groups.find((x) => x.ynab_group_id === yg.id);
    if (linked) {
      if (linked.name !== yg.name) {
        await db.from("category_groups").update({ name: yg.name }).eq("id", linked.id);
        linked.name = yg.name;
        changes++;
      }
      continue;
    }
    const sameName = groups.find((x) => !x.ynab_group_id && x.name === yg.name);
    if (sameName) {
      await db.from("category_groups").update({ ynab_group_id: yg.id }).eq("id", sameName.id);
      sameName.ynab_group_id = yg.id;
      changes++;
    }
  }

  async function appGroupFor(ynabGroupId: string, name: string): Promise<string> {
    const linked = groups.find((x) => x.ynab_group_id === ynabGroupId);
    if (linked) return linked.id;
    const sameName = groups.find((x) => !x.ynab_group_id && x.name === name);
    if (sameName) {
      await db.from("category_groups").update({ ynab_group_id: ynabGroupId }).eq("id", sameName.id);
      sameName.ynab_group_id = ynabGroupId;
      return sameName.id;
    }
    const sort_order = Math.max(-1, ...groups.map((x) => x.sort_order)) + 1;
    const { data, error } = await db.from("category_groups")
      .insert({ name, ynab_group_id: ynabGroupId, sort_order }).select("id").single();
    if (error) throw new Error(`Adding group ${name} failed: ${error.message}`);
    groups.push({ id: data.id as string, name, sort_order, ynab_group_id: ynabGroupId });
    return data.id as string;
  }

  const relinked: { appId: string; ynabId: string }[] = [];
  for (const yc of ynabCats) {
    const gName = nameOfGroup(yc.category_group_id, yc.id);
    if (yc.id === rtaYnabId || gName === INTERNAL_GROUP || isPlaceholder(yc.name)) continue;
    const linked = cats.find((x) => x.ynab_category_id === yc.id);

    if (yc.deleted) {
      // Deleted in YNAB: YNAB has already moved its money and transactions.
      if (linked) {
        await db.from("categories").delete().eq("id", linked.id);
        changes++;
      }
      continue;
    }
    if (!gName) continue; // Unknown group: try again on a full sync.
    const groupId = await appGroupFor(yc.category_group_id, gName);

    if (linked) {
      const change: Record<string, unknown> = {};
      if (linked.name !== yc.name) change.name = yc.name;
      if (linked.group_id !== groupId) {
        change.group_id = groupId;
        change.sort_order = Math.max(-1, ...cats.filter((x) => x.group_id === groupId).map((x) => x.sort_order)) + 1;
      }
      // Hiding is also possible in the app alone, so only copy YNAB's hidden
      // flag when it changes there.
      const was = before.get(yc.id);
      if (was && was.hidden !== yc.hidden && linked.hidden !== yc.hidden) change.hidden = yc.hidden;
      if (Object.keys(change).length) {
        await db.from("categories").update(change).eq("id", linked.id);
        Object.assign(linked, change);
        changes++;
      }
      continue;
    }

    // Not linked yet: link an app category with the same name, or add one.
    const sameName = cats.find((x) => !x.ynab_category_id && x.name === yc.name);
    if (sameName) {
      await db.from("categories").update({ ynab_category_id: yc.id, group_id: groupId }).eq("id", sameName.id);
      sameName.ynab_category_id = yc.id;
      sameName.group_id = groupId;
      relinked.push({ appId: sameName.id, ynabId: yc.id });
      changes++;
      continue;
    }
    const sort_order = Math.max(-1, ...cats.filter((x) => x.group_id === groupId).map((x) => x.sort_order)) + 1;
    const { data, error } = await db.from("categories").insert({
      group_id: groupId,
      name: yc.name,
      hidden: yc.hidden,
      ynab_category_id: yc.id,
      sort_order,
      bills: startsInBills(gName),
      credit_card_account_id: gName === CREDIT_CARD_GROUP
        ? (accounts ?? []).find((a) => a.name === yc.name && a.type === "creditCard")?.id ?? null
        : null,
    }).select("id").single();
    if (error) throw new Error(`Adding category ${yc.name} failed: ${error.message}`);
    cats.push({ id: data.id as string, group_id: groupId, name: yc.name, hidden: yc.hidden, sort_order, ynab_category_id: yc.id });
    changes++;
  }

  // Transactions put in an app-only category that's now linked: put them in
  // the YNAB category too, so both agree.
  for (const { appId, ynabId } of relinked) await moveAppOnlyTransactions(db, appId, ynabId);
  return changes;
}

async function moveAppOnlyTransactions(db: SupabaseClient, appId: string, ynabId: string) {
  const { data: txns } = await db.from("transactions").select("id")
    .eq("app_category_id", appId).eq("deleted", false);
  const ids = (txns ?? []).map((t) => t.id as string);
  if (ids.length) {
    const { data: splits } = await db.from("subtransactions").select("transaction_id").in("transaction_id", ids);
    const unsplit = ids.filter((id) => !(splits ?? []).some((s) => s.transaction_id === id));
    if (unsplit.length) {
      await updateYnabTransactions(serverEnv.ynabBudgetId, unsplit.map((id) => ({ id, category_id: ynabId })));
      await db.from("transactions").update({ ynab_category_id: ynabId, app_category_id: null }).in("id", unsplit);
    }
  }
  // Split parts can't be changed in YNAB; they keep the app's choice.
}

export type MonthRow = {
  month: string; income: number; budgeted: number; activity: number; to_be_budgeted: number; deleted: boolean; synced_at: string;
};
export type MonthCategoryRow = { month: string; ynab_category_id: string; budgeted: number; activity: number; balance: number };

/** Saves YNAB's month figures, and copies what's assigned into the app. */
export async function mirrorMonths(db: SupabaseClient, months: MonthRow[], monthCats: MonthCategoryRow[]) {
  for (let i = 0; i < months.length; i += 500) {
    const { error } = await db.from("ynab_months").upsert(months.slice(i, i + 500), { onConflict: "month" });
    if (error) throw new Error(`Saving months failed: ${error.message}`);
  }
  for (let i = 0; i < monthCats.length; i += 500) {
    const { error } = await db.from("ynab_month_categories")
      .upsert(monthCats.slice(i, i + 500), { onConflict: "month,ynab_category_id" });
    if (error) throw new Error(`Saving month categories failed: ${error.message}`);
  }
  if (monthCats.length === 0) return;
  const { data: cats } = await db.from("categories").select("id,ynab_category_id").not("ynab_category_id", "is", null);
  const appId = new Map((cats ?? []).map((c) => [c.ynab_category_id as string, c.id as string]));
  const now = new Date().toISOString();
  const rows = monthCats
    .filter((m) => appId.has(m.ynab_category_id))
    .map((m) => ({ period_key: m.month, category_id: appId.get(m.ynab_category_id)!, amount: m.budgeted, updated_at: now }));
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await db.from("assignments").upsert(rows.slice(i, i + 500), { onConflict: "period_key,category_id" });
    if (error) throw new Error(`Saving assigned amounts failed: ${error.message}`);
  }
}
