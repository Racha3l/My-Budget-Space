"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { formatMilliunits, parsePoundsInput, milliunitsToInput } from "@/lib/money";
import { recategoriseSplit, splitTransaction } from "../actions";

type Groups = { name: string; categories: { id: string; name: string }[] }[];

function CategorySelect(props: { value: string; onChange: (v: string) => void; groups: Groups; withRta?: boolean; label: string }) {
  return (
    <select aria-label={props.label} value={props.value} onChange={(e) => props.onChange(e.target.value)}>
      <option value="">Uncategorised</option>
      {props.withRta && (
        <optgroup label="Income"><option value="rta">Ready to Assign</option></optgroup>
      )}
      {props.groups.map((g) => (
        <optgroup key={g.name} label={g.name}>
          {g.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </optgroup>
      ))}
    </select>
  );
}

/** Splits an unsplit transaction into parts. Saved to YNAB. */
export function SplitEditor(props: { id: string; amount: number; groups: Groups; isInflow: boolean }) {
  const router = useRouter();
  const total = Math.abs(props.amount);
  const [open, setOpen] = useState(false);
  const [parts, setParts] = useState([
    { category: "", amount: milliunitsToInput(total), memo: "" },
    { category: "", amount: "", memo: "" },
  ]);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const entered = parts.reduce((n, p) => n + (parsePoundsInput(p.amount) ?? 0), 0);
  const remaining = total - entered;
  const update = (i: number, patch: Partial<(typeof parts)[number]>) =>
    setParts((ps) => ps.map((p, j) => (j === i ? { ...p, ...patch } : p)));

  if (!open) {
    return (
      <button type="button" className="btn" onClick={() => setOpen(true)}>
        Split across categories
      </button>
    );
  }

  return (
    <form
      className="card pad stack"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await splitTransaction({ id: props.id, parts });
          if (!r.ok) return setError(r.error);
          router.refresh();
        });
      }}
    >
      <h2 className="small muted">Split {formatMilliunits(total)}</h2>
      {parts.map((p, i) => (
        <fieldset key={i} className="split-part">
          <legend className="small muted">Part {i + 1}</legend>
          <CategorySelect label={`Part ${i + 1} category`} value={p.category} onChange={(v) => update(i, { category: v })} groups={props.groups} withRta={props.isInflow} />
          <div className="row">
            <input aria-label={`Part ${i + 1} amount`} inputMode="decimal" placeholder="0.00" value={p.amount}
              onChange={(e) => update(i, { amount: e.target.value })} />
            <input aria-label={`Part ${i + 1} memo`} placeholder="Memo" value={p.memo} maxLength={200}
              onChange={(e) => update(i, { memo: e.target.value })} />
          </div>
          {parts.length > 2 && (
            <button type="button" className="link small" onClick={() => setParts((ps) => ps.filter((_, j) => j !== i))}>
              Remove part
            </button>
          )}
        </fieldset>
      ))}
      <div className="row between">
        <button type="button" className="btn" disabled={parts.length >= 20}
          onClick={() => setParts((ps) => [...ps, { category: "", amount: remaining > 0 ? milliunitsToInput(remaining) : "", memo: "" }])}>
          Add part
        </button>
        <span className={remaining === 0 ? "muted small" : "error-text small"} role="status">
          {remaining === 0 ? "Adds up" : remaining > 0 ? `${formatMilliunits(remaining)} left to split` : `${formatMilliunits(-remaining)} too much`}
        </span>
      </div>
      {error && <p className="error-text" role="alert">{error}</p>}
      <button className="btn btn-primary" disabled={pending || remaining !== 0}>
        {pending ? "Saving…" : "Save split"}
      </button>
      <p className="muted small">The split is saved to YNAB. After that, YNAB only lets you change each part&apos;s category here in the app.</p>
    </form>
  );
}

/** Shows an existing split and lets you change each part's category (app only). */
export function SplitRecategorise(props: {
  id: string;
  parts: { id: string; amount: number; memo: string | null; category: string }[];
  groups: Groups;
}) {
  const router = useRouter();
  const [cats, setCats] = useState(() => Object.fromEntries(props.parts.map((p) => [p.id, p.category])));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const dirty = props.parts.some((p) => cats[p.id] !== p.category);

  return (
    <form
      className="card pad stack"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const changes = props.parts
            .filter((p) => cats[p.id] !== p.category)
            .map((p) => ({ subId: p.id, category: cats[p.id] }));
          const r = await recategoriseSplit(props.id, changes);
          if (!r.ok) return setError(r.error);
          setError(null);
          router.refresh();
        });
      }}
    >
      <h2 className="small muted">Split</h2>
      {props.parts.map((p, i) => (
        <div key={p.id} className="split-part">
          <div className="row between">
            <span>{p.memo || `Part ${i + 1}`}</span>
            <span className="money">{formatMilliunits(p.amount)}</span>
          </div>
          <CategorySelect label={`${p.memo || `Part ${i + 1}`} category`} value={cats[p.id]} onChange={(v) => setCats((c) => ({ ...c, [p.id]: v }))} groups={props.groups} withRta={p.category === "rta"} />
        </div>
      ))}
      {error && <p className="error-text" role="alert">{error}</p>}
      {dirty && <button className="btn btn-primary" disabled={pending}>{pending ? "Saving…" : "Save categories"}</button>}
      <p className="muted small">YNAB doesn&apos;t allow apps to edit an existing split, so these categories are saved in this app only.</p>
    </form>
  );
}
