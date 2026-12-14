import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { serverEnv } from "@/lib/env";
import { getCategoryTree, getStandingOrderIds, makeCategoryResolver, RTA, transactionIdsInCategory } from "@/lib/budget/categories";
import { payeeKey } from "@/lib/payee-rules/rules";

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
  /** App category id, "rta" for income, or null. */
  categoryId: string | null;
  categoryName: string | null;
  isTransfer: boolean;
  /** False for transfers between budget accounts and for splits. */
  needsCategory: boolean;
  /** For "always put this payee in a category" (null when that doesn't apply). */
  payeeKey: string | null;
  subtransactions: { id: string; amount: number; memo: string | null; categoryId: string | null; categoryName: string | null; payeeName: string | null }[];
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
  const [payees, accounts, tree, settings] = await Promise.all([
    db.from("payees").select("id,name"),
    db.from("accounts").select("id,name,on_budget"),
    getCategoryTree(db),
    db.from("settings").select("rta_ynab_category_id,bills_account_id,spending_account_id").eq("id", 1).single(),
  ]);
  const rtaYnabId = (settings.data?.rta_ynab_category_id as string | null) ?? null;
  const ynabCats = await db.from("ynab_categories").select("id,name");
  const soSettings = {
    bills_account_id: (settings.data?.bills_account_id as string | null) ?? null,
    spending_account_id: (settings.data?.spending_account_id as string | null) ?? null,
  };
  return {
    payees: new Map((payees.data ?? []).map((p) => [p.id as string, p.name as string])),
    accounts: new Map((accounts.data ?? []).map((a) => [a.id as string, a.name as string])),
    onBudget: new Set((accounts.data ?? []).filter((a) => a.on_budget).map((a) => a.id as string)),
    offBudget: (accounts.data ?? []).filter((a) => !a.on_budget).map((a) => a.id as string),
    appCategories: tree.categories,
    appNames: new Map(tree.categories.map((c) => [c.id, c.name])),
    ynabNames: new Map((ynabCats.data ?? []).map((c) => [c.id as string, c.name as string])),
    rtaYnabId,
    resolve: makeCategoryResolver(tree.categories, rtaYnabId),
    soSettings,
    standingOrders: new Set<string>(),
  };
}
type Lookups = Awaited<ReturnType<typeof lookups>>;

function categoryLabel(maps: Lookups, row: { app_category_id: string | null; ynab_category_id: string | null }) {
  const id = maps.resolve(row);
  if (id === RTA) return "Ready to Assign";
  if (id) return maps.appNames.get(id) ?? null;
  // Linked to a YNAB category the app doesn't have (yet): show YNAB's name.
  const ynabName = row.ynab_category_id ? maps.ynabNames.get(row.ynab_category_id) : null;
  return ynabName && !/^(uncategori[sz]ed|split)/i.test(ynabName) ? `${ynabName} (YNAB)` : null;
}

