import { keysBetween, periodFor, type PayConfig, type PayPeriod } from "@/lib/dates/pay-period";
import { formatShort, parseIso } from "@/lib/dates/iso";
import { formatMilliunits } from "@/lib/money";
import type { AppCategory } from "./categories";
import type { PeriodBudget } from "./compute";
import { targetStatus, type TargetStatus } from "./targets";

export interface CategoryTarget extends TargetStatus {
  label: string;
}

export function describeTarget(c: AppCategory): string {
  const amount = formatMilliunits(c.target_amount ?? 0);
  if (c.target_type === "set_aside") return `Set aside ${amount} each pay period`;
  if (c.target_type === "refill") return `Refill up to ${amount}`;
  const d = c.target_date ? parseIso(c.target_date) : null;
  const when = d ? `${formatShort(c.target_date!)} ${d.getUTCFullYear()}` : "";
  return `Have ${amount} by ${when}`;
}

/** Target status for every category with a target, for one pay period. */
export function targetStatuses(
  categories: AppCategory[],
  budget: PeriodBudget,
  period: PayPeriod,
  payConfig: PayConfig,
): Map<string, CategoryTarget> {
  const out = new Map<string, CategoryTarget>();
  for (const c of categories) {
    if (!c.target_type || c.target_amount == null) continue;
    const cp = budget.categories.get(c.id);
    if (!cp) continue;
    let periodsLeft = 1;
    if (c.target_type === "by_date" && c.target_date && c.target_date >= period.start) {
      periodsLeft = keysBetween(period.key, periodFor(c.target_date, payConfig).key).length;
    }
    const status = targetStatus(
      { type: c.target_type, amount: c.target_amount, date: c.target_date },
      cp,
      periodsLeft,
    );
    out.set(c.id, { ...status, label: describeTarget(c) });
  }
  return out;
}
