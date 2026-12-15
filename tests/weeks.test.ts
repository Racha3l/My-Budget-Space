import { describe, expect, it } from "vitest";
import { buildHolidaySet } from "@/lib/dates/bank-holidays";
import { periodByKey } from "@/lib/dates/pay-period";
import { pace, planWeek, standingOrderDays, weekFor, weeklyStandingOrder } from "@/lib/weeks/weeks";
import { findStandingOrderPairs } from "@/lib/weeks/standing-order";

const cfg = { paydayDay: 10, holidays: buildHolidaySet(2020, 2035) };
const FRIDAY = 5, THURSDAY = 4, MONDAY = 1, SATURDAY = 6;

describe("week boundaries", () => {
  it("starts on the standing-order day and lasts 7 days", () => {
    // Wed 2 Dec 2026, weeks starting Friday → Fri 27 Nov – Thu 3 Dec
    expect(weekFor("2026-12-02", FRIDAY)).toEqual({ start: "2026-11-27", end: "2026-12-03" });
  });
  it("a standing-order day starts its own week", () => {
    expect(weekFor("2026-12-04", FRIDAY)).toEqual({ start: "2026-12-04", end: "2026-12-10" });
  });
  it("the day before the standing-order day ends a week", () => {
    expect(weekFor("2026-12-03", FRIDAY).end).toBe("2026-12-03");
  });
  it("works for Sunday starts", () => {
    expect(weekFor("2026-12-05", 0)).toEqual({ start: "2026-11-29", end: "2026-12-05" });
  });
  it("crosses month and year ends", () => {
    expect(weekFor("2027-01-02", MONDAY)).toEqual({ start: "2026-12-28", end: "2027-01-03" });
  });
});

describe("standing-order days per month", () => {
  it("counts 4 Fridays in December 2026", () => {
    expect(standingOrderDays(periodByKey("2026-12", cfg), FRIDAY))
      .toEqual(["2026-12-04", "2026-12-11", "2026-12-18", "2026-12-25"]);
  });
  it("finds 5-week months (5 Thursdays in December 2026)", () => {
    const days = standingOrderDays(periodByKey("2026-12", cfg), THURSDAY);
    expect(days).toEqual(["2026-12-03", "2026-12-10", "2026-12-17", "2026-12-24", "2026-12-31"]);
  });
  it("includes a standing-order day on the first and on the last day", () => {
    const p = periodByKey("2026-10", cfg); // Thu 1 Oct – Sat 31 Oct 2026
    expect(standingOrderDays(p, SATURDAY).at(-1)).toBe(p.end);
    expect(standingOrderDays(p, THURSDAY)[0]).toBe(p.start);
  });
  it("works for a pay period that isn't a calendar month", () => {
    const p = { key: "2026-12", start: "2026-12-10", end: "2027-01-07" };
    const days = standingOrderDays(p, THURSDAY);
    expect(days[0]).toBe(p.start);
    expect(days.at(-1)).toBe(p.end);
  });
  it("every week belongs to exactly one period over many years", () => {
    let total = 0, fives = 0;
    for (let y = 2026; y <= 2030; y++) {
      for (let m = 1; m <= 12; m++) {
        const n = standingOrderDays(periodByKey(`${y}-${String(m).padStart(2, "0")}`, cfg), FRIDAY).length;
        expect([4, 5]).toContain(n);
        total += n;
        if (n === 5) fives++;
      }
    }
    // 5 years ≈ 261 weeks; about one period in three has 5 weeks.
    expect(total).toBeGreaterThanOrEqual(260);
    expect(total).toBeLessThanOrEqual(262);
    expect(fives).toBeGreaterThan(15);
  });
});

const wk = { start: "2026-12-04", end: "2026-12-10" };

describe("a week from the month's figures", () => {
  it("shares what each category has left for the month over the weeks left", () => {
    const w = planWeek(wk, 4, [
      { id: "food", startOfMonth: 400_000, spentBefore: 0, spentThisWeek: 30_000 },
      { id: "fun", startOfMonth: 100_000, spentBefore: 0, spentThisWeek: 0 },
    ], null);
    expect(w.categories.map((c) => [c.perWeek, c.left])).toEqual([[100_000, 70_000], [25_000, 25_000]]);
    expect([w.allowance, w.spent, w.left, w.leftForMonth]).toEqual([125_000, 30_000, 95_000, 500_000]);
  });
  it("gives later weeks more after an underspend, and less after an overspend", () => {
    // £400 for 4 weeks; £50 spent in week 1 → £350 over 3 weeks.
    expect(planWeek(wk, 3, [{ id: "f", startOfMonth: 400_000, spentBefore: 50_000, spentThisWeek: 0 }], null).allowance).toBe(116_660);
    // £250 spent in week 1 → £150 over 3 weeks.
    expect(planWeek(wk, 3, [{ id: "f", startOfMonth: 400_000, spentBefore: 250_000, spentThisWeek: 0 }], null).allowance).toBe(50_000);
    // Nothing left: nothing for the week, and spending shows as over.
    const over = planWeek(wk, 2, [{ id: "f", startOfMonth: 100_000, spentBefore: 120_000, spentThisWeek: 5_000 }], null);
    expect([over.allowance, over.left]).toEqual([0, -5_000]);
  });
  it("adds up to the month: four even weeks spend exactly what was there", () => {
    let spent = 0;
    for (let i = 0; i < 4; i++) {
      const w = planWeek(wk, 4 - i, [{ id: "f", startOfMonth: 400_000, spentBefore: spent, spentThisWeek: 0 }], null);
      spent += w.allowance;
    }
    expect(spent).toBe(400_000);
  });
  it("keeps to the weekly maximum, scaling each category down", () => {
    const w = planWeek(wk, 4, [
      { id: "food", startOfMonth: 600_000, spentBefore: 0, spentThisWeek: 0 },
      { id: "fun", startOfMonth: 200_000, spentBefore: 0, spentThisWeek: 0 },
    ], 100_000);
    expect(w.uncapped).toBe(200_000);
    expect(w.categories.map((c) => c.perWeek)).toEqual([75_000, 25_000]);
    expect(w.allowance).toBe(100_000);
  });
  it("counts uncategorised spending in the week's total", () => {
    const w = planWeek(wk, 1, [{ id: "f", startOfMonth: 50_000, spentBefore: 0, spentThisWeek: 10_000 }], null, 4_000);
    expect([w.spent, w.left]).toEqual([14_000, 36_000]);
  });
});

