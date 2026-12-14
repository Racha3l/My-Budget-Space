import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";
import { loadBills } from "@/lib/bills/load";
import { addDays, formatDay, formatShort, todayInLondon } from "@/lib/dates/iso";
import { categoryDue } from "@/lib/bills/category-due";
import { paymentDatesByCategory } from "@/lib/bills/category-payments";
import { formatMilliunits } from "@/lib/money";
import { ViewToggle } from "./ViewToggle";
import { SkipBillButton } from "./SkipBillButton";
import { AddBillButton, BillEditButton, ShowAgainButton } from "./BillEditor";
import { CategorySection } from "./CategorySection";
import { AddCategoriesButton } from "./AddCategoriesButton";
import { groupsIn, loadBudgetViews } from "@/lib/budget/views";

/** Money going out of the Bills account in a pay period: paid, and still to come. */
export async function BillsPage({ db, periodKey }: { db: SupabaseClient; periodKey?: string }) {
  const data = await loadBills(db, periodKey);
  if (!data.ready) {
    return (
      <>
        <ViewToggle view="bills" />
        <section className="card pad stack">
          <h2>Choose your Bills account</h2>
          <p className="muted">
            Pick it in <Link href="/settings" className="link">Settings</Link> to see what comes out of it each pay period.
          </p>
        </section>
      </>
    );
  }

  const { period, standingOrder: so } = data;
  // Categories you've put in Bills (only once your budget has started).
  const views = await loadBudgetViews(db, data.key);
  const inBudget = views.period.key === data.key;
  const billGroupsRaw = inBudget ? groupsIn(views.groups, "bills") : [];
  // When each bill category goes out: your day, or the day of its last payment.
  const billIds = billGroupsRaw.flatMap((g) => g.categories.map((c) => c.id));
  const dates = await paymentDatesByCategory(db, views.ctx.categories, views.ctx.settings.rta_ynab_category_id, billIds, addDays(period.start, -100));
  const today = todayInLondon();
  const billGroups = billGroupsRaw.map((g) => ({
    ...g,
    categories: g.categories
      .map((c) => ({ ...c, due: categoryDue(dates.get(c.id) ?? [], c.dueDay ?? null, period, today) }))
      .sort((a, b) => (a.due?.expected ?? "9999").localeCompare(b.due?.expected ?? "9999")),
  }));
  const range = `${formatShort(period.start)} – ${formatShort(period.end)}`;
  const spare = data.balance === null ? null : data.balance - data.upcomingTotal;
  const href = (k: string) => `/budget?view=bills&p=${k}`;
  const upcomingBills = data.upcoming.filter((u) => u.kind === "bill");
  const regular = data.upcoming.filter((u) => u.kind === "regular");

  return (
    <>
      <ViewToggle view="bills" />
      <header className="page-header period-nav">
        <Link href={href(data.prevKey)} className="icon-btn" aria-label="Previous pay period">‹</Link>
        <div className="period-title">
          <h1>{range}</h1>
          {data.isCurrent ? <span className="muted small">This pay period</span> : (
            <Link href="/budget?view=bills" className="small link">Back to this pay period</Link>
          )}
        </div>
        {data.nextKey
          ? <Link href={href(data.nextKey)} className="icon-btn" aria-label="Next pay period">›</Link>
          : <span className="icon-btn disabled" aria-hidden>›</span>}
      </header>

      <section className="card pad stack">
        <span className="muted small">Going out of {data.accountName}</span>
        <dl className="stats">
          <div><dt>{data.isFuture ? "Expected" : "Paid so far"}</dt><dd>{formatMilliunits(data.isFuture ? data.upcomingTotal : data.paidTotal)}</dd></div>
          {!data.isFuture && <div><dt>Still to come</dt><dd>{formatMilliunits(data.upcomingTotal)}</dd></div>}
          {!data.isFuture && <div><dt>Total this pay period</dt><dd>{formatMilliunits(data.paidTotal + data.upcomingTotal)}</dd></div>}
          {data.balance !== null && <div><dt>In {data.accountName} now</dt><dd>{formatMilliunits(data.balance)}</dd></div>}
        </dl>
        {spare !== null && data.upcomingTotal > 0 && (
          spare >= 0
            ? <p className="ok-note small" role="status">Enough to cover what&rsquo;s still to come, with {formatMilliunits(spare)} spare.</p>
            : <p className="error-text small" role="alert">{formatMilliunits(-spare)} short of what&rsquo;s still to come. Move money into {data.accountName}.</p>
        )}
      </section>

      {inBudget && (
        <>
          <h2 className="section-title">Bill categories</h2>
          {billGroups.length > 0 ? (
            <>
              <p className="muted small scope-note">Sorted by the day they go out. Tap one to assign money or set its day. ✕ takes it out of Bills.</p>
              <CategorySection groups={billGroups} all={views.all} periodKey={data.key} readyToAssign={views.budget.readyToAssign} removeFromBills />
            </>
          ) : <p className="muted small">No categories in Bills yet.</p>}
          <div className="tools-row"><AddCategoriesButton home="bills" choices={views.choices} /></div>
        </>
      )}

      {(upcomingBills.length > 0 || so.left.length > 0) && (
        <>
          <h2 className="section-title">{data.isFuture ? "Expected to go out" : "Still to come"}</h2>
          <ul className="card list">
            {so.left.length > 0 && so.amount > 0 && (
              <li className="row-link">
                <span className="stack-tight">
                  <span>Weekly standing order × {so.left.length}</span>
                  <span className="muted small">{so.left.map(formatShort).join(", ")} · {formatMilliunits(so.amount)} each</span>
                </span>
                <span className="money">{formatMilliunits(so.left.length * so.amount)}</span>
              </li>
            )}
            {upcomingBills.map((u) => (
              <li key={u.key} className="row-link">
                <span className="stack-tight">
                  <span>{u.label}</span>
                  <span className={`small ${u.late ? "warn-text" : "muted"}`}>
                    {u.late ? `Expected ${formatDay(u.expected)}, not seen yet` : `${formatDay(u.expected)}`}
                    {u.category ? ` · ${u.category}` : ""}
                    {u.manual ? " · Added by you" : u.edited ? " · Edited" : ""}
                  </span>
                </span>
                <span className="row-end">
                  <span className="money">{formatMilliunits(u.amount)}</span>
                  <SkipBillButton period={data.key} billKey={u.key} label={u.label} />
                  <BillEditButton period={data.key} bill={{ key: u.key, label: u.label, kind: "bill", amount: u.amount, dayOfMonth: u.dayOfMonth, manual: u.manual, edited: u.edited }} />
                </span>
              </li>
            ))}
          </ul>
        </>
      )}

      {regular.length > 0 && (
        <>
          <h2 className="section-title">Regular spending still to come</h2>
          <ul className="card list">
            {regular.map((u) => (
              <li key={u.key} className="row-link">
                <span className="stack-tight">
                  <span>{u.label}</span>
                  <span className="muted small">
                    Usually {formatMilliunits(u.typical!)} a pay period{u.paidSoFar ? `, ${formatMilliunits(u.paidSoFar)} so far` : ""}
                    {u.category ? ` · ${u.category}` : ""}
                  </span>
                </span>
                <span className="row-end">
                  <span className="money">{formatMilliunits(u.amount)}</span>
                  <SkipBillButton period={data.key} billKey={u.key} label={u.label} />
                  <BillEditButton period={data.key} bill={{ key: u.key, label: u.label, kind: "regular", edited: u.edited }} />
                </span>
              </li>
            ))}
          </ul>
        </>
      )}

      {data.skipped.length > 0 && (
        <>
          <h2 className="section-title">Skipped this pay period</h2>
          <ul className="card list">
            {data.skipped.map((s) => (
              <li key={s.key} className="row-link">
                <span className="stack-tight">
                  <span>{s.label}</span>
                  <span className="muted small">Not counted in &ldquo;Still to come&rdquo;</span>
                </span>
                <span className="row-end">
                  {s.amount !== null && <span className="money muted strike">{formatMilliunits(s.amount)}</span>}
                  <SkipBillButton period={data.key} billKey={s.key} label={s.label} skipped />
                </span>
              </li>
            ))}
          </ul>
        </>
      )}

      {!data.isFuture && (
        <>
          <h2 className="section-title">{data.isCurrent ? "Already gone out" : "Went out"}</h2>
          {data.paid.length === 0 && so.paid.length === 0 ? (
            <p className="card pad muted">Nothing has gone out of {data.accountName} yet this pay period.</p>
          ) : (
            <ul className="card list">
              {so.paid.length > 0 && (
                <li className="row-link">
                  <span className="stack-tight">
                    <span>Weekly standing order × {so.paid.length}</span>
                    <span className="muted small">{so.paid.map((s) => formatShort(s.date)).join(", ")}</span>
                  </span>
                  <span className="money">{formatMilliunits(so.paid.reduce((n, s) => n + s.amount, 0))}</span>
                </li>
              )}
              {data.paid.map((b) => (
                <li key={b.id} className="bill-row">
                  <Link href={`/transactions/${b.id}`} className="row-link">
                    <span className="stack-tight">
                      <span>{b.label}</span>
                      <span className="muted small">{formatDay(b.date)}{b.category ? ` · ${b.category}` : ""}</span>
                    </span>
                    <span className="money">{formatMilliunits(b.amount)}</span>
                  </Link>
                  <BillEditButton bill={{ key: b.key, label: b.label, kind: "paid" }} />
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {(data.notBills.length > 0 || data.hidden.length > 0) && (
        <>
          <h2 className="section-title">Not bills</h2>
          <ul className="card list">
            {data.notBills.map((b) => (
              <li key={b.id}>
                <Link href={`/transactions/${b.id}`} className="row-link">
                  <span className="stack-tight">
                    <span>{b.label}</span>
                    <span className="muted small">{formatShort(b.date)} · went out of {data.accountName}, not counted above</span>
                  </span>
                  <span className="money muted">{formatMilliunits(b.amount)}</span>
                </Link>
              </li>
            ))}
            {data.hidden.map((h) => (
              <li key={h.key} className="row-link">
                <span className="stack-tight">
                  <span>{h.label}</span>
                  <span className="muted small">Marked &ldquo;not a bill&rdquo;</span>
                </span>
                <ShowAgainButton billKey={h.key} label={h.label} />
              </li>
            ))}
          </ul>
        </>
      )}

      <div className="tools-row">
        <AddBillButton />
      </div>

      <p className="muted small">
        &ldquo;Still to come&rdquo; is an estimate from anything that went out of {data.accountName} in at
        least two of the last three pay periods. Bills are expected on the same day after payday as last
        time, for the same amount. Regular spending (3 or more payments a pay period) is expected to add up
        to last pay period&rsquo;s total. One-off payments aren&rsquo;t predicted. Tap Skip on anything
        you won&rsquo;t pay this pay period, or Edit to change a bill&rsquo;s name, amount or day, or to
        take something that isn&rsquo;t a bill out of Bills for good.
      </p>
    </>
  );
}
