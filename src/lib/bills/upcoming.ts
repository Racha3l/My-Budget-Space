/**
 * Pure logic for the Bills view: what has gone out of the Bills account this
 * month, and what's still to come (tested in tests/bills.test.ts).
 *
 * "Still to come" is a prediction from history, for anything that went out in
 * at least 2 of the last 3 months (or the only one there is):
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
  /** How the category can be changed: "id" (with categoryId), "split" or "none" (a transfer). */
  categoryEdit?: "id" | "split" | "none";
  /** The app category ("rta" for Ready to Assign, "" for none). */
  categoryId?: string;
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
  /** Bills: no set day (N/A), so it could go out any day this month. */
  noSetDay?: boolean;
  /** The app category it went to last time ("rta" or "" for none). */
  categoryId?: string;
  /** The amount is what's assigned to its bill category this month. */
  fromAssigned?: boolean;
  /** Not from payments at all: a bill category with money assigned and nothing paid yet. */
  fromCategory?: boolean;
  /** Regular spending: last period's total, and how much has gone so far. */
  typical?: number;
  paidSoFar?: number;
}

/** Payments a period at which a payee counts as regular spending, not a bill. */
export const REGULAR_FROM = 3;

/**
 * @param current  this month, with what has gone out so far
 * @param history  earlier months, most recent first (up to 3 are used)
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
    out.push({ kind: "bill", key, label: latest.label, category: latest.category, categoryId: latest.categoryId, amount: total, expected, late: expected < today });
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

/** Your saved changes to one bill (see the bill_rules table). */
export interface BillRule {
  key: string;
  label: string | null;
  hidden: boolean;
  amount: number | null;
  dayOfMonth: number | null;
  manual: boolean;
}

/**
 * The date in a month that falls on a day of the month, e.g. the 15th.
 * Days before the period starts mean next month's; days past the end of a
 * short month use its last day; dates past the period end use the end.
 */
export function dateForDayOfMonth(period: { start: IsoDate; end: IsoDate }, day: number): IsoDate {
  const [y, m] = period.start.split("-").map(Number);
  const inMonth = (year: number, month: number) => {
    const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
    return `${year}-${String(month).padStart(2, "0")}-${String(Math.min(day, last)).padStart(2, "0")}`;
  };
  let d = inMonth(y, m);
  if (d < period.start) d = m === 12 ? inMonth(y + 1, 1) : inMonth(y, m + 1);
  return d > period.end ? period.end : d;
}

/**
 * Applies your changes to the predictions: hides "Not a bill" items, uses your
 * name, amount and day, and adds the bills you entered yourself (shown until
 * their day has passed in the current month).
 */
export function applyBillRules(
  predicted: Upcoming[],
  rules: BillRule[],
  period: { start: IsoDate; end: IsoDate },
  today: IsoDate,
): (Upcoming & { manual?: boolean; edited?: boolean })[] {
  const byKey = new Map(rules.map((r) => [r.key, r]));
  const out: (Upcoming & { manual?: boolean; edited?: boolean })[] = [];
  for (const u of predicted) {
    const r = byKey.get(u.key);
    if (!r) { out.push(u); continue; }
    if (r.hidden) continue;
    // Day 0 means no set day: expected some time this month, never "late".
    const noSetDay = u.kind === "bill" && r.dayOfMonth === 0;
    const expected = noSetDay ? period.end : u.kind === "bill" && r.dayOfMonth ? dateForDayOfMonth(period, r.dayOfMonth) : u.expected;
    out.push({
      ...u,
      label: r.label ?? u.label,
      amount: u.kind === "bill" && r.amount ? r.amount : u.amount,
      expected,
      late: u.kind === "bill" && !noSetDay && expected < today,
      noSetDay,
      edited: Boolean(r.label || r.amount || r.dayOfMonth != null),
    });
  }
  if (today <= period.end) {
    for (const r of rules) {
      if (!r.manual || r.hidden || !r.amount || r.dayOfMonth == null || !r.label) continue;
      const noSetDay = r.dayOfMonth === 0;
      const expected = noSetDay ? period.end : dateForDayOfMonth(period, r.dayOfMonth);
      if (!noSetDay && expected < today) continue; // assumed paid once its day has gone
      out.push({ kind: "bill", key: r.key, label: r.label, category: null, amount: r.amount, expected, late: false, manual: true, noSetDay });
    }
  }
  const bills = out.filter((u) => u.kind === "bill").sort((a, b) => a.expected.localeCompare(b.expected));
  const regular = out.filter((u) => u.kind === "regular").sort((a, b) => b.amount - a.amount);
  return [...bills, ...regular];
}

/** A bill category this month: what's assigned to it is what the bill will be. */
export interface BillCategory {
  id: string;
  name: string;
  /** What's assigned this month: the full amount of the bill. */
  assigned: number;
  /** Paid out of it so far this month (positive). */
  paidSoFar: number;
  /** When it's due this month (null if not known). */
  expected: IsoDate | null;
  noSetDay: boolean;
}

/**
 * Bill categories decide what's still to come. What's assigned to a bill
 * category is the full amount of the bill, so:
 * - until that much has been paid out of it this month, the rest is still to
 *   come (a part payment leaves the remainder to come, not spare);
 * - once it's all paid, nothing more is expected; only then is anything
 *   still in the category yours to use;
 * - with nothing assigned, a predicted bill keeps its predicted amount.
 * `categoryOf` gives a predicted item's category (your payee rule, or where it
 * went last time).
 */
export function billsFromAssigned<U extends Upcoming>(
  upcoming: U[],
  categories: BillCategory[],
  categoryOf: (u: U) => string | undefined,
  period: { start: IsoDate; end: IsoDate },
  today: IsoDate,
): (U | Upcoming)[] {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const count = new Map<string, number>();
  for (const u of upcoming) {
    const id = u.kind === "bill" ? categoryOf(u) : undefined;
    if (id && byId.has(id)) count.set(id, (count.get(id) ?? 0) + 1);
  }
  const covered = new Set<string>();
  const out: (U | Upcoming)[] = [];
  for (const u of upcoming) {
    const id = u.kind === "bill" ? categoryOf(u) : undefined;
    const cat = id ? byId.get(id) : undefined;
    if (!cat) { out.push(u); continue; }
    if (cat.assigned <= 0) { out.push(u); continue; }
    covered.add(cat.id);
    const rest = cat.assigned - cat.paidSoFar;
    if (rest <= 0) continue; // paid in full this month
    if (count.get(cat.id) === 1) out.push({ ...u, amount: rest, fromAssigned: true, paidSoFar: cat.paidSoFar || undefined, typical: cat.assigned });
    else covered.delete(cat.id); // several bills share it: the category line below covers the rest
  }
  if (today <= period.end) {
    for (const c of categories) {
      const rest = c.assigned - c.paidSoFar;
      if (covered.has(c.id) || c.assigned <= 0 || rest <= 0) continue;
      const noSetDay = c.noSetDay || c.expected === null;
      const expected = noSetDay ? period.end : c.expected!;
      out.push({
        kind: "bill", key: `category:${c.id}`, label: c.name, category: c.name, categoryId: c.id,
        amount: rest, expected, late: !noSetDay && expected < today, noSetDay, fromCategory: true, fromAssigned: true,
        paidSoFar: c.paidSoFar || undefined, typical: c.assigned,
      });
    }
  }
  const bills = out.filter((u) => u.kind === "bill").sort((a, b) => a.expected.localeCompare(b.expected));
  return [...bills, ...out.filter((u) => u.kind !== "bill")];
}
