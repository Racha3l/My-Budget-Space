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
  /** This week's share of what the category has left for the month. */
  perWeek: number;
  leftThisWeek: number;
  leftForMonth: number;
}

export function WeekView(props: {
  week: {
    start: string; label: string; allowance: number; uncapped: number; max: number | null;
    spent: number; left: number; leftForMonth: number; weeksLeft: number;
  };
  isCurrentWeek: boolean;
  pace: Pace | null;
  prevStart: string | null;
  nextStart: string;
  periodKey: string;
  periodLabel: string;
  standingOrderDays: string[];
  standingOrder: number;
  maxInfo: { auto: boolean; monthMoney: number; weeks: number };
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
          <div><dt>This week</dt><dd>{formatMilliunits(week.allowance)}</dd></div>
          <div><dt>Spent so far</dt><dd>{formatMilliunits(week.spent)}</dd></div>
          {pace && <div><dt>Days left</dt><dd>{pace.daysLeft} {pace.daysLeft === 1 ? "day" : "days"}</dd></div>}
          {pace && <div><dt>Per day</dt><dd>{formatMilliunits(pace.perDay)}</dd></div>}
          <div><dt>Left for the month</dt><dd>{formatMilliunits(week.leftForMonth)}</dd></div>
          <div><dt>Weeks left</dt><dd>{week.weeksLeft} {week.weeksLeft === 1 ? "week" : "weeks"}</dd></div>
        </dl>
        <WeeklyMax max={week.max} uncapped={week.uncapped} info={props.maxInfo} />
      </section>

      {props.standingOrderDays.length === 5 && (
        <p className="card warn-banner">
          <strong>5 weeks this month</strong> ({props.standingOrderDays.join(", ")}), so the month&rsquo;s
          money is shared over 5 weeks.
          {props.standingOrder > 0 && <> This month&rsquo;s standing order: {formatMilliunits(props.standingOrder)} a week.</>}
        </p>
      )}

      <h2 className="section-title">Spending by category</h2>
      <ul className="card list">
        <li className="cat-cols" aria-hidden="true">
          <span />
          <span className="cat-assigned">A week</span>
          <span className="cat-available">Left this week</span>
        </li>
        {props.categories.map((c) => (
          <li key={c.id}>
            <button className="row-link cat-row" onClick={() => setOpenId(c.id)}>
              <span className="cat-name">
                {c.name}
                <span className="muted small block">
                  Spent {formatMilliunits(c.spentThisWeek)} this week · {formatMilliunits(c.leftForMonth)} left for the month
                </span>
              </span>
              <span className="cat-assigned">
                <span className="sr-only">A week </span>
                {formatMilliunits(c.perWeek)}
              </span>
              <span className="cat-available">
                <span className="sr-only">Left this week </span>
                <span className={c.leftThisWeek < 0 ? "pill neg" : c.leftThisWeek > 0 ? "pill pos" : "pill zero"}>{formatMilliunits(c.leftThisWeek)}</span>
              </span>
            </button>
          </li>
        ))}
        {props.categories.length > 0 && (
          <li className="cat-cols cat-total">
            <span>Total</span>
            <span className="cat-assigned">{formatMilliunits(props.categories.reduce((n, c) => n + c.perWeek, 0))}</span>
            <span className="cat-available">{formatMilliunits(props.categories.reduce((n, c) => n + c.leftThisWeek, 0))}</span>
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
        &ldquo;A week&rdquo; is what each category has left for the month (as on the Month tab), shared
        evenly over the weeks left. Spend less and later weeks get more; spend more and they get less.
        &ldquo;Left this week&rdquo; is that minus what you&rsquo;ve spent this week. Tap a category to
        assign or move money for {props.periodLabel}.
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

/**
 * The most you can spend in a week, across all your weekly categories. It's
 * worked out from the month (its money ÷ its weeks) unless you set your own.
 */
function WeeklyMax({ max, uncapped, info }: {
  max: number | null; uncapped: number; info: { auto: boolean; monthMoney: number; weeks: number };
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(max != null ? milliunitsToInput(max) : "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const save = (value: string) =>
    start(async () => {
      const r = await setWeeklyMax(value);
      if (r.ok) { setEditing(false); setError(null); } else setError(r.error);
    });
  const capped = max != null && uncapped > max;

  return (
    <div className="stack weekly-max">
      {!editing && max != null && (
        <div className="split-row">
          <span className="small muted">
            Weekly maximum {formatMilliunits(max)}
            {info.auto
              ? ` (${formatMilliunits(info.monthMoney)} for the month ÷ ${info.weeks} weeks).`
              : " (your own)."}
            {capped && ` The other ${formatMilliunits(uncapped - max)} stays saved in your categories.`}
          </span>
          <button type="button" className="btn btn-ghost btn-small" onClick={() => setEditing(true)}>Change</button>
        </div>
      )}
      {editing && (
        <form className="stack" onSubmit={(e) => { e.preventDefault(); save(text); }}>
          <label className="field">
            <span>Most I can spend in a week</span>
            <span className="currency-input">
              <span aria-hidden>£</span>
              <input inputMode="decimal" placeholder="0.00" value={text} onChange={(e) => setText(e.target.value)} aria-label="Weekly maximum" autoFocus />
            </span>
          </label>
          <div className="inline-form">
            <button className="btn btn-primary btn-small" disabled={pending}>Save</button>
            {!info.auto && (
              <button type="button" className="btn btn-ghost btn-small" disabled={pending} onClick={() => save("")}>Work it out for me</button>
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
