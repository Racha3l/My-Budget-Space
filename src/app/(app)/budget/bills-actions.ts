"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { parsePoundsInput } from "@/lib/money";
import type { ActionResult } from "./actions";

const input = z.object({
  period: z.string().regex(/^\d{4}-\d{2}$/),
  key: z.string().regex(/^(transfer|payee|import|manual):.{1,190}$/),
  label: z.string().max(200),
});

/** Leaves a bill out of "Still to come" for one month. */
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

const billKey = z.string().regex(/^(transfer|payee|import|manual):.{1,190}$/);
const fail = (error = "Something went wrong. Refresh and try again."): ActionResult => ({ ok: false, error });

function saved(message?: string): ActionResult {
  revalidatePath("/budget");
  return { ok: true, message };
}

/** Reads the form fields of the bill sheet. */
function readBillFields(f: { label: string; amount: string; day: string }) {
  const label = f.label.trim();
  if (label.length > 100) return { error: "Keep the name under 100 characters." } as const;
  let amount: number | null = null;
  if (f.amount.trim()) {
    amount = parsePoundsInput(f.amount);
    if (amount === null || amount <= 0) return { error: "Enter an amount, like 25 or 25.50." } as const;
  }
  let day: number | null = null;
  if (/^n\/?a$/i.test(f.day.trim())) day = 0; // N/A: no set day
  else if (f.day.trim()) {
    day = Number(f.day);
    if (!Number.isInteger(day) || day < 1 || day > 31) return { error: "Enter a day of the month from 1 to 31, or N/A." } as const;
  }
  return { label: label || null, amount, day } as const;
}

/** Saves your name, amount or day for a bill (blank fields stay automatic). */
export async function saveBill(key: string, fields: { label: string; amount: string; day: string }): Promise<ActionResult> {
  await requireUser();
  if (!billKey.safeParse(key).success) return fail();
  const f = readBillFields(fields);
  if ("error" in f) return fail(f.error);
  const manual = key.startsWith("manual:");
  if (manual && (!f.label || !f.amount || f.day == null)) return fail("A bill you added needs a name, an amount and a day (or N/A).");
  const { error } = await createAdminClient().from("bill_rules").upsert({
    bill_key: key, label: f.label, amount: f.amount, day_of_month: f.day, hidden: false, manual,
    updated_at: new Date().toISOString(),
  });
  return error ? fail("Couldn't save that. Try again.") : saved("Saved");
}

/** Adds a bill the app can't predict; it's expected every month on that day. */
export async function addBill(fields: { label: string; amount: string; day: string }): Promise<ActionResult> {
  await requireUser();
  const f = readBillFields(fields);
  if ("error" in f) return fail(f.error);
  if (!f.label || !f.amount || f.day == null) return fail("Enter a name, an amount and the day of the month it goes out (or N/A).");
  const { error } = await createAdminClient().from("bill_rules").insert({
    bill_key: `manual:${crypto.randomUUID()}`, label: f.label, amount: f.amount, day_of_month: f.day, manual: true,
  });
  return error ? fail("Couldn't save that. Try again.") : saved("Bill added");
}

/** "Not a bill": leaves it out of Bills every month (or puts it back). */
export async function setNotABill(key: string, hidden: boolean): Promise<ActionResult> {
  await requireUser();
  if (!billKey.safeParse(key).success) return fail();
  const db = createAdminClient();
  const { data: existing } = await db.from("bill_rules").select("bill_key").eq("bill_key", key).maybeSingle();
  const { error } = existing
    ? await db.from("bill_rules").update({ hidden, updated_at: new Date().toISOString() }).eq("bill_key", key)
    : await db.from("bill_rules").insert({ bill_key: key, hidden });
  return error ? fail("Couldn't save that. Try again.") : saved(hidden ? "Moved out of Bills" : "Back in Bills");
}

/** Forgets your changes to a predicted bill, or deletes a bill you added. */
export async function resetBill(key: string): Promise<ActionResult> {
  await requireUser();
  if (!billKey.safeParse(key).success) return fail();
  const db = createAdminClient();
  const { error } = await db.from("bill_rules").delete().eq("bill_key", key);
  if (error) return fail("Couldn't save that. Try again.");
  if (key.startsWith("manual:")) await db.from("bill_skips").delete().eq("bill_key", key);
  return saved(key.startsWith("manual:") ? "Bill deleted" : "Back to automatic");
}
