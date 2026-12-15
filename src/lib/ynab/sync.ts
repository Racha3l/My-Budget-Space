import "server-only";
import { serverEnv } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";
import { getBudgetDelta, YnabError } from "./client";
import { mapBudgetDelta } from "./map";
import { decideSync } from "./rate-limit";
import { applyPayeeRules } from "@/lib/payee-rules/apply";
import { mirrorCategories, mirrorMonths } from "./mirror";

export type SyncResult =
  | { status: "synced"; changed: number; serverKnowledge: number }
  | { status: "skipped"; reason: string }
  | { status: "error"; message: string };

const BATCH = 500;

async function upsertAll(table: string, rows: Record<string, unknown>[]) {
  const db = createAdminClient();
  for (let i = 0; i < rows.length; i += BATCH) {
    const { error } = await db.from(table).upsert(rows.slice(i, i + BATCH), { onConflict: "id" });
    if (error) throw new Error(`Saving ${table} failed: ${error.message}`);
  }
}

/**
 * Pulls everything that changed in YNAB since the last sync, using
 * server_knowledge, in a single request. Safe to call often: decideSync()
 * skips it when the cache is fresh or the hourly budget is used up.
 */
export async function syncFromYnab({ force = false } = {}): Promise<SyncResult> {
  const db = createAdminClient();
  const budgetKey = serverEnv.ynabBudgetId;
  const now = new Date();

  const { data: state } = await db
    .from("ynab_sync_state")
    .select("*")
    .eq("budget_id", budgetKey)
    .maybeSingle();

  const { count } = await db
    .from("ynab_api_calls")
    .select("id", { count: "exact", head: true })
    .gte("called_at", new Date(now.getTime() - 3600_000).toISOString());

  const decision = decideSync({
    now,
    force,
    lastSyncedAt: state?.last_synced_at ? new Date(state.last_synced_at) : null,
    lastAttemptAt: state?.last_attempt_at ? new Date(state.last_attempt_at) : null,
    callsInLastHour: count ?? 0,
  });
  if (!decision.sync) return { status: "skipped", reason: decision.reason };

  await db
    .from("ynab_sync_state")
    .upsert({ budget_id: budgetKey, last_attempt_at: now.toISOString() });

  try {
    const res = await getBudgetDelta(budgetKey, state?.server_knowledge ?? null);
    const rows = mapBudgetDelta(res.data.budget, now.toISOString());

    // YNAB is in charge of categories: match the app's to them first. This
    // needs what we knew about them before this sync.
    const budget = res.data.budget;
    const { data: known } = await db.from("ynab_categories").select("id,hidden,group_name");
    const { data: settings } = await db.from("settings").select("rta_ynab_category_id").eq("id", 1).maybeSingle();

    // Order matters a little for readers: reference data before transactions.
    await upsertAll("accounts", rows.accounts);
    await upsertAll("payees", rows.payees);
    // A problem matching categories mustn't lose the sync: it's reported instead.
    let mirrorError: string | null = null;
    const note = (e: unknown) => {
      mirrorError ??= `Synced, but couldn't match the app to YNAB: ${e instanceof Error ? e.message : e}`;
      console.error(mirrorError);
    };
    await mirrorCategories(
      db,
      budget.category_groups ?? [],
      budget.categories ?? [],
      new Map((known ?? []).map((k) => [k.id as string, { hidden: k.hidden as boolean, group_name: k.group_name as string | null }])),
      (settings?.rta_ynab_category_id as string | null) ?? null,
    ).catch(note);
    await upsertAll("ynab_categories", rows.categories);
    await upsertAll("transactions", rows.transactions);
    await upsertAll("subtransactions", rows.subtransactions);
    // YNAB's Ready to Assign and each category's assigned/available by month.
    await mirrorMonths(db, rows.months, rows.monthCategories).catch(note);

    // Your payee rules: put new imports from those payees in your category.
    // A failure here mustn't lose the sync, so it's only logged.
    if (rows.transactions.length) {
      try {
        await applyPayeeRules(db, { ids: rows.transactions.map((t) => t.id) });
      } catch (e) {
        console.error("Payee rules not applied:", e instanceof Error ? e.message : e);
      }
    }

    await db.from("ynab_sync_state").upsert({
      budget_id: budgetKey,
      server_knowledge: res.data.server_knowledge,
      last_synced_at: now.toISOString(),
      last_attempt_at: now.toISOString(),
      last_error: mirrorError,
    });

    // Keep the call log small: a day is plenty.
    await db
      .from("ynab_api_calls")
      .delete()
      .lt("called_at", new Date(now.getTime() - 24 * 3600_000).toISOString());

    const changed = Object.values(rows).reduce((n, list) => n + list.length, 0);
    return { status: "synced", changed, serverKnowledge: res.data.server_knowledge };
  } catch (e) {
    const message = e instanceof YnabError || e instanceof Error ? e.message : String(e);
    await db.from("ynab_sync_state").upsert({ budget_id: budgetKey, last_error: message });
    return { status: "error", message };
  }
}
