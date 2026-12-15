"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { parsePoundsInput } from "@/lib/money";
import { loadBudget } from "@/lib/budget/load";
import { targetStatuses } from "@/lib/budget/target-status";
import { compareKeys, shiftKey } from "@/lib/dates/pay-period";
import { getBudgetContext } from "@/lib/budget/load";
import type { ActionResult } from "./actions";
import { addCategoryEverywhere, addGroupEverywhere, renameEverywhere, setAssignedEverywhere, ynabFailure } from "@/lib/budget/ynab-write";

const periodKey = z.string().regex(/^\d{4}-\d{2}$/);
const uuid = z.uuid();
const PURCHASES_GROUP = "Future purchases";

function done(message?: string): ActionResult {
  revalidatePath("/", "layout");
  return { ok: true, message };
}
const now = () => new Date().toISOString();

/** Your expected pay for a coming month (blank clears it). */
export async function setExpectedIncome(period: string, amountText: string): Promise<ActionResult> {
  await requireUser();
  if (!periodKey.safeParse(period).success) return { ok: false, error: "Something went wrong." };
  let amount: number | null = null;
  if (amountText.trim()) {
    amount = parsePoundsInput(amountText);
    if (amount === null || amount < 0) return { ok: false, error: "Enter an amount, like 2500." };
  }
  const { error } = await createAdminClient().from("pay_plans")
    .upsert({ period_key: period, expected_income: amount, updated_at: now() });
  return error ? { ok: false, error: error.message } : done();
}

/** How much of a coming pay you plan to give one category (blank or 0 removes it). */
export async function setPlanAmount(period: string, categoryId: string, amountText: string): Promise<ActionResult> {
  await requireUser();
  if (!periodKey.safeParse(period).success || !uuid.safeParse(categoryId).success) return { ok: false, error: "Something went wrong." };
  const db = createAdminClient();
  const amount = amountText.trim() ? parsePoundsInput(amountText) : 0;
  if (amount === null || amount < 0) return { ok: false, error: "Enter an amount, like 50 or 75.50." };
  const { error } = amount === 0
    ? await db.from("plan_amounts").delete().eq("period_key", period).eq("category_id", categoryId)
    : await db.from("plan_amounts").upsert({ period_key: period, category_id: categoryId, amount, updated_at: now() });
  return error ? { ok: false, error: error.message } : done();
}

/**
 * Fills a plan in one go: from what your targets will need that month,
 * or from what you assigned this month. Amounts you've already planned
 * are kept: only categories with nothing planned are filled.
 */
export async function fillPlan(period: string, from: "targets" | "current"): Promise<ActionResult> {
  const { supabase } = await requireUser();
  if (!periodKey.safeParse(period).success) return { ok: false, error: "Something went wrong." };
  const db = createAdminClient();
  let rows: { category_id: string; amount: number }[] = [];
  if (from === "targets") {
    const loaded = await loadBudget(supabase, period);
    const statuses = targetStatuses(loaded.ctx.categories, loaded.budget, loaded.period, loaded.ctx.payConfig);
    const visible = new Set(loaded.ctx.categories.filter((c) => !c.hidden).map((c) => c.id));
    rows = [...statuses].filter(([id, t]) => visible.has(id) && t.needed > 0).map(([id, t]) => ({ category_id: id, amount: t.needed }));
    if (rows.length === 0) return { ok: false, error: "None of your targets need money that month." };
  } else {
    const { data, error } = await db.from("assignments").select("category_id,amount").eq("period_key", shiftKey(period, -1));
    if (error) return { ok: false, error: error.message };
    rows = (data ?? []).map((r) => ({ category_id: r.category_id as string, amount: Number(r.amount) })).filter((r) => r.amount > 0);
    if (rows.length === 0) return { ok: false, error: "Nothing is assigned this month yet." };
  }
  const { data: existing } = await db.from("plan_amounts").select("category_id").eq("period_key", period);
  const planned = new Set((existing ?? []).map((r) => r.category_id as string));
  rows = rows.filter((r) => !planned.has(r.category_id));
  if (rows.length === 0) return { ok: true, message: "Everything there already has a planned amount." };
  const { error } = await db.from("plan_amounts")
    .upsert(rows.map((r) => ({ period_key: period, ...r, updated_at: now() })));
  return error ? { ok: false, error: error.message } : done(`Filled ${rows.length} ${rows.length === 1 ? "category" : "categories"}`);
}

/** Starts the plan again (your expected pay is kept). */
export async function clearPlan(period: string): Promise<ActionResult> {
  await requireUser();
  if (!periodKey.safeParse(period).success) return { ok: false, error: "Something went wrong." };
  const { error } = await createAdminClient().from("plan_amounts").delete().eq("period_key", period);
  return error ? { ok: false, error: error.message } : done();
}

/**
 * Payday: turns the plan into real assignments (each planned category's
 * assigned amount becomes the planned amount).
 */
