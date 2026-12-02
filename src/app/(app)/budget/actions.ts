"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { parsePoundsInput } from "@/lib/money";
import { importCategoriesFromYnab } from "@/lib/budget/import";
import { RTA } from "@/lib/budget/categories";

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

async function putAssigned(period: string, categoryId: string, amount: number) {
  const { error } = await createAdminClient()
    .from("assignments")
    .upsert({ period_key: period, category_id: categoryId, amount, updated_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
}

/** Sets how much is assigned to a category this period. */
export async function setAssigned(period: string, categoryId: string, amountText: string): Promise<ActionResult> {
  await requireUser();
  if (!periodKey.safeParse(period).success || !uuid.safeParse(categoryId).success) {
    return { ok: false, error: "Something went wrong. Refresh and try again." };
  }
  const amount = parsePoundsInput(amountText);
  if (amount === null) return { ok: false, error: "Enter an amount, like 25 or 25.50." };
  await putAssigned(period, categoryId, amount);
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

  if (from !== RTA) await putAssigned(period, from, (await getAssigned(period, from)) - amount);
  if (to !== RTA) await putAssigned(period, to, (await getAssigned(period, to)) + amount);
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
  const { error } = await db.from("category_groups").insert({ name: n.data, sort_order: (data?.[0]?.sort_order ?? -1) + 1 });
  return error ? { ok: false, error: error.message } : done();
}

export async function addCategory(groupId: string, nameText: string): Promise<ActionResult> {
  await requireUser();
  const n = name.safeParse(nameText);
  if (!n.success || !uuid.safeParse(groupId).success) return { ok: false, error: "Enter a name." };
  const db = createAdminClient();
  const { data } = await db.from("categories").select("sort_order").eq("group_id", groupId)
    .order("sort_order", { ascending: false }).limit(1);
  const { error } = await db.from("categories")
    .insert({ group_id: groupId, name: n.data, sort_order: (data?.[0]?.sort_order ?? -1) + 1 });
  return error ? { ok: false, error: error.message } : done();
}

export async function renameItem(kind: "group" | "category", id: string, nameText: string): Promise<ActionResult> {
  await requireUser();
  const n = name.safeParse(nameText);
  if (!n.success || !uuid.safeParse(id).success) return { ok: false, error: "Enter a name." };
  const { error } = await createAdminClient()
    .from(kind === "group" ? "category_groups" : "categories").update({ name: n.data }).eq("id", id);
  return error ? { ok: false, error: error.message } : done();
}

export async function setHidden(kind: "group" | "category", id: string, hidden: boolean): Promise<ActionResult> {
  await requireUser();
  if (!uuid.safeParse(id).success) return { ok: false, error: "Not found." };
  const { error } = await createAdminClient()
    .from(kind === "group" ? "category_groups" : "categories").update({ hidden }).eq("id", id);
  return error ? { ok: false, error: error.message } : done();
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
  const q = createAdminClient().from("categories").update({ weekly });
  const { error } = await (kind === "group" ? q.eq("group_id", id) : q.eq("id", id));
  return error ? { ok: false, error: error.message } : done();
}
