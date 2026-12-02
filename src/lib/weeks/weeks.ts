import { addDays, daysBetween, weekday, type IsoDate } from "@/lib/dates/iso";
import type { PayPeriod } from "@/lib/dates/pay-period";

/**
 * Weeks start on the standing-order day. A week belongs to the pay period
 * that contains its first day (the day the standing order goes out), so a
 * pay period's weeks are exactly its standing-order days.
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

/** Standing-order days in a pay period, i.e. the starts of its weeks. */
export function standingOrderDays(period: PayPeriod, startDay: number): IsoDate[] {
  const days: IsoDate[] = [];
  let d = addDays(period.start, (startDay - weekday(period.start) + 7) % 7);
  for (; d <= period.end; d = addDays(d, 7)) days.push(d);
  return days;
}

/**
 * Weekly allowance from the money assigned to weekly-spending categories in
 * a pay period: monthly × 12 / 52, rounded to the penny.
 */
export function weeklyAllowance(spendingAssigned: number): number {
  return Math.round((spendingAssigned * 12) / 52 / 10) * 10;
}

export interface WeekResult extends Week {
  /** This week's share of its pay period's spending money. */
  base: number;
  /** Left over (or overspent, if negative) from the week before. */
  carried: number;
  allowance: number;
  spent: number;
  left: number;
}

/**
 * Runs the weeks in order. Whatever is left at the end of a week rolls into
 * the next one (an overspend reduces the next week).
 */
export function runWeeks(
  weeks: { start: IsoDate; base: number; spent: number }[],
): WeekResult[] {
  let carried = 0;
  return weeks.map((w) => {
    const allowance = w.base + carried;
    const left = allowance - w.spent;
    const r = { start: w.start, end: addDays(w.start, 6), base: w.base, carried, allowance, spent: w.spent, left };
    carried = left;
    return r;
  });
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
