"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { serverEnv } from "@/lib/env";
import { RTA } from "@/lib/budget/categories";
import { updateYnabTransactions, type YnabTransactionPatch } from "@/lib/ynab/client";
import { formatMilliunits, parsePoundsInput } from "@/lib/money";
import { applyPayeeRules } from "@/lib/payee-rules/apply";

export type SaveResult = { ok: true } | { ok: false; error: string };

const input = z.object({
  id: z.string().min(1).max(64),
  category: z.union([z.literal(""), z.literal(RTA), z.uuid()]).optional(),
  memo: z.string().max(500).optional(),
  approve: z.boolean(),
});

/**
 * Saves a transaction: category, memo and approval are written back to YNAB
 * first (one request), then to the local cache, so the screen updates at once.
 * Categorising or editing a new import also approves it, as in YNAB.
 */
export async function saveTransaction(raw: z.input<typeof input>): Promise<SaveResult> {
  await requireUser();
  const parsed = input.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Something went wrong. Refresh and try again." };
  const { id, category, memo, approve } = parsed.data;
  const db = createAdminClient();

  const [{ data: txn }, { data: settings }] = await Promise.all([
    db.from("transactions").select("id,memo,approved,transfer_account_id,ynab_category_id,app_category_id").eq("id", id).single(),
    db.from("settings").select("rta_ynab_category_id").eq("id", 1).single(),
  ]);
  if (!txn) return { ok: false, error: "Transaction not found. Try syncing." };

  const ynab: YnabTransactionPatch = { id };
  const local: Record<string, unknown> = {};

  if (category !== undefined) {
    if (category === RTA) {
      if (!settings?.rta_ynab_category_id) return { ok: false, error: "Copy your categories from YNAB first (Budget tab)." };
      ynab.category_id = settings.rta_ynab_category_id;
      local.ynab_category_id = settings.rta_ynab_category_id;
      local.app_category_id = null;
    } else if (category === "") {
      ynab.category_id = null;
      local.ynab_category_id = null;
      local.app_category_id = null;
    } else {
      const { data: cat } = await db.from("categories").select("id,ynab_category_id").eq("id", category).single();
      if (!cat) return { ok: false, error: "That category no longer exists." };
      if (cat.ynab_category_id) {
        ynab.category_id = cat.ynab_category_id;
        local.ynab_category_id = cat.ynab_category_id;
        local.app_category_id = null;
      } else {
        // A category that only exists in this app: YNAB's category is left alone.
        local.app_category_id = cat.id;
      }
    }
  }
  if (memo !== undefined && memo !== (txn.memo ?? "")) {
    ynab.memo = memo || null;
    local.memo = memo || null;
  }
  if ((approve || Object.keys(local).length > 0) && !txn.approved) {
    ynab.approved = true;
    local.approved = true;
  }

  if (Object.keys(ynab).length > 1) {
    try {
      await updateYnabTransactions(serverEnv.ynabBudgetId, [ynab]);
    } catch (e) {
      return { ok: false, error: `YNAB didn't accept the change: ${e instanceof Error ? e.message : e}` };
    }
  }
  if (Object.keys(local).length) {
    const { error } = await db.from("transactions").update(local).eq("id", id);
    if (error) return { ok: false, error: error.message };
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Approves several new imports with a single YNAB request. */
export async function approveTransactions(ids: string[]): Promise<SaveResult> {
  await requireUser();
  const list = z.array(z.string().min(1).max(64)).max(500).safeParse(ids);
  if (!list.success || list.data.length === 0) return { ok: true };
  try {
    await updateYnabTransactions(serverEnv.ynabBudgetId, list.data.map((id) => ({ id, approved: true })));
  } catch (e) {
    return { ok: false, error: `YNAB didn't accept the change: ${e instanceof Error ? e.message : e}` };
  }
  await createAdminClient().from("transactions").update({ approved: true }).in("id", list.data);
  revalidatePath("/", "layout");
  return { ok: true };
}

const splitInput = z.object({
  id: z.string().min(1).max(64),
  parts: z.array(z.object({
    category: z.union([z.literal(""), z.literal(RTA), z.uuid()]),
    amount: z.string(),
    memo: z.string().max(200),
  })).min(2).max(20),
});

/**
 * Splits an unsplit transaction across categories and saves it to YNAB.
 * Amounts are entered as positive numbers; they take the transaction's sign.
 */
export async function splitTransaction(raw: z.input<typeof splitInput>): Promise<SaveResult> {
  await requireUser();
  const parsed = splitInput.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Add at least two parts." };
  const { id, parts } = parsed.data;
  const db = createAdminClient();

  const [{ data: txn }, { data: existing }, { data: settings }, { data: cats }] = await Promise.all([
    db.from("transactions").select("id,amount,approved,transfer_account_id").eq("id", id).single(),
    db.from("subtransactions").select("id").eq("transaction_id", id).eq("deleted", false).limit(1),
    db.from("settings").select("rta_ynab_category_id").eq("id", 1).single(),
    db.from("categories").select("id,ynab_category_id"),
  ]);
  if (!txn) return { ok: false, error: "Transaction not found. Try syncing." };
  if (existing?.length) return { ok: false, error: "This is already split." };
  if (txn.transfer_account_id) return { ok: false, error: "Transfers can't be split." };

  const sign = Number(txn.amount) < 0 ? -1 : 1;
  const amounts = parts.map((p) => parsePoundsInput(p.amount));
  if (amounts.some((a) => a === null || a <= 0)) return { ok: false, error: "Every part needs an amount above zero." };
  const total = amounts.reduce((n, a) => n! + a!, 0)! * sign;
  if (total !== Number(txn.amount)) {
    return { ok: false, error: `The parts add up to ${formatMilliunits(total)}, but the transaction is ${formatMilliunits(Number(txn.amount))}.` };
  }

  const catById = new Map((cats ?? []).map((c) => [c.id as string, c.ynab_category_id as string | null]));
  const appOnly: (string | null)[] = [];
  const subtransactions = parts.map((p, i) => {
    let category_id: string | null = null;
    appOnly.push(null);
    if (p.category === RTA) category_id = settings?.rta_ynab_category_id ?? null;
    else if (p.category) {
      category_id = catById.get(p.category) ?? null;
      if (!category_id) appOnly[i] = p.category; // only exists in this app
    }
    return { amount: amounts[i]! * sign, category_id, memo: p.memo.trim() || null };
  });

  let updated;
  try {
    const res = await updateYnabTransactions(serverEnv.ynabBudgetId, [
      { id, subtransactions, ...(txn.approved ? {} : { approved: true }) },
    ]);
    updated = res.data.transactions?.find((t) => t.id === id);
  } catch (e) {
    return { ok: false, error: `YNAB didn't accept the split: ${e instanceof Error ? e.message : e}` };
  }

  // Save YNAB's version straight away (with its new ids), so the screen updates now.
  await db.from("transactions").update({
    ynab_category_id: updated?.category_id ?? null,
    app_category_id: null,
    approved: true,
  }).eq("id", id);
  const subs = (updated?.subtransactions ?? []).filter((s) => !s.deleted);
  if (subs.length) {
    await db.from("subtransactions").upsert(subs.map((s, i) => ({
      id: s.id,
      transaction_id: id,
      amount: s.amount,
      memo: s.memo ?? null,
      payee_id: s.payee_id ?? null,
      ynab_category_id: s.category_id ?? null,
      transfer_account_id: s.transfer_account_id ?? null,
      deleted: false,
      app_category_id: appOnly[i] ?? null,
    })));
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

/**
 * Changes the categories of an existing split. YNAB's API can't edit an
 * existing split, so this is kept in the app only.
 */
export async function recategoriseSplit(id: string, changes: { subId: string; category: string }[]): Promise<SaveResult> {
  await requireUser();
  const valid = z.array(z.object({ subId: z.string().min(1).max(64), category: z.union([z.literal(""), z.uuid()]) }))
    .max(50).safeParse(changes);
  if (!valid.success) return { ok: false, error: "Something went wrong. Refresh and try again." };
  const db = createAdminClient();
  const { data: subs } = await db.from("subtransactions").select("id,ynab_category_id").eq("transaction_id", id);
  const { data: cats } = await db.from("categories").select("id,ynab_category_id");
  const ynabOf = new Map((cats ?? []).map((c) => [c.id as string, c.ynab_category_id as string | null]));
  for (const ch of valid.data) {
    const sub = subs?.find((s) => s.id === ch.subId);
    if (!sub) continue;
    // Same as YNAB already says → no override needed.
    const override = ch.category && ynabOf.get(ch.category) !== sub.ynab_category_id ? ch.category : null;
    await db.from("subtransactions").update({ app_category_id: override }).eq("id", sub.id);
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

const payeeKeyInput = z.string().regex(/^(payee|import):./).max(220);

export type RuleResult = { ok: true; moved: number } | { ok: false; error: string };

/**
 * "Always put this payee's payments in this category": saves the rule, then
 * moves this payee's new imports and uncategorised payments there now.
 * Later imports are moved after each sync.
 */
export async function setPayeeRule(key: string, categoryId: string, label: string): Promise<RuleResult> {
  await requireUser();
  const k = payeeKeyInput.safeParse(key);
  const c = z.uuid().safeParse(categoryId);
  const name = label.trim().slice(0, 200) || key.replace(/^\w+:/, "");
  if (!k.success || !c.success) return { ok: false, error: "Pick a category (not Ready to Assign or none)." };
  const db = createAdminClient();
  const { data: cat } = await db.from("categories").select("id").eq("id", c.data).maybeSingle();
  if (!cat) return { ok: false, error: "That category no longer exists." };
  const { error } = await db.from("payee_rules")
    .upsert({ payee_key: k.data, category_id: c.data, label: name, updated_at: new Date().toISOString() });
  if (error) return { ok: false, error: error.message };
  let moved = 0;
  try {
    moved = await applyPayeeRules(db, { payeeKey: k.data });
  } catch (e) {
    revalidatePath("/", "layout");
    return { ok: false, error: `Rule saved, but older payments weren't moved: ${e instanceof Error ? e.message : e}` };
  }
  revalidatePath("/", "layout");
  return { ok: true, moved };
}

/** Stops a payee's payments going into a category automatically. Nothing already moved changes. */
export async function removePayeeRule(key: string): Promise<SaveResult> {
  await requireUser();
  const k = payeeKeyInput.safeParse(key);
  if (!k.success) return { ok: false, error: "Not found." };
  const { error } = await createAdminClient().from("payee_rules").delete().eq("payee_key", k.data);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/", "layout");
  return { ok: true };
}
