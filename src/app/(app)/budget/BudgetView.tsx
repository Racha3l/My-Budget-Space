"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { formatMilliunits } from "@/lib/money";
import { formatDay, formatShort, ordinal } from "@/lib/dates/iso";
import { groupsIn, type CategoryHome } from "@/lib/budget/homes";
import { assignForTargets, setShowActivity } from "./actions";
import { applyPlan, dismissPlan } from "./plan-actions";
import { CategorySheet } from "./CategorySheet";
import { ViewToggle } from "./ViewToggle";

export type { CategoryHome };

export interface CategoryView {
  id: string;
  name: string;
  /** The group it's in (for "Name and group" in the category sheet). */
  groupId?: string;
  groupName?: string;
  home?: CategoryHome;
  /** False for credit card payment categories, which stay in the month view. */
  movable?: boolean;
  /** Bill categories: the day of the month you set for it, if any. */
  dueDay?: number | null;
  /** Bill categories: when it goes out this month (Bills tab only). */
  due?: { day: number; noSetDay: boolean; guessed: boolean; expected: string; paidOn: string | null; late: boolean } | null;
  carried: number;
  assigned: number;
  activity: number;
  available: number;
  creditOverspent?: number;
  target?: { label: string; needed: number; underfunded: number; met: boolean } | null;
  targetSettings?: { type: "set_aside" | "refill" | "by_date"; amount: string; date: string } | null;
  /** Payment categories: the card's balance and how much of it isn't covered. */
  card?: { balance: number; uncovered: number } | null;
}
export interface BudgetGroupView {
  id: string;
  name: string;
  categories: CategoryView[];
}
export interface PeriodView {
  key: string;
  label: string;
  prevKey: string | null;
  nextKey: string;
  isCurrent: boolean;
  currentKey: string;
}

export function availableClass(v: number, c?: Pick<CategoryView, "target" | "card">) {
  if (v < 0) return "pill neg";
  if ((c?.target && !c.target.met) || (c?.card && c.card.uncovered > 0)) return "pill under";
  return v > 0 ? "pill pos" : "pill zero";
}

/** The small line under a category's name. */
export function categoryNote(c: CategoryView): { text: string; tone?: "warn" | "neg" | "ok" } {
  if (c.available < 0 && (c.creditOverspent ?? 0) > 0) {
    const credit = c.creditOverspent!;
    const cash = -c.available - credit;
    return cash > 0
      ? { text: `Overspent: ${formatMilliunits(cash)} comes off next month, ${formatMilliunits(credit)} on a card is added to card debt`, tone: "neg" }
      : { text: `Overspent ${formatMilliunits(credit)} on a credit card: added to card debt`, tone: "neg" };
  }
  if (c.card) {
    if (c.card.balance >= 0) return { text: "Card is paid off" , tone: "ok" };
    return c.card.uncovered > 0
      ? { text: `Card balance ${formatMilliunits(-c.card.balance)} · ${formatMilliunits(c.card.uncovered)} not covered`, tone: "warn" }
      : { text: `Card balance ${formatMilliunits(-c.card.balance)} · fully covered`, tone: "ok" };
  }
  if (c.target) {
    return c.target.met
      ? { text: "Target met", tone: "ok" }
      : { text: `${formatMilliunits(c.target.underfunded)} more needed this period`, tone: "warn" };
  }
  return { text: c.activity !== 0 ? `Spent ${formatMilliunits(-c.activity)}` : "" };
}

const SECTIONS: { home: CategoryHome; title: string; href?: (periodKey: string) => string }[] = [
  { home: "period", title: "Month" },
  { home: "week", title: "This week: weekly spending", href: () => "/budget?view=week" },
  { home: "bills", title: "Bills", href: (k) => `/budget?view=bills&p=${k}` },
];

