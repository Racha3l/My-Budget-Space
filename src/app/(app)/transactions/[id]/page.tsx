import Link from "next/link";
import { notFound } from "next/navigation";
import { Money } from "@/components/Money";
import { getTransaction } from "@/lib/data";
import { getCategoryTree } from "@/lib/budget/categories";
import { formatLong } from "@/lib/dates/iso";
import { requireUser } from "@/lib/supabase/server";
import { TransactionForm } from "./TransactionForm";
import { SplitEditor, SplitRecategorise } from "./SplitEditor";
import { payeeKey } from "@/lib/payee-rules/rules";

export const metadata = { title: "Transaction" };

export default async function TransactionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase } = await requireUser();
  const [t, tree] = await Promise.all([getTransaction(supabase, id), getCategoryTree(supabase)]);
  if (!t) notFound();

  // "Always put this payee in this category": the payee's rule, if any.
  const { data: raw } = await supabase.from("transactions")
    .select("payee_id,import_payee_name,transfer_account_id").eq("id", id).maybeSingle();
  const key = raw ? payeeKey(raw) : null;
  const { data: rule } = key
    ? await supabase.from("payee_rules").select("category_id").eq("payee_key", key).maybeSingle()
    : { data: null };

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
        <SplitRecategorise
          id={t.id}
          parts={t.subtransactions.map((s) => ({ id: s.id, amount: s.amount, memo: s.memo, category: s.categoryId ?? "" }))}
          groups={groups}
        />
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
        payee={t.payeeName}
        payeeKey={t.needsCategory ? key : null}
        ruleCategoryId={(rule?.category_id as string | undefined) ?? null}
      />

      {t.needsCategory && (
        <SplitEditor id={t.id} amount={t.amount} groups={groups} isInflow={t.amount > 0} />
      )}
    </>
  );
}
