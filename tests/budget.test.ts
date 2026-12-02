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
    expect(b.categories.get("rent")).toEqual({ carried: 0, assigned: 950_000, activity: -950_000, available: 0 });
    expect(b.categories.get("food")!.available).toBe(180_000);
  });

  it("positive Available rolls over into the next period", () => {
    const b = computeBudget(base({
      inflows: new Map([["2026-11", 1_000_000]]),
      assigned: m({ "2026-11": { food: 300_000 }, "2026-12": { food: 100_000 } }),
      activity: m({ "2026-11": { food: -120_000 }, "2026-12": { food: -50_000 } }),
    }), "2026-12");
    expect(b.categories.get("food")).toEqual({ carried: 180_000, assigned: 100_000, activity: -50_000, available: 230_000 });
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
