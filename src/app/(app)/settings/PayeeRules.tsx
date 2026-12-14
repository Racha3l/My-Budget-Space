"use client";

import { useState, useTransition } from "react";
import { removePayeeRule } from "../transactions/actions";

/** Settings: the payees whose payments always go into a category you chose. */
export function PayeeRules({ rules }: { rules: { key: string; payee: string; category: string }[] }) {
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  return (
    <section className="stack">
      <h2 className="section-title">Payee categories</h2>
      <p className="muted small scope-note">
        Payments to these payees always go into the category shown: new imports are moved after each sync, here and
        in YNAB. Payments you&rsquo;ve already approved keep their category. To add one, tick &ldquo;Always put &hellip;
        in this category&rdquo; when you change a payment&rsquo;s category.
      </p>
      {error && <p className="error-text" role="alert">{error}</p>}
      {rules.length === 0 ? <p className="card pad muted">None yet.</p> : (
        <ul className="card list">
          {rules.map((r) => (
            <li key={r.key} className="row-link">
              <span className="stack-tight">
                <span>{r.payee}</span>
                <span className="muted small">Always → {r.category}</span>
              </span>
              <button type="button" className="btn btn-small" disabled={pending}
                onClick={() => { setBusy(r.key); start(async () => {
                  const res = await removePayeeRule(r.key);
                  setError(res.ok ? null : res.error);
                  setBusy(null);
                }); }}>
                {busy === r.key ? "…" : "Remove"}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
