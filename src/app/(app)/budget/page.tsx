import Link from "next/link";
import { requireUser } from "@/lib/supabase/server";
import { loadBudget } from "@/lib/budget/load";
import { compareKeys, shiftKey } from "@/lib/dates/pay-period";
import { formatShort } from "@/lib/dates/iso";
import { BudgetView, type BudgetGroupView } from "./BudgetView";
import { ImportButton } from "./ImportButton";
import { WeekPage } from "./WeekPage";
import { BillsPage } from "./BillsPage";
import { standingOrderDays, weeklyAllowance } from "@/lib/weeks/weeks";
import { targetStatuses } from "@/lib/budget/target-status";
import { milliunitsToInput } from "@/lib/money";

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
  const { ctx, period, budget, uncategorised, cards } = await loadBudget(supabase, p);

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

  const targets = targetStatuses(ctx.categories, budget, period, ctx.payConfig);
  const isCurrent = period.key === ctx.current.key;
  const groups: BudgetGroupView[] = ctx.groups
    .filter((g) => !g.hidden)
    .map((g) => ({
      id: g.id,
      name: g.name,
      categories: ctx.categories
        .filter((c) => c.group_id === g.id && !c.hidden)
        .map((c) => {
          const cp = budget.categories.get(c.id)!;
          const card = cards.find((k) => k.paymentCategoryId === c.id);
          return {
            id: c.id,
            name: c.name,
            ...cp,
            target: targets.get(c.id) ?? null,
            targetSettings: c.target_type
              ? { type: c.target_type, amount: milliunitsToInput(c.target_amount ?? 0), date: c.target_date ?? "" }
              : null,
            // Only meaningful for today's balance, so only shown in the current period.
            card: card && isCurrent
              ? { balance: card.balance, uncovered: Math.max(0, -card.balance - cp.available) }
              : null,
          };
        }),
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
      targetsUnderfunded={[...targets.values()].reduce((n, t) => n + t.underfunded, 0)}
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
