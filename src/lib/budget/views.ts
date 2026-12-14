import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { loadBudget } from "./load";
import { targetStatuses } from "./target-status";
import { milliunitsToInput } from "@/lib/money";
import type { AppCategory } from "./categories";
import type { BudgetGroupView, CategoryView } from "@/app/(app)/budget/BudgetView";
import { groupsIn, type CategoryHome } from "./homes";

export function homeOf(c: Pick<AppCategory, "weekly" | "bills">): CategoryHome {
  return c.weekly ? "week" : c.bills ? "bills" : "period";
}

/**
 * Loads a pay period's budget and turns every visible category into the rows
 * the budget screens show (grouped, with targets and card balances).
 */
export async function loadBudgetViews(db: SupabaseClient, periodKey?: string) {
  const loaded = await loadBudget(db, periodKey);
  const { ctx, period, budget, cards } = loaded;
  const targets = targetStatuses(ctx.categories, budget, period, ctx.payConfig);
  const isCurrent = period.key === ctx.current.key;

  const groups: BudgetGroupView[] = ctx.groups
    .filter((g) => !g.hidden)
    .map((g) => ({
      id: g.id,
      name: g.name,
      categories: ctx.categories
        .filter((c) => c.group_id === g.id && !c.hidden)
        .map((c): CategoryView => {
          const cp = budget.categories.get(c.id)!;
          const card = cards.find((k) => k.paymentCategoryId === c.id);
          return {
            id: c.id,
            name: c.name,
            groupId: g.id,
            groupName: g.name,
            ...cp,
            home: homeOf(c),
            dueDay: c.due_day,
            // Credit card payment categories stay in the pay period view.
            movable: !c.credit_card_account_id,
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

  // For "+ Add categories": every visible category except card payments.
  const choices = groups.flatMap((g) =>
    g.categories.filter((c) => c.movable !== false).map((c) => ({ id: c.id, name: c.name, group: g.name, home: c.home ?? "period" as CategoryHome })));
  return { ...loaded, targets, groups, all: groups.flatMap((g) => g.categories), choices };
}

export { groupsIn };
