"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { formatMilliunits, milliunitsToInput } from "@/lib/money";
import { weeklyAllowance, type Pace } from "@/lib/weeks/weeks";
import type { CategoryView } from "./BudgetView";
import { CategorySheet } from "./CategorySheet";
import { AddCategoriesButton, type CategoryChoice } from "./AddCategoriesButton";
import { setCardLimit } from "./actions";
import { ViewToggle } from "./ViewToggle";

interface WeekCategory extends CategoryView {
  spentThisWeek: number;
}

export function WeekView(props: {
  week: { start: string; label: string; base: number; carried: number; allowance: number; spent: number; left: number };
  isCurrentWeek: boolean;
  pace: Pace | null;
  prevStart: string | null;
  nextStart: string;
  periodKey: string;
  periodLabel: string;
  standingOrderDays: string[];
  periodAllowance: number;
  categories: WeekCategory[];
  allCategories: CategoryView[];
  uncategorisedSpent: number;
  readyToAssign: number;
  choices: CategoryChoice[];
  /** Credit card spending: this week first, then the weeks before. */
  cards: CardWeekView[];
  children: React.ReactNode;
}) {
  const { week, pace } = props;
  const [openId, setOpenId] = useState<string | null>(null);
  const open = props.allCategories.find((c) => c.id === openId) ?? null;
  const spentPct = week.allowance > 0 ? Math.min(100, (week.spent / week.allowance) * 100) : week.spent > 0 ? 100 : 0;
  const expectedPct = pace && week.allowance > 0 ? Math.min(100, (pace.expectedByToday / week.allowance) * 100) : null;

  const paceText = pace && {
    under: `${formatMilliunits(pace.underPaceBy)} under pace: ahead of where you'd normally be`,
    on: "Right on pace",
    over: `${formatMilliunits(-pace.underPaceBy)} over pace: behind where you'd normally be`,
    "over-allowance": `Over this week's allowance by ${formatMilliunits(-week.left)}`,
  }[pace.status];

  return (
    <>
      <ViewToggle view="week" />
      <header className="page-header period-nav">
        {props.prevStart ? (
          <Link href={`/budget?view=week&w=${props.prevStart}`} className="icon-btn" aria-label="Previous week">‹</Link>
        ) : <span className="icon-btn disabled" aria-hidden>‹</span>}
        <div className="period-title">
          <h1>{week.label}</h1>
          {props.isCurrentWeek ? <span className="muted small">This week</span> : (
            <Link href="/budget?view=week" className="small link">Back to this week</Link>
          )}
        </div>
        <Link href={`/budget?view=week&w=${props.nextStart}`} className="icon-btn" aria-label="Next week">›</Link>
      </header>

      <section className="card week-hero" aria-live="polite">
        <div className="week-left">
          <span className="muted small">Left this week</span>
          <span className={`amount ${week.left < 0 ? "neg" : "pos"}`}>{formatMilliunits(week.left)}</span>
          <span className="muted small">of {formatMilliunits(week.allowance)}</span>
        </div>
        <div className="pace-bar" role="img" aria-label={`Spent ${Math.round(spentPct)}% of this week's allowance`}>
          <div className={`pace-fill ${pace && (pace.status === "over" || pace.status === "over-allowance") ? "over" : ""}`} style={{ width: `${spentPct}%` }} />
          {expectedPct !== null && <div className="pace-mark" style={{ left: `calc(${expectedPct}% - 1px)` }} title="Where you'd normally be by today" />}
        </div>
        {paceText && <p className={`pace-text ${pace!.status}`}>{paceText}</p>}
        <dl className="stats">
          <div><dt>Weekly allowance</dt><dd>{formatMilliunits(week.base)}</dd></div>
          <div><dt>{week.carried >= 0 ? "Rolled over" : "Overspent last week"}</dt><dd>{formatMilliunits(week.carried)}</dd></div>
          <div><dt>Spent so far</dt><dd>{formatMilliunits(week.spent)}</dd></div>
          <div><dt>Left</dt><dd>{formatMilliunits(week.left)}</dd></div>
          {pace && <div><dt>Days left</dt><dd>{pace.daysLeft} {pace.daysLeft === 1 ? "day" : "days"}</dd></div>}
          {pace && <div><dt>Per day</dt><dd>{formatMilliunits(pace.perDay)}</dd></div>}
        </dl>
      </section>

      {props.standingOrderDays.length === 5 && (
        <div className="card warn-banner">
          <strong>5 standing orders this pay period</strong> ({props.standingOrderDays.join(", ")}).
          {props.periodAllowance > 0
            ? <> Keep an extra {formatMilliunits(props.periodAllowance)} in your Bills account for the extra week.</>
            : <> Your Bills account will need an extra week&rsquo;s money.</>}
        </div>
      )}

      <h2 className="section-title">Spending by category</h2>
      <ul className="card list">
        <li className="cat-cols" aria-hidden="true">
          <span />
          <span className="cat-assigned">A week</span>
          <span className="cat-available">Left this week</span>
        </li>
        {props.categories.map((c) => {
          const perWeek = weeklyAllowance(c.assigned);
          const left = perWeek - c.spentThisWeek;
          return (
            <li key={c.id}>
              <button className="row-link cat-row" onClick={() => setOpenId(c.id)}>
                <span className="cat-name">
                  {c.name}
                  <span className="muted small block">
                    Spent {formatMilliunits(c.spentThisWeek)} this week · {formatMilliunits(c.available)} left for the pay period
                  </span>
                </span>
                <span className="cat-assigned">
                  <span className="sr-only">A week </span>
                  {formatMilliunits(perWeek)}
                </span>
                <span className="cat-available">
                  <span className="sr-only">Left this week </span>
                  <span className={left < 0 ? "pill neg" : left > 0 ? "pill pos" : "pill zero"}>{formatMilliunits(left)}</span>
                </span>
              </button>
            </li>
          );
        })}
        {props.categories.length > 0 && (() => {
          const perWeek = weeklyAllowance(props.categories.reduce((n, c) => n + c.assigned, 0));
          const spent = props.categories.reduce((n, c) => n + c.spentThisWeek, 0);
          return (
            <li className="cat-cols cat-total">
              <span>Total</span>
              <span className="cat-assigned">{formatMilliunits(perWeek)}</span>
              <span className="cat-available">{formatMilliunits(perWeek - spent)}</span>
            </li>
          );
        })()}
        {props.uncategorisedSpent !== 0 && (
          <li>
            <Link href="/accounts/all?filter=uncategorised" className="row-link">
              <span className="warn-text">Uncategorised</span>
              <span>{formatMilliunits(props.uncategorisedSpent)}</span>
            </Link>
          </li>
        )}
      </ul>
      <p className="muted small scope-note top-gap">
        &ldquo;A week&rdquo; is each category&rsquo;s pay-period amount × 12 ÷ 52. &ldquo;Left this week&rdquo; is
        that minus what you&rsquo;ve spent from it this week (rollover from last week is in the total at the
        top, not per category). Tap a category to assign or move money for the pay period {props.periodLabel}.
      </p>

      <div className="tools-row"><AddCategoriesButton home="week" choices={props.choices} /></div>

      {props.cards.length > 0 && (
        <>
          <h2 className="section-title">Credit cards</h2>
          {props.cards.map((c) => <CardWeek key={c.id} card={c} />)}
        </>
      )}

      <h2 className="section-title">This week&rsquo;s transactions</h2>
      {props.children}

      {open && (
        <CategorySheet
          key={open.id}
          periodKey={props.periodKey}
          category={open}
          all={props.allCategories}
          readyToAssign={props.readyToAssign}
          onClose={() => setOpenId(null)}
          onOpen={setOpenId}
        />
      )}
    </>
  );
}

