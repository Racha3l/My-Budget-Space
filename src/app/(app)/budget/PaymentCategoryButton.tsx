"use client";

import { useEffect, useState, useTransition } from "react";
import { removePayeeRule, saveTransaction, setPayeeRule } from "../transactions/actions";

export interface PickCategory { id: string; name: string; group: string }

const isCategoryId = (id: string) => /^[0-9a-f-]{36}$/i.test(id);

/**
 * The category chip on a payment in the Bills tab. Tapping it opens a list of
 * categories. For a payment that's gone out, picking one changes its category
 * (in YNAB too), and can make it the payee's category from now on. For one
 * that's still to come (no transactionId), picking sets the payee's category
 * from now on.
 */
export function PaymentCategoryButton(props: {
  transactionId?: string;
  payee: string;
  /** Rules are keyed on the payee; null for payments without one. */
  payeeKey: string | null;
  categoryId: string;
  categoryName: string | null;
  rule: { categoryId: string; name: string } | null;
  choices: PickCategory[];
}) {
  const ruleOnly = !props.transactionId;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [always, setAlways] = useState(ruleOnly || props.rule !== null);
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

  const current = ruleOnly ? props.rule?.categoryId ?? "" : props.categoryId;

  const pick = (category: string) => {
    setBusyId(category);
    start(async () => {
      const fail = (msg: string) => { setBusyId(null); setError(msg); };
      if (!ruleOnly && category !== props.categoryId) {
        const r = await saveTransaction({ id: props.transactionId!, category, approve: false });
        if (!r.ok) return fail(r.error);
      }
      if (props.payeeKey) {
        if (always && isCategoryId(category)) {
          if (props.rule?.categoryId !== category) {
            const r = await setPayeeRule(props.payeeKey, category, props.payee);
            if (!r.ok) return fail(r.error);
          }
        } else if (props.rule) {
          const r = await removePayeeRule(props.payeeKey);
          if (!r.ok) return fail(r.error);
        }
      }
      setBusyId(null);
      setError(null);
      setOpen(false);
    });
  };

  const stopRule = () => start(async () => {
    const r = await removePayeeRule(props.payeeKey!);
    if (r.ok) { setError(null); setOpen(false); } else setError(r.error);
  });

  const q = query.trim().toLowerCase();
  const shown = props.choices.filter((c) => !q || c.name.toLowerCase().includes(q) || c.group.toLowerCase().includes(q));
  const groups = [...new Set(shown.map((c) => c.group))];
  const row = (id: string, name: string) => (
    <li key={id || "none"}>
      <button type="button" className={`row-link pick-row${id === current ? " on" : ""}`} disabled={pending} onClick={() => pick(id)}>
        <span>{name}</span>
        <span className="muted small">{busyId === id ? "Saving…" : id === current ? "Current" : ""}</span>
      </button>
    </li>
  );

  const chipText = ruleOnly
    ? props.rule ? props.rule.name : "Choose a category"
    : props.categoryName ?? "No category";

  return (
    <>
      <button type="button" className="cat-chip" onClick={() => setOpen(true)}
        aria-label={ruleOnly ? `Choose a category for ${props.payee} payments` : `Change category of ${props.payee}`}>
        {chipText}
        {props.rule && <span className="chip-tag">Always</span>}
        <span aria-hidden>▾</span>
      </button>
      {open && (
        <div className="sheet-backdrop" onClick={() => setOpen(false)}>
          <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="pick-cat-title" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-handle" aria-hidden />
            <header className="sheet-header">
              <h2 id="pick-cat-title">{ruleOnly ? `${props.payee} payments` : `Category for ${props.payee}`}</h2>
              <button className="btn btn-ghost btn-small" onClick={() => setOpen(false)}>Cancel</button>
            </header>
            <p className="muted small">
              {ruleOnly
                ? `Every payment to ${props.payee} will go into the category you pick, here and in YNAB, as soon as it comes in.`
                : "Changes this payment's category, here and in YNAB."}
            </p>
            {!ruleOnly && props.payeeKey && (
              <label className="check-row">
                <input type="checkbox" checked={always} onChange={(e) => setAlways(e.target.checked)} />
                <span>Always put {props.payee} payments in the category I pick</span>
              </label>
            )}
            {ruleOnly && props.rule && (
              <div className="inline-form">
                <span className="small">Now always goes to <strong>{props.rule.name}</strong>.</span>
                <button type="button" className="btn btn-small btn-ghost danger-text" disabled={pending} onClick={stopRule}>Stop</button>
              </div>
            )}
            <input type="search" placeholder="Search categories" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search categories" />
            {error && <p className="error-text" role="alert">{error}</p>}
            {!q && !ruleOnly && (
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
