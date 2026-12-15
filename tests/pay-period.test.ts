import { describe, expect, it } from "vitest";
import { buildHolidaySet } from "@/lib/dates/bank-holidays";
import { keysBetween, payCycle, payCycleKeyFor, paydayFor, periodByKey, periodFor, shiftKey } from "@/lib/dates/pay-period";
import { addDays } from "@/lib/dates/iso";

const holidays = buildHolidaySet(2018, 2045);
const cfg = { paydayDay: 10, holidays };

describe("payday on the 10th", () => {
  it("is the 10th on a normal weekday", () => {
    expect(paydayFor(2026, 12, cfg)).toBe("2026-12-10"); // Thursday
    expect(paydayFor(2026, 11, cfg)).toBe("2026-11-10"); // Tuesday
  });
  it("moves back to Friday when the 10th is a Saturday", () => {
    expect(paydayFor(2026, 10, cfg)).toBe("2026-10-09");
  });
  it("moves back to Friday when the 10th is a Sunday", () => {
    expect(paydayFor(2027, 1, cfg)).toBe("2027-01-08");
  });
  it("moves back from a bank holiday (Good Friday 10 April 2020)", () => {
    expect(paydayFor(2020, 4, cfg)).toBe("2020-04-09");
  });
  it("skips several non-working days (Easter Monday 10 April 2023, then Good Friday)", () => {
    expect(paydayFor(2023, 4, cfg)).toBe("2023-04-06");
  });
  it("skips a Sunday, Saturday and Good Friday (10 April 2039)", () => {
    expect(paydayFor(2039, 4, cfg)).toBe("2039-04-07");
  });
});

describe("budget months (calendar months, like YNAB)", () => {
  it("runs from the 1st to the last day of the month", () => {
    expect(periodByKey("2026-11", cfg)).toEqual({ key: "2026-11", start: "2026-11-01", end: "2026-11-30" });
    expect(periodByKey("2026-12", cfg)).toEqual({ key: "2026-12", start: "2026-12-01", end: "2026-12-31" });
    expect(periodByKey("2028-02", cfg).end).toBe("2028-02-29");
  });

  it("finds the month for any date, including the edges", () => {
    expect(periodFor("2026-11-30", cfg).key).toBe("2026-11");
    expect(periodFor("2026-12-01", cfg).key).toBe("2026-12");
    expect(periodFor("2026-12-31", cfg).key).toBe("2026-12");
    expect(periodFor("2027-01-01", cfg).key).toBe("2027-01");
  });

  it("leaves no gaps or overlaps across many years", () => {
    let prev = periodByKey("2019-01", cfg);
    for (const key of keysBetween("2019-02", "2045-12")) {
      const p = periodByKey(key, cfg);
      expect(p.start).toBe(addDays(prev.end, 1));
      expect(p.start <= p.end).toBe(true);
      prev = p;
    }
  });

  it("works out a payday that moves back into the previous month", () => {
    // Paid on the 1st: 1 Jan 2027 is a bank holiday, so pay arrives Thu 31 Dec 2026.
    expect(paydayFor(2027, 1, { paydayDay: 1, holidays })).toBe("2026-12-31");
  });

  it("clamps a payday after the month's end (31st in February)", () => {
    const end = { paydayDay: 31, holidays };
    expect(paydayFor(2027, 2, end)).toBe("2027-02-26"); // 28 Feb 2027 is a Sunday
    expect(paydayFor(2028, 2, end)).toBe("2028-02-29"); // leap year, Tuesday
  });

  it("steps between period keys across a year end", () => {
    expect(shiftKey("2026-12", 1)).toBe("2027-01");
    expect(shiftKey("2027-01", -1)).toBe("2026-12");
    expect(keysBetween("2026-11", "2027-02")).toEqual(["2026-11", "2026-12", "2027-01", "2027-02"]);
  });
});

describe("payCycle", () => {
  const cfg = { paydayDay: 10, holidays: new Set<string>() };
  it("runs from payday to the day before the next payday", () => {
    expect(payCycle("2026-12", cfg)).toMatchObject({ start: "2026-12-10", end: "2027-01-07" }); // 10 Jan 2027 is a Sunday: paid Fri 8th
  });
  it("puts a date before payday in last month's cycle", () => {
    expect(payCycleKeyFor("2026-12-09", cfg)).toBe("2026-11");
    expect(payCycleKeyFor("2026-12-10", cfg)).toBe("2026-12");
  });
});
