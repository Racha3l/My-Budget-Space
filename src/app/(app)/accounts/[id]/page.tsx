import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Money } from "@/components/Money";
import { SearchBox } from "@/components/SearchBox";
import { TransactionList } from "@/components/TransactionList";
import { getTransactions } from "@/lib/data";
import { requireUser } from "@/lib/supabase/server";

export default async function AccountPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ q?: string; limit?: string; filter?: string }>;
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

  const limit = Math.min(Number(sp.limit) || 100, 2000);
  const unapprovedOnly = sp.filter === "new";
  const { rows, hasMore } = await getTransactions(supabase, {
    accountId: isAll ? undefined : id,
    search: sp.q,
    limit,
    unapprovedOnly,
  });

  const moreParams = new URLSearchParams();
  if (sp.q) moreParams.set("q", sp.q);
  if (sp.filter) moreParams.set("filter", sp.filter);
  moreParams.set("limit", String(limit + 100));

  return (
    <>
      <header className="page-header">
        <Link href="/accounts" className="back" aria-label="Back to accounts">‹</Link>
        <h1>{account?.name ?? "All transactions"}</h1>
      </header>

      {account && (
        <section className="card balances">
          <div><span className="muted small">Cleared</span><Money value={account.cleared_balance} /></div>
          <div><span className="muted small">Pending</span><Money value={account.uncleared_balance} /></div>
          <div><span className="muted small">Working balance</span><strong><Money value={account.balance} colour /></strong></div>
        </section>
      )}

      <div className="toolbar">
        <Suspense>
          <SearchBox />
        </Suspense>
        <div className="chips">
          <Link href={`?${new URLSearchParams(sp.q ? { q: sp.q } : {})}`} className={`chip ${!unapprovedOnly ? "on" : ""}`}>All</Link>
          <Link href={`?${new URLSearchParams({ ...(sp.q ? { q: sp.q } : {}), filter: "new" })}`} className={`chip ${unapprovedOnly ? "on" : ""}`}>New imports</Link>
        </div>
      </div>

      <TransactionList rows={rows} showAccount={isAll} />

      {hasMore && (
        <Link href={`?${moreParams}`} className="btn load-more" scroll={false}>
          Show more
        </Link>
      )}
    </>
  );
}