export function BudgetView(props: {
  period: PeriodView;
  readyToAssign: number;
  targetsUnderfunded: number;
  overspentLastPeriod: number;
  assignedInFuture: number;
  /** A plan you made for this month that hasn't been assigned yet. */
  pendingPlan?: { total: number; count: number } | null;
  /** Every visible category group. */
  groups: BudgetGroupView[];
  /** Every category (the same ones as in groups, flattened). */
  all: CategoryView[];
  uncategorised: { count: number; amount: number };
  weekly: { spendingMoney: number; allowance: number; standingOrderDays: string[] } | null;
  showActivity: boolean;
}) {
  const { period, readyToAssign, groups, uncategorised } = props;
  const [openId, setOpenId] = useState<string | null>(null);
  const [showActivity, setShowActivityLocal] = useState(props.showActivity);
  const all = props.all;
  const blocks = SECTIONS.map((sec) => ({ ...sec, groups: groupsIn(groups, sec.home) })).filter((b) => b.groups.length > 0);
  const overspent = all.filter((c) => c.available < 0);
  const open = all.find((c) => c.id === openId) ?? null;
  const [assigning, startAssign] = useTransition();
  const [assignMsg, setAssignMsg] = useState<string | null>(null);

  const rtaClass = readyToAssign > 0 ? "rta pos" : readyToAssign < 0 ? "rta neg" : "rta zero";

  return (
    <>
      <ViewToggle view="period" />
      <header className="page-header period-nav">
        {period.prevKey ? (
          <Link href={`/budget?p=${period.prevKey}`} className="icon-btn" aria-label="Previous month">‹</Link>
        ) : <span className="icon-btn disabled" aria-hidden>‹</span>}
        <div className="period-title">
          <h1>{period.label}</h1>
          {!period.isCurrent && (
            <Link href={`/budget?p=${period.currentKey}`} className="small link">Back to this month</Link>
          )}
          {period.isCurrent && <span className="muted small">This month</span>}
        </div>
        <Link href={`/budget?p=${period.nextKey}`} className="icon-btn" aria-label={period.isCurrent ? "Plan next month" : "Next month"}>›</Link>
      </header>

      <section className={rtaClass} aria-live="polite">
        <span className="rta-amount">{formatMilliunits(readyToAssign)}</span>
        <span className="rta-label">
          {readyToAssign > 0 && "Ready to Assign: tap a category to give it a job"}
          {readyToAssign === 0 && "All money assigned"}
          {readyToAssign < 0 && "Assigned more than you have: take money back from a category"}
        </span>
        {props.targetsUnderfunded > 0 && readyToAssign > 0 && (
          <button className="btn btn-small rta-action" disabled={assigning}
            onClick={() => startAssign(async () => {
              const r = await assignForTargets(period.key);
              setAssignMsg(r.ok ? r.message ?? null : r.error);
            })}>
            {assigning ? "Assigning…" : `Assign ${formatMilliunits(Math.min(props.targetsUnderfunded, readyToAssign))} to targets`}
          </button>
        )}
        {assignMsg && <span className="small" role="status">{assignMsg}</span>}
        {(props.overspentLastPeriod > 0 || props.assignedInFuture !== 0) && (
          <span className="rta-detail small">
            {props.overspentLastPeriod > 0 && <>Includes −{formatMilliunits(props.overspentLastPeriod)} overspent last period. </>}
            {props.assignedInFuture !== 0 && <>{formatMilliunits(props.assignedInFuture)} assigned in future periods.</>}
          </span>
        )}
      </section>

      {props.pendingPlan && <PlanBanner periodKey={period.key} plan={props.pendingPlan} readyToAssign={readyToAssign} />}

      {overspent.length > 0 && (
        <button className="card alert-banner" onClick={() => setOpenId(overspent[0].id)}>
          <strong>{overspent.length} overspent {overspent.length === 1 ? "category" : "categories"}</strong>
          <span>Tap to cover from another category →</span>
        </button>
      )}
      {uncategorised.count > 0 && (
        <Link href="/accounts/all?filter=uncategorised" className="card notice">
          <strong>{uncategorised.count} uncategorised</strong> ({formatMilliunits(uncategorised.amount)}) this period. They aren&rsquo;t in the budget until categorised →
        </Link>
      )}

      {props.weekly && (
        <Link href="/budget?view=week" className="card weekly-card">
          <span className="muted small">Weekly spending money this month</span>
          <strong>
            {formatMilliunits(props.weekly.spendingMoney)} → {formatMilliunits(props.weekly.allowance)} a week
          </strong>
          <span className="muted small">
            {props.weekly.spendingMoney > 0
              ? `Assigned this month ÷ ${props.weekly.standingOrderDays.length} weeks from payday to payday. Set your standing order to ${formatMilliunits(props.weekly.allowance)}.`
              : "Assign money to your weekly categories to set this month's weekly amount."}
            {props.weekly.standingOrderDays.length === 5 &&
              ` This pay cycle has 5 weeks (${props.weekly.standingOrderDays.join(", ")}), so it's shared over 5.`}
          </span>
        </Link>
      )}

      <ActivityToggle show={showActivity} onChange={setShowActivityLocal} />
      {blocks.map((b) => {
        const cats = b.groups.flatMap((g) => g.categories);
        return (
          <div key={b.home} className="home-block">
            {blocks.length > 1 && (
              <div className="home-head">
                <h2>{b.title}</h2>
                <span className="muted small">
                  {formatMilliunits(cats.reduce((n, c) => n + c.assigned, 0))} assigned ·{" "}
                  {formatMilliunits(cats.reduce((n, c) => n + c.available, 0))} available
                  {b.href && <> · <Link href={b.href(period.key)} className="link">Open</Link></>}
                </span>
              </div>
            )}
            <CategoryGroupList groups={b.groups} onOpen={setOpenId} showActivity={showActivity} />
          </div>
        );
      })}
      <p className="muted small scope-note top-gap">
        Tap a category and use &ldquo;Show in&rdquo; to move it between Month, This week and Bills.
      </p>

      <div className="footer-links">
        <Link href="/budget/categories" className="btn btn-small">Edit categories</Link>
      </div>

      {open && (
        <CategorySheet
          key={open.id}
          periodKey={period.key}
          category={open}
          all={all}
          readyToAssign={readyToAssign}
          onClose={() => setOpenId(null)}
          onOpen={setOpenId}
        />
      )}
    </>
  );
}

