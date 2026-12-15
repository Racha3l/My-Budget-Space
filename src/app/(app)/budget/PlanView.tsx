"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { applyAmountInput, formatMilliunits, milliunitsToInput, parsePoundsInput } from "@/lib/money";
import { clearPlan, fillPlan, setExpectedIncome, setPlanAmount } from "./plan-actions";
import type { ActionResult } from "./actions";
import { ActivityToggle } from "./BudgetView";

export interface PlanRow {
  id: string;
  name: string;
  planned: number;
  /** Carried into that month, and that month's activity (as in YNAB). */
  carried: number;
  activity: number;
  /** What the category's target will need that month, if it has one. */
  targetNeeded: number | null;
  /** Assigned this month, for comparison. */
  assignedNow: number;
}
export interface PlanSection { title: string; groups: { name: string; rows: PlanRow[] }[] }

export function PlanView(props: {
  period: { key: string; label: string; payday: string; prevKey: string | null; nextKey: string | null; isNext: boolean; isCurrent: boolean };
  expectedIncome: number | null;
  usualIncome: number;
  sections: PlanSection[];
  showActivity: boolean;
}) {
  const { period } = props;
  const [showActivity, setShowActivity] = useState(props.showActivity);
  const [amounts, setAmounts] = useState(() =>
    new Map(props.sections.flatMap((s) => s.groups.flatMap((g) => g.rows.map((r) => [r.id, r.planned] as const)))));
  const [income, setIncome] = useState(props.expectedIncome);
  const [incomeText, setIncomeText] = useState(milliunitsToInput(props.expectedIncome ?? props.usualIncome));
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  // A fresh copy from the server (after "Fill" or "Clear") replaces local edits.
  const serverKey = JSON.stringify(props.sections.map((s) => s.groups.map((g) => g.rows.map((r) => r.planned))));
  const [seen, setSeen] = useState(serverKey);
  if (seen !== serverKey) {
    setSeen(serverKey);
    setAmounts(new Map(props.sections.flatMap((s) => s.groups.flatMap((g) => g.rows.map((r) => [r.id, r.planned] as const)))));
  }

  const run = (fn: () => Promise<ActionResult>) => start(async () => {
    const r = await fn();
    if (r.ok) { setError(null); setMessage(r.message ?? null); } else { setMessage(null); setError(r.error); }
  });

  const plannedTotal = [...amounts.values()].reduce((n, v) => n + v, 0);
  const expected = income ?? props.usualIncome;
  const left = expected - plannedTotal;

  const saveIncome = () => {
    const parsed = incomeText.trim() ? parsePoundsInput(incomeText) : null;
    if (incomeText.trim() && (parsed === null || parsed < 0)) return setError("Enter your pay, like 2500.");
    if (parsed === income) return;
    setIncome(parsed);
    run(() => setExpectedIncome(period.key, incomeText));
  };

  const saveRow = (id: string, text: string) => {
    const parsed = text.trim() ? parsePoundsInput(text) : 0;
    if (parsed === null || parsed < 0) return setError("Enter an amount, like 50 or 75.50.");
    if (parsed === amounts.get(id)) return;
    setAmounts(new Map(amounts).set(id, parsed));
    run(() => setPlanAmount(period.key, id, text));
  };

  return (
    <>
      <header className="page-header period-nav">
        {period.prevKey
          ? <Link href={`/budget?view=plan&p=${period.prevKey}`} className="icon-btn" aria-label="Previous month">‹</Link>
          : <span className="icon-btn disabled" aria-hidden>‹</span>}
        <div className="period-title">
          <h1>{period.label}</h1>
          <span className="muted small">{period.isCurrent ? "This month" : period.isNext ? "Next month" : "A future month"} · planning</span>
        </div>
        {period.nextKey
          ? <Link href={`/budget?view=plan&p=${period.nextKey}`} className="icon-btn" aria-label="Next month">›</Link>
          : <span className="icon-btn disabled" aria-hidden>›</span>}
      </header>

      <section className="card pad stack">
        <label className="field">
          <span>Pay you expect on {period.payday}</span>
          <span className="currency-input">
            <span aria-hidden>£</span>
            <input inputMode="decimal" value={incomeText} onChange={(e) => setIncomeText(e.target.value)}
              onBlur={saveIncome} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
              onFocus={(e) => e.target.select()} aria-label="Expected pay" />
          </span>
        </label>
        {income === null && props.usualIncome > 0 && (
          <p className="muted small">Filled in from this month&rsquo;s income. Change it if your pay will be different.</p>
        )}
        <dl className="stats">
          <div><dt>Planned</dt><dd>{formatMilliunits(plannedTotal)}</dd></div>
          <div><dt>{left >= 0 ? "Left to plan" : "Over by"}</dt><dd className={left < 0 ? "error-text" : left === 0 ? "ok-note" : undefined}>{formatMilliunits(Math.abs(left))}</dd></div>
        </dl>
        {left === 0 && plannedTotal > 0 && <p className="ok-note small" role="status">Every pound of this pay has a job.</p>}
        {left < 0 && <p className="error-text small" role="alert">You&rsquo;ve planned {formatMilliunits(-left)} more than you expect to be paid.</p>}
        <div className="tools-row wrap">
          <button type="button" className="btn btn-small" disabled={pending} onClick={() => run(() => fillPlan(period.key, "targets"))}>Fill from targets</button>
          <button type="button" className="btn btn-small" disabled={pending} onClick={() => run(() => fillPlan(period.key, "current"))}>Copy this month</button>
          {plannedTotal > 0 && (
            <button type="button" className="btn btn-small btn-ghost" disabled={pending} onClick={() => run(() => clearPlan(period.key))}>Clear</button>
          )}
        </div>
        {message && <p className="small" role="status">{message}</p>}
        {error && <p className="error-text small" role="alert">{error}</p>}
      </section>

      <p className="muted small scope-note">
        A plan doesn&rsquo;t move any money yet. When this month starts, the Month tab offers to assign
        everything as planned in one tap.
      </p>

      <ActivityToggle show={showActivity} onChange={setShowActivity} />
      {props.sections.map((s) => (
        <section key={s.title}>
          <h2 className="part-title">{s.title}</h2>
          {s.groups.map((g) => (
            <div key={g.name}>
              <h3 className="section-title">{g.name}</h3>
              <ul className={`card list plan-list${showActivity ? " with-activity" : ""}`}>
                <li className="plan-cols" aria-hidden="true">
                  <span />
                  <span className="plan-input-col">Planned</span>
                  {showActivity && <span className="cat-activity">Activity</span>}
                  <span className="cat-available">Available</span>
                </li>
                {g.rows.map((r) => (
                  <PlanRowItem key={`${r.id}:${amounts.get(r.id) ?? 0}`} row={r} value={amounts.get(r.id) ?? 0} onSave={saveRow} showActivity={showActivity} />
                ))}
                <li className="plan-cols cat-total">
                  <span>Total</span>
                  <span className="plan-input-col">{formatMilliunits(g.rows.reduce((n, r) => n + (amounts.get(r.id) ?? 0), 0))}</span>
                  {showActivity && <span className="cat-activity">{formatMilliunits(g.rows.reduce((n, r) => n + r.activity, 0))}</span>}
                  <span className="cat-available">{formatMilliunits(g.rows.reduce((n, r) => n + r.carried + (amounts.get(r.id) ?? 0) + r.activity, 0))}</span>
                </li>
              </ul>
            </div>
          ))}
        </section>
      ))}
    </>
  );
}

