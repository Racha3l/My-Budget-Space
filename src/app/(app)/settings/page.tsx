import { requireUser } from "@/lib/supabase/server";
import { getBudgetContext } from "@/lib/budget/load";
import { getAccounts } from "@/lib/data";
import { periodByKey, shiftKey } from "@/lib/dates/pay-period";
import { formatShort } from "@/lib/dates/iso";
import { signOut } from "@/app/login/actions";
import { SettingsForm } from "./SettingsForm";
import { PayeeRules } from "./PayeeRules";

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  const { supabase } = await requireUser();
  const [ctx, accounts] = await Promise.all([getBudgetContext(supabase), getAccounts(supabase)]);
  const open = accounts.filter((a) => !a.closed);
  const { data: ruleRows } = await supabase.from("payee_rules").select("payee_key,label,category_id").order("label");
  const catName = new Map(ctx.categories.map((c) => [c.id, c.name]));
  const rules = (ruleRows ?? []).map((r) => ({
    key: r.payee_key as string,
    payee: r.label as string,
    category: catName.get(r.category_id as string) ?? "A deleted category",
  }));

  // Offer the last 12 pay periods (and the current setting) as start options.
  const keys = new Set<string>([ctx.startKey]);
  for (let i = 0; i < 12; i++) keys.add(shiftKey(ctx.current.key, -i));
  const periods = [...keys].sort().reverse().map((k) => {
    const p = periodByKey(k, ctx.payConfig);
    return { key: k, label: `${formatShort(p.start)} – ${formatShort(p.end)} ${p.start.slice(0, 4)}` };
  });

  return (
    <>
      <header className="page-header">
        <h1>Settings</h1>
        <form action={signOut}><button className="btn btn-ghost btn-small">Sign out</button></form>
      </header>
      <SettingsForm
        settings={{ ...ctx.settings, budget_start_period: ctx.startKey }}
        currentPeriod={`${formatShort(ctx.current.start)} – ${formatShort(ctx.current.end)}`}
        periods={periods}
        accounts={open.map((a) => ({ id: a.id, name: a.name, type: a.type }))}
      />
      <PayeeRules rules={rules} />
    </>
  );
}
