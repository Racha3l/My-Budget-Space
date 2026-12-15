import { describe, expect, it } from "vitest";
import { applyBillRules, billsFromAssigned, dateForDayOfMonth, predictUpcoming, standingOrdersLeft, type BillOut, type PeriodBills } from "@/lib/bills/upcoming";

let n = 0;
const bill = (date: string, key: string, amount: number, label = key): BillOut =>
  ({ id: `b${n++}`, date, amount, key, label, category: null });

// Pay periods: 10 Sep–9 Oct, 10 Oct–7 Nov, 8 Nov–9 Dec, 10 Dec–8 Jan.
const sep: PeriodBills = { start: "2026-09-10", end: "2026-10-09", bills: [
  bill("2026-09-11", "rent", 950_000, "Landlord"), bill("2026-09-15", "netflix", 10_990), bill("2026-09-20", "gym", 30_000),
] };
const oct: PeriodBills = { start: "2026-10-10", end: "2026-11-07", bills: [
  bill("2026-10-11", "rent", 950_000, "Landlord"), bill("2026-10-15", "netflix", 10_990), bill("2026-10-30", "sofa", 400_000),
] };
const nov: PeriodBills = { start: "2026-11-08", end: "2026-12-09", bills: [
  bill("2026-11-09", "rent", 975_000, "Landlord Ltd"), bill("2026-11-13", "netflix", 12_990),
  bill("2026-11-20", "energy", 60_000), bill("2026-11-27", "energy", 5_000),
] };
const decStart = { start: "2026-12-10", end: "2027-01-08" };

describe("predictUpcoming", () => {
  it("lists bills from at least 2 of the last 3 periods that haven't gone out yet", () => {
    const dec: PeriodBills = { ...decStart, bills: [bill("2026-12-11", "rent", 975_000)] };
    const up = predictUpcoming(dec, [nov, oct, sep], "2026-12-12");
    // Rent is paid; netflix recurs; gym (once), sofa (once) and energy (once) don't.
    expect(up.map((u) => u.key)).toEqual(["netflix"]);
  });

  it("uses the latest period's amount, label and day relative to payday", () => {
    const dec: PeriodBills = { ...decStart, bills: [] };
    const up = predictUpcoming(dec, [nov, oct, sep], "2026-12-10");
    const rent = up.find((u) => u.key === "rent")!;
    expect(rent).toMatchObject({ amount: 975_000, label: "Landlord Ltd", expected: "2026-12-11", late: false });
    // Netflix was 5 days after payday in Nov (8th → 13th).
    expect(up.find((u) => u.key === "netflix")!.expected).toBe("2026-12-15");
  });

  it("adds up a bill paid in more than one part, dated at the first part", () => {
    const withEnergy = { ...oct, bills: [...oct.bills, bill("2026-10-22", "energy", 60_000)] };
    const up = predictUpcoming({ ...decStart, bills: [] }, [nov, withEnergy, sep], "2026-12-10");
    expect(up.find((u) => u.key === "energy")).toMatchObject({ amount: 65_000, expected: "2026-12-22" });
  });

  it("flags a bill that's late and sorts by expected date", () => {
    const up = predictUpcoming({ ...decStart, bills: [] }, [nov, oct, sep], "2026-12-20");
    expect(up.map((u) => [u.key, u.late])).toEqual([["rent", true], ["netflix", true]]);
  });

  it("with one period of history, everything in it counts", () => {
    const up = predictUpcoming({ ...decStart, bills: [] }, [nov], "2026-12-10");
    expect(up.map((u) => u.key).sort()).toEqual(["energy", "netflix", "rent"]);
  });

  it("keeps the expected date inside the period", () => {
    const late: PeriodBills = { start: "2026-10-10", end: "2026-11-09", bills: [bill("2026-11-09", "x", 1_000)] };
    const short = { start: "2026-11-10", end: "2026-12-07", bills: [] };
    expect(predictUpcoming(short, [late], "2026-11-10")[0].expected).toBe("2026-12-07");
  });

  it("predicts nothing for a period that has ended, or with no history", () => {
    expect(predictUpcoming(nov, [oct, sep], "2026-12-12")).toEqual([]);
    expect(predictUpcoming({ ...decStart, bills: [] }, [], "2026-12-12")).toEqual([]);
  });
});

describe("regular spending", () => {
  const shop = (date: string, amount: number) => bill(date, "shop", amount, "Corner shop");
  const octShop = { ...oct, bills: [...oct.bills, shop("2026-10-12", 5_000), shop("2026-10-20", 5_000), shop("2026-10-28", 5_000)] };
  const novShop = { ...nov, bills: [...nov.bills, shop("2026-11-10", 6_000), shop("2026-11-18", 6_000), shop("2026-11-26", 6_000), shop("2026-12-04", 6_000)] };

  it("expects last period's total, minus what's gone so far, after the bills", () => {
    const dec: PeriodBills = { ...decStart, bills: [shop("2026-12-11", 7_000)] };
    const up = predictUpcoming(dec, [novShop, octShop, sep], "2026-12-12");
    const s = up.find((u) => u.key === "shop")!;
    expect(s).toMatchObject({ kind: "regular", typical: 24_000, paidSoFar: 7_000, amount: 17_000, expected: "2027-01-08" });
    expect(up.at(-1)!.key).toBe("shop");
  });

  it("drops out once this period has reached the usual total", () => {
    const dec: PeriodBills = { ...decStart, bills: [shop("2026-12-11", 20_000), shop("2026-12-12", 5_000)] };
    expect(predictUpcoming(dec, [novShop, octShop, sep], "2026-12-12").some((u) => u.key === "shop")).toBe(false);
  });
});

