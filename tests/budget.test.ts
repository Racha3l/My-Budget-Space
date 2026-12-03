import { describe, expect, it } from "vitest";
import { computeBudget, type BudgetInput } from "@/lib/budget/compute";

const m = (obj: Record<string, Record<string, number>>) =>
  new Map(Object.entries(obj).map(([k, v]) => [k, new Map(Object.entries(v))]));

const base = (over: Partial<BudgetInput> = {}): BudgetInput => ({
  periodKeys: ["2026-11", "2026-12", "2027-01"],
  categoryIds: ["rent", "food"],
  assigned: new Map(),
  activity: new Map(),
  inflows: new Map(),
  startingBalance: 0,
  ...over,
});

describe("computeBudget", () => {
  it("starting balance and income become Ready to Assign", () => {
    const b = computeBudget(base({ startingBalance: 500_000, inflows: new Map([["2026-11", 2_000_000]]) }), "2026-11");
    expect(b.readyToAssign).toBe(2_500_000);
    expect(b.income).toBe(2_000_000);
  });

  it("assigning moves money from Ready to Assign to the category", () => {
    const b = computeBudget(base({
      inflows: new Map([["2026-11", 2_000_000]]),
      assigned: m({ "2026-11": { rent: 950_000, food: 300_000 } }),
      activity: m({ "2026-11": { rent: -950_000, food: -120_000 } }),
    }), "2026-11");
    expect(b.readyToAssign).toBe(750_000);
    expect(b.categories.get("rent")).toMatchObject({ carried: 0, assigned: 950_000, activity: -950_000, available: 0 });
    expect(b.categories.get("food")!.available).toBe(180_000);
  });

  it("positive Available rolls over into the next period", () => {
    const b = computeBudget(base({
      inflows: new Map([["2026-11", 1_000_000]]),
      assigned: m({ "2026-11": { food: 300_000 }, "2026-12": { food: 100_000 } }),
      activity: m({ "2026-11": { food: -120_000 }, "2026-12": { food: -50_000 } }),
    }), "2026-12");
    expect(b.categories.get("food")).toMatchObject({ carried: 180_000, assigned: 100_000, activity: -50_000, available: 230_000 });
    expect(b.readyToAssign).toBe(600_000);
  });

  it("overspending doesn't roll over; it comes out of next period's Ready to Assign", () => {
    const input = base({
      inflows: new Map([["2026-11", 1_000_000]]),
      assigned: m({ "2026-11": { food: 100_000 } }),
      activity: m({ "2026-11": { food: -130_000 } }),
    });
    const nov = computeBudget(input, "2026-11");
    expect(nov.categories.get("food")!.available).toBe(-30_000);
    expect(nov.readyToAssign).toBe(900_000); // not yet deducted

    const dec = computeBudget(input, "2026-12");
    expect(dec.categories.get("food")!.carried).toBe(0);
    expect(dec.categories.get("food")!.available).toBe(0);
    expect(dec.overspentLastPeriod).toBe(30_000);
    expect(dec.readyToAssign).toBe(870_000);
  });

  it("moving money between categories doesn't change Ready to Assign", () => {
    const before = base({
      inflows: new Map([["2026-11", 1_000_000]]),
      assigned: m({ "2026-11": { rent: 500_000, food: 200_000 } }),
    });
    const after = base({
      inflows: new Map([["2026-11", 1_000_000]]),
      assigned: m({ "2026-11": { rent: 450_000, food: 250_000 } }),
    });
    expect(computeBudget(after, "2026-11").readyToAssign).toBe(computeBudget(before, "2026-11").readyToAssign);
  });

  it("money assigned in a future period is already taken from Ready to Assign", () => {
    const b = computeBudget(base({
      inflows: new Map([["2026-11", 1_000_000]]),
      assigned: m({ "2026-11": { rent: 400_000 }, "2027-01": { rent: 400_000 } }),
    }), "2026-11");
    expect(b.assignedInFuture).toBe(400_000);
    expect(b.readyToAssign).toBe(200_000);
  });

  it("income dated in a later period isn't available yet", () => {
    const b = computeBudget(base({ inflows: new Map([["2026-12", 2_000_000]]) }), "2026-11");
    expect(b.readyToAssign).toBe(0);
  });

  it("ignores assignments from before the budget start", () => {
    const b = computeBudget(base({ assigned: m({ "2026-10": { rent: 999_000 } }) }), "2026-11");
    expect(b.readyToAssign).toBe(0);
  });
});

