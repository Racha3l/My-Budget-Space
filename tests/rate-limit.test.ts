import { describe, expect, it } from "vitest";
import { decideSync, HOURLY_CALL_BUDGET } from "@/lib/ynab/rate-limit";

const now = new Date("2026-12-02T12:00:00Z");
const minsAgo = (m: number) => new Date(now.getTime() - m * 60_000);

describe("decideSync", () => {
  it("syncs the first time", () => {
    expect(decideSync({ now, force: false, lastSyncedAt: null, lastAttemptAt: null, callsInLastHour: 0 })).toEqual({ sync: true });
  });

  it("skips automatic syncs when the cache is under 5 minutes old", () => {
    expect(decideSync({ now, force: false, lastSyncedAt: minsAgo(2), lastAttemptAt: minsAgo(2), callsInLastHour: 1 }))
      .toEqual({ sync: false, reason: "fresh" });
    expect(decideSync({ now, force: false, lastSyncedAt: minsAgo(6), lastAttemptAt: minsAgo(6), callsInLastHour: 1 }))
      .toEqual({ sync: true });
  });

  it("lets a manual sync through unless one ran in the last 20 seconds", () => {
    expect(decideSync({ now, force: true, lastSyncedAt: minsAgo(1), lastAttemptAt: minsAgo(1), callsInLastHour: 1 }))
      .toEqual({ sync: true });
    expect(decideSync({ now, force: true, lastSyncedAt: minsAgo(0.1), lastAttemptAt: minsAgo(0.1), callsInLastHour: 1 }))
      .toEqual({ sync: false, reason: "cooldown" });
  });

  it("never exceeds the hourly budget, even when forced", () => {
    expect(HOURLY_CALL_BUDGET).toBeLessThan(200);
    expect(decideSync({ now, force: true, lastSyncedAt: null, lastAttemptAt: null, callsInLastHour: HOURLY_CALL_BUDGET }))
      .toEqual({ sync: false, reason: "hourly-limit" });
  });
});
