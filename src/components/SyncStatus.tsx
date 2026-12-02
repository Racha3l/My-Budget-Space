"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { syncNow } from "@/app/actions";

function ago(iso: string | null, now: number) {
  if (!iso) return "never";
  const mins = Math.round((now - new Date(iso).getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs} h ago`;
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

/**
 * Shows when YNAB was last synced, syncs automatically when the app is opened
 * or brought back to the foreground (the server skips it if the cache is
 * fresh), and offers a manual "Sync now".
 */
export function SyncStatus({ lastSyncedAt, lastError }: { lastSyncedAt: string | null; lastError: string | null }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const [now, setNow] = useState<number | null>(null);
  const autoRan = useRef(false);

  const run = (force: boolean) =>
    start(async () => {
      const r = await syncNow(force);
      if (r.status === "synced") {
        setMessage(null);
        router.refresh();
      } else if (r.status === "error") {
        setMessage(r.message);
      } else if (force && r.reason === "cooldown") {
        setMessage("Just synced — try again in a few seconds.");
      } else if (r.reason === "hourly-limit") {
        setMessage("Paused to stay within YNAB's hourly limit.");
      }
      setNow(Date.now());
    });

  useEffect(() => {
    // The clock starts after hydration, so server and client HTML match.
    const first = setTimeout(() => setNow(Date.now()), 0);
    const tick = setInterval(() => setNow(Date.now()), 30_000);
    if (!autoRan.current) {
      autoRan.current = true;
      run(false);
    }
    const onVisible = () => document.visibilityState === "visible" && run(false);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(first);
      clearInterval(tick);
      document.removeEventListener("visibilitychange", onVisible);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const error = message ?? lastError;
  return (
    <div className="sync">
      <span className="muted small">
        {pending ? "Syncing with YNAB…" : `YNAB synced ${now ? ago(lastSyncedAt, now) : "…"}`}
      </span>
      <button className="btn btn-small" onClick={() => run(true)} disabled={pending}>
        Sync now
      </button>
      {error && !pending && <p className="error-text small" role="alert">{error}</p>}
    </div>
  );
}
