import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { serverEnv } from "@/lib/env";

export interface AccountRow {
  id: string;
  name: string;
  type: string;
  on_budget: boolean;
  closed: boolean;
  balance: number;
  cleared_balance: number;
  uncleared_balance: number;
}

export interface TransactionView {
  id: string;
  accountId: string;
  accountName: string;
  date: string;
  amount: number;
  memo: string | null;
  cleared: string;
  approved: boolean;
  payeeName: string;
  categoryName: string | null;
  isTransfer: boolean;
  subtransactions: { id: string; amount: number; memo: string | null; categoryName: string | null; payeeName: string | null }[];
}

export const ACCOUNT_TYPE_LABELS: Record<string, string> = {
  checking: "Current account",
  savings: "Savings",
  cash: "Cash",
  creditCard: "Credit card",
  lineOfCredit: "Line of credit",
  otherAsset: "Asset",
  otherLiability: "Liability",
  mortgage: "Mortgage",
  autoLoan: "Car loan",
  studentLoan: "Student loan",
  personalLoan: "Personal loan",
  medicalDebt: "Medical debt",
  otherDebt: "Other debt",
};

export async function getAccounts(db: SupabaseClient): Promise<AccountRow[]> {
  const { data, error } = await db
    .from("accounts")
    .select("id,name,type,on_budget,closed,balance,cleared_balance,uncleared_balance")
    .eq("deleted", false)
    .order("on_budget", { ascending: false })
    .order("name");
  if (error) throw error;
  return data ?? [];
}

export async function getSyncStatus(db: SupabaseClient) {
  const { data } = await db
    .from("ynab_sync_state")
    .select("last_synced_at,last_error")
    .eq("budget_id", serverEnv.ynabBudgetId)
    .maybeSingle();
  return {
    lastSyncedAt: (data?.last_synced_at as string | null) ?? null,
    lastError: (data?.last_error as string | null) ?? null,
  };
}

async function lookups(db: SupabaseClient) {
  const [payees, cats, accounts] = await Promise.all([
    db.from("payees").select("id,name"),
    db.from("ynab_categories").select("id,name,group_name"),
    db.from("accounts").select("id,name"),
  ]);
  return {
    payees: new Map((payees.data ?? []).map((p) => [p.id as string, p.name as string])),
    categories: new Map((cats.data ?? []).map((c) => [c.id as string, c.name as string])),
    accounts: new Map((accounts.data ?? []).map((a) => [a.id as string, a.name as string])),
  };
}

/** Quote a value for a PostgREST filter string. */
function pgrstQuote(s: string) {
  return `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

/**
 * Transactions from the local cache, newest first. `search` matches payee,
 * memo, category, or an amount like "12.50".
 */
export async function getTransactions(
  db: SupabaseClient,
  opts: { accountId?: string; search?: string; limit?: number; unapprovedOnly?: boolean },
): Promise<{ rows: TransactionView[]; hasMore: boolean }> {
  const limit = opts.limit ?? 100;
  const maps = await lookups(db);

  let query = db
    .from("transactions")
    .select("id,account_id,date,amount,memo,cleared,approved,payee_id,ynab_category_id,transfer_account_id,import_payee_name")
    .eq("deleted", false)
    .order("date", { ascending: false })
    .order("id")
    .limit(limit + 1);

  if (opts.accountId) query = query.eq("account_id", opts.accountId);
  if (opts.unapprovedOnly) query = query.eq("approved", false);

  const search = opts.search?.trim();
  if (search) {
    const needle = search.toLowerCase();
    const payeeIds = [...maps.payees].filter(([, n]) => n.toLowerCase().includes(needle)).map(([id]) => id);
    const catIds = [...maps.categories].filter(([, n]) => n.toLowerCase().includes(needle)).map(([id]) => id);
    const ors = [`memo.ilike.${pgrstQuote(`%${search}%`)}`, `import_payee_name.ilike.${pgrstQuote(`%${search}%`)}`];
    if (payeeIds.length) ors.push(`payee_id.in.(${payeeIds.map(pgrstQuote).join(",")})`);
    if (catIds.length) {
      ors.push(`ynab_category_id.in.(${catIds.map(pgrstQuote).join(",")})`);
      // Also find split transactions where one of the parts has the category.
      const { data: splitParents } = await db
        .from("subtransactions")
        .select("transaction_id")
        .in("ynab_category_id", catIds)
        .eq("deleted", false)
        .limit(1000);
      const parentIds = [...new Set((splitParents ?? []).map((r) => r.transaction_id as string))];
      if (parentIds.length) ors.push(`id.in.(${parentIds.map(pgrstQuote).join(",")})`);
    }
    const pounds = Number(search.replace(/[£,\s]/g, ""));
    if (search.match(/\d/) && Number.isFinite(pounds) && pounds !== 0) {
      const m = Math.round(Math.abs(pounds) * 1000);
      ors.push(`amount.eq.${m}`, `amount.eq.${-m}`);
    }
    query = query.or(ors.join(","));
  }

  const { data, error } = await query;
  if (error) throw error;
  const rows = data ?? [];
  const hasMore = rows.length > limit;
  const page = rows.slice(0, limit);

  const ids = page.map((t) => t.id as string);
  const subsByTxn = new Map<string, TransactionView["subtransactions"]>();
  if (ids.length) {
    const { data: subs } = await db
      .from("subtransactions")
      .select("id,transaction_id,amount,memo,payee_id,ynab_category_id")
      .in("transaction_id", ids)
      .eq("deleted", false);
    for (const s of subs ?? []) {
      const list = subsByTxn.get(s.transaction_id) ?? [];
      list.push({
        id: s.id,
        amount: s.amount,
        memo: s.memo,
        categoryName: s.ynab_category_id ? maps.categories.get(s.ynab_category_id) ?? null : null,
        payeeName: s.payee_id ? maps.payees.get(s.payee_id) ?? null : null,
      });
      subsByTxn.set(s.transaction_id, list);
    }
  }

  return {
    hasMore,
    rows: page.map((t) => {
      const subs = subsByTxn.get(t.id) ?? [];
      return {
        id: t.id,
        accountId: t.account_id,
        accountName: maps.accounts.get(t.account_id) ?? "",
        date: t.date,
        amount: Number(t.amount),
        memo: t.memo,
        cleared: t.cleared,
        approved: t.approved,
        payeeName: (t.payee_id && maps.payees.get(t.payee_id)) || t.import_payee_name || "(no payee)",
        categoryName: subs.length
          ? "Split"
          : t.ynab_category_id
            ? maps.categories.get(t.ynab_category_id) ?? null
            : null,
        isTransfer: Boolean(t.transfer_account_id),
        subtransactions: subs,
      };
    }),
  };
}
