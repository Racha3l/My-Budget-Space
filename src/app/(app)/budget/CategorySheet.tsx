"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { applyAmountInput, formatMilliunits, milliunitsToInput } from "@/lib/money";
import { assignForTargets, clearTarget, deleteCategory, moveCategoryToGroup, moveMoney, renameItem, setAssigned, setCategoryHome, setDueDay, setHidden, setTarget, type ActionResult } from "./actions";
import { availableClass, CategoryNote, type CategoryHome, type CategoryView } from "./BudgetView";

const HOMES: { value: CategoryHome; label: string }[] = [
  { value: "period", label: "Month" },
  { value: "week", label: "This week" },
  { value: "bills", label: "Bills" },
];

const RTA = "rta";

export function CategorySheet(props: {
  periodKey: string;
  category: CategoryView;
  all: CategoryView[];
  readyToAssign: number;
  onClose: () => void;
  onOpen: (id: string) => void;
}) {
  const { periodKey, category: c, all, readyToAssign, onClose } = props;
  const [assigned, setAssignedText] = useState(milliunitsToInput(c.assigned));
  const [moveAmount, setMoveAmount] = useState("");
  const [direction, setDirection] = useState<"to" | "from">(c.available < 0 ? "from" : "to");
  const [other, setOther] = useState<string>(RTA);
  const [tType, setTType] = useState(c.targetSettings?.type ?? "set_aside");
  const [tAmount, setTAmount] = useState(c.targetSettings?.amount ?? "");
  const [tDate, setTDate] = useState(c.targetSettings?.date ?? "");
  const [editingTarget, setEditingTarget] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [dueDay, setDueDayText] = useState(c.dueDay ? String(c.dueDay) : "");
  const noSetDay = c.dueDay === 0;
  const [nameText, setNameText] = useState(c.name);
  const [groupId, setGroupId] = useState(c.groupId ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [onClose]);

  const run = (fn: () => Promise<ActionResult>, close = false) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) setError(r.error);
      else {
        setError(null);
        setMoveAmount("");
        if (close) onClose();
      }
    });

  const others = all.filter((o) => o.id !== c.id);
  // Every group on screen, in order, for "Move to group".
  // (not the credit card payments group, which only holds card categories).
  const groupOptions = [...new Map(all.filter((o) => o.groupId && o.movable !== false).map((o) => [o.groupId!, o.groupName ?? ""])).entries()];
  const saveNameAndGroup = async (): Promise<ActionResult> => {
    const trimmed = nameText.trim();
    if (trimmed && trimmed !== c.name) {
      const r = await renameItem("category", c.id, trimmed);
      if (!r.ok) return r;
    }
    if (groupId && groupId !== c.groupId) return moveCategoryToGroup(c.id, groupId);
    return { ok: true };
  };
  const nameOrGroupChanged = (nameText.trim() !== "" && nameText.trim() !== c.name) || (groupId !== "" && groupId !== (c.groupId ?? ""));
  const sources = others.filter((o) => o.available > 0).sort((a, b) => b.available - a.available);
  const overspend = c.available < 0 ? -c.available : 0;

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" aria-hidden />
        <header className="sheet-header">
          <h2 id="sheet-title">{c.name}</h2>
          <button className="btn btn-ghost btn-small" onClick={onClose}>Done</button>
        </header>

        <div className="sheet-available">
          <span className="muted small">Available</span>
          <span className={`${availableClass(c.available, c)} big`}>{formatMilliunits(c.available)}</span>
          <CategoryNote c={c} />
        </div>
        <dl className="figures">
          <div><dt>From last period</dt><dd>{formatMilliunits(c.carried)}</dd></div>
          <div><dt>Assigned</dt><dd>{formatMilliunits(c.assigned)}</dd></div>
          <div><dt>Activity</dt><dd>{formatMilliunits(c.activity)}</dd></div>
        </dl>

        {error && <p className="error-text" role="alert">{error}</p>}

        {overspend > 0 && (
          <section className="sheet-section">
            <h3>Cover {formatMilliunits(overspend)} overspending from</h3>
            {sources.length === 0 && readyToAssign <= 0 && <p className="muted small">No category has money available.</p>}
            <ul className="list card">
              {readyToAssign > 0 && (
                <li>
                  <button className="row-link" disabled={pending}
                    onClick={() => run(() => moveMoney(periodKey, RTA, c.id, milliunitsToInput(Math.min(overspend, readyToAssign))))}>
                    <span>Ready to Assign</span>
                    <span className="pill pos">{formatMilliunits(readyToAssign)}</span>
                  </button>
                </li>
              )}
              {sources.slice(0, 8).map((s) => (
                <li key={s.id}>
                  <button className="row-link" disabled={pending}
                    onClick={() => run(() => moveMoney(periodKey, s.id, c.id, milliunitsToInput(Math.min(overspend, s.available))))}>
                    <span>{s.name}</span>
                    <span className="pill pos">{formatMilliunits(s.available)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="sheet-section">
          <h3>Assigned this period</h3>
          <form className="inline-form" onSubmit={(e) => {
            e.preventDefault();
            // "+20" adds to what's assigned; "-5" takes some off.
            const amount = applyAmountInput(assigned, c.assigned);
            const text = amount === null ? assigned : milliunitsToInput(amount);
            setAssignedText(text);
            run(() => setAssigned(periodKey, c.id, text));
          }}>
            <span className="currency-input">
              <span aria-hidden>£</span>
              <input inputMode="decimal" value={assigned} onChange={(e) => setAssignedText(e.target.value)}
                onFocus={(e) => e.target.select()} aria-label={`Assigned to ${c.name}`} />
            </span>
            <button className="btn btn-primary" disabled={pending}>Save</button>
          </form>
          <p className="muted small">Type +20 to add £20, or -5 to take £5 off.</p>
        </section>

        <section className="sheet-section">
          <h3>Move money</h3>
          <div className="segmented" role="group" aria-label="Direction">
            <button className={direction === "to" ? "on" : ""} onClick={() => setDirection("to")}>Move from {c.name}</button>
            <button className={direction === "from" ? "on" : ""} onClick={() => setDirection("from")}>Move into {c.name}</button>
          </div>
          <form className="stack" onSubmit={(e) => {
            e.preventDefault();
            run(() => direction === "to"
              ? moveMoney(periodKey, c.id, other, moveAmount)
              : moveMoney(periodKey, other, c.id, moveAmount));
          }}>
            <label className="field">
              <span>{direction === "to" ? "To" : "From"}</span>
              <select value={other} onChange={(e) => setOther(e.target.value)}>
                <option value={RTA}>Ready to Assign ({formatMilliunits(readyToAssign)})</option>
                {others.map((o) => (
                  <option key={o.id} value={o.id}>{o.name} ({formatMilliunits(o.available)})</option>
                ))}
              </select>
            </label>
            <div className="inline-form">
              <span className="currency-input">
                <span aria-hidden>£</span>
                <input inputMode="decimal" placeholder="0.00" value={moveAmount}
                  onChange={(e) => setMoveAmount(e.target.value)} aria-label="Amount to move" />
              </span>
              <button className="btn btn-primary" disabled={pending || !moveAmount}>Move</button>
            </div>
          </form>
        </section>


        {!c.card && (
          <section className="sheet-section">
            <h3>Target</h3>
            {c.target && !editingTarget && (
              <div className="card pad stack target-box">
                <span>{c.target.label}</span>
                <span className="small muted">
                  Needs {formatMilliunits(c.target.needed)} this month
                  {c.target.met ? " · met ✓" : ` · ${formatMilliunits(c.target.underfunded)} to go`}
                </span>
                <div className="inline-form">
                  {!c.target.met && readyToAssign > 0 && (
                    <button className="btn btn-primary btn-small" disabled={pending}
                      onClick={() => run(() => assignForTargets(periodKey, c.id))}>
                      Assign {formatMilliunits(Math.min(c.target.underfunded, readyToAssign))}
                    </button>
                  )}
                  <button className="btn btn-small" onClick={() => setEditingTarget(true)}>Edit</button>
                  <button className="btn btn-ghost btn-small" disabled={pending}
                    onClick={() => run(() => clearTarget(c.id))}>Remove</button>
                </div>
              </div>
            )}
            {(!c.target || editingTarget) && (
              <form className="stack" onSubmit={(e) => {
                e.preventDefault();
                run(async () => {
                  const r = await setTarget({ categoryId: c.id, type: tType, amount: tAmount, date: tDate });
                  if (r.ok) setEditingTarget(false);
                  return r;
                });
              }}>
                <label className="field">
                  <span>Type</span>
                  <select value={tType} onChange={(e) => setTType(e.target.value as typeof tType)}>
                    <option value="set_aside">Set aside an amount each month</option>
                    <option value="refill">Refill up to an amount</option>
                    <option value="by_date">Have an amount by a date</option>
                  </select>
                </label>
                <div className="inline-form">
                  <span className="currency-input">
                    <span aria-hidden>£</span>
                    <input inputMode="decimal" placeholder="0.00" value={tAmount}
                      onChange={(e) => setTAmount(e.target.value)} aria-label="Target amount" />
                  </span>
                  {tType === "by_date" && (
                    <input type="date" value={tDate} onChange={(e) => setTDate(e.target.value)} aria-label="Target date" />
                  )}
                </div>
                <div className="inline-form">
                  <button className="btn btn-primary btn-small" disabled={pending || !tAmount}>Save target</button>
                  {editingTarget && <button type="button" className="btn btn-ghost btn-small" onClick={() => setEditingTarget(false)}>Cancel</button>}
                </div>
              </form>
            )}
          </section>
        )}

        <section className="sheet-section">
          <h3>Name and group</h3>
          <form className="stack" onSubmit={(e) => { e.preventDefault(); run(saveNameAndGroup); }}>
            <label className="field">
              <span className="small muted">Name</span>
              <input value={nameText} onChange={(e) => setNameText(e.target.value)} maxLength={80} aria-label="Category name" />
            </label>
            {c.movable !== false && groupOptions.length > 1 && (
              <label className="field">
                <span className="small muted">Group</span>
                <select value={groupId} onChange={(e) => setGroupId(e.target.value)} aria-label="Group">
                  {groupOptions.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                </select>
              </label>
            )}
            {nameOrGroupChanged && <button className="btn btn-small" disabled={pending}>Save</button>}
          </form>
        </section>

        {c.home && c.movable !== false && (
          <section className="sheet-section">
            <h3>Show in</h3>
            <div className="segmented" role="group" aria-label="Show this category in">
              {HOMES.map((h) => (
                <button
                  key={h.value}
                  type="button"
                  className={c.home === h.value ? "on" : ""}
                  aria-pressed={c.home === h.value}
                  disabled={pending}
                  onClick={() => c.home !== h.value && run(() => setCategoryHome(c.id, h.value), true)}
                >
                  {h.label}
                </button>
              ))}
            </div>
            <p className="muted small">
              {c.home === "week"
                ? "Money assigned here counts towards your weekly allowance."
                : c.home === "bills"
                  ? "Shown on the Bills tab with what's going out of your Bills account."
                  : "Shown on the Month tab."}
            </p>
          </section>
        )}

        {c.home === "bills" && (
          <section className="sheet-section">
            <h3>Day it goes out</h3>
            <form className="inline-form" onSubmit={(e) => { e.preventDefault(); run(() => setDueDay(c.id, dueDay)); }}>
              <input inputMode="numeric" placeholder={c.due?.guessed ? String(c.due.day) : "e.g. 15"} value={dueDay}
                onChange={(e) => setDueDayText(e.target.value.replace(/\D/g, "").slice(0, 2))}
                aria-label="Day of the month it goes out" className="day-input" />
              <button className="btn btn-small" disabled={pending}>Save</button>
              <button type="button" className={`btn btn-small${noSetDay ? " btn-primary" : ""}`} disabled={pending || noSetDay}
                onClick={() => { setDueDayText(""); run(() => setDueDay(c.id, "N/A")); }}>
                N/A
              </button>
            </form>
            <p className="muted small">
              {noSetDay
                ? "No set day: it doesn't always go out on the same day. Type a day and save to change it."
                : c.dueDay ? "Clear the box and save to let the app work it out from your transactions. N/A if it has no set day."
                : "Day of the month, 1–31. Leave blank and the app uses the day of its last payment. N/A if it has no set day."}
            </p>
          </section>
        )}

        <Link href={`/accounts/all?category=${c.id}&p=${periodKey}`} className="btn sheet-link">
          See this period&rsquo;s transactions
        </Link>

        <section className="sheet-section stack">
          <h3>Don&rsquo;t need it?</h3>
          <button type="button" className="btn" disabled={pending} onClick={() => run(() => setHidden("category", c.id, true), true)}>
            Hide category
          </button>
          <p className="muted small">
            Hidden categories keep their money and history. Bring one back from{" "}
            <Link href="/budget/categories" className="link">Edit categories</Link> (tick &ldquo;Show hidden&rdquo;).
          </p>
          {c.movable !== false && (
            confirmDelete ? (
              <div className="confirm-box stack">
                <p className="small">
                  Delete <strong>{c.name}</strong> for good? Money assigned to it in any month goes back to
                  Ready to Assign, and its transactions become uncategorised. This can&rsquo;t be undone.
                </p>
                <div className="inline-form">
                  <button type="button" className="btn danger" disabled={pending} onClick={() => run(() => deleteCategory(c.id), true)}>
                    Yes, delete it
                  </button>
                  <button type="button" className="btn btn-ghost" onClick={() => setConfirmDelete(false)}>Cancel</button>
                </div>
              </div>
            ) : (
              <button type="button" className="btn btn-ghost danger-text" disabled={pending} onClick={() => setConfirmDelete(true)}>
                Delete category…
              </button>
            )
          )}
        </section>
      </div>
    </div>
  );
}
