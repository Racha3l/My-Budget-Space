"use client";

import { useState, useTransition } from "react";
import { addCategory, addGroup, deleteCategory, renameItem, reorder, setHidden, setWeekly, type ActionResult } from "../actions";

interface Cat { id: string; name: string; hidden: boolean; linked: boolean; weekly: boolean; card?: boolean }
interface Group { id: string; name: string; hidden: boolean; categories: Cat[] }

export function CategoryEditor({ groups }: { groups: Group[] }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [showHidden, setShowHidden] = useState(false);

  const run = (fn: () => Promise<ActionResult>, after?: () => void) =>
    start(async () => {
      const r = await fn();
      setError(r.ok ? null : r.error);
      if (r.ok) after?.();
    });

  const nameForm = (key: string, onSave: (name: string) => Promise<ActionResult>, placeholder: string) => (
    <form className="inline-form" onSubmit={(e) => { e.preventDefault(); run(() => onSave(text), () => setEditing(null)); }}>
      <input autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder} aria-label={placeholder} />
      <button className="btn btn-primary btn-small" disabled={pending}>Save</button>
      <button type="button" className="btn btn-ghost btn-small" onClick={() => setEditing(null)}>Cancel</button>
    </form>
  );
  const startEdit = (key: string, initial = "") => { setEditing(key); setText(initial); };

  return (
    <div className="editor">
      {error && <p className="error-text" role="alert">{error}</p>}
      <label className="toggle small muted">
        <input type="checkbox" checked={showHidden} onChange={(e) => setShowHidden(e.target.checked)} /> Show hidden
      </label>

      {groups.filter((g) => showHidden || !g.hidden).map((g, gi, list) => (
        <section key={g.id} className={g.hidden ? "is-hidden" : ""}>
          <div className="editor-group">
            {editing === `g:${g.id}` ? nameForm(g.id, (n) => renameItem("group", g.id, n), "Group name") : (
              <>
                <button className="editor-name strong" onClick={() => startEdit(`g:${g.id}`, g.name)}>{g.name}</button>
                <span className="editor-tools">
                  <button onClick={() => run(() => setWeekly("group", g.id, !g.categories.every((c) => c.weekly)))}>
                    {g.categories.length > 0 && g.categories.every((c) => c.weekly) ? "None weekly" : "All weekly"}
                  </button>
                  <button aria-label={`Move ${g.name} up`} disabled={gi === 0 || pending} onClick={() => run(() => reorder("group", g.id, -1))}>↑</button>
                  <button aria-label={`Move ${g.name} down`} disabled={gi === list.length - 1 || pending} onClick={() => run(() => reorder("group", g.id, 1))}>↓</button>
                  <button onClick={() => run(() => setHidden("group", g.id, !g.hidden))}>{g.hidden ? "Show" : "Hide"}</button>
                </span>
              </>
            )}
          </div>
          <ul className="card list">
            {g.categories.filter((c) => showHidden || !c.hidden).map((c, ci, cats) => (
              <li key={c.id} className={`editor-row ${c.hidden ? "is-hidden" : ""}`}>
                {editing === `c:${c.id}` ? nameForm(c.id, (n) => renameItem("category", c.id, n), "Category name") : (
                  <>
                    <button className="editor-name" onClick={() => startEdit(`c:${c.id}`, c.name)}>
                      {c.name}
                      {!c.linked && <span className="muted small"> · app only</span>}
                    </button>
                    <span className="editor-tools">
                      <button className={`weekly-toggle ${c.weekly ? "on" : ""}`} aria-pressed={c.weekly}
                        onClick={() => run(() => setWeekly("category", c.id, !c.weekly))}>Weekly</button>
                      <button aria-label={`Move ${c.name} up`} disabled={ci === 0 || pending} onClick={() => run(() => reorder("category", c.id, -1))}>↑</button>
                      <button aria-label={`Move ${c.name} down`} disabled={ci === cats.length - 1 || pending} onClick={() => run(() => reorder("category", c.id, 1))}>↓</button>
                      <button onClick={() => run(() => setHidden("category", c.id, !c.hidden))}>{c.hidden ? "Show" : "Hide"}</button>
                      {!c.card && <button className="danger-text" aria-label={`Delete ${c.name}`} disabled={pending}
                        onClick={() => {
                          if (window.confirm(`Delete "${c.name}" for good? Money assigned to it in any pay period goes back to Ready to Assign and its transactions become uncategorised. If it came from YNAB, copying categories from YNAB again would bring it back. This can't be undone.`)) {
                            run(() => deleteCategory(c.id));
                          }
                        }}>Delete</button>}
                    </span>
                  </>
                )}
              </li>
            ))}
            <li className="editor-row">
              {editing === `new:${g.id}` ? nameForm(g.id, (n) => addCategory(g.id, n), "New category name") : (
                <button className="editor-add" onClick={() => startEdit(`new:${g.id}`)}>+ Add category</button>
              )}
            </li>
          </ul>
        </section>
      ))}

      <div className="top-gap">
        {editing === "new-group" ? nameForm("new-group", addGroup, "New group name") : (
          <button className="btn" onClick={() => startEdit("new-group")}>+ Add group</button>
        )}
      </div>
    </div>
  );
}
