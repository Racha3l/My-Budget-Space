import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { serverEnv } from "@/lib/env";
import { updateYnabTransactions } from "@/lib/ynab/client";
import { ruleChanges, type RuleCategory, type RuleTxn } from "./rules";

const COLS = "id,payee_id,import_payee_name,transfer_account_id,approved,deleted,ynab_category_id,app_category_id";
const CHUNK = 200;

/**
 * Applies your payee rules to some payments: in YNAB (one request) and in the
 * local copy. Which payments: `ids` (e.g. those a sync just brought in), or
 * every payment from one payee (`payeeKey`, when a rule is first saved).
 * Returns how many payments changed.
 */
export async function applyPayeeRules(
  db: SupabaseClient,
  scope: { ids: string[] } | { payeeKey: string },
): Promise<number> {
  const { data: ruleRows, error: rulesError } = await db.from("payee_rules").select("payee_key,category_id");
  if (rulesError) throw new Error(`Couldn't load payee rules: ${rulesError.message}`);
  const rules = new Map((ruleRows ?? []).map((r) => [r.payee_key as string, r.category_id as string]));
  if (rules.size === 0) return 0;

  // The payments to look at.
  let txns: RuleTxn[] = [];
  if ("ids" in scope) {
    for (let i = 0; i < scope.ids.length; i += CHUNK) {
      const { data, error } = await db.from("transactions").select(COLS).in("id", scope.ids.slice(i, i + CHUNK));
      if (error) throw new Error(error.message);
      txns.push(...((data ?? []) as RuleTxn[]));
    }
  } else {
    const key = scope.payeeKey;
    let q = db.from("transactions").select(COLS).eq("deleted", false).is("transfer_account_id", null);
    q = key.startsWith("payee:")
      ? q.eq("payee_id", key.slice(6))
      : q.is("payee_id", null).ilike("import_payee_name", key.slice(7).replace(/[\\%_]/g, (c) => `\\${c}`));
    // Only new imports and uncategorised payments can change, so approved +
    // categorised rows needn't be fetched.
    const { data, error } = await q.or("approved.eq.false,and(ynab_category_id.is.null,app_category_id.is.null)").limit(1000);
    if (error) throw new Error(error.message);
    txns = (data ?? []) as RuleTxn[];
  }
  // Transfers never get a category.
  txns = txns.filter((t) => !t.transfer_account_id);
  if (txns.length === 0) return 0;

  const ids = txns.map((t) => t.id);
  const splitIds = new Set<string>();
  for (let i = 0; i < ids.length; i += CHUNK) {
    const { data } = await db.from("subtransactions").select("transaction_id").eq("deleted", false).in("transaction_id", ids.slice(i, i + CHUNK));
    for (const s of data ?? []) splitIds.add(s.transaction_id as string);
  }
  const { data: catRows } = await db.from("categories").select("id,ynab_category_id").in("id", [...new Set(rules.values())]);
  const categories = new Map((catRows ?? []).map((c) => [c.id as string, c as RuleCategory]));

  const changes = ruleChanges(txns, rules, categories, splitIds);
  if (changes.length === 0) return 0;

  // YNAB first, so the two never disagree for long; then the local copy.
  const before = new Map(txns.map((t) => [t.id, t]));
  const forYnab = changes.filter((c) => c.ynab_category_id && c.ynab_category_id !== before.get(c.id)?.ynab_category_id);
  if (forYnab.length) {
    await updateYnabTransactions(serverEnv.ynabBudgetId, forYnab.map((c) => ({ id: c.id, category_id: c.ynab_category_id })));
  }
  for (const c of changes) {
    const { error } = await db.from("transactions")
      .update({ ynab_category_id: c.ynab_category_id, app_category_id: c.app_category_id }).eq("id", c.id);
    if (error) throw new Error(error.message);
  }
  return changes.length;
}
