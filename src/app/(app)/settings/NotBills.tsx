"use client";

import { ShowAgainButton } from "../budget/BillEditor";

/** Settings: payments you marked "not a bill", with a way to put them back in Bills. */
export function NotBills({ items }: { items: { key: string; label: string }[] }) {
  return (
    <section className="stack">
      <h2 className="section-title">Not bills</h2>
      <p className="muted small scope-note">
        Payments you marked &ldquo;not a bill&rdquo; are left out of the Bills tab. Tap Show again to put one back.
      </p>
      {items.length === 0 ? <p className="card pad muted">None.</p> : (
        <ul className="card list">
          {items.map((h) => (
            <li key={h.key} className="row-link">
              <span>{h.label}</span>
              <ShowAgainButton billKey={h.key} label={h.label} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