export function CategoryNote({ c }: { c: CategoryView }) {
  const note = categoryNote(c);
  const cls = note.tone === "warn" ? "warn-text" : note.tone === "neg" ? "error-text" : note.tone === "ok" ? "ok-note" : "muted";
  if (!note.text) return null;
  return <span className={`small block ${cls}`}>{note.text}</span>;
}

/** Hide or show the Activity column (saved for next time). */
export function ActivityToggle({ show, onChange }: { show: boolean; onChange: (show: boolean) => void }) {
  const [pending, start] = useTransition();
  return (
    <div className="activity-toggle">
      <button
        type="button"
        className="btn btn-ghost btn-small"
        disabled={pending}
        aria-pressed={show}
        onClick={() => {
          onChange(!show);
          start(async () => { await setShowActivity(!show); });
        }}
      >
        {show ? "Hide activity" : "Show activity"}
      </button>
    </div>
  );
}

/**
 * Category groups with YNAB's columns: Assigned, Activity (can be hidden)
 * and Available. Tapping a row calls onOpen.
 */
export function CategoryGroupList({ groups, onOpen, rowExtra, showActivity: show, subline }: {
  groups: BudgetGroupView[];
  onOpen: (id: string) => void;
  /** Something extra at the end of each row, e.g. a Remove button. */
  rowExtra?: (c: CategoryView) => React.ReactNode;
  showActivity: boolean;
  /** An extra line under a category's name, e.g. this week's spending. */
  subline?: (c: CategoryView) => React.ReactNode;
}) {
  const cols = show ? " with-activity" : "";
  return (
    <>
      {groups.map((g) => {
        const total = g.categories.reduce((n, c) => n + c.available, 0);
        const assignedTotal = g.categories.reduce((n, c) => n + c.assigned, 0);
        const activityTotal = g.categories.reduce((n, c) => n + c.activity, 0);
        return (
          <section key={g.id}>
            <h2 className="section-title">{g.name}</h2>
            <ul className={`card list${rowExtra ? " with-extra" : ""}${cols}`}>
              <li className="cat-cols" aria-hidden="true">
                <span />
                <span className="cat-assigned">Assigned</span>
                {show && <span className="cat-activity">Activity</span>}
                <span className="cat-available">Available</span>
              </li>
              {g.categories.map((c) => (
                <li key={c.id} className={rowExtra ? "cat-li" : undefined}>
                  <button className="row-link cat-row" onClick={() => onOpen(c.id)}>
                    <span className="cat-name">
                      {c.name}
                      {c.due && <DueLine due={c.due} assigned={c.assigned} paidSoFar={Math.max(0, -c.activity)} />}
                      {c.due && c.assigned > 0 && -c.activity >= c.assigned && c.available > 0 && (
                        <span className="small block muted">Paid in full · {formatMilliunits(c.available)} left over is yours to use</span>
                      )}
                      {subline?.(c)}
                      <CategoryNote c={c} />
                    </span>
                    <span className="cat-assigned">
                      <span className="sr-only">Assigned </span>
                      {formatMilliunits(c.assigned)}
                    </span>
                    {show && (
                      <span className="cat-activity">
                        <span className="sr-only">Activity </span>
                        {formatMilliunits(c.activity)}
                      </span>
                    )}
                    <span className="cat-available">
                      <span className="sr-only">Available </span>
                      <span className={availableClass(c.available, c)}>{formatMilliunits(c.available)}</span>
                    </span>
                  </button>
                  {rowExtra?.(c)}
                </li>
              ))}
              <li className="cat-cols cat-total">
                <span>Total</span>
                <span className="cat-assigned">{formatMilliunits(assignedTotal)}</span>
                {show && <span className="cat-activity">{formatMilliunits(activityTotal)}</span>}
                <span className="cat-available">{formatMilliunits(total)}</span>
              </li>
            </ul>
          </section>
        );
      })}
    </>
  );
}

