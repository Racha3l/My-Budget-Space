"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

const schema = z.object({
  payday_day: z.coerce.number().int().min(1).max(31),
  budget_start_period: z.string().regex(/^\d{4}-\d{2}$/),
  bills_account_id: z.string().max(64).transform((v) => v || null),
  spending_account_id: z.string().max(64).transform((v) => v || null),
  credit_card_account_id: z.string().max(64).transform((v) => v || null),
  standing_order_weekday: z.string().transform((v) => (v === "" ? null : Number(v)))
    .pipe(z.number().int().min(0).max(6).nullable()),
});

export async function saveSettings(_prev: string | null, form: FormData): Promise<string | null> {
  await requireUser();
  const parsed = schema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return "Please check the values and try again.";
  const { error } = await createAdminClient()
    .from("settings")
    .update({ ...parsed.data, updated_at: new Date().toISOString() })
    .eq("id", 1);
  if (error) return error.message;
  revalidatePath("/", "layout");
  return "Saved.";
}
