"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/supabase/server";
import { syncFromYnab, type SyncResult } from "@/lib/ynab/sync";

/** Called when the app opens or comes back to the foreground, and by "Sync now". */
export async function syncNow(force: boolean): Promise<SyncResult> {
  await requireUser();
  const result = await syncFromYnab({ force });
  if (result.status === "synced" && result.changed > 0) revalidatePath("/", "layout");
  return result;
}
