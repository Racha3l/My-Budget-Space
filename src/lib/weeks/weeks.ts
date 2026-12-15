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

/** One weekly category, from the month figures (positive = money spent). */
export interface WeekCategoryInput {
  id: string;
  /** Money it had at the start of the month: carried over + assigned. */
  startOfMonth: number;
  /** Spent in the month before this week started (refunds count off). */
  spentBefore: number;
  spentThisWeek: number;
}

export interface WeekCategoryResult {
  id: string;
  /** Left for the month when this week started. */
  leftForMonth: number;
  /** This week's share: what's left ÷ weeks left (capped with the rest, if over your maximum). */
  perWeek: number;
  spent: number;
  left: number;
}

export interface WeekResult extends Week {
  /** What you can spend this week: the categories' shares, within your maximum. */
  allowance: number;
  /** The shares before your weekly maximum was applied. */
  uncapped: number;
  /** Your weekly maximum, if you set one. */
  max: number | null;
  spent: number;
  left: number;
  /** Left for the month in your weekly categories when this week started. */
  leftForMonth: number;
  /** Weeks left in the month, including this one. */
  weeksLeft: number;
  categories: WeekCategoryResult[];
}

/**
 * A week of the month, worked out from the month figures so the two always
 * agree: each weekly category gets what it has left for the month, split
 * evenly over the weeks left. Spending less leaves more for later weeks;
 * overspending leaves less. With a weekly maximum, the shares are scaled
 * down to fit it and the rest waits in the categories.
 */
export function planWeek(
  week: Week,
  weeksLeft: number,
  categories: WeekCategoryInput[],
  max: number | null,
  extraSpent = 0,
): WeekResult {
  const n = Math.max(1, weeksLeft);
  const shares = categories.map((c) => {
    const leftForMonth = c.startOfMonth - c.spentBefore;
    return { c, leftForMonth, share: pennyDown(Math.max(0, leftForMonth) / n) };
  });
  const uncapped = shares.reduce((t, s) => t + s.share, 0);
  const scale = max != null && uncapped > max ? max / uncapped : 1;
  const results = shares.map(({ c, leftForMonth, share }) => {
    const perWeek = scale < 1 ? pennyDown(share * scale) : share;
    return { id: c.id, leftForMonth, perWeek, spent: c.spentThisWeek, left: perWeek - c.spentThisWeek };
  });
  const allowance = results.reduce((t, r) => t + r.perWeek, 0);
  const spent = results.reduce((t, r) => t + r.spent, 0) + extraSpent;
  return {
    ...week,
    allowance,
    uncapped,
    max,
    spent,
    left: allowance - spent,
    leftForMonth: results.reduce((t, r) => t + r.leftForMonth, 0),
    weeksLeft: n,
    categories: results,
  };
}

/** The standing order for a month: new money for weekly spending ÷ its weeks, within your maximum. */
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
