import Link from "next/link";
import { requireUser } from "@/lib/supabase/server";
import { getBudgetContext } from "@/lib/budget/load";
import { loadPeriodSummary } from "@/lib/weeks/summary";
import { compareKeys, shiftKey } from "@/lib/dates/pay-period";
import { formatShort } from "@/lib/dates/iso";
import { formatMilliunits } from "@/lib/money";

export const metadata = { title: "Pay period summary" };

export default async function SummaryPage({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const { p } = await searchParams;
  const { supabase } = await requireUser();
  const ctx = await getBudgetContext(supabase);
  let key = p && /^\d{4}-\d{2}$/.test(p) ? p : shiftKey(ctx.current.key, -1);
  if (compareKeys(key, ctx.startKey) < 0) key = ctx.startKey;
  const s = await loadPeriodSummary(supabase, key);

  return (
    <>
      <header className="page-header">
        <Link href="/" className="back" aria-label="Back">‹</Link>
        <h1>{formatShort(s.period.start)} – {formatShort(s.period.end)}</h1>
      </header>
      <section className="card pad">
        <dl className="stats">
          <div><dt>Spent</dt><dd>{formatMilliunits(s.spent)}</dd></div>
          <div><dt>Left in categories</dt><dd>{formatMilliunits(s.left)}</dd></div>
          {s.weeks && (
            <div><dt>Weeks within budget</dt><dd>{s.withinBudget} of {s.weeks.length}</dd></div>
          )}
        </dl>
      </section>

      {s.weeks && s.weeks.length > 0 && (
        <>
          <h2 className="section-title">Weeks</h2>
          <ul className="card summary-weeks">
            {s.weeks.map((w) => (
              <li key={w.start}>
                <span>
                  {formatShort(w.start)} – {formatShort(w.end)}
                  <span className="muted small block">Spent {formatMilliunits(w.spent)} of {formatMilliunits(w.allowance)}</span>
                </span>
                <span className={w.left >= 0 ? "ok-text" : "error-text"}>
                  {w.left >= 0 ? `✓ ${formatMilliunits(w.left)} left` : `✗ ${formatMilliunits(-w.left)} over`}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}

      <h2 className="section-title">Spending by category</h2>
      <ul className="card summary-weeks">
        {s.byCategory.map((c) => (
          <li key={c.name}><span>{c.name}</span><span>{formatMilliunits(c.spent)}</span></li>
        ))}
        {s.byCategory.length === 0 && <li className="muted">No categorised spending.</li>}
      </ul>
      <div className="footer-links">
        {compareKeys(shiftKey(key, -1), ctx.startKey) >= 0 && (
          <Link href={`/budget/summary?p=${shiftKey(key, -1)}`} className="btn btn-small">‹ Earlier pay period</Link>
        )}
      </div>
    </>
  );
}