describe("credit cards (YNAB style)", () => {
  const cards = (obj: Record<string, Record<string, Record<string, number>>>) =>
    new Map(Object.entries(obj).map(([p, cats]) => [p,
      new Map(Object.entries(cats).map(([c, byCard]) => [c, new Map(Object.entries(byCard))]))]));
  const withCard = (over: Partial<BudgetInput>): BudgetInput => base({
    categoryIds: ["food", "fun", "amexPay"],
    paymentCategoryByCard: new Map([["amex", "amexPay"]]),
    inflows: new Map([["2026-11", 1_000_000]]),
    ...over,
  });

  it("a funded card purchase moves money into the payment category", () => {
    const b = computeBudget(withCard({
      assigned: m({ "2026-11": { food: 100_000 } }),
      cardActivity: cards({ "2026-11": { food: { amex: -60_000 } } }),
    }), "2026-11");
    expect(b.categories.get("food")).toMatchObject({ activity: -60_000, available: 40_000, creditOverspent: 0 });
    expect(b.categories.get("amexPay")).toMatchObject({ activity: 60_000, available: 60_000 });
    expect(b.readyToAssign).toBe(900_000);
  });

  it("card overspending becomes debt, not a deduction from Ready to Assign", () => {
    const input = withCard({
      assigned: m({ "2026-11": { food: 50_000 } }),
      cardActivity: cards({ "2026-11": { food: { amex: -80_000 } } }),
    });
    const nov = computeBudget(input, "2026-11");
    expect(nov.categories.get("food")).toMatchObject({ available: -30_000, creditOverspent: 30_000 });
    expect(nov.categories.get("amexPay")!.available).toBe(50_000); // only the funded part
    const dec = computeBudget(input, "2026-12");
    expect(dec.overspentLastPeriod).toBe(0);
    expect(dec.readyToAssign).toBe(950_000);
    expect(dec.categories.get("food")!.available).toBe(0);
  });

  it("cash overspending first, then the whole card purchase is unfunded", () => {
    const input = withCard({
      assigned: m({ "2026-11": { food: 20_000 } }),
      activity: m({ "2026-11": { food: -30_000 } }),
      cardActivity: cards({ "2026-11": { food: { amex: -10_000 } } }),
    });
    const nov = computeBudget(input, "2026-11");
    expect(nov.categories.get("food")).toMatchObject({ available: -20_000, creditOverspent: 10_000 });
    expect(nov.categories.get("amexPay")!.available).toBe(0);
    expect(computeBudget(input, "2026-12").overspentLastPeriod).toBe(10_000); // only the cash part
  });

  it("paying the card uses up the payment category; the rest rolls over", () => {
    const input = withCard({
      assigned: m({ "2026-11": { food: 100_000 } }),
      cardActivity: cards({ "2026-11": { food: { amex: -60_000 } } }),
      cardPayments: new Map([["2026-12", new Map([["amex", 40_000]])]]),
    });
    const dec = computeBudget(input, "2026-12");
    expect(dec.categories.get("amexPay")).toMatchObject({ carried: 60_000, activity: -40_000, available: 20_000 });
  });

  it("paying off old debt with nothing in the payment category is cash overspending", () => {
    const input = withCard({ cardPayments: new Map([["2026-11", new Map([["amex", 25_000]])]]) });
    expect(computeBudget(input, "2026-11").categories.get("amexPay")!.available).toBe(-25_000);
    expect(computeBudget(input, "2026-12").overspentLastPeriod).toBe(25_000);
  });

  it("a card refund moves money back from the payment category", () => {
    const b = computeBudget(withCard({
      assigned: m({ "2026-11": { fun: 50_000 } }),
      cardActivity: cards({ "2026-11": { fun: { amex: 15_000 } } }),
    }), "2026-11");
    expect(b.categories.get("fun")!.available).toBe(65_000);
    expect(b.categories.get("amexPay")!.activity).toBe(-15_000);
  });

  it("splits funded spending across two cards", () => {
    const b = computeBudget(withCard({
      categoryIds: ["food", "amexPay", "visaPay"],
      paymentCategoryByCard: new Map([["amex", "amexPay"], ["visa", "visaPay"]]),
      assigned: m({ "2026-11": { food: 30_000 } }),
      cardActivity: cards({ "2026-11": { food: { amex: -30_000, visa: -10_000 } } }),
    }), "2026-11");
    expect(b.categories.get("amexPay")!.available + b.categories.get("visaPay")!.available).toBe(30_000);
    expect(b.categories.get("amexPay")!.available).toBe(22_500);
  });
});
