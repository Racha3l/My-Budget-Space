"use client";

import Link from "next/link";
import { useState } from "react";
import { formatMilliunits } from "@/lib/money";
import { weeklyAllowance, type Pace } from "@/lib/weeks/weeks";
import type { CategoryView } from "./BudgetView";
import { CategorySheet } from "./CategorySheet";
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
