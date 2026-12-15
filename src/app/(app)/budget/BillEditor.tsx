"use client";

import { useEffect, useState, useTransition } from "react";
import { milliunitsToInput } from "@/lib/money";
import type { ActionResult } from "./actions";
import { addBill, resetBill, saveBill, setNotABill, skipBill } from "./bills-actions";

export interface EditableBill {
  key: string;
  label: string;
  /** "bill": a bill still to come; "regular": regular spending; "paid": only seen as a payment. */
  kind: "bill" | "regular" | "paid";
  amount?: number;
  dayOfMonth?: number;
  manual?: boolean;
  edited?: boolean;
}

/** The "Edit" button on a row of the Bills view, and its sheet. */
export function BillEditButton({ bill, period }: { bill: EditableBill; period?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn btn-small btn-ghost edit-btn" onClick={() => setOpen(true)} aria-label={`Edit ${bill.label}`}>
        Edit
      </button>
      {open && <BillSheet bill={bill} period={period} onClose={() => setOpen(false)} />}
    </>
  );
}

/** "Add a bill" for bills the app can't predict (yearly, new, paid another way). */
export function AddBillButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn btn-small" onClick={() => setOpen(true)}>+ Add a bill</button>
      {open && <BillSheet onClose={() => setOpen(false)} />}
    </>
  );
}

/** A one-tap action button with its own pending and error state. */
export function BillActionButton(props: { label: string; ariaLabel?: string; title?: string; className?: string; action: () => Promise<ActionResult> }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="skip-btn">
      <button type="button" className={props.className ?? "btn btn-small"} disabled={pending} aria-label={props.ariaLabel} title={props.title}
        onClick={() => start(async () => { const r = await props.action(); setError(r.ok ? null : r.error); })}>
        {pending ? "…" : props.label}
      </button>
      {error && <span className="error-text small" role="alert">{error}</span>}
    </span>
  );
}

/** "Put back" on an item you marked as not a bill. */
export function ShowAgainButton({ billKey, label }: { billKey: string; label: string }) {
  return <BillActionButton label="Show again" ariaLabel={`Show ${label} in Bills again`} action={() => setNotABill(billKey, false)} />;
}

function BillSheet({ bill, period, onClose }: { bill?: EditableBill; period?: string; onClose: () => void }) {
  const adding = !bill;
  const isBill = adding || bill.kind === "bill";
  const [label, setLabel] = useState(bill?.label ?? "");
  const [amount, setAmount] = useState(bill?.amount ? milliunitsToInput(bill.amount) : "");
  const [day, setDay] = useState(bill?.dayOfMonth ? String(bill.dayOfMonth) : "");
  // N/A: the bill doesn't go out on the same day every month.
  const [noDay, setNoDay] = useState(bill?.dayOfMonth === 0);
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

  const run = (fn: () => Promise<ActionResult>) =>
    start(async () => {
      const r = await fn();
      if (r.ok) onClose();
      else setError(r.error);
    });

  const fields = { label, amount: isBill ? amount : "", day: isBill ? (noDay ? "N/A" : day) : "" };
  const title = adding ? "Add a bill" : bill.label;

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="bill-sheet-title" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" aria-hidden />
        <header className="sheet-header">
          <h2 id="bill-sheet-title">{title}</h2>
          <button className="btn btn-ghost btn-small" onClick={onClose}>Done</button>
        </header>

        {error && <p className="error-text" role="alert">{error}</p>}

        <form className="sheet-section stack" onSubmit={(e) => {
          e.preventDefault();
          run(() => (adding ? addBill(fields) : saveBill(bill.key, fields)));
        }}>
          {adding && <p className="muted small">For bills the app can&rsquo;t spot by itself, like yearly ones. It&rsquo;s expected every month on that day until you delete it.</p>}
          <label className="field">
            <span>Name</span>
            <input value={label} onChange={(e) => setLabel(e.target.value)} maxLength={100} placeholder={adding ? "e.g. TV licence" : ""} />
          </label>
          {isBill && (
            <div className="field-row">
              <label className="field">
                <span>Amount</span>
                <span className="currency-input">
                  <span aria-hidden>£</span>
                  <input inputMode="decimal" placeholder="0.00" value={amount} onChange={(e) => setAmount(e.target.value)} aria-label="Amount" />
                </span>
              </label>
              <label className="field">
                <span>Day (1–31)</span>
                <input inputMode="numeric" placeholder={noDay ? "N/A" : "e.g. 15"} value={noDay ? "" : day} disabled={noDay}
                  onChange={(e) => setDay(e.target.value.replace(/\D/g, "").slice(0, 2))} aria-label="Day of the month" />
              </label>
            </div>
          )}
          {isBill && (
            <label className="check-row">
              <input type="checkbox" checked={noDay} onChange={(e) => setNoDay(e.target.checked)} />
              <span>No set day (N/A): it doesn&rsquo;t always go out on the same day</span>
            </label>
          )}
          {!adding && !bill.manual && <p className="muted small">Leave a box as it is to keep the app&rsquo;s own guess.</p>}
          <button className="btn btn-primary" disabled={pending}>{adding ? "Add bill" : "Save"}</button>
        </form>

        {!adding && (
          <section className="sheet-section stack">
            {period && bill.kind !== "paid" && (
              <button type="button" className="btn" disabled={pending} onClick={() => run(() => skipBill(period, bill.key, bill.label))}>
                Skip this month only
              </button>
            )}
            {bill.manual ? (
              <button type="button" className="btn danger" disabled={pending} onClick={() => run(() => resetBill(bill.key))}>
                Delete this bill
              </button>
            ) : (
              <>
                <button type="button" className="btn" disabled={pending} onClick={() => run(() => setNotABill(bill.key, true))}>
                  Not a bill: take it out of Bills
                </button>
                <p className="muted small">It won&rsquo;t be predicted or counted in any month. You can put it back from the bottom of the Bills tab.</p>
                {bill.edited && (
                  <button type="button" className="btn btn-ghost" disabled={pending} onClick={() => run(() => resetBill(bill.key))}>
                    Undo my changes (use the app&rsquo;s guess)
                  </button>
                )}
              </>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
