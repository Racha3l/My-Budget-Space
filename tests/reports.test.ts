import { describe, expect, it } from "vitest";
import { rankCategories, seriesFor, spendingByPeriod } from "@/lib/reports/spending";

const parts = [
  { key: "2026-12", category: "food", amount: -40_000 },
  { key: "2026-12", category: "food", amount: 5_000 }, // refund
  { key: "2026-12", category: "fun", amount: -20_000 },
  { key: "2026-12", category: "returns", amount: 12_000 }, // net refund only
  { key: "2027-01", category: "food", amount: -10_000 },
];

describe("spendingByPeriod", () => {
  it("nets refunds against spending, as positive numbers", () => {
    const m = spendingByPeriod(parts);
    expect(m.get("2026-12")!.get("food")).toBe(35_000);
    expect(m.get("2026-12")!.get("returns")).toBe(-12_000);
    expect(m.get("2027-01")!.get("food")).toBe(10_000);
  });
});

describe("rankCategories", () => {
  it("ranks biggest first, leaves out net refunds, and gives shares", () => {
    const r = rankCategories(spendingByPeriod(parts).get("2026-12"));
    expect(r.rows.map((x) => x.category)).toEqual(["food", "fun"]);
    expect(r.total).toBe(43_000); // net of the £12 refund, same as the chart
    expect(r.rows[0].share).toBeCloseTo(35 / 55);
    expect(r.other).toBeNull();
  });
  it("folds everything after the top N into 'other'", () => {
    const m = new Map([["a", 5], ["b", 4], ["c", 3], ["d", 2]]);
    const r = rankCategories(m, 2);
    expect(r.total).toBe(14);
    expect(r.rows.map((x) => x.category)).toEqual(["a", "b"]);
    expect(r.other).toMatchObject({ category: "other", amount: 5 });
  });
  it("copes with an empty period", () => {
    expect(rankCategories(undefined)).toEqual({ rows: [], other: null, total: 0 });
  });
});

describe("seriesFor", () => {
  const m = spendingByPeriod(parts);
  it("totals every category per period, zero for empty periods", () => {
    expect(seriesFor(m, ["2026-11", "2026-12", "2027-01"])).toEqual([0, 43_000, 10_000]);
  });
  it("picks one category", () => {
    expect(seriesFor(m, ["2026-12", "2027-01"], "food")).toEqual([35_000, 10_000]);
  });
});
