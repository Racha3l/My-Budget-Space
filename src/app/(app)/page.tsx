import Link from "next/link";
import { Money } from "@/components/Money";
import { SyncStatus } from "@/components/SyncStatus";
import { getAccounts, getSyncStatus } from "@/lib/data";
import { requireUser } from "@/lib/supabase/server";
import { signOut } from "@/app/login/actions";

export default async function HomePage() {
  const { supabase } = await requireUser();
  const [accounts, sync, unapproved] = await Promise.all([
    getAccounts(supabase),
    getSyncStatus(supabase),
    supabase.from("transactions").select("id", { count: "exact", head: true }).eq("deleted", false).eq("approved", false),
  ]);
  const open = accounts.filter((a) => !a.closed && a.on_budget);
  const total = open.reduce((n, a) => n + a.balance, 0);

  return (
    <>
      <header className="page-header">
        <h1>Home</h1>
        <form action={signOut}>
          <button className="btn btn-ghost btn-small">Sign out</button>
        </form>
      </header>
      <SyncStatus lastSyncedAt={sync.lastSyncedAt} lastError={sync.lastError} />

      <section className="card hero">
        <span className="muted small">Budget accounts total</span>
        <span className="hero-amount"><Money value={total} colour /></span>
        <span className="muted small">The budget screen arrives in phase 2.</span>
      </section>

      {(unapproved.count ?? 0) > 0 && (
        <Link href="/accounts/all?filter=new" className="card notice">
          <strong>{unapproved.count} new {unapproved.count === 1 ? "transaction" : "transactions"}</strong> imported from your bank, waiting for review →
        </Link>
      )}

      <h2 className="section-title">Accounts</h2>
      <ul className="card list">
        {open.map((a) => (
          <li key={a.id}>
            <Link href={`/accounts/${a.id}`} className="row-link">
              <span>{a.name}</span>
              <Money value={a.balance} colour />
            </Link>
          </li>
        ))}
        {open.length === 0 && <li className="empty">No accounts yet. Tap &ldquo;Sync now&rdquo; to fetch them from YNAB.</li>}
      </ul>
    </>
  );
}
