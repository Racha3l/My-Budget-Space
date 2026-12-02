"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { formatMilliunits, milliunitsToInput } from "@/lib/money";
import { moveMoney, setAssigned, type ActionResult } from "./actions";
import { availableClass, type CategoryView } from "./BudgetView";

const RTA = "rta";

export function CategorySheet(props: {
  periodKey: string;
  category: CategoryView;
  all: CategoryView[];
  readyToAssign: number;
  onClose: () => void;
  onOpen: (id: string) => void;
}) {
  const { periodKey, category: c, all, readyToAssign, onClose } = props;
  const [assigned, setAssignedText] = useState(milliunitsToInput(c.assigned));
  const [moveAmount, setMoveAmount] = useState("");
  const [direction, setDirection] = useState<"to" | "from">(c.available < 0 ? "from" : "to");
  const [other, setOther] = useState<string>(RTA);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [onClose]);

  const run = (fn: () => Promise<ActionResult>, close = false) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) setError(r.error);
      else {
        setError(null);
        setMoveAmount("");
        if (close) onClose();
      }
    });

  const others = all.filter((o) => o.id !== c.id);
  const sources = others.filter((o) => o.available > 0).sort((a, b) => b.available - a.available);
  const overspend = c.available < 0 ? -c.available : 0;

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" aria-hidden />
        <header className="sheet-header">
          <h2 id="sheet-title">{c.name}</h2>
          <button className="btn btn-ghost btn-small" onClick={onClose}>Done</button>
        </header>

        <div className="sheet-available">
          <span className="muted small">Available</span>
          <span className={`${availableClass(c.available)} big`}>{formatMilliunits(c.available)}</span>
        </div>
        <dl className="figures">
          <div><dt>From last period</dt><dd>{formatMilliunits(c.carried)}</dd></div>
          <div><dt>Assigned</dt><dd>{formatMilliunits(c.assigned)}</dd></div>
          <div><dt>Activity</dt><dd>{formatMilliunits(c.activity)}</dd></div>
        </dl>

        {error && <p className="error-text" role="alert">{error}</p>}

        {overspend > 0 && (
          <section className="sheet-section">
            <h3>Cover {formatMilliunits(overspend)} overspending from</h3>
            {sources.length === 0 && readyToAssign <= 0 && <p className="muted small">No category has money available.</p>}
            <ul className="list card">
              {readyToAssign > 0 && (
                <li>
                  <button className="row-link" disabled={pending}
                    onClick={() => run(() => moveMoney(periodKey, RTA, c.id, milliunitsToInput(Math.min(overspend, readyToAssign))))}>
                    <span>Ready to Assign</span>
                    <span className="pill pos">{formatMilliunits(readyToAssign)}</span>
                  </button>
                </li>
              )}
              {sources.slice(0, 8).map((s) => (
                <li key={s.id}>
                  <button className="row-link" disabled={pending}
                    onClick={() => run(() => moveMoney(periodKey, s.id, c.id, milliunitsToInput(Math.min(overspend, s.available))))}>
                    <span>{s.name}</span>
                    <span className="pill pos">{formatMilliunits(s.available)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="sheet-section">
          <h3>Assigned this period</h3>
          <form className="inline-form" onSubmit={(e) => { e.preventDefault(); run(() => setAssigned(periodKey, c.id, assigned)); }}>
            <span className="currency-input">
              <span aria-hidden>£</span>
              <input inputMode="decimal" value={assigned} onChange={(e) => setAssignedText(e.target.value)}
                onFocus={(e) => e.target.select()} aria-label={`Assigned to ${c.name}`} />
            </span>
            <button className="btn btn-primary" disabled={pending}>Save</button>
          </form>
        </section>

        <section className="sheet-section">
          <h3>Move money</h3>
          <div className="segmented" role="group" aria-label="Direction">
            <button className={direction === "to" ? "on" : ""} onClick={() => setDirection("to")}>Move from {c.name}</button>
            <button className={direction === "from" ? "on" : ""} onClick={() => setDirection("from")}>Move into {c.name}</button>
          </div>
          <form className="stack" onSubmit={(e) => {
            e.preventDefault();
            run(() => direction === "to"
              ? moveMoney(periodKey, c.id, other, moveAmount)
              : moveMoney(periodKey, other, c.id, moveAmount));
          }}>
            <label className="field">
              <span>{direction === "to" ? "To" : "From"}</span>
              <select value={other} onChange={(e) => setOther(e.target.value)}>
                <option value={RTA}>Ready to Assign ({formatMilliunits(readyToAssign)})</option>
                {others.map((o) => (
                  <option key={o.id} value={o.id}>{o.name} ({formatMilliunits(o.available)})</option>
                ))}
              </select>
            </label>
            <div className="inline-form">
              <span className="currency-input">
                <span aria-hidden>£</span>
                <input inputMode="decimal" placeholder="0.00" value={moveAmount}
                  onChange={(e) => setMoveAmount(e.target.value)} aria-label="Amount to move" />
              </span>
              <button className="btn btn-primary" disabled={pending || !moveAmount}>Move</button>
            </div>
          </form>
        </section>

        <Link href={`/accounts/all?category=${c.id}&p=${periodKey}`} className="btn sheet-link">
          See this period&rsquo;s transactions
        </Link>
      </div>
    </div>
  );
}
