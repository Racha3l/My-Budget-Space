import { addDays, makeIso, weekday, daysInMonth, type IsoDate } from "./iso";

/** Easter Sunday (Gregorian), Anonymous Gregorian algorithm. */
export function easterSunday(year: number): IsoDate {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return makeIso(year, month, day);
}

function firstMonday(year: number, month: number): IsoDate {
  const first = makeIso(year, month, 1);
  return addDays(first, (8 - weekday(first)) % 7);
}

function lastMonday(year: number, month: number): IsoDate {
  const last = makeIso(year, month, daysInMonth(year, month));
  return addDays(last, -((weekday(last) + 6) % 7));
}

/** Holidays that were moved by proclamation: usual date → actual date. */
const MOVED: Record<IsoDate, IsoDate> = {
  "2012-05-28": "2012-06-04", // Spring bank holiday → Diamond Jubilee
  "2020-05-04": "2020-05-08", // Early May → VE Day 75
  "2022-05-30": "2022-06-02", // Spring bank holiday → Platinum Jubilee
};

/** One-off extra holidays. */
const EXTRA: IsoDate[] = [
  "2011-04-29", // Royal wedding
  "2012-06-05", // Diamond Jubilee
  "2022-06-03", // Platinum Jubilee
  "2022-09-19", // State funeral of Queen Elizabeth II
  "2023-05-08", // Coronation of King Charles III
];

/** England & Wales bank holidays for one year, from the standing rules. */
export function englandAndWalesBankHolidays(year: number): IsoDate[] {
  const days: IsoDate[] = [];

  // New Year's Day, moved to Monday if it falls at a weekend.
  const ny = makeIso(year, 1, 1);
  days.push(weekday(ny) === 6 ? addDays(ny, 2) : weekday(ny) === 0 ? addDays(ny, 1) : ny);

  const easter = easterSunday(year);
  days.push(addDays(easter, -2), addDays(easter, 1)); // Good Friday, Easter Monday
  days.push(firstMonday(year, 5)); // Early May
  days.push(lastMonday(year, 5)); // Spring
  days.push(lastMonday(year, 8)); // Summer

  // Christmas and Boxing Day, with substitute weekdays.
  const xmas = makeIso(year, 12, 25);
  switch (weekday(xmas)) {
    case 5: // Fri: Boxing Day (Sat) → Mon 28
      days.push(xmas, makeIso(year, 12, 28));
      break;
    case 6: // Sat → Mon 27, Tue 28
      days.push(makeIso(year, 12, 27), makeIso(year, 12, 28));
      break;
    case 0: // Sun → Boxing Day Mon 26, Christmas substitute Tue 27
      days.push(makeIso(year, 12, 26), makeIso(year, 12, 27));
      break;
    default:
      days.push(xmas, makeIso(year, 12, 26));
  }

  const result = days.map((d) => MOVED[d] ?? d);
  for (const e of EXTRA) if (e.startsWith(`${year}-`)) result.push(e);
  return result.sort();
}

/**
 * The set of holidays to use. For any year that gov.uk's official list covers,
 * that list wins (it includes newly announced one-off holidays); other years
 * use the rules above.
 */
export function buildHolidaySet(
  fromYear: number,
  toYear: number,
  official: IsoDate[] = [],
): Set<IsoDate> {
  const officialYears = new Set(official.map((d) => Number(d.slice(0, 4))));
  const set = new Set<IsoDate>();
  for (let y = fromYear; y <= toYear; y++) {
    if (officialYears.has(y)) official.filter((d) => d.startsWith(`${y}-`)).forEach((d) => set.add(d));
    else englandAndWalesBankHolidays(y).forEach((d) => set.add(d));
  }
  return set;
}