function PlanRowItem({ row, value, onSave, showActivity }: {
  row: PlanRow; value: number; onSave: (id: string, text: string) => void; showActivity: boolean;
}) {
  const [text, setText] = useState(value ? milliunitsToInput(value) : "");
  const hint = row.targetNeeded !== null
    ? `Target needs ${formatMilliunits(row.targetNeeded)}`
    : row.assignedNow ? `${formatMilliunits(row.assignedNow)} this month` : null;
  // What the category would have: carried in + planned + that month's activity.
  // "+20" adds to what's planned; "-5" takes some off.
  const typed = applyAmountInput(text, value);
  const available = row.carried + (typed ?? value) + row.activity;
  const save = () => {
    const resolved = /^\s*[+-]/.test(text) && typed !== null ? (typed ? milliunitsToInput(typed) : "") : text;
    setText(resolved);
    onSave(row.id, resolved);
  };
  return (
    <li className="plan-row">
      <span className="cat-name">
        {row.name}
        {hint && <span className="muted small block">{hint}</span>}
      </span>
      <span className="currency-input plan-input">
        <span aria-hidden>£</span>
        <input inputMode="decimal" placeholder="0.00" value={text} onChange={(e) => setText(e.target.value)}
          onBlur={save} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
          onFocus={(e) => e.target.select()} aria-label={`Planned for ${row.name}`} />
      </span>
      {showActivity && (
        <span className="cat-activity"><span className="sr-only">Activity </span>{formatMilliunits(row.activity)}</span>
      )}
      <span className="cat-available">
        <span className="sr-only">Available </span>
        <span className={available < 0 ? "pill neg" : available > 0 ? "pill pos" : "pill zero"}>{formatMilliunits(available)}</span>
      </span>
    </li>
  );
}
