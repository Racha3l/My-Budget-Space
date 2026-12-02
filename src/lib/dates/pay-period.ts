import { addDays, daysInMonth, makeIso, weekday, type IsoDate } from "./iso";

/**
 * A pay period runs from payday to the day before the next payday.
 * It is named after the month of its (nominal) payday: "2026-12" is the
 * period that starts on the December payday.
 */
export interface PayPeriod {
  key: string; // "YYYY-MM"
  start: IsoDate; // payday (adjusted)
  end: IsoDate; // day before next payday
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

export function periodByKey(key: string, cfg: PayConfig): PayPeriod {
  const { year, month } = parseKey(key);
  const next = parseKey(shiftKey(key, 1));
  return {
    key,
    start: paydayFor(year, month, cfg),
    end: addDays(paydayFor(next.year, next.month, cfg), -1),
  };
}

/** The pay period containing a date. */
export function periodFor(date: IsoDate, cfg: PayConfig): PayPeriod {
  const key = date.slice(0, 7);
  // Usually the period named after this month or the one before; an early
  // payday (moved back over a month boundary) can make it the next one.
  for (const k of [shiftKey(key, 1), key, shiftKey(key, -1)]) {
    const p = periodByKey(k, cfg);
    if (p.start <= date && date <= p.end) return p;
  }
  throw new Error(`No pay period found for ${date}`);
}

/** Period keys from `from` to `to`, inclusive. */
export function keysBetween(from: string, to: string): string[] {
  const keys: string[] = [];
  for (let k = from; compareKeys(k, to) <= 0; k = shiftKey(k, 1)) keys.push(k);
  return keys;
}