/** Quote a value for a PostgREST filter string. */
function pgrstQuote(s: string) {
  return `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}
const inList = (ids: string[]) => `(${ids.map(pgrstQuote).join(",")})`;

export type TransactionFilter = "all" | "new" | "uncategorised";

/**
 * Transactions from the local cache, newest first. `search` matches payee,
 * memo, category, or an amount like "12.50".
 */
export async function getTransactions(
  db: SupabaseClient,
  opts: {
    accountId?: string;
    search?: string;
    limit?: number;
    filter?: TransactionFilter;
    categoryId?: string;
    /** Only these transactions (e.g. one week's spending). */
    ids?: string[];
    dateFrom?: string;
    dateTo?: string;
  },
): Promise<{ rows: TransactionView[]; hasMore: boolean }> {
  const limit = opts.limit ?? 100;
  const maps = await lookups(db);

  let query = db
    .from("transactions")
    .select("id,account_id,date,amount,memo,cleared,approved,payee_id,ynab_category_id,app_category_id,transfer_account_id,import_payee_name")
    .eq("deleted", false)
    .order("date", { ascending: false })
    .order("id")
    .limit(limit + 1);

  if (opts.accountId) query = query.eq("account_id", opts.accountId);
  if (opts.dateFrom) query = query.gte("date", opts.dateFrom);
  if (opts.dateTo) query = query.lte("date", opts.dateTo);
  if (opts.filter === "new") query = query.eq("approved", false);
  if (opts.filter === "uncategorised") {
    const known = [...maps.appCategories.map((c) => c.ynab_category_id).filter(Boolean) as string[]];
    if (maps.rtaYnabId) known.push(maps.rtaYnabId);
    query = query.is("app_category_id", null).in("account_id", [...maps.onBudget]);
    if (known.length) query = query.or(`ynab_category_id.is.null,ynab_category_id.not.in.${inList(known)}`);
    // Transfers between your own budget accounts don't need a category.
    query = query.or(
      maps.offBudget.length
        ? `transfer_account_id.is.null,transfer_account_id.in.${inList(maps.offBudget)}`
        : "transfer_account_id.is.null",
    );
  }
  if (opts.ids) {
    if (opts.ids.length === 0) return { rows: [], hasMore: false };
    query = query.in("id", opts.ids);
  }
  if (opts.categoryId) {
    const cat = maps.appCategories.find((c) => c.id === opts.categoryId);
    const ids = cat ? await transactionIdsInCategory(db, cat) : [];
    if (ids.length === 0) return { rows: [], hasMore: false };
    query = query.in("id", ids);
  }

  const search = opts.search?.trim();
  if (search) {
    const needle = search.toLowerCase();
    const payeeIds = [...maps.payees].filter(([, n]) => n.toLowerCase().includes(needle)).map(([id]) => id);
    const appCats = maps.appCategories.filter((c) => c.name.toLowerCase().includes(needle));
    const ors = [`memo.ilike.${pgrstQuote(`%${search}%`)}`, `import_payee_name.ilike.${pgrstQuote(`%${search}%`)}`];
    if (payeeIds.length) ors.push(`payee_id.in.${inList(payeeIds)}`);
    if (appCats.length) {
      const ids = (await Promise.all(appCats.map((c) => transactionIdsInCategory(db, c)))).flat();
      if (ids.length) ors.push(`id.in.${inList([...new Set(ids)])}`);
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

  const subsByTxn = await loadSubs(db, maps, page.map((t) => t.id as string));
  if (page.length) {
    const dates = page.map((t) => t.date as string).sort();
    maps.standingOrders = await getStandingOrderIds(db, maps.soSettings, dates[0], dates.at(-1));
  }
  let views = page.map((t) => toView(t, maps, subsByTxn.get(t.id) ?? []));
  // A split whose parts are all categorised isn't "uncategorised".
  if (opts.filter === "uncategorised") views = views.filter((v) => v.needsCategory);
  return { hasMore, rows: views };
}

async function loadSubs(db: SupabaseClient, maps: Lookups, ids: string[]) {
  const subsByTxn = new Map<string, TransactionView["subtransactions"]>();
  if (!ids.length) return subsByTxn;
  const { data: subs } = await db
    .from("subtransactions")
    .select("id,transaction_id,amount,memo,payee_id,ynab_category_id,app_category_id")
    .in("transaction_id", ids)
    .eq("deleted", false);
  for (const s of subs ?? []) {
    const list = subsByTxn.get(s.transaction_id) ?? [];
    list.push({
      id: s.id,
      amount: Number(s.amount),
      memo: s.memo,
      categoryId: maps.resolve(s),
      categoryName: categoryLabel(maps, s),
      payeeName: s.payee_id ? maps.payees.get(s.payee_id) ?? null : null,
    });
    subsByTxn.set(s.transaction_id, list);
  }
  return subsByTxn;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function toView(t: any, maps: Lookups, subs: TransactionView["subtransactions"]): TransactionView {
  const isStandingOrder = maps.standingOrders.has(t.id);
  const transferToBudget = isStandingOrder || Boolean(t.transfer_account_id && maps.onBudget.has(t.transfer_account_id));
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
    categoryId: maps.resolve(t),
    categoryName: isStandingOrder ? "Weekly standing order" : subs.length ? "Split" : categoryLabel(maps, t),
    isTransfer: isStandingOrder || Boolean(t.transfer_account_id),
    needsCategory: !transferToBudget && subs.length === 0,
    payeeKey: !transferToBudget && !isStandingOrder && subs.length === 0 ? payeeKey(t) : null,
    subtransactions: subs,
  };
}

export async function getTransaction(db: SupabaseClient, id: string): Promise<TransactionView | null> {
  const maps = await lookups(db);
  const { data: t } = await db
    .from("transactions")
    .select("id,account_id,date,amount,memo,cleared,approved,payee_id,ynab_category_id,app_category_id,transfer_account_id,import_payee_name")
    .eq("id", id)
    .eq("deleted", false)
    .maybeSingle();
  if (!t) return null;
  const subs = await loadSubs(db, maps, [t.id]);
  maps.standingOrders = await getStandingOrderIds(db, maps.soSettings, t.date, t.date);
  return toView(t, maps, subs.get(t.id) ?? []);
}
