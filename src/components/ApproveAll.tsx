"use client";

import { useState, useTransition } from "react";
import { approveTransactions } from "@/app/(app)/transactions/actions";

export function ApproveAll({ ids }: { ids: string[] }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  if (ids.length === 0) return null;
  return (
    <div className="approve-all">
      <button className="btn btn-primary btn-small" disabled={pending}
        onClick={() => start(async () => {
          const r = await approveTransactions(ids);
          setError(r.ok ? null : r.error);
        })}>
        {pending ? "Approving…" : `Approve all ${ids.length}`}
      </button>
      {error && <p className="error-text small" role="alert">{error}</p>}
    </div>
  );
}
