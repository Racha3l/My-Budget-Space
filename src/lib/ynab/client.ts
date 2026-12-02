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

/**
 * Write-back to YNAB. Deliberately limited to category and memo, as agreed.
 * (Used from phase 2 onwards.)
 */
export function updateYnabTransaction(
  budgetId: string,
  transactionId: string,
  patch: { category_id?: string | null; memo?: string | null },
) {
  const allowed: Record<string, unknown> = {};
  if ("category_id" in patch) allowed.category_id = patch.category_id;
  if ("memo" in patch) allowed.memo = patch.memo;
  return ynabFetch("PATCH", `/budgets/${encodeURIComponent(budgetId)}/transactions`, {
    transactions: [{ id: transactionId, ...allowed }],
  });
}
