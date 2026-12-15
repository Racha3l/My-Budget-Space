import { addDays, daysInMonth, makeIso, weekday, type IsoDate } from "./iso";

/**
 * The budget runs by calendar month, like YNAB (which is in charge of the
 * budget): "2026-12" is 1–31 December. Payday is still worked out for the
 * Plan tab and the bills timeline.
 */
export interface PayPeriod {
  key: string; // "YYYY-MM"
  start: IsoDate; // first of the month
  end: IsoDate; // last of the month
}

export interface PayConfig {
  /** Day of the month you're paid, e.g. 10. Clamped to the month's last day. */
  paydayDay: number;
  /** Bank holidays (England & Wales). */
  holidays: Set<IsoDate>;
}

export function isWorkingDay(iso: IsoDate, holidays: Set<IsoDate>): boolean {
  const wd = weekday(iso);
  return wd !== 0 && wd !== 6 && !holidays.has(iso);
}

/** Payday for a month: moved back to the previous working day if needed. */
export function paydayFor(year: number, month: number, cfg: PayConfig): IsoDate {
  let d = makeIso(year, month, Math.min(cfg.paydayDay, daysInMonth(year, month)));
  while (!isWorkingDay(d, cfg.holidays)) d = addDays(d, -1);
  return d;
}

export function parseKey(key: string): { year: number; month: number } {
  const m = /^(\d{4})-(\d{2})$/.exec(key);
  if (!m) throw new Error(`Invalid period key: ${key}`);
  return { year: Number(m[1]), month: Number(m[2]) };
}

export function makeKey(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, "0")}`;
}

export function shiftKey(key: string, months: number): string {
  const { year, month } = parseKey(key);
  const idx = year * 12 + (month - 1) + months;
  return makeKey(Math.floor(idx / 12), (idx % 12) + 1);
}

export function compareKeys(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function periodByKey(key: string, cfg?: PayConfig): PayPeriod {
  void cfg; // months don't depend on payday
  const { year, month } = parseKey(key);
  return { key, start: makeIso(year, month, 1), end: makeIso(year, month, daysInMonth(year, month)) };
}

/** The budget month containing a date. */
export function periodFor(date: IsoDate, cfg?: PayConfig): PayPeriod {
  void cfg;
  return periodByKey(date.slice(0, 7));
}

/** Period keys from `from` to `to`, inclusive. */
export function keysBetween(from: string, to: string): string[] {
  const keys: string[] = [];
  for (let k = from; compareKeys(k, to) <= 0; k = shiftKey(k, 1)) keys.push(k);
  return keys;
}

/**
 * A month's pay cycle: from that month's payday to the day before next
 * month's. A month's weekly spending money lasts for its pay cycle.
 */
export function payCycle(key: string, cfg: PayConfig): PayPeriod {
  const { year, month } = parseKey(key);
  const next = parseKey(shiftKey(key, 1));
  return { key, start: paydayFor(year, month, cfg), end: addDays(paydayFor(next.year, next.month, cfg), -1) };
}

/** The key of the pay cycle containing a date (paid before payday = last month's money). */
export function payCycleKeyFor(date: IsoDate, cfg: PayConfig): string {
  const key = date.slice(0, 7);
  return date >= payCycle(key, cfg).start ? key : shiftKey(key, -1);
}
