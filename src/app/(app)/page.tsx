import Link from "next/link";
import { Money } from "@/components/Money";
import { SyncStatus } from "@/components/SyncStatus";
import { getAccounts, getSyncStatus } from "@/lib/data";
import { loadBudget } from "@/lib/budget/load";
import { formatShort, daysBetween } from "@/lib/dates/iso";
import { formatMilliunits } from "@/lib/money";
import { requireUser } from "@/lib/supabase/server";

export default async function HomePage() {
  const { supabase } = await requireUser();
  const [accounts, sync, unapproved, loaded] = await Promise.all([
    getAccounts(supabase),
    getSyncStatus(supabase),
    supabase.from("transactions").select("id", { count: "exact", head: true }).eq("deleted", false).eq("approved", false),
    loadBudget(supabase),
  ]);
  const open = accounts.filter((a) => !a.closed && a.on_budget);
  const { period, budget, uncategorised, ctx } = loaded;
  const overspent = [...budget.categories.entries()]
    .filter(([, c]) => c.available < 0)
    .map(([id, c]) => ({ id, available: c.available, name: ctx.categories.find((x) => x.id === id)?.name ?? "" }));
  const daysLeft = daysBetween(ctx.today, period.end) + 1;
  const newCount = unapproved.count ?? 0;

  return (
    <>
      <header className="page-header">
        <h1>Home</h1>
      </header>
      <SyncStatus lastSyncedAt={sync.lastSyncedAt} lastError={sync.lastError} />

      <Link href="/budget" className="card hero">
        <span className="muted small">
          Pay period {formatShort(period.start)} – {formatShort(period.end)} · {daysLeft} {daysLeft === 1 ? "day" : "days"} left
        </span>
        <span className="hero-amount"><Money value={budget.readyToAssign} colour /></span>
        <span className="muted small">
          {budget.readyToAssign > 0 ? "Ready to Assign →" : budget.readyToAssign < 0 ? "Assigned more than you have →" : "Every pound has a job →"}
        </span>
      </Link>

      {overspent.length > 0 && (
        <Link href="/budget" className="card alert-banner">
          <strong>Overspent: {overspent.map((o) => `${o.name} (${formatMilliunits(o.available)})`).join(", ")}</strong>
          <span>Cover it from another category →</span>
        </Link>
      )}
      {newCount > 0 && (
        <Link href="/accounts/all?filter=new" className="card notice">
          <strong>{newCount} new {newCount === 1 ? "transaction" : "transactions"}</strong> imported from your bank, waiting for review →
        </Link>
      )}
      {uncategorised.count > 0 && (
        <Link href="/accounts/all?filter=uncategorised" className="card notice">
          <strong>{uncategorised.count} uncategorised</strong> this pay period →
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
