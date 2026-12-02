"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { saveTransaction } from "../actions";

export function TransactionForm(props: {
  id: string;
  approved: boolean;
  memo: string;
  category: string;
  canCategorise: boolean;
  isTransfer: boolean;
  isInflow: boolean;
  groups: { name: string; categories: { id: string; name: string }[] }[];
}) {
  const router = useRouter();
  const [category, setCategory] = useState(props.category);
  const [memo, setMemo] = useState(props.memo);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();

  const submit = (approveOnly = false) =>
    start(async () => {
      const r = await saveTransaction({
        id: props.id,
        category: props.canCategorise && !approveOnly ? category : undefined,
        memo: approveOnly ? undefined : memo,
        approve: true,
      });
      if (!r.ok) return setError(r.error);
      setError(null);
      setSaved(true);
      router.back();
    });

  return (
    <form className="card pad stack" onSubmit={(e) => { e.preventDefault(); submit(); }}>
      {props.canCategorise ? (
        <label className="field">
          <span>Category</span>
          <select value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">Uncategorised</option>
            <optgroup label="Income">
              <option value="rta">Ready to Assign{props.isInflow ? "" : " (refund)"}</option>
            </optgroup>
            {props.groups.map((g) => (
              <optgroup key={g.name} label={g.name}>
                {g.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </optgroup>
            ))}
          </select>
        </label>
      ) : props.isTransfer ? (
        <p className="muted small">Transfer between your budget accounts: no category needed.</p>
      ) : null}

      <label className="field">
        <span>Memo</span>
        <input value={memo} onChange={(e) => setMemo(e.target.value)} maxLength={500} placeholder="Add a note" />
      </label>

      {error && <p className="error-text" role="alert">{error}</p>}
      {saved && <p className="muted small" role="status">Saved to YNAB.</p>}

      <button className="btn btn-primary" disabled={pending}>
        {pending ? "Saving…" : props.approved ? "Save" : "Save and approve"}
      </button>
      {!props.approved && (
        <button type="button" className="btn" disabled={pending} onClick={() => submit(true)}>
          Approve without changes
        </button>
      )}
      <p className="muted small">Changes are saved to YNAB as well.</p>
    </form>
  );
}
