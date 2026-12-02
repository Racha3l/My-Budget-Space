import Link from "next/link";
import { notFound } from "next/navigation";
import { Money } from "@/components/Money";
import { getTransaction } from "@/lib/data";
import { getCategoryTree } from "@/lib/budget/categories";
import { formatLong } from "@/lib/dates/iso";
import { requireUser } from "@/lib/supabase/server";
import { TransactionForm } from "./TransactionForm";

export const metadata = { title: "Transaction" };

export default async function TransactionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase } = await requireUser();
  const [t, tree] = await Promise.all([getTransaction(supabase, id), getCategoryTree(supabase)]);
  if (!t) notFound();

  const groups = tree.groups
    .map((g) => ({
      name: g.name,
      categories: tree.categories
        .filter((c) => c.group_id === g.id && (!c.hidden || c.id === t.categoryId))
        .map((c) => ({ id: c.id, name: c.name })),
    }))
    .filter((g) => g.categories.length > 0);

  return (
    <>
      <header className="page-header">
        <Link href={`/accounts/${t.accountId}`} className="back" aria-label="Back">‹</Link>
        <h1>{t.payeeName}</h1>
      </header>
      <section className="card pad txn-summary">
        <span className="hero-amount"><Money value={t.amount} colour /></span>
        <span className="muted">{formatLong(t.date)} · {t.accountName}{t.cleared === "uncleared" ? " · pending" : ""}</span>
        {!t.approved && <span className="badge">New import</span>}
      </section>

      {t.subtransactions.length > 0 && (
        <section className="card pad">
          <h2 className="small muted">Split</h2>
          <ul className="splits">
            {t.subtransactions.map((s) => (
              <li key={s.id}>
                <span>{s.categoryName ?? "Uncategorised"}{s.memo ? ` — ${s.memo}` : ""}</span>
                <Money value={s.amount} />
              </li>
            ))}
          </ul>
          <p className="muted small">Editing splits arrives in phase 4. For now, change split categories in YNAB.</p>
        </section>
      )}

      <TransactionForm
        id={t.id}
        approved={t.approved}
        memo={t.memo ?? ""}
        category={t.categoryId ?? ""}
        canCategorise={t.needsCategory}
        isTransfer={t.isTransfer}
        isInflow={t.amount > 0}
        groups={groups}
      />
    </>
  );
}