export interface CardWeekView {
  id: string;
  name: string;
  limit: number | null;
  /** This week first, then the weeks before. */
  weeks: { start: string; label: string; spent: number }[];
}

/** One credit card: spent this week against your weekly limit, and recent weeks. */
function CardWeek({ card }: { card: CardWeekView }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(card.limit ? milliunitsToInput(card.limit) : "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [thisWeek, ...before] = card.weeks;
  const spent = thisWeek?.spent ?? 0;
  const left = card.limit != null ? card.limit - spent : null;
  const pct = card.limit ? Math.min(100, Math.max(0, (spent / card.limit) * 100)) : 0;

  const save = (value: string) =>
    start(async () => {
      const r = await setCardLimit(card.id, value);
      if (r.ok) { setEditing(false); setError(null); } else setError(r.error);
    });

  return (
    <section className="card pad stack card-week">
      <div className="split-row">
        <strong>{card.name}</strong>
        {!editing && (
          <button type="button" className="btn btn-ghost btn-small" onClick={() => setEditing(true)}>
            {card.limit ? "Change limit" : "Set a weekly limit"}
          </button>
        )}
      </div>
      <div className="split-row">
        <span>Spent this week</span>
        <strong className={left != null && left < 0 ? "error-text" : undefined}>{formatMilliunits(spent)}</strong>
      </div>
      {card.limit != null && (
        <>
          <div className="pace-bar" role="img" aria-label={`Used ${Math.round(pct)}% of the weekly limit`}>
            <div className={`pace-fill ${left! < 0 ? "over" : ""}`} style={{ width: `${pct}%` }} />
          </div>
          <span className={`small ${left! < 0 ? "error-text" : left! < card.limit * 0.2 ? "warn-text" : "muted"}`}>
            {left! >= 0
              ? `${formatMilliunits(left!)} left of your ${formatMilliunits(card.limit)} weekly limit`
              : `${formatMilliunits(-left!)} over your ${formatMilliunits(card.limit)} weekly limit`}
          </span>
        </>
      )}
      {editing && (
        <form className="stack" onSubmit={(e) => { e.preventDefault(); save(text); }}>
          <label className="field">
            <span>Weekly limit</span>
            <span className="currency-input">
              <span aria-hidden>£</span>
              <input inputMode="decimal" placeholder="0.00" value={text} onChange={(e) => setText(e.target.value)} aria-label="Weekly limit" autoFocus />
            </span>
          </label>
          <div className="inline-form">
            <button className="btn btn-primary btn-small" disabled={pending}>Save</button>
            {card.limit != null && (
              <button type="button" className="btn btn-ghost btn-small" disabled={pending} onClick={() => save("")}>Remove limit</button>
            )}
            <button type="button" className="btn btn-ghost btn-small" onClick={() => { setEditing(false); setError(null); }}>Cancel</button>
          </div>
        </form>
      )}
      {error && <p className="error-text small" role="alert">{error}</p>}
      {before.length > 0 && (
        <ul className="card-weeks small muted" aria-label="Earlier weeks">
          {before.map((w) => (
            <li key={w.start}>
              <span>Week of {w.label}</span>
              <span className={card.limit != null && w.spent > card.limit ? "error-text" : undefined}>{formatMilliunits(w.spent)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
