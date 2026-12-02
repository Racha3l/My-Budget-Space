/**
 * Spots the weekly standing order when YNAB hasn't linked it as a transfer:
 * an outflow from Bills and an inflow of the same amount into Spending within
 * a few days of each other. Both halves are treated as a transfer (not
 * spending, not income).
 */
export interface SOCandidate {
  id: string;
  account_id: string;
  date: string;
  amount: number;
  transfer_account_id: string | null;
}

const MAX_DAYS_APART = 3;

function dayNumber(iso: string) {
  return Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 86_400_000;
}

export function findStandingOrderPairs(
  txns: SOCandidate[],
  billsAccountId: string | null,
  spendingAccountId: string | null,
): Set<string> {
  const ids = new Set<string>();
  if (!billsAccountId || !spendingAccountId) return ids;
  const outs = txns.filter((t) => t.account_id === billsAccountId && t.amount < 0 && !t.transfer_account_id);
  const ins = txns.filter((t) => t.account_id === spendingAccountId && t.amount > 0 && !t.transfer_account_id);
  const used = new Set<string>();
  for (const o of outs.sort((a, b) => a.date.localeCompare(b.date))) {
    let best: SOCandidate | null = null;
    let bestGap = Infinity;
    for (const i of ins) {
      if (used.has(i.id) || i.amount !== -o.amount) continue;
      const gap = Math.abs(dayNumber(i.date) - dayNumber(o.date));
      if (gap <= MAX_DAYS_APART && gap < bestGap) {
        best = i;
        bestGap = gap;
      }
    }
    if (best) {
      used.add(best.id);
      ids.add(best.id);
      ids.add(o.id);
    }
  }
  return ids;
}
