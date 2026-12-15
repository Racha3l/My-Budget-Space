import type { PeriodBudget } from "./compute";

export interface YnabMonthFigures {
  income: number;
  to_be_budgeted: number;
}
export interface YnabCategoryFigures {
  budgeted: number;
  activity: number;
  balance: number;
}

/**
 * YNAB is in charge: replaces the app's own figures with YNAB's for every
 * category linked to YNAB, and Ready to Assign with YNAB's. Categories YNAB
 * has no figures for keep the app's. Pure, so it's easy to test.
 */
export function applyYnabFigures(
  budget: PeriodBudget,
  linked: Map<string, string>, // app category id → YNAB category id
  month: YnabMonthFigures | null,
  figures: Map<string, YnabCategoryFigures>, // YNAB category id → figures
  assignedInFuture: number | null,
): PeriodBudget {
  if (!month) return budget;
  let assignedTotal = 0, activityTotal = 0, availableTotal = 0;
  const categories = new Map(budget.categories);
  for (const [id, cp] of categories) {
    const f = figures.get(linked.get(id) ?? "");
    const next = f
      ? {
          carried: f.balance - f.budgeted - f.activity,
          assigned: f.budgeted,
          activity: f.activity,
          available: f.balance,
          creditOverspent: f.balance < 0 ? Math.min(cp.creditOverspent, -f.balance) : 0,
        }
      : cp;
    categories.set(id, next);
    assignedTotal += next.assigned;
    activityTotal += next.activity;
    availableTotal += next.available;
  }
  return {
    ...budget,
    categories,
    assignedTotal,
    activityTotal,
    availableTotal,
    income: month.income,
    readyToAssign: month.to_be_budgeted,
    assignedInFuture: assignedInFuture ?? budget.assignedInFuture,
  };
}
