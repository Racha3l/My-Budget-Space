import { addDays, daysBetween, weekday, type IsoDate } from "@/lib/dates/iso";
import type { PayPeriod } from "@/lib/dates/pay-period";

/**
 * Weeks start on the standing-order day. A week belongs to the month
 * that contains its first day (the day the standing order goes out), so a
 * month's weeks are exactly its standing-order days.
 */
export interface Week {
  start: IsoDate;
  end: IsoDate;
}

export const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** The week containing `date`, for weeks starting on `startDay` (0 = Sunday). */
export function weekFor(date: IsoDate, startDay: number): Week {
  const start = addDays(date, -((weekday(date) - startDay + 7) % 7));
  return { start, end: addDays(start, 6) };
}

/** Standing-order days in a month, i.e. the starts of its weeks. */
export function standingOrderDays(period: PayPeriod, startDay: number): IsoDate[] {
  const days: IsoDate[] = [];
  let d = addDays(period.start, (startDay - weekday(period.start) + 7) % 7);
  for (; d <= period.end; d = addDays(d, 7)) days.push(d);
  return days;
}

const pennyDown = (m: number) => Math.floor(m / 10) * 10;

export interface WeekResult extends Week {
  /** What you can spend this week: your weekly amount, less any overspending earlier in the month. */
  allowance: number;
  /** How much less than your weekly amount this week gets, because earlier weeks went over. */
  cutBy: number;
  spent: number;
  left: number;
  /** Spent this week in each weekly category. */
  categories: { id: string; spent: number }[];
}

/**
 * A week: a fixed allowance (your weekly amount) against what you've spent
 * this week in your weekly categories (plus uncategorised spending from the
 * Spending account). Nothing rolls over between weeks.
 */
export function planWeek(
  week: Week,
  allowance: number,
  categories: { id: string; spent: number }[],
  extraSpent = 0,
): WeekResult {
  const spent = categories.reduce((t, c) => t + c.spent, 0) + extraSpent;
  return { ...week, allowance, cutBy: 0, spent, left: allowance - spent, categories };
}

/**
 * Each week's allowance. The month has `base` × weeks to spend; a week gets
 * what's left of that ÷ the weeks still to go, never more than `base`. A
 * week uses up its allowance, or what it spent if that was more, so
 * overspending is shared across the month's later weeks and underspending
 * doesn't carry over.
 */
export function weekAllowances(base: number, spentPerWeek: number[]): number[] {
  const n = spentPerWeek.length;
  let leftInMonth = base * n;
  return spentPerWeek.map((spent, i) => {
    const allowance = Math.max(0, Math.min(base, pennyDown(leftInMonth / (n - i))));
    leftInMonth -= Math.max(spent, allowance);
    return allowance;
  });
}

/** A month's weekly amount, worked out: what's assigned to weekly spending ÷ its weeks, within your own amount if set. */
export function weeklyStandingOrder(assigned: number, weeks: number, max: number | null): number {
  const amount = pennyDown(Math.max(0, assigned) / Math.max(1, weeks));
  return max != null ? Math.min(max, amount) : amount;
}

export interface Pace {
  /** Days left including today (1–7). */
  daysLeft: number;
  /** What's left to spend per day, including today (0 if nothing left). */
  perDay: number;
  /** Where spending would be by the end of today at an even pace. */
  expectedByToday: number;
  /** Positive = under pace (doing well); negative = over pace. */
  underPaceBy: number;
  status: "under" | "on" | "over" | "over-allowance";
}

export function pace(week: WeekResult, today: IsoDate): Pace {
  const elapsed = Math.min(7, Math.max(1, daysBetween(week.start, today) + 1));
  const daysLeft = 8 - elapsed;
  const expectedByToday = Math.round((Math.max(0, week.allowance) * elapsed) / 7);
  const underPaceBy = expectedByToday - week.spent;
  const perDay = week.left > 0 ? Math.floor(week.left / daysLeft / 10) * 10 : 0;
  const tolerance = 1000; // within £1 counts as on pace
  const status =
    week.left < 0 ? "over-allowance" : underPaceBy < -tolerance ? "over" : underPaceBy > tolerance ? "under" : "on";
  return { daysLeft, perDay, expectedByToday, underPaceBy, status };
}
