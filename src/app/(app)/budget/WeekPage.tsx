import Link from "next/link";
import { TransactionList } from "@/components/TransactionList";
import { getTransactions } from "@/lib/data";
import { loadBudget } from "@/lib/budget/load";
import { loadWeek } from "@/lib/weeks/load";
import { formatShort } from "@/lib/dates/iso";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ViewToggle } from "./ViewToggle";
import { WeekView } from "./WeekView";

export async function WeekPage({ db, start }: { db: SupabaseClient; start?: string }) {
  const data = await loadWeek(db, start);
  if (!data.ready) {
    return (
      <>
        <ViewToggle view="week" />
        <section className="card pad stack">
          <h2>Set up your weekly view</h2>
          <ul className="setup-list">
            {data.missing.includes("weekday") && <li>Choose your <Link href="/settings" className="link">standing order day</Link>.</li>}
            {data.missing.includes("spending-account") && <li>Choose your <Link href="/settings" className="link">Spending account</Link>.</li>}
            {data.missing.includes("weekly-categories") && (
              <li>Mark your <Link href="/budget/categories" className="link">weekly spending categories</Link>.</li>
            )}
          </ul>
        </section>
      </>
    );
  }

  const { week, periodWeeks, ctx } = data;
  // Category balances come from the pay period this week belongs to.
  const { budget } = await loadBudget(db, periodWeeks.period.key);
  const { rows } = await getTransactions(db, { ids: data.transactionIds, limit: 500 });

  const weeklyCats = ctx.categories.filter((c) => c.weekly && !c.hidden);
  const categories = weeklyCats.map((c) => ({
    id: c.id,
    name: c.name,
    spentThisWeek: data.byCategory.get(c.id) ?? 0,
    ...budget.categories.get(c.id)!,
  }));
  const uncategorisedSpent = data.byCategory.get("uncategorised") ?? 0;
  const allCategories = ctx.categories
    .filter((c) => !c.hidden)
    .map((c) => ({ id: c.id, name: c.name, ...budget.categories.get(c.id)! }));

  return (
    <WeekView
      week={{
        start: week.start,
        label: `${formatShort(week.start)} – ${formatShort(week.end)}`,
        base: week.base,
        carried: week.carried,
        allowance: week.allowance,
        spent: week.spent,
        left: week.left,
      }}
      isCurrentWeek={data.isCurrentWeek}
      pace={data.pace}
      prevStart={data.prevStart}
      nextStart={data.nextStart}
      periodKey={periodWeeks.period.key}
      periodLabel={`${formatShort(periodWeeks.period.start)} – ${formatShort(periodWeeks.period.end)}`}
      standingOrderDays={periodWeeks.standingOrderDays.map(formatShort)}
      periodAllowance={periodWeeks.allowance}
      categories={categories}
      allCategories={allCategories}
      uncategorisedSpent={uncategorisedSpent}
      readyToAssign={budget.readyToAssign}
    >
      <TransactionList rows={rows} showAccount />
    </WeekView>
  );
}
