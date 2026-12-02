"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Money } from "@/components/Money";
import { formatMilliunits } from "@/lib/money";
import { CategorySheet } from "./CategorySheet";
import { ViewToggle } from "./ViewToggle";

export interface CategoryView {
  id: string;
  name: string;
  carried: number;
  assigned: number;
  activity: number;
  available: number;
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

export function availableClass(v: number) {
  return v < 0 ? "pill neg" : v > 0 ? "pill pos" : "pill zero";
}

export function BudgetView(props: {
  period: PeriodView;
  readyToAssign: number;
  overspentLastPeriod: number;
  assignedInFuture: number;
  groups: BudgetGroupView[];
  uncategorised: { count: number; amount: number };
  weekly: { spendingMoney: number; allowance: number; standingOrderDays: string[] } | null;
}) {
  const { period, readyToAssign, groups, uncategorised } = props;
  const [openId, setOpenId] = useState<string | null>(null);
  const all = useMemo(() => groups.flatMap((g) => g.categories), [groups]);
  const overspent = all.filter((c) => c.available < 0);
  const open = all.find((c) => c.id === openId) ?? null;

  const rtaClass = readyToAssign > 0 ? "rta pos" : readyToAssign < 0 ? "rta neg" : "rta zero";

  return (
    <>
      <ViewToggle view="period" />
      <header className="page-header period-nav">
        {period.prevKey ? (
          <Link href={`/budget?p=${period.prevKey}`} className="icon-btn" aria-label="Previous pay period">‹</Link>
        ) : <span className="icon-btn disabled" aria-hidden>‹</span>}
        <div className="period-title">
          <h1>{period.label}</h1>
          {!period.isCurrent && (
            <Link href={`/budget?p=${period.currentKey}`} className="small link">Back to this pay period</Link>
          )}
          {period.isCurrent && <span className="muted small">This pay period</span>}
        </div>
        <Link href={`/budget?p=${period.nextKey}`} className="icon-btn" aria-label="Next pay period">›</Link>
      </header>

      <section className={rtaClass} aria-live="polite">
        <span className="rta-amount">{formatMilliunits(readyToAssign)}</span>
        <span className="rta-label">
          {readyToAssign > 0 && "Ready to Assign: tap a category to give it a job"}
          {readyToAssign === 0 && "All money assigned"}
          {readyToAssign < 0 && "Assigned more than you have: take money back from a category"}
        </span>
        {(props.overspentLastPeriod > 0 || props.assignedInFuture !== 0) && (
          <span className="rta-detail small">
            {props.overspentLastPeriod > 0 && <>Includes −{formatMilliunits(props.overspentLastPeriod)} overspent last period. </>}
            {props.assignedInFuture !== 0 && <>{formatMilliunits(props.assignedInFuture)} assigned in future periods.</>}
          </span>
        )}
      </section>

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
          <span className="muted small">Weekly spending money this pay period</span>
          <strong>
            {formatMilliunits(props.weekly.spendingMoney)} → {formatMilliunits(props.weekly.allowance)} a week
          </strong>
          <span className="muted small">
            {props.weekly.spendingMoney > 0
              ? `Set your standing order to ${formatMilliunits(props.weekly.allowance)}.`
              : "Assign money to your weekly categories to set this period's allowance."}
            {props.weekly.standingOrderDays.length === 5 &&
              ` This period has 5 standing orders (${props.weekly.standingOrderDays.join(", ")})` +
                (props.weekly.allowance > 0
                  ? `: keep an extra ${formatMilliunits(props.weekly.allowance)} in Bills.`
                  : ", so your Bills account will need an extra week's money.")}
          </span>
        </Link>
      )}

      {groups.map((g) => {
        const total = g.categories.reduce((n, c) => n + c.available, 0);
        return (
          <section key={g.id}>
            <h2 className="section-title split-row">
              <span>{g.name}</span>
              <span className="normal-case"><Money value={total} /></span>
            </h2>
            <ul className="card list">
              {g.categories.map((c) => (
                <li key={c.id}>
                  <button className="row-link cat-row" onClick={() => setOpenId(c.id)}>
                    <span className="cat-name">
                      {c.name}
                      <span className="muted small block">
                        Assigned {formatMilliunits(c.assigned)}
                        {c.activity !== 0 && <> · Spent {formatMilliunits(-c.activity)}</>}
                      </span>
                    </span>
                    <span className={availableClass(c.available)}>{formatMilliunits(c.available)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        );
      })}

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
