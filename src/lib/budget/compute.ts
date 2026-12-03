/**
 * YNAB-style envelope maths, per pay period. Pure: no I/O, easy to test.
 *
 * For each category and period:
 *   available = carried + assigned + activity
 *   carried   = last period's available, if positive
 *
 * A negative available (overspending) does not roll over. As in YNAB, the
 * overspent amount is taken from Ready to Assign in the next period
 * (cash overspending only — see credit cards below).
 *
 * Credit cards (as in YNAB): spending on a card in category C moves the
 * part of it that C had money for into the card's payment category, so the
 * card bill is always covered. The part C didn't have money for is credit
 * overspending: it becomes card debt and is NOT taken from Ready to Assign.
 * A refund on a card moves money back. Paying the card (a transfer from a
 * bank account) uses up the payment category's money.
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
  /** Total of on-budget cash account balances at the start of the first period. */
  startingBalance: number;
  /** period → category → card account → card transactions (negative = spending). */
  cardActivity?: Map<string, Map<string, Map<string, number>>>;
  /** period → card account → payments made to the card (positive). */
  cardPayments?: Map<string, Map<string, number>>;
  /** card account → its payment category. */
  paymentCategoryByCard?: Map<string, string>;
}

export interface CategoryPeriod {
  carried: number;
  assigned: number;
  activity: number;
  available: number;
  /** Card spending this category had no money for (adds to card debt). */
  creditOverspent: number;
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

/** Splits `amount` across cards in proportion to their spending, to the milliunit. */
function shareOut(byCard: Map<string, number>, amount: number, into: Map<string, number>) {
  const cards = [...byCard].filter(([, v]) => v !== 0);
  const total = cards.reduce((n, [, v]) => n + Math.abs(v), 0);
  let given = 0;
  cards.forEach(([card, v], i) => {
    const part = i === cards.length - 1 ? amount - given : Math.round((amount * Math.abs(v)) / total);
    given += part;
    into.set(card, (into.get(card) ?? 0) + part);
  });
}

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
    const paymentCats = new Map([...(input.paymentCategoryByCard ?? [])].map(([card, cat]) => [cat, card]));
    const movedToPayment = new Map<string, number>(); // card → money moved into its payment category
    const cardsThisPeriod = input.cardActivity?.get(key);

    const finish = (id: string, carried: number, assigned: number, activity: number, creditOverspent = 0) => {
      const available = carried + assigned + activity;
      categories.set(id, { carried, assigned, activity, available, creditOverspent });
      assignedTotal += assigned;
      activityTotal += activity;
      availableTotal += available;
    };

    // Ordinary categories first, so we know what moves to the payment categories.
    for (const id of input.categoryIds) {
      if (paymentCats.has(id)) continue;
      const carried = Math.max(0, prevAvailable.get(id) ?? 0);
      const assigned = get(input.assigned, key, id);
      const cash = get(input.activity, key, id);
      const byCard = cardsThisPeriod?.get(id);
      const cardTotal = byCard ? [...byCard.values()].reduce((n, v) => n + v, 0) : 0;
      const before = carried + assigned + cash;

      let creditOverspent = 0;
      if (byCard && cardTotal !== 0) {
        if (cardTotal < 0) {
          // Spending: only what the category had money for moves to the card.
          const spend = -cardTotal;
          const funded = Math.min(spend, Math.max(0, before));
          creditOverspent = spend - funded;
          shareOut(byCard, funded, movedToPayment);
        } else {
          // Net refund: the money moves back out of the payment category.
          shareOut(byCard, -cardTotal, movedToPayment);
        }
      }
      if (before < 0) overspent += -before; // cash overspending
      // Credit overspending shows as negative now; it isn't carried forward
      // and isn't taken from Ready to Assign (it's card debt instead).
      finish(id, carried, assigned, cash + cardTotal, creditOverspent);
    }

    // Then the card payment categories.
    for (const id of input.categoryIds) {
      const card = paymentCats.get(id);
      if (!card) continue;
      const carried = Math.max(0, prevAvailable.get(id) ?? 0);
      const assigned = get(input.assigned, key, id);
      const activity = get(input.activity, key, id) + (movedToPayment.get(card) ?? 0)
        - (input.cardPayments?.get(key)?.get(card) ?? 0);
      finish(id, carried, assigned, activity);
      const available = carried + assigned + activity;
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