export async function applyPlan(period: string): Promise<ActionResult> {
  const { supabase } = await requireUser();
  if (!periodKey.safeParse(period).success) return { ok: false, error: "Something went wrong." };
  const ctx = await getBudgetContext(supabase);
  if (compareKeys(period, ctx.current.key) > 0) return { ok: false, error: "You can use this plan once that month starts." };
  const db = createAdminClient();
  const { data, error } = await db.from("plan_amounts").select("category_id,amount").eq("period_key", period);
  if (error) return { ok: false, error: error.message };
  const rows = data ?? [];
  let n = 0;
  for (const r of rows) {
    try {
      await setAssignedEverywhere(db, period, r.category_id as string, Number(r.amount));
      n++;
    } catch (e) {
      if (n === 0) return { ok: false, error: ynabFailure(e) };
      return done(`Assigned ${n} of ${rows.length} categories, then YNAB stopped: ${e instanceof Error ? e.message : e}`);
    }
  }
  const { error: e3 } = await db.from("pay_plans").upsert({ period_key: period, applied_at: now(), updated_at: now() });
  return e3 ? { ok: false, error: e3.message } : done(`Assigned money to ${rows.length} ${rows.length === 1 ? "category" : "categories"} as planned`);
}

/** Hides the "use your plan" prompt without assigning anything. */
export async function dismissPlan(period: string): Promise<ActionResult> {
  await requireUser();
  if (!periodKey.safeParse(period).success) return { ok: false, error: "Something went wrong." };
  const { error } = await createAdminClient().from("pay_plans").upsert({ period_key: period, applied_at: now(), updated_at: now() });
  return error ? { ok: false, error: error.message } : done();
}

const purchaseInput = z.object({
  name: z.string().trim().min(1).max(80),
  cost: z.string(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

/**
 * A future purchase: a category in "Future purchases" with a target to have
 * the cost saved by the date, so the budget works out what to put aside each
 * month.
 */
export async function addPurchase(raw: z.input<typeof purchaseInput>): Promise<ActionResult> {
  await requireUser();
  const parsed = purchaseInput.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Enter a name, what it costs and when you want it." };
  const cost = parsePoundsInput(parsed.data.cost);
  if (cost === null || cost <= 0) return { ok: false, error: "Enter what it costs, like 1200." };
  const db = createAdminClient();

  // The group for purchases: made the first time you add one.
  let { data: group } = await db.from("category_groups").select("id").eq("name", PURCHASES_GROUP).maybeSingle();
  try {
    if (!group) {
      const { data: last } = await db.from("category_groups").select("sort_order").order("sort_order", { ascending: false }).limit(1);
      group = { id: await addGroupEverywhere(db, PURCHASES_GROUP, (last?.[0]?.sort_order ?? -1) + 1) };
    }
    const { data: lastCat } = await db.from("categories").select("sort_order").eq("group_id", group.id)
      .order("sort_order", { ascending: false }).limit(1);
    await addCategoryEverywhere(db, group.id as string, parsed.data.name, {
      sort_order: (lastCat?.[0]?.sort_order ?? -1) + 1,
      purchase: true,
      target_type: "by_date",
      target_amount: cost,
      target_date: parsed.data.date,
    });
  } catch (e) {
    return { ok: false, error: ynabFailure(e) };
  }
  return done("Added");
}

/** Changes a purchase's name, cost or date. */
export async function updatePurchase(categoryId: string, raw: z.input<typeof purchaseInput>): Promise<ActionResult> {
  await requireUser();
  const parsed = purchaseInput.safeParse(raw);
  if (!uuid.safeParse(categoryId).success || !parsed.success) return { ok: false, error: "Enter a name, what it costs and when you want it." };
  const cost = parsePoundsInput(parsed.data.cost);
  if (cost === null || cost <= 0) return { ok: false, error: "Enter what it costs, like 1200." };
  const db = createAdminClient();
  const { data: cat } = await db.from("categories").select("name").eq("id", categoryId).eq("purchase", true).maybeSingle();
  if (!cat) return { ok: false, error: "Not found." };
  if (cat.name !== parsed.data.name) {
    try {
      await renameEverywhere(db, "category", categoryId, parsed.data.name);
    } catch (e) {
      return { ok: false, error: ynabFailure(e) };
    }
  }
  const { error } = await db.from("categories").update({
    target_type: "by_date", target_amount: cost, target_date: parsed.data.date,
  }).eq("id", categoryId).eq("purchase", true);
  return error ? { ok: false, error: error.message } : done("Saved");
}

/** Bought it: the purchase leaves your plans (the category is hidden, with its history). */
export async function markBought(categoryId: string): Promise<ActionResult> {
  await requireUser();
  if (!uuid.safeParse(categoryId).success) return { ok: false, error: "Not found." };
  const { error } = await createAdminClient().from("categories")
    .update({ hidden: true, target_type: null, target_amount: null, target_date: null })
    .eq("id", categoryId).eq("purchase", true);
  return error ? { ok: false, error: error.message } : done();
}
