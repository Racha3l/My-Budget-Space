import { describe, expect, it } from "vitest";
import { targetStatus } from "@/lib/budget/targets";

describe("targets", () => {
  it("set aside: the full amount every period, whatever rolled over", () => {
    expect(targetStatus({ type: "set_aside", amount: 50_000 }, { carried: 80_000, assigned: 20_000 }))
      .toEqual({ needed: 50_000, underfunded: 30_000, met: false });
    expect(targetStatus({ type: "set_aside", amount: 50_000 }, { carried: 0, assigned: 50_000 }).met).toBe(true);
  });

  it("refill: only tops up to the amount", () => {
    expect(targetStatus({ type: "refill", amount: 300_000 }, { carried: 120_000, assigned: 0 }))
      .toEqual({ needed: 180_000, underfunded: 180_000, met: false });
    expect(targetStatus({ type: "refill", amount: 300_000 }, { carried: 350_000, assigned: 0 }))
      .toEqual({ needed: 0, underfunded: 0, met: true });
  });

  it("by date: spreads what's left over the remaining pay periods, rounded up", () => {
    // £1000 by a date 3 periods away, £100 already saved → £300 a period.
    expect(targetStatus({ type: "by_date", amount: 1_000_000, date: "2027-03-01" }, { carried: 100_000, assigned: 0 }, 3))
      .toEqual({ needed: 300_000, underfunded: 300_000, met: false });
    // £100 over 3 periods → £33.34 (rounded up so it's reached in time).
    expect(targetStatus({ type: "by_date", amount: 100_000 }, { carried: 0, assigned: 0 }, 3).needed).toBe(33_340);
  });

  it("by date: everything is due once the date has passed", () => {
    expect(targetStatus({ type: "by_date", amount: 500_000 }, { carried: 200_000, assigned: 100_000 }, 1))
      .toEqual({ needed: 300_000, underfunded: 200_000, met: false });
  });

  it("by date: already saved means nothing more is needed", () => {
    expect(targetStatus({ type: "by_date", amount: 500_000 }, { carried: 500_000, assigned: 0 }, 4).met).toBe(true);
  });
});