/** "Usually the 15th · paid 15 Dec" under a bill category. */
function DueLine({ due, assigned, paidSoFar }: { due: NonNullable<CategoryView["due"]>; assigned: number; paidSoFar: number }) {
  // What's assigned is the whole bill: a part payment leaves the rest to come.
  if (assigned > 0 && paidSoFar > 0 && paidSoFar < assigned) {
    return (
      <span className="small block warn-text">
        {formatMilliunits(paidSoFar)} of {formatMilliunits(assigned)} paid · {formatMilliunits(assigned - paidSoFar)} still to come
      </span>
    );
  }
  if (due.noSetDay) {
    return <span className="small block muted">No set day{due.paidOn ? ` · paid ${formatShort(due.paidOn)}` : ""}</span>;
  }
  const on = `${due.guessed ? "Usually the" : "On the"} ${ordinal(due.day)}`;
  if (due.paidOn) return <span className="small block ok-note">{on} · paid {formatShort(due.paidOn)}</span>;
  if (due.late) return <span className="small block warn-text">Due {formatDay(due.expected)} · not paid yet</span>;
  return <span className="small block muted">{on} · next {formatDay(due.expected)}</span>;
}

/** Payday: assign the plan you made for this month in one tap. */
function PlanBanner({ periodKey, plan, readyToAssign }: { periodKey: string; plan: { total: number; count: number }; readyToAssign: number }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const go = (fn: () => ReturnType<typeof applyPlan>) => start(async () => {
    const r = await fn();
    if (!r.ok) setError(r.error);
  });
  return (
    <section className="card pad plan-banner" aria-live="polite">
      <strong>You planned {formatMilliunits(plan.total)} for this month</strong>
      <span className="small muted">
        Across {plan.count} {plan.count === 1 ? "category" : "categories"}. Assigning sets each one to its planned amount.
        {plan.total > readyToAssign && readyToAssign >= 0 && ` That's ${formatMilliunits(plan.total - readyToAssign)} more than Ready to Assign has now (has your pay come in?).`}
      </span>
      <div className="inline-form">
        <button type="button" className="btn btn-primary btn-small" disabled={pending} onClick={() => go(() => applyPlan(periodKey))}>
          {pending ? "Assigning…" : "Assign as planned"}
        </button>
        <Link href={`/budget?view=plan&p=${periodKey}`} className="btn btn-small btn-ghost">See plan</Link>
        <button type="button" className="btn btn-small btn-ghost" disabled={pending} onClick={() => go(() => dismissPlan(periodKey))}>Not now</button>
      </div>
      {error && <p className="error-text small" role="alert">{error}</p>}
    </section>
  );
}
