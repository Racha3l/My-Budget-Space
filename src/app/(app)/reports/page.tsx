import Link from "next/link";
import { Suspense } from "react";
import { requireUser } from "@/lib/supabase/server";
import { loadSpending } from "@/lib/reports/load";
import { UNCATEGORISED, rankCategories, seriesFor } from "@/lib/reports/spending";
import { compareKeys, shiftKey } from "@/lib/dates/pay-period";
import { formatShort } from "@/lib/dates/iso";
import { formatMilliunits } from "@/lib/money";
import { SpendingColumns } from "./SpendingColumns";
import { ReportFilters } from "./ReportFilters";

export const metadata = { title: "Reports" };

type Search = Promise<{ period?: string; category?: string; months?: string }>;

export default function ReportsPage({ searchParams }: { searchParams: Search }) {
  return (
    <>
      <header className="page-header"><h1>Reports</h1></header>
      <Suspense fallback={<p className="muted">Loading…</p>}>
        <Reports searchParams={searchParams} />
      </Suspense>
    </>
  );
}

const monthLabel = (key: string) =>
  new Date(Date.UTC(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, 1)).toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" });

async function Reports({ searchParams }: { searchParams: Search }) {
  const sp = await searchParams;
  const { supabase } = await requireUser();
  const months = sp.months === "6" ? 6 : 12;
  const data = await loadSpending(supabase, sp.period, months);
  const { endKey, currentKey, byPeriod, keys, periods } = data;

  const names = new Map<string, string>(data.categories.map((c) => [c.id, c.name]));
  names.set(UNCATEGORISED, "Uncategorised");
  names.set("other", "Everything else");
  const category = sp.category && names.has(sp.category) && sp.category !== "other" ? sp.category : "";

  const href = (patch: { period?: string; category?: string }) => {
    const p = new URLSearchParams();
    p.set("period", patch.period ?? endKey);
    const c = patch.category ?? category;
    if (c) p.set("category", c);
    p.set("months", String(months));
    return `/reports?${p}`;
  };

  const ranked = rankCategories(byPeriod.get(endKey));
  const maxRow = ranked.rows[0]?.amount ?? 0;
  const values = seriesFor(byPeriod, keys, category || undefined);
  // Average over finished periods only: the current one is still going.
  const finished = values.filter((_, i) => keys[i] !== currentKey);
  const average = finished.length ? Math.round(finished.reduce((a, b) => a + b, 0) / finished.length) : 0;
  const range = (i: number) => `${formatShort(periods[i].start)} – ${formatShort(periods[i].end)}`;
  const columns = keys.map((k, i) => ({ key: k, label: monthLabel(k), range: range(i), value: values[i], href: href({ period: k }) }));
  const groups = data.groups
    .map((g) => ({ name: g.name, categories: data.categories.filter((c) => c.group_id === g.id).map((c) => ({ id: c.id, name: c.name })) }))
    .filter((g) => g.categories.length);
  const periodRange = range(keys.length - 1);
  const isCurrent = endKey === currentKey;

  return (
    <div className="stack">
      <nav className="period-nav card pad" aria-label="Pay period">
        <Link href={href({ period: shiftKey(endKey, -1) })} aria-label="Previous pay period" className="btn">‹</Link>
        <div className="center">
          <strong>{periodRange}</strong>
          <span className="muted small">{isCurrent ? "This pay period (so far)" : "Pay period"}</span>
        </div>
        {compareKeys(endKey, currentKey) < 0
          ? <Link href={href({ period: shiftKey(endKey, 1) })} aria-label="Next pay period" className="btn">›</Link>
          : <span className="btn" aria-hidden style={{ visibility: "hidden" }}>›</span>}
      </nav>

      <section className="card pad stack" aria-labelledby="by-cat">
        <div>
          <h2 id="by-cat">Spending by category</h2>
          <p className="hero-amount">{formatMilliunits(ranked.total)}</p>
          <p className="muted small">Spent {isCurrent ? "so far this" : "in this"} pay period. Tap a category to see it over time.</p>
        </div>
        {ranked.rows.length === 0 ? (
          <p className="muted">No spending in this pay period.</p>
        ) : (
          <ul className="meter-list">
            {[...ranked.rows, ...(ranked.other ? [ranked.other] : [])].map((r) => {
              const inner = (
                <>
                  <span className="meter-name">{names.get(r.category) ?? "Unknown category"}</span>
                  <span className="meter-track" aria-hidden>
                    <span className="meter-fill" style={{ width: `${maxRow ? Math.max(1, (r.amount / maxRow) * 100) : 0}%` }} />
                  </span>
                  <span className="meter-value">{formatMilliunits(r.amount)} <span className="muted">{Math.round(r.share * 100)}%</span></span>
                </>
              );
              return (
                <li key={r.category} className={r.category === category ? "on" : ""}>
                  {r.category === "other" ? <div className="meter-row">{inner}</div> : (
                    <Link className="meter-row" href={href({ category: r.category === category ? "" : r.category })} scroll={false}>{inner}</Link>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="card pad stack" aria-labelledby="over-time">
        <div>
          <h2 id="over-time">Spending over time</h2>
          <p className="muted small">{category ? names.get(category) : "All spending"}, per pay period. Tap a column to pick that period.</p>
        </div>
        <ReportFilters period={endKey} category={category} months={months} groups={groups} />
        <SpendingColumns columns={columns} selected={endKey} average={average} />
        <details>
          <summary className="small">Show as a table</summary>
          <table className="viz-table">
            <thead><tr><th scope="col">Pay period</th><th scope="col">Spent</th></tr></thead>
            <tbody>
              {columns.map((c) => (
                <tr key={c.key}><th scope="row">{c.range}</th><td>{formatMilliunits(c.value)}</td></tr>
              ))}
            </tbody>
          </table>
        </details>
      </section>
      <p className="muted small">Spending is money out minus refunds. Moves between your own accounts (card payments, the weekly standing order) and income aren&apos;t counted. Card purchases count in their category when you buy, not when you pay the card.</p>
    </div>
  );
}
