import Link from "next/link";
import { requireUser } from "@/lib/supabase/server";
import { loadBudget } from "@/lib/budget/load";
import { compareKeys, shiftKey } from "@/lib/dates/pay-period";
import { formatShort } from "@/lib/dates/iso";
import { BudgetView, type BudgetGroupView } from "./BudgetView";
import { ImportButton } from "./ImportButton";
import { WeekPage } from "./WeekPage";
import { standingOrderDays, weeklyAllowance } from "@/lib/weeks/weeks";

export const metadata = { title: "Budget" };

export default async function BudgetPage({
  searchParams,
}: {
  searchParams: Promise<{ p?: string; view?: string; w?: string }>;
}) {
  const { p, view, w } = await searchParams;
  const { supabase } = await requireUser();
  if (view === "week") return <WeekPage db={supabase} start={w} />;
  const { ctx, period, budget, uncategorised } = await loadBudget(supabase, p);

  if (ctx.categories.length === 0) {
    return (
      <>
        <header className="page-header"><h1>Budget</h1></header>
        <section className="card pad stack">
          <h2>Set up your budget</h2>
          <p className="muted">
            Copy your category groups and categories from YNAB to get started. Your
            YNAB assigned amounts aren&rsquo;t copied: you assign money here, per pay period.
          </p>
          <ImportButton label="Copy categories from YNAB" />
          <Link href="/budget/categories" className="btn">Or create them yourself</Link>
        </section>
      </>
    );
  }

  const groups: BudgetGroupView[] = ctx.groups
    .filter((g) => !g.hidden)
    .map((g) => ({
      id: g.id,
      name: g.name,
      categories: ctx.categories
        .filter((c) => c.group_id === g.id && !c.hidden)
        .map((c) => ({ id: c.id, name: c.name, ...budget.categories.get(c.id)! })),
    }))
    .filter((g) => g.categories.length > 0);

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
      overspentLastPeriod={budget.overspentLastPeriod}
      assignedInFuture={budget.assignedInFuture}
      groups={groups}
      uncategorised={uncategorised}
      weekly={
        weeklyIds.length && weekday != null
          ? {
              spendingMoney,
              allowance: weeklyAllowance(spendingMoney),
              standingOrderDays: standingOrderDays(period, weekday).map(formatShort),
            }
          : null
      }
    />
  );
}
