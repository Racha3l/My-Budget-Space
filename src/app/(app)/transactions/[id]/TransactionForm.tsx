"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { removePayeeRule, saveTransaction, setPayeeRule } from "../actions";

export function TransactionForm(props: {
  id: string;
  approved: boolean;
  memo: string;
  category: string;
  canCategorise: boolean;
  isTransfer: boolean;
  isInflow: boolean;
  groups: { name: string; categories: { id: string; name: string }[] }[];
  payee: string;
  /** Set when this payee can have an "always" rule. */
  payeeKey: string | null;
  /** The category this payee always goes to, if you set one. */
  ruleCategoryId: string | null;
}) {
  const router = useRouter();
  const [category, setCategory] = useState(props.category);
  const [memo, setMemo] = useState(props.memo);
  const [always, setAlways] = useState(props.ruleCategoryId !== null);
  const isCategoryId = /^[0-9a-f-]{36}$/i.test(category);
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
      if (props.payeeKey && !approveOnly) {
        if (always && isCategoryId && category !== props.ruleCategoryId) {
          const rr = await setPayeeRule(props.payeeKey, category, props.payee);
          if (!rr.ok) return setError(rr.error);
        } else if ((!always || !isCategoryId) && props.ruleCategoryId) {
          const rr = await removePayeeRule(props.payeeKey);
          if (!rr.ok) return setError(rr.error);
        }
      }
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
      ) : null}
      {props.canCategorise && props.payeeKey && (
        <label className="check-row">
          <input type="checkbox" checked={always} disabled={!isCategoryId} onChange={(e) => setAlways(e.target.checked)} />
          <span>
            Always put {props.payee} payments in this category
            {props.ruleCategoryId && props.ruleCategoryId !== category && always && isCategoryId
              ? <span className="muted small block">Changes the category it always goes to.</span> : null}
          </span>
        </label>
      )}
      {props.canCategorise ? null : props.isTransfer ? (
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