describe("standingOrdersLeft", () => {
  const mondays = ["2026-12-14", "2026-12-21", "2026-12-28", "2027-01-04"];
  it("leaves out ones that have gone out, even a day or two late", () => {
    expect(standingOrdersLeft(mondays, ["2026-12-15"], "2026-12-16")).toEqual(["2026-12-21", "2026-12-28", "2027-01-04"]);
  });
  it("counts a due one that hasn't arrived yet, and drops ones long past", () => {
    expect(standingOrdersLeft(mondays, [], "2026-12-22")).toEqual(["2026-12-21", "2026-12-28", "2027-01-04"]);
    expect(standingOrdersLeft(mondays, [], "2026-12-27")).toEqual(["2026-12-28", "2027-01-04"]);
  });
});

describe("dateForDayOfMonth", () => {
  const p = { start: "2026-12-10", end: "2027-01-08" };
  it("uses this month for days on or after the start", () => {
    expect(dateForDayOfMonth(p, 15)).toBe("2026-12-15");
    expect(dateForDayOfMonth(p, 10)).toBe("2026-12-10");
  });
  it("uses next month for days before the start", () => {
    expect(dateForDayOfMonth(p, 1)).toBe("2027-01-01");
  });
  it("clamps to the period end and short months", () => {
    expect(dateForDayOfMonth(p, 9)).toBe("2027-01-08");
    expect(dateForDayOfMonth({ start: "2027-02-10", end: "2027-03-09" }, 31)).toBe("2027-02-28");
  });
});

describe("applyBillRules", () => {
  const p = { start: "2026-12-10", end: "2027-01-08" };
  const base = (o: Partial<import("@/lib/bills/upcoming").Upcoming>) => ({
    kind: "bill" as const, key: "payee:a", label: "A", category: null, amount: 1000, expected: "2026-12-20", late: false, ...o,
  });
  const rule = (o: Partial<import("@/lib/bills/upcoming").BillRule>) => ({
    key: "payee:a", label: null, hidden: false, amount: null, dayOfMonth: null, manual: false, ...o,
  });
  it("hides Not a bill items", () => {
    expect(applyBillRules([base({})], [rule({ hidden: true })], p, "2026-12-14")).toEqual([]);
  });
  it("uses your name, amount and day", () => {
    const [u] = applyBillRules([base({})], [rule({ label: "Phone", amount: 2500, dayOfMonth: 12 })], p, "2026-12-14");
    expect(u).toMatchObject({ label: "Phone", amount: 2500, expected: "2026-12-12", late: true, edited: true });
  });
  it("adds your own bills until their day passes, sorted by date", () => {
    const rules = [
      rule({ key: "manual:1", manual: true, label: "TV licence", amount: 15000, dayOfMonth: 16 }),
      rule({ key: "manual:2", manual: true, label: "Gone", amount: 100, dayOfMonth: 11 }),
    ];
    const out = applyBillRules([base({})], rules, p, "2026-12-14");
    expect(out.map((u) => u.label)).toEqual(["TV licence", "A"]);
    expect(out[0]).toMatchObject({ manual: true, amount: 15000, expected: "2026-12-16" });
  });
  it("adds nothing to a pay period that has ended", () => {
    const rules = [rule({ key: "manual:1", manual: true, label: "X", amount: 1, dayOfMonth: 20 })];
    expect(applyBillRules([], rules, p, "2027-02-01")).toEqual([]);
  });
});

describe("startsInBills", () => {
  it("puts subscription groups in Bills", async () => {
    const { startsInBills } = await import("@/lib/budget/homes");
    expect(startsInBills("Subscriptions")).toBe(true);
    expect(startsInBills("My subscription stuff")).toBe(true);
    expect(startsInBills("Expenses")).toBe(false);
  });
});

describe("billsFromAssigned", () => {
  const period = { start: "2026-12-01", end: "2026-12-31" };
  const bill = (key: string, categoryId: string, amount: number) =>
    ({ kind: "bill" as const, key, label: key, category: null, categoryId, amount, expected: "2026-12-20", late: false });
  const cat = (id: string, assigned: number, paidSoFar = 0) =>
    ({ id, name: id, assigned, paidSoFar, expected: "2026-12-15", noSetDay: false });
  const of = (u: { categoryId?: string }) => u.categoryId;

  it("uses what's assigned to the bill category as the amount", () => {
    const out = billsFromAssigned([bill("payee:a", "phone", 30000)], [cat("phone", 35000)], of, period, "2026-12-10");
    expect(out).toMatchObject([{ key: "payee:a", amount: 35000, fromAssigned: true }]);
  });
  it("drops a bill once its category has been paid in full", () => {
    expect(billsFromAssigned([bill("payee:a", "phone", 30000)], [cat("phone", 35000, 35000)], of, period, "2026-12-10")).toEqual([]);
  });
  it("keeps the rest of a part-paid bill still to come", () => {
    // £260.78 assigned, £86.93 paid so far: £173.85 still to come.
    const out = billsFromAssigned([], [cat("meds", 260780, 86930)], of, period, "2026-12-10");
    expect(out).toMatchObject([{ key: "category:meds", amount: 173850, paidSoFar: 86930, typical: 260780 }]);
  });
  it("adds a bill category with money assigned and no payment predicted", () => {
    const out = billsFromAssigned([], [cat("rent", 700000)], of, period, "2026-12-10");
    expect(out).toMatchObject([{ key: "category:rent", amount: 700000, expected: "2026-12-15", fromCategory: true }]);
  });
  it("shows one line for the category when several bills share it", () => {
    const out = billsFromAssigned([bill("payee:a", "utils", 20000), bill("payee:b", "utils", 10000)], [cat("utils", 50000)], of, period, "2026-12-10");
    expect(out).toMatchObject([{ key: "category:utils", amount: 50000 }]);
  });
});
