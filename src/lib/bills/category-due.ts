/**
 * When a bill category goes out (tested in tests/category-due.test.ts).
 * The day is the one you set, or else the day of the month of its latest
 * payment.
 */
import type { IsoDate } from "@/lib/dates/iso";
import { dateForDayOfMonth } from "./upcoming";

export interface CategoryDue {
  /** Day of the month, 1–31 (0 = no set day). */
  day: number;
  /** You said it has no set day (N/A). */
  noSetDay: boolean;
  /** True when worked out from transactions rather than set by you. */
  guessed: boolean;
  /** The date it's due in this month. */
  expected: IsoDate;
  /** Latest payment in this month, if any. */
  paidOn: IsoDate | null;
  /** Due date has passed in the current month and nothing has gone out. */
  late: boolean;
}

export function categoryDue(
  payments: IsoDate[],
  setDay: number | null,
  period: { start: IsoDate; end: IsoDate },
  today: IsoDate,
): CategoryDue | null {
  const sorted = [...payments].sort().reverse();
  const paidOn = sorted.find((d) => d >= period.start && d <= period.end) ?? null;
  if (setDay === 0) {
    return { day: 0, noSetDay: true, guessed: false, expected: period.end, paidOn, late: false };
  }
  const day = setDay ?? (sorted[0] ? Number(sorted[0].slice(8, 10)) : null);
  if (!day) return null;
  const expected = dateForDayOfMonth(period, day);
  return {
    day,
    noSetDay: false,
    guessed: setDay == null,
    expected,
    paidOn,
    late: !paidOn && expected < today && today <= period.end,
  };
}
