import "server-only";
import { serverEnv } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";
import type { YnabBudgetDetailResponse } from "./types";

export class YnabError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = "YnabError";
  }
}

/**
 * The only place the YNAB token is used. Every request is logged to
 * ynab_api_calls so the app can count its usage against the hourly limit.
 */
async function ynabFetch<T>(method: "GET" | "PATCH", path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${serverEnv.ynabApiBase}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${serverEnv.ynabToken}`,
      Accept: "application/json",
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });

  // Log the call (without the query string, which only holds server_knowledge).
  await createAdminClient()
    .from("ynab_api_calls")
    .insert({ method, path: path.split("?")[0], status: res.status });

  if (!res.ok) {
    let detail = res.statusText;
    try {
      const json = await res.json();
      detail = json?.error?.detail ?? detail;
    } catch {
      /* not JSON */
    }
    if (res.status === 401) detail = "YNAB rejected the access token. Check YNAB_ACCESS_TOKEN.";
    if (res.status === 429) detail = "YNAB rate limit reached. Try again later.";
    throw new YnabError(res.status, detail);
  }
  return (await res.json()) as T;
}

/** One request returns every change since `serverKnowledge` (or everything, if null). */
export function getBudgetDelta(budgetId: string, serverKnowledge: number | null) {
  const qs = serverKnowledge == null ? "" : `?last_knowledge_of_server=${serverKnowledge}`;
  return ynabFetch<YnabBudgetDetailResponse>(
    "GET",
    `/budgets/${encodeURIComponent(budgetId)}${qs}`,
  );
}

export interface YnabCategoryGroupWithCategories {
  id: string;
  name: string;
  hidden: boolean;
  deleted: boolean;
  categories: { id: string; name: string; hidden: boolean; deleted: boolean }[];
}

/** Category groups with their categories, in the order YNAB shows them. */
export function getYnabCategories(budgetId: string) {
  return ynabFetch<{ data: { category_groups: YnabCategoryGroupWithCategories[] } }>(
    "GET",
    `/budgets/${encodeURIComponent(budgetId)}/categories`,
  );
}

export interface YnabTransactionPatch {
  id: string;
  category_id?: string | null;
  memo?: string | null;
  approved?: boolean;
  /** Turns an unsplit transaction into a split (YNAB can't edit existing splits). */
  subtransactions?: { amount: number; category_id: string | null; memo: string | null }[];
}

export interface YnabUpdatedTransaction {
  id: string;
  category_id?: string | null;
  approved: boolean;
  memo?: string | null;
  subtransactions?: {
    id: string;
    transaction_id: string;
    amount: number;
    memo?: string | null;
    payee_id?: string | null;
    category_id?: string | null;
    transfer_account_id?: string | null;
    deleted: boolean;
  }[];
}

/**
 * Write-back to YNAB, deliberately limited to category, memo, approval and
 * splitting a transaction into categories.
 * Several transactions go in one request.
 */
export function updateYnabTransactions(budgetId: string, patches: YnabTransactionPatch[]) {
  const transactions = patches.map((p) => {
    const t: Record<string, unknown> = { id: p.id };
    if ("category_id" in p) t.category_id = p.category_id;
    if ("memo" in p) t.memo = p.memo;
    if ("approved" in p) t.approved = p.approved;
    if (p.subtransactions) t.subtransactions = p.subtransactions;
    return t;
  });
  return ynabFetch<{ data: { transactions?: YnabUpdatedTransaction[] } }>(
    "PATCH",
    `/budgets/${encodeURIComponent(budgetId)}/transactions`,
    { transactions },
  );
}
