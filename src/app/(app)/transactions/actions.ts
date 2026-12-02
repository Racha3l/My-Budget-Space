"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { serverEnv } from "@/lib/env";
import { RTA } from "@/lib/budget/categories";
import { updateYnabTransactions, type YnabTransactionPatch } from "@/lib/ynab/client";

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