describe("weekly standing order", () => {
  it("is this month's money ÷ its weeks, within the maximum", () => {
    expect(weeklyStandingOrder(1_000_000, 4, null)).toBe(250_000);
    expect(weeklyStandingOrder(1_000_000, 5, null)).toBe(200_000);
    expect(weeklyStandingOrder(1_000_000, 4, 150_000)).toBe(150_000);
  });
});

describe("pace", () => {
  const week = planWeek(wk, 1, [{ id: "f", startOfMonth: 70_000, spentBefore: 0, spentThisWeek: 0 }], null);
  it("on the first day, a seventh of the allowance is expected", () => {
    const p = pace({ ...week, spent: 5_000, left: 65_000 }, "2026-12-04");
    expect(p.expectedByToday).toBe(10_000);
    expect(p.daysLeft).toBe(7);
    expect(p.status).toBe("under");
    expect(p.perDay).toBe(9_280); // £65 / 7, rounded down to the penny
  });
  it("flags spending ahead of an even pace", () => {
    const p = pace({ ...week, spent: 40_000, left: 30_000 }, "2026-12-06"); // day 3 of 7
    expect(p.expectedByToday).toBe(30_000);
    expect(p.underPaceBy).toBe(-10_000);
    expect(p.status).toBe("over");
    expect(p.daysLeft).toBe(5);
  });
  it("flags going over the whole allowance", () => {
    const p = pace({ ...week, spent: 75_000, left: -5_000 }, "2026-12-08");
    expect(p.status).toBe("over-allowance");
    expect(p.perDay).toBe(0);
  });
  it("on the last day, everything left is for today", () => {
    const p = pace({ ...week, spent: 50_000, left: 20_000 }, "2026-12-10");
    expect(p.daysLeft).toBe(1);
    expect(p.perDay).toBe(20_000);
  });
});

describe("standing order detection", () => {
  const t = (id: string, account_id: string, date: string, amount: number, transfer_account_id: string | null = null) =>
    ({ id, account_id, date, amount, transfer_account_id });
  it("pairs a Bills outflow with a matching Spending inflow within 3 days", () => {
    const ids = findStandingOrderPairs([
      t("o1", "bills", "2026-12-04", -150_000),
      t("i1", "spend", "2026-12-05", 150_000),
      t("o2", "bills", "2026-12-11", -150_000),
      t("i2", "spend", "2026-12-16", 150_000), // 5 days later: not a match
      t("x", "spend", "2026-12-05", 20_000), // a refund
    ], "bills", "spend");
    expect([...ids].sort()).toEqual(["i1", "o1"]);
  });
  it("leaves transactions YNAB already linked as a transfer alone", () => {
    const ids = findStandingOrderPairs([
      t("o1", "bills", "2026-12-04", -150_000, "spend"),
      t("i1", "spend", "2026-12-04", 150_000, "bills"),
    ], "bills", "spend");
    expect(ids.size).toBe(0);
  });
});

describe("Monday standing order", () => {
  const MONDAY = 1;
  it("weeks run Monday to Sunday", () => {
    expect(weekFor("2026-12-03", MONDAY)).toEqual({ start: "2026-11-30", end: "2026-12-06" });
  });
  it("still recognises it when a bank holiday delays it to Tuesday (Easter Monday 2027)", () => {
    const ids = findStandingOrderPairs([
      { id: "o", account_id: "bills", date: "2027-03-30", amount: -90_000, transfer_account_id: null },
      { id: "i", account_id: "spend", date: "2027-03-30", amount: 90_000, transfer_account_id: null },
    ], "bills", "spend");
    expect(ids.size).toBe(2);
  });
  it("December 2026 has 4 Mondays", () => {
    expect(standingOrderDays(periodByKey("2026-12", cfg), MONDAY))
      .toEqual(["2026-12-07", "2026-12-14", "2026-12-21", "2026-12-28"]);
  });
});
