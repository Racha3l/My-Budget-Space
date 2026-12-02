/**
 * YNAB-style envelope maths, per pay period. Pure: no I/O, easy to test.
 *
 * For each category and period:
 *   available = carried + assigned + activity
 *   carried   = last period's available, if positive
 *
 * A negative available (overspending) does not roll over. As in YNAB, the
 * overspent amount is taken from Ready to Assign in the next period.
 *
 * Ready to Assign (for period P) =
 *     money in accounts at the budget start
 *   + income ("Ready to Assign" inflows) dated up to the end of P
 *   − everything assigned, in any period (future assignments included)
 *   − overspending from periods before P
 */

export type AmountsByCategory = Map<string, number>;

export interface BudgetInput {
  /** Period keys from the budget start, in order, covering at least the target. */
  periodKeys: string[];
  categoryIds: string[];
  /** period → category → assigned. May include periods after the target. */
  assigned: Map<string, AmountsByCategory>;
  /** period → category → sum of transactions (negative = spending). */
  activity: Map<string, AmountsByCategory>;
  /** period → income to assign. */
  inflows: Map<string, number>;
  /** Total of on-budget account balances at the start of the first period. */
  startingBalance: number;
}

export interface CategoryPeriod {
  carried: number;
  assigned: number;
  activity: number;
  available: number;
}

export interface PeriodBudget {
  key: string;
  categories: Map<string, CategoryPeriod>;
  readyToAssign: number;
  income: number;
  assignedTotal: number;
  activityTotal: number;
  availableTotal: number;
  /** Overspending in the previous period, taken from Ready to Assign now. */
  overspentLastPeriod: number;
  /** Assigned in periods after this one (already taken from Ready to Assign). */
  assignedInFuture: number;
}

const get = (m: Map<string, AmountsByCategory>, p: string, c: string) => m.get(p)?.get(c) ?? 0;

export function computeBudget(input: BudgetInput, targetKey: string): PeriodBudget {
  const idx = input.periodKeys.indexOf(targetKey);
  if (idx < 0) throw new Error(`Period ${targetKey} is outside the budget`);

  let prevAvailable = new Map<string, number>();
  let rtaBase = input.startingBalance; // income so far − overspending so far
  let lastOverspent = 0;
  let result: PeriodBudget | null = null;

  for (const key of input.periodKeys.slice(0, idx + 1)) {
    const income = input.inflows.get(key) ?? 0;
    rtaBase += income - lastOverspent;

    const categories = new Map<string, CategoryPeriod>();
    let assignedTotal = 0, activityTotal = 0, availableTotal = 0, overspent = 0;
    for (const id of input.categoryIds) {
      const carried = Math.max(0, prevAvailable.get(id) ?? 0);
      const assigned = get(input.assigned, key, id);
      const activity = get(input.activity, key, id);
      const available = carried + assigned + activity;
      categories.set(id, { carried, assigned, activity, available });
      assignedTotal += assigned;
      activityTotal += activity;
      availableTotal += available;
      if (available < 0) overspent += -available;
    }

    if (key === targetKey) {
      result = {
        key, categories, income, assignedTotal, activityTotal, availableTotal,
        overspentLastPeriod: lastOverspent,
        readyToAssign: 0,
        assignedInFuture: 0,
      };
    }
    prevAvailable = new Map([...categories].map(([id, c]) => [id, c.available]));
    lastOverspent = overspent;
  }

  // Every assignment ever made comes out of Ready to Assign.
  let assignedEver = 0, assignedInFuture = 0;
  for (const [key, byCat] of input.assigned) {
    if (key < input.periodKeys[0]) continue; // before the budget started
    for (const [catId, amount] of byCat) {
      if (!input.categoryIds.includes(catId)) continue;
      assignedEver += amount;
      if (key > targetKey) assignedInFuture += amount;
    }
  }

  const r = result!;
  r.assignedInFuture = assignedInFuture;
  r.readyToAssign = rtaBase - assignedEver;
  return r;
}
