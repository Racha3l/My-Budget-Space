"use client";

import { useState, useTransition } from "react";
import { importCategories } from "./actions";

export function ImportButton({ label, className = "btn btn-primary" }: { label: string; className?: string }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <>
      <button
        className={className}
        disabled={pending}
        onClick={() => start(async () => {
          const r = await importCategories();
          setMsg(r.ok ? r.message ?? null : r.error);
        })}
      >
        {pending ? "Copying…" : label}
      </button>
      {msg && <p className="muted small" role="status">{msg}</p>}
    </>
  );
}
