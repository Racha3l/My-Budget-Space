import Link from "next/link";
import { requireUser } from "@/lib/supabase/server";
import { loadBudgetViews } from "@/lib/budget/views";
import { compareKeys, payCycle, shiftKey } from "@/lib/dates/pay-period";
import { formatShort } from "@/lib/dates/iso";
import { BudgetView } from "./BudgetView";
import { ImportButton } from "./ImportButton";
import { WeekPage } from "./WeekPage";
import { BillsPage } from "./BillsPage";
import { PlanPage } from "./PlanPage";
import { standingOrderDays, weeklyStandingOrder } from "@/lib/weeks/weeks";

export const metadata = { title: "Budget" };

export default async function BudgetPage({
  searchParams,
}: {
  searchParams: Promise<{ p?: string; view?: string; w?: string }>;
}) {
  const { p, view, w } = await searchParams;
  const { supabase } = await requireUser();
  if (view === "week") return <WeekPage db={supabase} start={w} />;
  if (view === "bills") return <BillsPage db={supabase} periodKey={p} />;
  if (view === "plan") return <PlanPage db={supabase} periodKey={p} />;
  const { ctx, period, budget, uncategorised, targets, groups, all } = await loadBudgetViews(supabase, p);
  // Months that haven't started are planned on the Plan tab.
  if (compareKeys(period.key, ctx.current.key) > 0) return <PlanPage db={supabase} periodKey={period.key} />;

  // Payday: offer to assign this month's plan, if you made one.
  const [{ data: plan }, { data: planRows }] = await Promise.all([
    supabase.from("pay_plans").select("applied_at").eq("period_key", period.key).maybeSingle(),
    supabase.from("plan_amounts").select("amount").eq("period_key", period.key),
  ]);
  const planTotal = (planRows ?? []).reduce((n, r) => n + Number(r.amount), 0);
  const pendingPlan = period.key === ctx.current.key && planTotal > 0 && !plan?.applied_at
    ? { total: planTotal, count: (planRows ?? []).length } : null;

  if (ctx.categories.length === 0) {
    return (
      <>
        <header className="page-header"><h1>Budget</h1></header>
        <section className="card pad stack">
          <h2>Set up your budget</h2>
          <p className="muted">
            Copy your category groups and categories from YNAB to get started. Your
            assigned amounts come from YNAB, and anything you assign here changes YNAB too.
          </p>
          <ImportButton label="Copy categories from YNAB" />
          <Link href="/budget/categories" className="btn">Or create them yourself</Link>
        </section>
      </>
    );
  }

  const prev = shiftKey(period.key, -1);
  const weeklyIds = ctx.categories.filter((c) => c.weekly).map((c) => c.id);
  const spendingMoney = weeklyIds.reduce((n, id) => n + (budget.categories.get(id)?.assigned ?? 0), 0);
  const weekday = ctx.settings.standing_order_weekday;
  return (
    <BudgetView
      period={{
        key: period.key,
        label: `${formatShort(period.start)} – ${formatShort(period.end)}`,
        prevKey: compareKeys(prev, ctx.startKey) >= 0 ? prev : null,
        nextKey: shiftKey(period.key, 1),
        isCurrent: period.key === ctx.current.key,
        currentKey: ctx.current.key,
      }}
      readyToAssign={budget.readyToAssign}
      showActivity={ctx.settings.show_activity}
      pendingPlan={pendingPlan}
      targetsUnderfunded={[...targets.values()].reduce((n, t) => n + t.underfunded, 0)}
      overspentLastPeriod={budget.overspentLastPeriod}
      assignedInFuture={budget.assignedInFuture}
      groups={groups}
      all={all}
      uncategorised={uncategorised}
      weekly={
        weeklyIds.length && weekday != null
          ? {
              spendingMoney,
              // The month's spending money lasts from its payday to the next.
              allowance: weeklyStandingOrder(spendingMoney, standingOrderDays(payCycle(period.key, ctx.payConfig), weekday).length, ctx.settings.weekly_max),
              standingOrderDays: standingOrderDays(payCycle(period.key, ctx.payConfig), weekday).map(formatShort),
            }
          : null
      }
    />
  );
}
