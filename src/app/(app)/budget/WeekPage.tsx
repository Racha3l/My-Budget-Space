import Link from "next/link";
import { TransactionList } from "@/components/TransactionList";
import { getTransactions } from "@/lib/data";
import { loadBudgetViews } from "@/lib/budget/views";
import { loadWeek } from "@/lib/weeks/load";
import { addDays, formatShort } from "@/lib/dates/iso";
import { loadCardWeeks } from "@/lib/weeks/cards";
import { loadPayeeRules } from "@/lib/payee-rules/load";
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

  const { week, periodWeeks } = data;
  // Category balances come from the month this week belongs to.
  const { budget, all, choices, groups, ctx } = await loadBudgetViews(db, periodWeeks.period.key);
  // Credit card spending this week and the three before.
  const cardWeekStarts = [0, 1, 2, 3].map((n) => addDays(week.start, -7 * n));
  const cards = await loadCardWeeks(db, cardWeekStarts);
  const [{ rows }, rules] = await Promise.all([
    getTransactions(db, { ids: data.transactionIds, limit: 500 }),
    loadPayeeRules(db, ctx.categories),
  ]);
  // Every category, for changing a transaction's category from this list.
  const pickChoices = groups.flatMap((g) => g.categories.map((c) => ({ id: c.id, name: c.name, group: g.name })));

  // Each weekly category's share of this week, worked out from the month's figures.
  const shares = new Map(week.categories.map((c) => [c.id, c]));
  const categories = all
    .filter((c) => c.home === "week")
    .map((c) => {
      const s = shares.get(c.id);
      const spentThisWeek = data.byCategory.get(c.id) ?? 0;
      return {
        ...c,
        spentThisWeek,
        perWeek: s?.perWeek ?? 0,
        leftThisWeek: s?.left ?? -spentThisWeek,
        leftForMonth: (s?.leftForMonth ?? c.available) - spentThisWeek,
      };
    });
  const uncategorisedSpent = data.byCategory.get("uncategorised") ?? 0;
  const allCategories = all;

  return (
    <WeekView
      week={{
        start: week.start,
        label: `${formatShort(week.start)} – ${formatShort(week.end)}`,
        allowance: week.allowance,
        uncapped: week.uncapped,
        max: week.max,
        spent: week.spent,
        left: week.left,
        leftForMonth: week.leftForMonth - week.spent,
        weeksLeft: week.weeksLeft,
      }}
      isCurrentWeek={data.isCurrentWeek}
      pace={data.pace}
      prevStart={data.prevStart}
      nextStart={data.nextStart}
      periodKey={periodWeeks.period.key}
      periodLabel={`${formatShort(periodWeeks.period.start)} – ${formatShort(periodWeeks.period.end)}`}
      standingOrderDays={periodWeeks.standingOrderDays.map(formatShort)}
      standingOrder={periodWeeks.standingOrder}
      maxInfo={{ auto: periodWeeks.maxIsAuto, monthMoney: periodWeeks.monthMoney, weeks: periodWeeks.standingOrderDays.length }}
      categories={categories}
      allCategories={allCategories}
      uncategorisedSpent={uncategorisedSpent}
      readyToAssign={budget.readyToAssign}
      choices={choices}
      cards={cards.map((c) => ({
        ...c,
        weeks: cardWeekStarts.map((start, i) => ({ start, label: formatShort(start), spent: c.spent[i] })),
      }))}
    >
      <TransactionList rows={rows} showAccount editing={{ choices: pickChoices, rules }} />
    </WeekView>
  );
}
