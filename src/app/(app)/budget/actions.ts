"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { formatMilliunits, parsePoundsInput } from "@/lib/money";
import { loadBudget } from "@/lib/budget/load";
import { targetStatuses } from "@/lib/budget/target-status";
import { importCategoriesFromYnab } from "@/lib/budget/import";
import { RTA } from "@/lib/budget/categories";
import { startsInBills } from "@/lib/budget/homes";
import {
  addCategoryEverywhere, addGroupEverywhere, moveCategoryInYnab, renameEverywhere, setAssignedEverywhere, ynabFailure,
} from "@/lib/budget/ynab-write";

export type ActionResult = { ok: true; message?: string } | { ok: false; error: string };

const periodKey = z.string().regex(/^\d{4}-\d{2}$/);
const uuid = z.uuid();

function done(message?: string): ActionResult {
  revalidatePath("/", "layout");
  return { ok: true, message };
}

async function getAssigned(period: string, categoryId: string) {
  const { data } = await createAdminClient()
    .from("assignments")
    .select("amount")
    .eq("period_key", period)
    .eq("category_id", categoryId)
    .maybeSingle();
  return Number(data?.amount ?? 0);
}

/** Assigned money lives in YNAB: this changes it there and here. */
async function putAssigned(period: string, categoryId: string, amount: number) {
  await setAssignedEverywhere(createAdminClient(), period, categoryId, amount);
}

/** Sets how much is assigned to a category this period. */
export async function setAssigned(period: string, categoryId: string, amountText: string): Promise<ActionResult> {
  await requireUser();
  if (!periodKey.safeParse(period).success || !uuid.safeParse(categoryId).success) {
    return { ok: false, error: "Something went wrong. Refresh and try again." };
  }
  const amount = parsePoundsInput(amountText);
  if (amount === null) return { ok: false, error: "Enter an amount, like 25 or 25.50." };
  try {
    await putAssigned(period, categoryId, amount);
  } catch (e) {
    return { ok: false, error: ynabFailure(e) };
  }
  return done();
}

/**
 * Moves money between two categories (or to/from Ready to Assign) by changing
 * what's assigned this period. Also used for "cover overspending".
 */
export async function moveMoney(
  period: string,
  from: string,
  to: string,
  amountText: string,
): Promise<ActionResult> {
  await requireUser();
  const isCat = (v: string) => v === RTA || uuid.safeParse(v).success;
  if (!periodKey.safeParse(period).success || !isCat(from) || !isCat(to)) {
    return { ok: false, error: "Something went wrong. Refresh and try again." };
  }
  if (from === to) return { ok: false, error: "Choose a different category." };
  const amount = parsePoundsInput(amountText);
  if (amount === null || amount <= 0) return { ok: false, error: "Enter an amount above zero." };

  try {
    if (from !== RTA) await putAssigned(period, from, (await getAssigned(period, from)) - amount);
    if (to !== RTA) await putAssigned(period, to, (await getAssigned(period, to)) + amount);
  } catch (e) {
    return { ok: false, error: ynabFailure(e) };
  }
  return done();
}

