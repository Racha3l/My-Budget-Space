/**
 * Pure logic for the Bills view: what has gone out of the Bills account this
 * pay period, and what's still to come (tested in tests/bills.test.ts).
 *
 * "Still to come" is a prediction from history, for anything that went out in
 * at least 2 of the last 3 pay periods (or the only one there is):
 * - a bill (paid once or twice a period) that hasn't gone out yet this period
 *   is expected on the same day relative to payday, for last time's amount;
 * - regular spending (3+ payments a period, e.g. a shop or travel) is expected
 *   to add up to last period's total; what's left of that is still to come.
 */
import { addDays, daysBetween, type IsoDate } from "@/lib/dates/iso";

export interface BillOut {
  id: string;
  date: IsoDate;
  /** Positive: money out. */
  amount: number;
  /** Groups the same bill across periods: a payee, or a transfer's account. */
  key: string;
  label: string;
  category: string | null;
}

export interface PeriodBills {
  start: IsoDate;
  end: IsoDate;
  bills: BillOut[];
}

export interface Upcoming {
  kind: "bill" | "regular";
  key: string;
  label: string;
  category: string | null;
  /** Still to come. */
  amount: number;
  /** Bills: the day it's expected. Regular spending: the end of the period. */
  expected: IsoDate;
  /** Bills: expected before today but not seen yet. */
  late: boolean;
  /** Regular spending: last period's total, and how much has gone so far. */
  typical?: number;
  paidSoFar?: number;
}

/** Payments a period at which a payee counts as regular spending, not a bill. */
export const REGULAR_FROM = 3;

/**
 * @param current  this pay period, with what has gone out so far
 * @param history  earlier pay periods, most recent first (up to 3 are used)
 * @param today    only items expected on or after the period start are listed;
 *                 for a period that has ended, nothing is still to come
 */
export function predictUpcoming(current: PeriodBills, history: PeriodBills[], today: IsoDate): Upcoming[] {
  if (today > current.end) return [];
  const recent = history.slice(0, 3);
  if (recent.length === 0) return [];
  const needed = recent.length === 1 ? 1 : 2;

  const paidSoFar = new Map<string, number>();
  for (const b of current.bills) paidSoFar.set(b.key, (paidSoFar.get(b.key) ?? 0) + b.amount);
  const seen = new Map<string, number>();
  for (const p of recent) for (const key of new Set(p.bills.map((b) => b.key))) seen.set(key, (seen.get(key) ?? 0) + 1);

  const out: Upcoming[] = [];
  for (const [key, count] of seen) {
    if (count < needed) continue;
    // The most recent period it appeared in decides the amount and the day.
    const last = recent.find((p) => p.bills.some((b) => b.key === key))!;
    const items = last.bills.filter((b) => b.key === key);
    const latest = items.reduce((a, b) => (b.date > a.date ? b : a));
    const total = items.reduce((n, b) => n + b.amount, 0);
    const paid = paidSoFar.get(key) ?? 0;

    if (items.length >= REGULAR_FROM) {
      if (total - paid <= 0) continue;
      out.push({
        kind: "regular", key, label: latest.label, category: latest.category,
        amount: total - paid, expected: current.end, late: false, typical: total, paidSoFar: paid,
      });
      continue;
    }
    if (paid > 0) continue;
    const offset = daysBetween(last.start, items.reduce((a, b) => (b.date < a.date ? b : a)).date);
    let expected = addDays(current.start, offset);
    if (expected > current.end) expected = current.end;
    out.push({ kind: "bill", key, label: latest.label, category: latest.category, amount: total, expected, late: expected < today });
  }
  // Bills by date, then regular spending, biggest first.
  return out.sort((a, b) =>
    a.kind !== b.kind ? (a.kind === "bill" ? -1 : 1)
      : a.kind === "bill" ? a.expected.localeCompare(b.expected) || b.amount - a.amount
      : b.amount - a.amount);
}

/**
 * Standing-order days still to come this period. A standing order can land a
 * few days either side of its day, so a day counts as done once one has gone
 * out within 3 days of it; days more than 3 days past are treated as gone.
 */
export function standingOrdersLeft(days: IsoDate[], paidDates: IsoDate[], today: IsoDate): IsoDate[] {
  const cutoff = addDays(today, -3);
  return days.filter((d) => d >= cutoff && !paidDates.some((p) => Math.abs(daysBetween(p, d)) <= 3));
}
