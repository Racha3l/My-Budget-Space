"use client";

import { useState, useTransition } from "react";
import { formatMilliunits, milliunitsToInput } from "@/lib/money";
import { formatLong, todayInLondon } from "@/lib/dates/iso";
import { addPurchase, markBought, updatePurchase } from "./plan-actions";
import { CategorySheet } from "./CategorySheet";
import type { CategoryView } from "./BudgetView";
import type { ActionResult } from "./actions";

export interface PurchaseView {
  id: string;
  name: string;
  cost: number;
  /** When you want it (yyyy-mm-dd). */
  date: string;
  /** Saved so far: the category's balance now. */
  saved: number;
  /** What to put aside this pay period to be ready on time. */
  perPeriod: number;
  /** Of that, still to assign this pay period. */
  stillToAssign: number;
  /** Planned for the pay period on the plan above. */
  planned: number;
}

/** Plan tab: big things you're saving up for. */
export function Purchases(props: {
  purchases: PurchaseView[];
  planLabel: string;
  periodKey: string;
  all: CategoryView[];
  readyToAssign: number;
}) {
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const open = props.all.find((c) => c.id === openId) ?? null;

  return (
    <section>
      <h2 className="part-title">Future purchases</h2>
      <p className="muted small scope-note">
        Big things you&rsquo;re saving up for. Each one gets its own category, with a target to have the money by
        the date, so you&rsquo;ll see what to put aside each pay period. &ldquo;Fill from targets&rdquo; above adds
        them to your plan.
      </p>
      {props.purchases.length === 0 && !adding && <p className="card pad muted">Nothing yet.</p>}
      {props.purchases.map((p) => editing === p.id
        ? <PurchaseForm key={p.id} purchase={p} onDone={() => setEditing(null)} />
        : <PurchaseCard key={p.id} p={p} planLabel={props.planLabel} onEdit={() => setEditing(p.id)} onAssign={() => setOpenId(p.id)} />)}
      {adding
        ? <PurchaseForm onDone={() => setAdding(false)} />
        : <div className="tools-row"><button type="button" className="btn btn-small" onClick={() => setAdding(true)}>+ Add a future purchase</button></div>}

      {open && (
        <CategorySheet key={open.id} periodKey={props.periodKey} category={open} all={props.all}
          readyToAssign={props.readyToAssign} onClose={() => setOpenId(null)} onOpen={setOpenId} />
      )}
    </section>
  );
}

function PurchaseCard({ p, planLabel, onEdit, onAssign }: { p: PurchaseView; planLabel: string; onEdit: () => void; onAssign: () => void }) {
  const [pending, start] = useTransition();
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pct = p.cost > 0 ? Math.min(100, Math.max(0, Math.round((p.saved / p.cost) * 100))) : 0;
  const ready = p.saved >= p.cost;
  const today = todayInLondon();
  const late = !ready && p.date < today;
  return (
    <article className="card pad stack purchase">
      <header className="split-row">
        <span className="stack-tight">
          <strong>{p.name}</strong>
          <span className="muted small">{formatMilliunits(p.cost)} by {formatLong(p.date)}</span>
        </span>
        <button type="button" className="btn btn-ghost btn-small" onClick={onEdit}>Edit</button>
      </header>
      <div className="pace-bar" role="img" aria-label={`${pct}% saved`}>
        <div className="pace-fill" style={{ width: `${pct}%` }} />
      </div>
      <p className="small">
        <strong>{formatMilliunits(Math.max(0, p.saved))}</strong> saved of {formatMilliunits(p.cost)}
        {ready ? " · ready to buy" : ` · ${formatMilliunits(p.cost - Math.max(0, p.saved))} to go`}
      </p>
      {!ready && (
        <p className={`small ${late ? "warn-text" : "muted"}`}>
          {late
            ? "The date has passed. Change the date, or put the rest aside now."
            : p.stillToAssign > 0
              ? `Put aside ${formatMilliunits(p.perPeriod)} this pay period to be ready on time (${formatMilliunits(p.stillToAssign)} still to assign).`
              : `On track: this pay period's ${formatMilliunits(p.perPeriod)} is assigned.`}
          {p.planned > 0 && ` ${formatMilliunits(p.planned)} planned for ${planLabel}.`}
        </p>
      )}
      <div className="tools-row wrap">
        <button type="button" className="btn btn-small" onClick={onAssign}>Put money aside</button>
        {confirm ? (
          <span className="inline-form">
            <span className="small">Bought it? It&rsquo;ll be hidden from your budget.</span>
            <button type="button" className="btn btn-small btn-primary" disabled={pending}
              onClick={() => start(async () => { const r = await markBought(p.id); if (!r.ok) setError(r.error); })}>Yes</button>
            <button type="button" className="btn btn-small btn-ghost" onClick={() => setConfirm(false)}>No</button>
          </span>
        ) : (
          <button type="button" className="btn btn-small btn-ghost" onClick={() => setConfirm(true)}>Bought it</button>
        )}
      </div>
      {error && <p className="error-text small" role="alert">{error}</p>}
    </article>
  );
}

function PurchaseForm({ purchase, onDone }: { purchase?: PurchaseView; onDone: () => void }) {
  const [name, setName] = useState(purchase?.name ?? "");
  const [cost, setCost] = useState(purchase ? milliunitsToInput(purchase.cost) : "");
  const [date, setDate] = useState(purchase?.date ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const save = () => start(async () => {
    const input = { name, cost, date };
    const r: ActionResult = purchase ? await updatePurchase(purchase.id, input) : await addPurchase(input);
    if (r.ok) onDone(); else setError(r.error);
  });
  return (
    <form className="card pad stack" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <strong>{purchase ? `Edit ${purchase.name}` : "Add a future purchase"}</strong>
      <label className="field">
        <span>What is it?</span>
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="e.g. New laptop" required />
      </label>
      <div className="field-row">
        <label className="field">
          <span>Cost</span>
          <span className="currency-input">
            <span aria-hidden>£</span>
            <input inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} placeholder="1200" aria-label="Cost" required />
          </span>
        </label>
        <label className="field">
          <span>Want it by</span>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
        </label>
      </div>
      {error && <p className="error-text small" role="alert">{error}</p>}
      <div className="inline-form">
        <button className="btn btn-primary" disabled={pending}>{pending ? "Saving…" : purchase ? "Save" : "Add"}</button>
        <button type="button" className="btn btn-ghost" onClick={onDone}>Cancel</button>
      </div>
    </form>
  );
}
