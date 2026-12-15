import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";
import { loadBills } from "@/lib/bills/load";
import { addDays, formatDay, formatShort, todayInLondon } from "@/lib/dates/iso";
import { categoryDue } from "@/lib/bills/category-due";
import { billsFromAssigned } from "@/lib/bills/upcoming";
import { paymentDatesByCategory } from "@/lib/bills/category-payments";
import { formatMilliunits } from "@/lib/money";
import { ViewToggle } from "./ViewToggle";
import { SkipBillButton } from "./SkipBillButton";
import { AddBillButton, BillEditButton } from "./BillEditor";
import { CategorySection } from "./CategorySection";
import { AddCategoriesButton } from "./AddCategoriesButton";
import { PaymentCategoryButton, type PickCategory } from "./PaymentCategoryButton";
import { groupsIn, loadBudgetViews } from "@/lib/budget/views";
import { loadPayeeRules, type PayeeRules } from "@/lib/payee-rules/load";

/** Money going out of the Bills account in a month: paid, and still to come. */
export async function BillsPage({ db, periodKey }: { db: SupabaseClient; periodKey?: string }) {
  const data = await loadBills(db, periodKey);
  if (!data.ready) {
    return (
      <>
        <ViewToggle view="bills" />
        <section className="card pad stack">
          <h2>Choose your Bills account</h2>
          <p className="muted">
            Pick it in <Link href="/settings" className="link">Settings</Link> to see what comes out of it each month.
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
  const href = (k: string) => `/budget?view=bills&p=${k}`;
  // Every category, for changing a payment's category.
  const pickChoices: PickCategory[] = views.groups.flatMap((g) => g.categories.map((c) => ({ id: c.id, name: c.name, group: g.name })));
  // Your "always put this payee in this category" rules, by payee.
  const rules = await loadPayeeRules(db, views.ctx.categories);
  // What's assigned to a bill category is what the bill will be; once it's
  // paid, it's done (anything left over is yours to use).
  const billCats = billGroups.flatMap((g) => g.categories).map((c) => ({
    id: c.id, name: c.name, assigned: c.assigned,
    paidSoFar: Math.max(0, -c.activity),
    expected: c.due && !c.due.noSetDay ? c.due.expected : null,
    noSetDay: Boolean(c.due?.noSetDay),
  }));
  const skippedKeys = new Set(data.skipped.map((s) => s.key));
  const upcoming = billsFromAssigned(data.upcoming, billCats, (u) => rules.get(u.key)?.categoryId ?? u.categoryId, period, today)
    .filter((u) => !skippedKeys.has(u.key))
    .map((u) => ({ ...u, dayOfMonth: u.noSetDay ? 0 : Number(u.expected.slice(8, 10)) }));
  const upcomingTotal = upcoming.reduce((n, u) => n + u.amount, 0) + so.left.length * so.amount;
  const spare = data.balance === null ? null : data.balance - upcomingTotal;
  const upcomingBills = upcoming.filter((u) => u.kind === "bill");
  const regular = upcoming.filter((u) => u.kind === "regular");
  const hasPayments = upcomingBills.length > 0 || so.left.length > 0 || regular.length > 0 || data.skipped.length > 0
    || !data.isFuture || data.notBills.length > 0 || data.hidden.length > 0;

  return (
    <>
      <ViewToggle view="bills" />
      <header className="page-header period-nav">
        <Link href={href(data.prevKey)} className="icon-btn" aria-label="Previous month">‹</Link>
        <div className="period-title">
          <h1>{range}</h1>
          {data.isCurrent ? <span className="muted small">This month</span> : (
            <Link href="/budget?view=bills" className="small link">Back to this month</Link>
          )}
        </div>
        {data.nextKey
          ? <Link href={href(data.nextKey)} className="icon-btn" aria-label="Next month">›</Link>
          : <span className="icon-btn disabled" aria-hidden>›</span>}
      </header>

      <section className="card pad stack">
        <span className="muted small">Going out of {data.accountName}</span>
        <dl className="stats">
          <div><dt>{data.isFuture ? "Expected" : "Paid so far"}</dt><dd>{formatMilliunits(data.isFuture ? upcomingTotal : data.paidTotal)}</dd></div>
          {!data.isFuture && <div><dt>Still to come</dt><dd>{formatMilliunits(upcomingTotal)}</dd></div>}
          {!data.isFuture && <div><dt>Total this month</dt><dd>{formatMilliunits(data.paidTotal + upcomingTotal)}</dd></div>}
          {data.balance !== null && <div><dt>In {data.accountName} now</dt><dd>{formatMilliunits(data.balance)}</dd></div>}
        </dl>
        {spare !== null && upcomingTotal > 0 && (
          spare >= 0
            ? <p className="ok-note small" role="status">Enough to cover what&rsquo;s still to come, with {formatMilliunits(spare)} spare.</p>
            : <p className="error-text small" role="alert">{formatMilliunits(-spare)} short of what&rsquo;s still to come. Move money into {data.accountName}.</p>
        )}
      </section>

      {inBudget && (
        <>
          <h2 className="part-title">Bill categories</h2>
          <p className="muted small scope-note">
            Budget categories: where you set money aside for bills. Sorted by the day they go out. Tap one to assign
            money, set its day, rename it or move it to another group. ✕ takes it out of Bills.
          </p>
          {billGroups.length > 0 ? (
            <>
              <CategorySection groups={billGroups} all={views.all} periodKey={data.key} readyToAssign={views.budget.readyToAssign} removeFromBills showActivity={views.ctx.settings.show_activity} />
            </>
          ) : <p className="muted small">No categories in Bills yet.</p>}
          <div className="tools-row"><AddCategoriesButton home="bills" choices={views.choices} /></div>
        </>
      )}

      {hasPayments && (
        <>
          <h2 className="part-title">Payments from {data.accountName}</h2>
          <p className="muted small scope-note">
            The actual money going out of your bank account. Each payment is counted in a category: tap the
            category under a payment to change it.
          </p>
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
                    {u.noSetDay ? "No set day" : u.late ? `Expected ${formatDay(u.expected)}, not seen yet` : `${formatDay(u.expected)}`}
                    {u.fromAssigned && u.paidSoFar ? ` · ${formatMilliunits(u.paidSoFar)} of ${formatMilliunits(u.typical!)} paid` : ""}
                    {u.fromCategory ? " · assigned in Bill categories"
                      : u.fromAssigned ? ` · assigned in ${u.category}`
                      : u.category && !rules.has(u.key) ? ` · last time in ${u.category}` : ""}
                    {"manual" in u && u.manual ? " · Added by you" : "edited" in u && u.edited ? " · Edited" : ""}
                  </span>
                  {!u.fromCategory && <FutureCategory u={u} rules={rules} choices={pickChoices} />}
                </span>
                <span className="row-end">
                  <span className="money">{formatMilliunits(u.amount)}</span>
                  <SkipBillButton period={data.key} billKey={u.key} label={u.label} />
                  {!u.fromCategory && (
                    <BillEditButton period={data.key} bill={{ key: u.key, label: u.label, kind: "bill", amount: u.amount, dayOfMonth: u.dayOfMonth, manual: "manual" in u ? u.manual : undefined, edited: "edited" in u ? u.edited : undefined }} />
                  )}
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
                    Usually {formatMilliunits(u.typical!)} a month{u.paidSoFar ? `, ${formatMilliunits(u.paidSoFar)} so far` : ""}
                    {u.category && !rules.has(u.key) ? ` · in ${u.category}` : ""}
                  </span>
                  <FutureCategory u={u} rules={rules} choices={pickChoices} />
                </span>
                <span className="row-end">
                  <span className="money">{formatMilliunits(u.amount)}</span>
                  <SkipBillButton period={data.key} billKey={u.key} label={u.label} />
                  <BillEditButton period={data.key} bill={{ key: u.key, label: u.label, kind: "regular", edited: "edited" in u ? u.edited : undefined }} />
                </span>
              </li>
            ))}
          </ul>
        </>
      )}

      {data.skipped.length > 0 && (
        <>
          <h2 className="section-title">Skipped this month</h2>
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
            <p className="card pad muted">Nothing has gone out of {data.accountName} yet this month.</p>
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
                  <div className="pay-main">
                    <Link href={`/transactions/${b.id}`} className="row-link">
                      <span className="stack-tight">
                        <span>{b.label}</span>
                        <span className="muted small">{formatDay(b.date)}</span>
                      </span>
                      <span className="money">{formatMilliunits(b.amount)}</span>
                    </Link>
                    <PaymentCategory b={b} rules={rules} choices={pickChoices} />
                  </div>
                  <BillEditButton bill={{ key: b.key, label: b.label, kind: "paid" }} />
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      <div className="tools-row">
        <AddBillButton />
      </div>

      <p className="muted small">
        &ldquo;Still to come&rdquo; uses what you&rsquo;ve assigned to your bill categories: that&rsquo;s the
        amount each bill will be. Once a bill category has been paid this month it&rsquo;s done, and
        anything left over in it is yours to use. Other bills are estimated from anything that went out of
        {" "}{data.accountName} in at least two of the last three months, on the same day of the month as
        last time, for the same amount. Regular spending (3 or more payments a month) is expected to add up
        to last month&rsquo;s total. One-off payments aren&rsquo;t predicted. Tap Skip on anything
        you won&rsquo;t pay this month, or Edit to change a bill&rsquo;s name, amount or day, or to
        take something that isn&rsquo;t a bill out of Bills for good.
      </p>
    </>
  );
}

/** Under a payment: its category, as a button to change it (splits open the payment instead). */
function PaymentCategory({ b, rules, choices }: {
  b: { id: string; key: string; label: string; category: string | null; categoryEdit?: "id" | "split" | "none"; categoryId?: string };
  rules: Rules;
  choices: PickCategory[];
}) {
  const payeeKey = isPayeeKey(b.key) ? b.key : null;
  if (b.categoryEdit === "none") return <span className="pay-cat muted small">Transfer · no category needed</span>;
  if (b.categoryEdit === "split") {
    return <Link href={`/transactions/${b.id}`} className="pay-cat cat-chip">Split across categories <span aria-hidden>›</span></Link>;
  }
  return (
    <span className="pay-cat">
      <PaymentCategoryButton transactionId={b.id} payee={b.label} payeeKey={payeeKey} categoryId={b.categoryId ?? ""}
        categoryName={b.category} rule={payeeKey ? rules.get(payeeKey) ?? null : null} choices={choices} />
    </span>
  );
}

type Rules = PayeeRules;
const isPayeeKey = (k: string) => k.startsWith("payee:") || k.startsWith("import:");

/** Under a payment still to come: the category its payee always goes to, or a button to choose one. */
function FutureCategory({ u, rules, choices }: { u: { key: string; label: string }; rules: Rules; choices: PickCategory[] }) {
  if (!isPayeeKey(u.key)) return null;
  return (
    <span className="future-cat">
      <PaymentCategoryButton payee={u.label} payeeKey={u.key} categoryId="" categoryName={null}
        rule={rules.get(u.key) ?? null} choices={choices} />
    </span>
  );
}
