"use client";

import { useEffect, useState, useTransition } from "react";
import { saveTransaction } from "../transactions/actions";

export interface PickCategory { id: string; name: string; group: string }

/**
 * The category chip on a payment in the Bills tab. Tapping it opens a list of
 * categories; picking one changes the payment's category (in YNAB too).
 */
export function PaymentCategoryButton(props: {
  transactionId: string;
  payee: string;
  categoryId: string;
  categoryName: string | null;
  choices: PickCategory[];
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open]);

  const pick = (category: string) => {
    if (category === props.categoryId) return setOpen(false);
    setBusyId(category);
    start(async () => {
      const r = await saveTransaction({ id: props.transactionId, category, approve: false });
      setBusyId(null);
      if (r.ok) { setError(null); setOpen(false); } else setError(r.error);
    });
  };

  const q = query.trim().toLowerCase();
  const shown = props.choices.filter((c) => !q || c.name.toLowerCase().includes(q) || c.group.toLowerCase().includes(q));
  const groups = [...new Set(shown.map((c) => c.group))];
  const row = (id: string, name: string) => (
    <li key={id || "none"}>
      <button type="button" className={`row-link pick-row${id === props.categoryId ? " on" : ""}`} disabled={pending} onClick={() => pick(id)}>
        <span>{name}</span>
        <span className="muted small">{busyId === id ? "Saving…" : id === props.categoryId ? "Current" : ""}</span>
      </button>
    </li>
  );

  return (
    <>
      <button type="button" className="cat-chip" onClick={() => setOpen(true)} aria-label={`Change category of ${props.payee}`}>
        {props.categoryName ?? "No category"} <span aria-hidden>▾</span>
      </button>
      {open && (
        <div className="sheet-backdrop" onClick={() => setOpen(false)}>
          <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="pick-cat-title" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-handle" aria-hidden />
            <header className="sheet-header">
              <h2 id="pick-cat-title">Category for {props.payee}</h2>
              <button className="btn btn-ghost btn-small" onClick={() => setOpen(false)}>Cancel</button>
            </header>
            <p className="muted small">Changes this payment&rsquo;s category, here and in YNAB.</p>
            <input type="search" placeholder="Search categories" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search categories" />
            {error && <p className="error-text" role="alert">{error}</p>}
            {!q && (
              <ul className="card list">
                {row("", "No category")}
                {row("rta", "Ready to Assign")}
              </ul>
            )}
            {groups.map((g) => (
              <section key={g}>
                <h3 className="section-title">{g}</h3>
                <ul className="card list">{shown.filter((c) => c.group === g).map((c) => row(c.id, c.name))}</ul>
              </section>
            ))}
            {shown.length === 0 && <p className="muted">No categories match.</p>}
          </div>
        </div>
      )}
    </>
  );
}
