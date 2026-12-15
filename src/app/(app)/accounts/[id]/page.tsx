import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ApproveAll } from "@/components/ApproveAll";
import { Money } from "@/components/Money";
import { SearchBox } from "@/components/SearchBox";
import { TransactionList } from "@/components/TransactionList";
import { getTransactions, type TransactionFilter } from "@/lib/data";
import { getBudgetContext } from "@/lib/budget/load";
import { periodByKey } from "@/lib/dates/pay-period";
import { formatShort } from "@/lib/dates/iso";
import { requireUser } from "@/lib/supabase/server";
import { loadCategoryEditing } from "@/lib/payee-rules/load";

export default async function AccountPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ q?: string; limit?: string; filter?: string; category?: string; p?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const { supabase } = await requireUser();

  const isAll = id === "all";
  let account: { name: string; balance: number; cleared_balance: number; uncleared_balance: number } | null = null;
  if (!isAll) {
    const { data } = await supabase
      .from("accounts")
      .select("name,balance,cleared_balance,uncleared_balance")
      .eq("id", id)
      .maybeSingle();
    if (!data) notFound();
    account = data;
  }

  // Optional: limit to one category and/or one pay period (from the budget screen).
  let period: { start: string; end: string } | null = null;
  let categoryName: string | null = null;
  if (sp.p || sp.category || sp.filter === "uncategorised") {
    const ctx = await getBudgetContext(supabase);
    period = sp.p && /^\d{4}-\d{2}$/.test(sp.p) ? periodByKey(sp.p, ctx.payConfig) : null;
    if (!period && sp.filter === "uncategorised") period = ctx.current;
    categoryName = ctx.categories.find((c) => c.id === sp.category)?.name ?? null;
  }

  const filter: TransactionFilter = sp.filter === "new" || sp.filter === "uncategorised" ? sp.filter : "all";
  const limit = Math.min(Number(sp.limit) || 100, 1000);
  const [{ rows, hasMore }, editing] = await Promise.all([getTransactions(supabase, {
    accountId: isAll ? undefined : id,
    search: sp.q,
    limit,
    filter,
    categoryId: categoryName ? sp.category : undefined,
    dateFrom: period?.start,
    dateTo: period?.end,
  }), loadCategoryEditing(supabase)]);

  const keep = (extra: Record<string, string>) => {
    const qs = new URLSearchParams();
    if (sp.q) qs.set("q", sp.q);
    if (sp.category) qs.set("category", sp.category);
    if (sp.p) qs.set("p", sp.p);
    for (const [k, v] of Object.entries(extra)) if (v) qs.set(k, v);
    return `?${qs}`;
  };

  return (
    <>
      <header className="page-header">
        <Link href="/accounts" className="back" aria-label="Back to accounts">‹</Link>
        <h1>{account?.name ?? categoryName ?? "All transactions"}</h1>
      </header>

      {account && (
        <section className="card balances">
          <div><span className="muted small">Cleared</span><Money value={account.cleared_balance} /></div>
          <div><span className="muted small">Pending</span><Money value={account.uncleared_balance} /></div>
          <div><span className="muted small">Working balance</span><strong><Money value={account.balance} colour /></strong></div>
        </section>
      )}
      {period && (
        <p className="muted small scope-note">
          {formatShort(period.start)} – {formatShort(period.end)}
          {categoryName && <> · {categoryName}</>}
          {" · "}<Link href={isAll ? "/accounts/all" : `/accounts/${id}`} className="link">Show everything</Link>
        </p>
      )}

      <div className="toolbar">
        <Suspense>
          <SearchBox />
        </Suspense>
        <div className="chips">
          <Link href={keep({})} className={`chip ${filter === "all" ? "on" : ""}`}>All</Link>
          <Link href={keep({ filter: "new" })} className={`chip ${filter === "new" ? "on" : ""}`}>New imports</Link>
          <Link href={keep({ filter: "uncategorised" })} className={`chip ${filter === "uncategorised" ? "on" : ""}`}>Uncategorised</Link>
        </div>
        {filter === "new" && <ApproveAll ids={rows.map((r) => r.id)} />}
      </div>

      <TransactionList rows={rows} showAccount={isAll} editing={editing} />

      {hasMore && (
        <Link href={keep({ filter: filter === "all" ? "" : filter, limit: String(limit + 100) })} className="btn load-more" scroll={false}>
          Show more
        </Link>
      )}
    </>
  );
}
