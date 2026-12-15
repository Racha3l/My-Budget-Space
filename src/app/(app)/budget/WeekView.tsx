"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { formatMilliunits, milliunitsToInput } from "@/lib/money";
import type { Pace } from "@/lib/weeks/weeks";
import type { CategoryView } from "./BudgetView";
import { CategorySheet } from "./CategorySheet";
import { AddCategoriesButton, type CategoryChoice } from "./AddCategoriesButton";
import { setCardLimit, setWeeklyMax } from "./actions";
import { ViewToggle } from "./ViewToggle";

interface WeekCategory extends CategoryView {
  spentThisWeek: number;
}

export function WeekView(props: {
  week: { start: string; label: string; allowance: number; spent: number; left: number };
  isCurrentWeek: boolean;
  pace: Pace | null;
  prevStart: string | null;
  nextStart: string;
  periodKey: string;
  periodLabel: string;
  standingOrderDays: string[];
  standingOrder: number;
  amountInfo: { own: boolean; assigned: number; weeks: number };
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
          <div><dt>Weekly amount</dt><dd>{formatMilliunits(week.allowance)}</dd></div>
          <div><dt>Spent so far</dt><dd>{formatMilliunits(week.spent)}</dd></div>
          {pace && <div><dt>Days left</dt><dd>{pace.daysLeft} {pace.daysLeft === 1 ? "day" : "days"}</dd></div>}
          {pace && <div><dt>Per day</dt><dd>{formatMilliunits(pace.perDay)}</dd></div>}
        </dl>
        <WeeklyAmount amount={week.allowance} info={props.amountInfo} />
      </section>


      <h2 className="section-title">Spending by category</h2>
      <ul className="card list">
        <li className="cat-cols" aria-hidden="true">
          <span />
          <span className="cat-assigned">This week</span>
          <span className="cat-available">Left in month</span>
        </li>
        {props.categories.map((c) => (
          <li key={c.id}>
            <button className="row-link cat-row" onClick={() => setOpenId(c.id)}>
              <span className="cat-name">{c.name}</span>
              <span className="cat-assigned">
                <span className="sr-only">Spent this week </span>
                {formatMilliunits(c.spentThisWeek)}
              </span>
              <span className="cat-available">
                <span className="sr-only">Left in the month </span>
                <span className={c.available < 0 ? "pill neg" : c.available > 0 ? "pill pos" : "pill zero"}>{formatMilliunits(c.available)}</span>
              </span>
            </button>
          </li>
        ))}
        {props.categories.length > 0 && (
          <li className="cat-cols cat-total">
            <span>Total</span>
            <span className="cat-assigned">{formatMilliunits(props.categories.reduce((n, c) => n + c.spentThisWeek, 0))}</span>
            <span className="cat-available">{formatMilliunits(props.categories.reduce((n, c) => n + c.available, 0))}</span>
          </li>
        )}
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
        &ldquo;This week&rdquo; is what you&rsquo;ve spent from each category this week; together
        it comes off your weekly amount at the top. &ldquo;Left in month&rdquo; is what the category
        has available this month, as on the Month tab and in YNAB. Tap a category to assign or move
        money for {props.periodLabel}.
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

/** The weekly amount: worked out from the month, or your own. */
function WeeklyAmount({ amount, info }: { amount: number; info: { own: boolean; assigned: number; weeks: number } }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(info.own ? milliunitsToInput(amount) : "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const save = (value: string) =>
    start(async () => {
      const r = await setWeeklyMax(value);
      if (r.ok) { setEditing(false); setError(null); } else setError(r.error);
    });

  return (
    <div className="stack weekly-max">
      {!editing && (
        <div className="split-row">
          <span className="small muted">
            {info.own
              ? `Your weekly amount: ${formatMilliunits(amount)}, every week.`
              : `${formatMilliunits(info.assigned)} assigned to weekly spending this month ÷ ${info.weeks} weeks.`}
          </span>
          <button type="button" className="btn btn-ghost btn-small" onClick={() => setEditing(true)}>Change</button>
        </div>
      )}
      {editing && (
        <form className="stack" onSubmit={(e) => { e.preventDefault(); save(text); }}>
          <label className="field">
            <span>My weekly amount</span>
            <span className="currency-input">
              <span aria-hidden>£</span>
              <input inputMode="decimal" placeholder="0.00" value={text} onChange={(e) => setText(e.target.value)} aria-label="Weekly amount" autoFocus />
            </span>
          </label>
          <div className="inline-form">
            <button className="btn btn-primary btn-small" disabled={pending}>Save</button>
            {info.own && (
              <button type="button" className="btn btn-ghost btn-small" disabled={pending} onClick={() => save("")}>Work it out from the month</button>
            )}
            <button type="button" className="btn btn-ghost btn-small" onClick={() => { setEditing(false); setError(null); }}>Cancel</button>
          </div>
        </form>
      )}
      {error && <p className="error-text small" role="alert">{error}</p>}
    </div>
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
