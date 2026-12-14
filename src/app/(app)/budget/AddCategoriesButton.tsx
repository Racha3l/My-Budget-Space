"use client";

import { useEffect, useState, useTransition } from "react";
import { setCategoryHome } from "./actions";
import type { CategoryHome } from "./BudgetView";

export interface CategoryChoice { id: string; name: string; group: string; home: CategoryHome }

const HOME_NAMES: Record<CategoryHome, string> = { period: "Pay period", week: "This week", bills: "Bills" };

/** "+ Add categories" on a tab: lists categories from the other tabs to move here. */
export function AddCategoriesButton({ home, choices }: { home: CategoryHome; choices: CategoryChoice[] }) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");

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

  const shown = choices.filter((c) => c.home !== home && c.name.toLowerCase().includes(query.trim().toLowerCase()));
  const groups = [...new Set(shown.map((c) => c.group))];

  return (
    <>
      <button type="button" className="btn btn-small" onClick={() => setOpen(true)}>+ Add categories</button>
      {open && (
        <div className="sheet-backdrop" onClick={() => setOpen(false)}>
          <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="add-cats-title" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-handle" aria-hidden />
            <header className="sheet-header">
              <h2 id="add-cats-title">Add to {HOME_NAMES[home]}</h2>
              <button className="btn btn-ghost btn-small" onClick={() => setOpen(false)}>Done</button>
            </header>
            <p className="muted small">
              {home === "week"
                ? "Money assigned to these will count towards your weekly allowance."
                : home === "bills" ? "These will show on the Bills tab." : "These will show on the Pay period tab."}
            </p>
            <input type="search" placeholder="Search categories" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search categories" />
            {error && <p className="error-text" role="alert">{error}</p>}
            {shown.length === 0 && <p className="muted">Nothing else to add.</p>}
            {groups.map((g) => (
              <section key={g}>
                <h3 className="section-title">{g}</h3>
                <ul className="card list">
                  {shown.filter((c) => c.group === g).map((c) => (
                    <li key={c.id} className="row-link">
                      <span className="stack-tight">
                        <span>{c.name}</span>
                        <span className="muted small">Now in {HOME_NAMES[c.home]}</span>
                      </span>
                      <button type="button" className="btn btn-small" disabled={pending}
                        onClick={() => { setBusyId(c.id); start(async () => {
                          const r = await setCategoryHome(c.id, home);
                          setError(r.ok ? null : r.error);
                          setBusyId(null);
                        }); }}>
                        {busyId === c.id ? "…" : "Add"}
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
