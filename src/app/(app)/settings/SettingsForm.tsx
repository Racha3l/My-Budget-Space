"use client";

import { useActionState } from "react";
import type { Settings } from "@/lib/settings";
import { saveSettings } from "./actions";
import { WEEKDAY_NAMES } from "@/lib/weeks/weeks";

export function SettingsForm(props: {
  settings: Settings;
  currentPeriod: string;
  periods: { key: string; label: string }[];
  accounts: { id: string; name: string; type: string }[];
}) {
  const [message, action, pending] = useActionState(saveSettings, null);
  const s = props.settings;
  const accountSelect = (name: keyof Settings, label: string, hint: string, filter?: (t: string) => boolean) => (
    <label className="field">
      <span>{label}</span>
      <select name={name} defaultValue={(s[name] as string | null) ?? ""}>
        <option value="">Not set</option>
        {props.accounts.filter((a) => !filter || filter(a.type)).map((a) => (
          <option key={a.id} value={a.id}>{a.name}</option>
        ))}
      </select>
      <span className="muted small">{hint}</span>
    </label>
  );

  return (
    <form action={action} className="stack">
      <section className="card pad stack">
        <h2>Months</h2>
        <label className="field">
          <span>Payday (day of the month)</span>
          <input name="payday_day" type="number" inputMode="numeric" min={1} max={31} defaultValue={s.payday_day} required />
          <span className="muted small">
            If it falls on a weekend or bank holiday, the period starts on the working day before.
            Current month: {props.currentPeriod}.
          </span>
        </label>
        <label className="field">
          <span>Budget starts from</span>
          <select name="budget_start_period" defaultValue={s.budget_start_period ?? ""}>
            {props.periods.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}
          </select>
          <span className="muted small">
            Earlier transactions are ignored, and your account balances on this date become money to assign.
          </span>
        </label>
      </section>

      <section className="card pad stack">
        <h2>Your accounts</h2>
        {accountSelect("bills_account_id", "Bills account", "Rent, subscriptions and monthly outgoings (Santander).")}
        {accountSelect("spending_account_id", "Spending account", "Receives the weekly standing order.")}
        {accountSelect("credit_card_account_id", "Credit card", "Spending on it counts against the week.", (t) => t === "creditCard")}
      </section>

      <section className="card pad stack">
        <h2>Weekly spending</h2>
        <label className="field">
          <span>Standing order day</span>
          <select name="standing_order_weekday" defaultValue={s.standing_order_weekday ?? ""}>
            <option value="">Not set</option>
            {WEEKDAY_NAMES.map((d, i) => <option key={d} value={i}>{d}</option>)}
          </select>
          <span className="muted small">
            The day your weekly standing order reaches the Spending account. Weeks start on this day.
          </span>
        </label>
        <p className="muted small">
          Each week, your weekly spending categories get what they have left for the month,
          shared evenly over the weeks left. Choose those categories in Budget → Edit categories.
          A week never gets more than the month&rsquo;s money ÷ its weeks (you can change that
          maximum on the This week tab), so spending less saves the rest.
        </p>
      </section>

      {message && <p className={message === "Saved." ? "muted" : "error-text"} role="status">{message}</p>}
      <button className="btn btn-primary" disabled={pending}>{pending ? "Saving…" : "Save settings"}</button>
    </form>
  );
}
