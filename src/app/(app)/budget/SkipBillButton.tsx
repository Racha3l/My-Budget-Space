"use client";

import { useState, useTransition } from "react";
import { skipBill, unskipBill } from "./bills-actions";

/** "Skip" on a bill still to come, or "Undo" on one already skipped. */
export function SkipBillButton(props: { period: string; billKey: string; label: string; skipped?: boolean }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = () =>
    start(async () => {
      const r = props.skipped
        ? await unskipBill(props.period, props.billKey)
        : await skipBill(props.period, props.billKey, props.label);
      setError(r.ok ? null : r.error);
    });
  return (
    <span className="skip-btn">
      <button
        type="button"
        className="btn btn-small"
        disabled={pending}
        onClick={run}
        aria-label={props.skipped ? `Put ${props.label} back` : `Skip ${props.label} this pay period`}
      >
        {pending ? "…" : props.skipped ? "Undo" : "Skip"}
      </button>
      {error && <span className="error-text small" role="alert">{error}</span>}
    </span>
  );
}
