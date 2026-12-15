import { describe, expect, it } from "vitest";
import { applyYnabFigures } from "@/lib/budget/ynab-figures";
import { mapBudgetDelta } from "@/lib/ynab/map";
import type { PeriodBudget } from "@/lib/budget/compute";

const cp = (assigned: number, activity: number, carried = 0, creditOverspent = 0) =>
  ({ carried, assigned, activity, available: carried + assigned + activity, creditOverspent });

const appBudget = (): PeriodBudget => ({
  key: "2026-12",
  categories: new Map([["rent", cp(900_000, -900_000)], ["food", cp(100_000, -20_000)], ["app-only", cp(5_000, 0)]]),
  readyToAssign: 42_000,
  income: 2_000_000,
  assignedTotal: 1_005_000,
  activityTotal: -920_000,
  availableTotal: 85_000,
  overspentLastPeriod: 0,
  assignedInFuture: 0,
});

describe("YNAB's figures replace the app's", () => {
  const linked = new Map([["rent", "y-rent"], ["food", "y-food"]]);

  it("uses YNAB's Ready to Assign and each linked category's assigned, activity and available", () => {
    const b = applyYnabFigures(
      appBudget(),
      linked,
      { income: 2_500_000, to_be_budgeted: 123_450 },
      new Map([
        ["y-rent", { budgeted: 975_000, activity: -975_000, balance: 0 }],
        ["y-food", { budgeted: 150_000, activity: -40_000, balance: 160_000 }],
      ]),
      300_000,
    );
    expect(b.readyToAssign).toBe(123_450);
    expect(b.income).toBe(2_500_000);
    expect(b.assignedInFuture).toBe(300_000);
    expect(b.categories.get("food")).toEqual({ carried: 50_000, assigned: 150_000, activity: -40_000, available: 160_000, creditOverspent: 0 });
    // A category YNAB has no figures for keeps the app's.
    expect(b.categories.get("app-only")).toEqual(cp(5_000, 0));
    expect(b.assignedTotal).toBe(975_000 + 150_000 + 5_000);
    expect(b.availableTotal).toBe(0 + 160_000 + 5_000);
  });

  it("keeps the app's figures when YNAB has nothing for that month", () => {
    const before = appBudget();
    expect(applyYnabFigures(before, linked, null, new Map(), null)).toBe(before);
  });

  it("keeps credit overspending only while YNAB shows the category overspent", () => {
    const base = appBudget();
    base.categories.set("food", cp(0, -30_000, 0, 30_000));
    const b = applyYnabFigures(base, linked, { income: 0, to_be_budgeted: 0 },
      new Map([["y-food", { budgeted: 10_000, activity: -30_000, balance: -20_000 }]]), 0);
    expect(b.categories.get("food")!.creditOverspent).toBe(20_000);
  });
});

describe("mapping YNAB months", () => {
  it("turns months into month rows and per-category rows", () => {
    const rows = mapBudgetDelta({
      id: "b", name: "B",
      months: [{
        month: "2026-12-01", income: 100, budgeted: 80, activity: -50, to_be_budgeted: 20, deleted: false,
        categories: [{ id: "c1", budgeted: 80, activity: -50, balance: 30, deleted: false }],
      }],
    }, "2026-12-16T10:00:00Z");
    expect(rows.months).toEqual([{ month: "2026-12", income: 100, budgeted: 80, activity: -50, to_be_budgeted: 20, deleted: false, synced_at: "2026-12-16T10:00:00Z" }]);
    expect(rows.monthCategories).toEqual([{ month: "2026-12", ynab_category_id: "c1", budgeted: 80, activity: -50, balance: 30 }]);
  });
});
