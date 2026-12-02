import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { loadBudget } from "@/lib/budget/load";
import { loadPeriodWeeks } from "./load";

/** What happened in a pay period: spent, left, and weeks kept within budget. */
export async function loadPeriodSummary(db: SupabaseClient, periodKey: string) {
  const [{ budget, period, ctx }, weeks] = await Promise.all([
    loadBudget(db, periodKey),
    loadPeriodWeeks(db, periodKey),
  ]);
  // Only weeks that have begun count towards "weeks within budget".
  const started = "weeks" in weeks ? weeks.weeks.filter((w) => w.start <= ctx.today) : null;
  const byCategory = ctx.categories
    .map((c) => ({ name: c.name, spent: -(budget.categories.get(c.id)?.activity ?? 0) }))
    .filter((c) => c.spent > 0)
    .sort((a, b) => b.spent - a.spent);
  return {
    period,
    spent: -budget.activityTotal,
    left: budget.availableTotal,
    byCategory,
    weeks: started,
    withinBudget: started ? started.filter((w) => w.left >= 0).length : null,
  };
}
