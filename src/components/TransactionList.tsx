import Link from "next/link";
import type { TransactionView } from "@/lib/data";
import { Money } from "./Money";

function dayLabel(iso: string) {
  const d = new Date(`${iso}T12:00:00Z`);
  return d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

export function TransactionList({ rows, showAccount }: { rows: TransactionView[]; showAccount: boolean }) {
  if (rows.length === 0) return <p className="empty">No transactions found.</p>;

  const byDay = new Map<string, TransactionView[]>();
  for (const t of rows) byDay.set(t.date, [...(byDay.get(t.date) ?? []), t]);

  return (
    <div className="txn-list">
      {[...byDay].map(([day, list]) => (
        <section key={day}>
          <h3 className="day-heading">{dayLabel(day)}</h3>
          <ul className="card list">
            {list.map((t) => (
              <li key={t.id}>
                <Link href={`/transactions/${t.id}`} className="txn">
                <div className="txn-main">
                  <div className="txn-payee">
                    {!t.approved && <span className="badge" title="New import, not yet approved">New</span>}
                    {t.payeeName}
                  </div>
                  <div className="txn-sub muted small">
                    {t.categoryName ?? (t.needsCategory ? <span className="warn-text">Uncategorised</span> : "Transfer")}
                    {showAccount && <> · {t.accountName}</>}
                    {t.cleared === "uncleared" && <> · pending</>}
                  </div>
                  {t.memo && <div className="txn-memo small">{t.memo}</div>}
                  {t.subtransactions.length > 0 && (
                    <ul className="splits small">
                      {t.subtransactions.map((s) => (
                        <li key={s.id}>
                          <span>{s.categoryName ?? "Uncategorised"}{s.memo ? ` — ${s.memo}` : ""}</span>
                          <Money value={s.amount} />
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <Money value={t.amount} colour />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