export async function importCategories(): Promise<ActionResult> {
  await requireUser();
  try {
    const r = await importCategoriesFromYnab();
    return done(
      r.categories || r.groups
        ? `Copied ${r.categories} categories in ${r.groups} new groups from YNAB.`
        : "Already up to date with YNAB.",
    );
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

const name = z.string().trim().min(1, "Enter a name.").max(80);

export async function addGroup(nameText: string): Promise<ActionResult> {
  await requireUser();
  const n = name.safeParse(nameText);
  if (!n.success) return { ok: false, error: "Enter a name." };
  const db = createAdminClient();
  const { data } = await db.from("category_groups").select("sort_order").order("sort_order", { ascending: false }).limit(1);
  try {
    await addGroupEverywhere(db, n.data, (data?.[0]?.sort_order ?? -1) + 1);
  } catch (e) {
    return { ok: false, error: ynabFailure(e) };
  }
  return done();
}

export async function addCategory(groupId: string, nameText: string): Promise<ActionResult> {
  await requireUser();
  const n = name.safeParse(nameText);
  if (!n.success || !uuid.safeParse(groupId).success) return { ok: false, error: "Enter a name." };
  const db = createAdminClient();
  const [{ data }, { data: group }] = await Promise.all([
    db.from("categories").select("sort_order").eq("group_id", groupId).order("sort_order", { ascending: false }).limit(1),
    db.from("category_groups").select("name").eq("id", groupId).maybeSingle(),
  ]);
  try {
    await addCategoryEverywhere(db, groupId, n.data, {
      sort_order: (data?.[0]?.sort_order ?? -1) + 1,
      // Subscriptions go in Bills automatically.
      bills: startsInBills((group?.name as string | undefined) ?? ""),
    });
  } catch (e) {
    return { ok: false, error: ynabFailure(e) };
  }
  return done();
}

export async function renameItem(kind: "group" | "category", id: string, nameText: string): Promise<ActionResult> {
  await requireUser();
  const n = name.safeParse(nameText);
  if (!n.success || !uuid.safeParse(id).success) return { ok: false, error: "Enter a name." };
  try {
    await renameEverywhere(createAdminClient(), kind, id, n.data);
  } catch (e) {
    return { ok: false, error: ynabFailure(e) };
  }
  return done();
}

/** Moves a category into another group (at the bottom of it). Card payment categories stay put. */
export async function moveCategoryToGroup(categoryId: string, groupId: string): Promise<ActionResult> {
  await requireUser();
  if (!uuid.safeParse(categoryId).success || !uuid.safeParse(groupId).success) return { ok: false, error: "Not found." };
  const db = createAdminClient();
  const [{ data: cat }, { data: group }, { data: last }] = await Promise.all([
    db.from("categories").select("group_id,credit_card_account_id").eq("id", categoryId).maybeSingle(),
    db.from("category_groups").select("id").eq("id", groupId).maybeSingle(),
    db.from("categories").select("sort_order").eq("group_id", groupId).order("sort_order", { ascending: false }).limit(1),
  ]);
  if (!cat || !group) return { ok: false, error: "That category or group no longer exists." };
  if (cat.credit_card_account_id) return { ok: false, error: "Credit card payment categories stay in their own group." };
  if (cat.group_id === groupId) return { ok: true };
  try {
    await moveCategoryInYnab(db, categoryId, groupId);
  } catch (e) {
    return { ok: false, error: ynabFailure(e) };
  }
  const { error } = await db.from("categories")
    .update({ group_id: groupId, sort_order: (last?.[0]?.sort_order ?? -1) + 1 }).eq("id", categoryId);
  return error ? { ok: false, error: error.message } : done();
}

export async function setHidden(kind: "group" | "category", id: string, hidden: boolean): Promise<ActionResult> {
  await requireUser();
  if (!uuid.safeParse(id).success) return { ok: false, error: "Not found." };
  const { error } = await createAdminClient()
    .from(kind === "group" ? "category_groups" : "categories").update({ hidden }).eq("id", id);
  return error ? { ok: false, error: error.message } : done();
}

/**
 * Deletes a category for good. Money assigned to it goes back to Ready to
 * Assign and its transactions become uncategorised. Card payment categories
 * can't be deleted.
 */
export async function deleteCategory(id: string): Promise<ActionResult> {
  await requireUser();
  if (!uuid.safeParse(id).success) return { ok: false, error: "Not found." };
  const db = createAdminClient();
  const { data: cat } = await db.from("categories").select("name, credit_card_account_id, ynab_category_id").eq("id", id).maybeSingle();
  if (!cat) return { ok: false, error: "Not found." };
  if (cat.credit_card_account_id) return { ok: false, error: "Credit card payment categories can't be deleted. Hide it instead." };
  if (cat.ynab_category_id) {
    // YNAB doesn't let apps delete categories.
    return {
      ok: false,
      error: "Delete this category in YNAB (it chooses where its money goes). It'll disappear here on the next sync. Or hide it here.",
    };
  }
  const { error } = await db.from("categories").delete().eq("id", id);
  if (error) return { ok: false, error: "Couldn't delete it. Try again." };
  return done(`Deleted ${cat.name}`);
}

/** Moves a group or category one place up or down. */
export async function reorder(kind: "group" | "category", id: string, direction: -1 | 1): Promise<ActionResult> {
  await requireUser();
  if (!uuid.safeParse(id).success) return { ok: false, error: "Not found." };
  const db = createAdminClient();
  const table = kind === "group" ? "category_groups" : "categories";
  const { data: item } = await db.from(table).select("*").eq("id", id).single();
  if (!item) return { ok: false, error: "Not found." };
  let q = db.from(table).select("id,sort_order,name").order("sort_order").order("name");
  if (kind === "category") q = q.eq("group_id", item.group_id);
  const { data: siblings } = await q;
  const list = siblings ?? [];
  const i = list.findIndex((s) => s.id === id);
  const j = i + direction;
  if (i < 0 || j < 0 || j >= list.length) return done();
  [list[i], list[j]] = [list[j], list[i]];
  // Renumber the whole list so the order is always clean.
  await Promise.all(list.map((s, n) => db.from(table).update({ sort_order: n }).eq("id", s.id)));
  return done();
}

/** Marks a category (or every category in a group) as weekly spending. */
export async function setWeekly(kind: "group" | "category", id: string, weekly: boolean): Promise<ActionResult> {
  await requireUser();
  if (!uuid.safeParse(id).success) return { ok: false, error: "Not found." };
  // A category lives in one place: marking it weekly takes it out of Bills.
  const q = createAdminClient().from("categories").update(weekly ? { weekly, bills: false } : { weekly });
  const { error } = await (kind === "group" ? q.eq("group_id", id) : q.eq("id", id));
  return error ? { ok: false, error: error.message } : done();
}

/** Moves a category to the Month, This week or Bills view. */
export async function setCategoryHome(categoryId: string, home: "period" | "week" | "bills"): Promise<ActionResult> {
  await requireUser();
  if (!uuid.safeParse(categoryId).success || !["period", "week", "bills"].includes(home)) {
    return { ok: false, error: "Something went wrong. Refresh and try again." };
  }
  const db = createAdminClient();
  const { data: cat } = await db.from("categories").select("credit_card_account_id").eq("id", categoryId).maybeSingle();
  if (!cat) return { ok: false, error: "Not found." };
  if (cat.credit_card_account_id && home !== "period") {
    return { ok: false, error: "Credit card payment categories stay in Month." };
  }
  const { error } = await db
    .from("categories")
    .update({ weekly: home === "week", bills: home === "bills" })
    .eq("id", categoryId);
  if (error) return { ok: false, error: "Couldn't move it. Try again." };
  const where = home === "week" ? "This week" : home === "bills" ? "Bills" : "Month";
  return done(`Moved to ${where}`);
}

/** The day of the month a bill category goes out (blank = work it out). */
export async function setDueDay(categoryId: string, dayText: string): Promise<ActionResult> {
  await requireUser();
  if (!uuid.safeParse(categoryId).success) return { ok: false, error: "Not found." };
  let day: number | null = null;
  if (/^n\/?a$/i.test(dayText.trim())) day = 0; // N/A: no set day
  else if (dayText.trim()) {
    day = Number(dayText);
    if (!Number.isInteger(day) || day < 1 || day > 31) return { ok: false, error: "Enter a day of the month from 1 to 31, or N/A." };
  }
  const { error } = await createAdminClient().from("categories").update({ due_day: day }).eq("id", categoryId);
  return error ? { ok: false, error: "Couldn't save that. Try again." } : done();
}

/** A weekly spending limit for a credit card (blank removes it). */
export async function setCardLimit(accountId: string, amountText: string): Promise<ActionResult> {
  await requireUser();
  if (!/^[A-Za-z0-9-]{1,64}$/.test(accountId)) return { ok: false, error: "Not found." };
  const db = createAdminClient();
  const { data: card } = await db.from("accounts").select("id").eq("id", accountId).eq("type", "creditCard").maybeSingle();
  if (!card) return { ok: false, error: "Not found." };
  if (!amountText.trim()) {
    const { error } = await db.from("card_limits").delete().eq("account_id", accountId);
    return error ? { ok: false, error: "Couldn't save that. Try again." } : done("Limit removed");
  }
  const amount = parsePoundsInput(amountText);
  if (amount === null || amount <= 0) return { ok: false, error: "Enter an amount, like 50 or 75.50." };
  const { error } = await db.from("card_limits")
    .upsert({ account_id: accountId, weekly_limit: amount, updated_at: new Date().toISOString() });
  return error ? { ok: false, error: "Couldn't save that. Try again." } : done("Limit saved");
}

const targetInput = z.object({
  categoryId: z.uuid(),
  type: z.enum(["set_aside", "refill", "by_date"]),
  amount: z.string(),
  date: z.string().optional(),
});

export async function setTarget(raw: z.input<typeof targetInput>): Promise<ActionResult> {
  await requireUser();
  const parsed = targetInput.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Something went wrong. Refresh and try again." };
  const { categoryId, type, date } = parsed.data;
  const amount = parsePoundsInput(parsed.data.amount);
  if (amount === null || amount <= 0) return { ok: false, error: "Enter a target amount above zero." };
  if (type === "by_date" && !/^\d{4}-\d{2}-\d{2}$/.test(date ?? "")) return { ok: false, error: "Choose a date." };
  const { error } = await createAdminClient().from("categories").update({
    target_type: type,
    target_amount: amount,
    target_date: type === "by_date" ? date : null,
  }).eq("id", categoryId);
  return error ? { ok: false, error: error.message } : done();
}

export async function clearTarget(categoryId: string): Promise<ActionResult> {
  await requireUser();
  if (!uuid.safeParse(categoryId).success) return { ok: false, error: "Not found." };
  const { error } = await createAdminClient().from("categories")
    .update({ target_type: null, target_amount: null, target_date: null }).eq("id", categoryId);
  return error ? { ok: false, error: error.message } : done();
}

/**
 * Assigns what targets still need this period, in budget order, until
 * Ready to Assign runs out. Pass a category id to do just that one.
 */
export async function assignForTargets(period: string, onlyCategoryId?: string): Promise<ActionResult> {
  const { supabase } = await requireUser();
  if (!periodKey.safeParse(period).success) return { ok: false, error: "Something went wrong." };
  const loaded = await loadBudget(supabase, period);
  const statuses = targetStatuses(loaded.ctx.categories, loaded.budget, loaded.period, loaded.ctx.payConfig);

  // Budget order: group order, then category order.
  const groupOrder = new Map(loaded.ctx.groups.map((g, i) => [g.id, i]));
  const ordered = [...loaded.ctx.categories]
    .filter((c) => !c.hidden && (!onlyCategoryId || c.id === onlyCategoryId))
    .sort((a, b) => (groupOrder.get(a.group_id)! - groupOrder.get(b.group_id)!) || a.sort_order - b.sort_order);

  let money = Math.max(0, loaded.budget.readyToAssign);
  let total = 0;
  for (const c of ordered) {
    const s = statuses.get(c.id);
    if (!s || s.underfunded === 0 || money === 0) continue;
    const amount = Math.min(s.underfunded, money);
    try {
      await putAssigned(period, c.id, (loaded.budget.categories.get(c.id)?.assigned ?? 0) + amount);
    } catch (e) {
      if (total === 0) return { ok: false, error: ynabFailure(e) };
      return done(`Assigned ${formatMilliunits(total)} to targets, then YNAB stopped: ${e instanceof Error ? e.message : e}`);
    }
    money -= amount;
    total += amount;
  }
  if (total === 0) return { ok: false, error: "Nothing to assign: targets are met, or there's no money in Ready to Assign." };
  return done(`Assigned ${formatMilliunits(total)} to targets.`);
}

/** Your own fixed weekly amount for weekly spending (blank = work it out from the month). */
export async function setWeeklyMax(amountText: string): Promise<ActionResult> {
  await requireUser();
  let amount: number | null = null;
  if (amountText.trim()) {
    amount = parsePoundsInput(amountText);
    if (amount === null || amount <= 0) return { ok: false, error: "Enter an amount, like 150 or 175.50." };
  }
  const { error } = await createAdminClient().from("settings").update({ weekly_max: amount }).eq("id", 1);
  return error ? { ok: false, error: "Couldn't save that. Try again." } : done(amount === null ? "Worked out from the month" : "Weekly amount saved");
}

/** Shows or hides the Activity column on the budget screens. */
export async function setShowActivity(show: boolean): Promise<ActionResult> {
  await requireUser();
  const { error } = await createAdminClient().from("settings").update({ show_activity: show === true }).eq("id", 1);
  return error ? { ok: false, error: "Couldn't save that. Try again." } : done();
}
