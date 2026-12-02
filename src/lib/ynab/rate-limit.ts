/** YNAB allows 200 requests per rolling hour per token. We stop well short. */
export const HOURLY_CALL_BUDGET = 150;
/** Automatic syncs (opening the app) happen at most this often. */
export const AUTO_SYNC_INTERVAL_MS = 5 * 60 * 1000;
/** Even a manual "Sync now" waits this long between attempts. */
export const MANUAL_SYNC_COOLDOWN_MS = 20 * 1000;

export type SyncDecision =
  | { sync: true }
  | { sync: false; reason: "fresh" | "cooldown" | "hourly-limit" };

export function decideSync(input: {
  now: Date;
  force: boolean;
  lastSyncedAt: Date | null;
  lastAttemptAt: Date | null;
  callsInLastHour: number;
}): SyncDecision {
  const { now, force, lastSyncedAt, lastAttemptAt, callsInLastHour } = input;
  if (callsInLastHour >= HOURLY_CALL_BUDGET) return { sync: false, reason: "hourly-limit" };
  if (lastAttemptAt && now.getTime() - lastAttemptAt.getTime() < MANUAL_SYNC_COOLDOWN_MS) {
    return { sync: false, reason: "cooldown" };
  }
  if (!force && lastSyncedAt && now.getTime() - lastSyncedAt.getTime() < AUTO_SYNC_INTERVAL_MS) {
    return { sync: false, reason: "fresh" };
  }
  return { sync: true };
}
