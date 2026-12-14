"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import type { ActionResult } from "./actions";

const input = z.object({
  period: z.string().regex(/^\d{4}-\d{2}$/),
  key: z.string().regex(/^(transfer|payee|import):.{1,190}$/),
  label: z.string().max(200),
});

/** Leaves a bill out of "Still to come" for one pay period. */
export async function skipBill(period: string, key: string, label: string): Promise<ActionResult> {
  await requireUser();
  const p = input.safeParse({ period, key, label });
  if (!p.success) return { ok: false, error: "Something went wrong. Refresh and try again." };
  const { error } = await createAdminClient()
    .from("bill_skips")
    .upsert({ period_key: p.data.period, bill_key: p.data.key, label: p.data.label });
  if (error) return { ok: false, error: "Couldn't save that. Try again." };
  revalidatePath("/budget");
  return { ok: true };
}

/** Puts a skipped bill back into "Still to come". */
export async function unskipBill(period: string, key: string): Promise<ActionResult> {
  await requireUser();
  const p = input.safeParse({ period, key, label: "" });
  if (!p.success) return { ok: false, error: "Something went wrong. Refresh and try again." };
  const { error } = await createAdminClient()
    .from("bill_skips")
    .delete()
    .eq("period_key", p.data.period)
    .eq("bill_key", p.data.key);
  if (error) return { ok: false, error: "Couldn't save that. Try again." };
  revalidatePath("/budget");
  return { ok: true };
}
