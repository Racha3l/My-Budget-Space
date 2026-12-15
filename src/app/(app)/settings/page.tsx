import { requireUser } from "@/lib/supabase/server";
import { getBudgetContext } from "@/lib/budget/load";
import { getAccounts } from "@/lib/data";
import { periodByKey, shiftKey } from "@/lib/dates/pay-period";
import { formatShort } from "@/lib/dates/iso";
import { signOut } from "@/app/login/actions";
import { SettingsForm } from "./SettingsForm";
import { PayeeRules } from "./PayeeRules";
import { NotBills } from "./NotBills";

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

  // Payments marked "not a bill", named by your label or the payee.
  const { data: hiddenRows } = await supabase.from("bill_rules").select("bill_key,label").eq("hidden", true);
  const payeeIds = (hiddenRows ?? []).map((r) => r.bill_key as string).filter((k) => k.startsWith("payee:")).map((k) => k.slice(6));
  const { data: payeeRows } = payeeIds.length
    ? await supabase.from("payees").select("id,name").in("id", payeeIds)
    : { data: [] as { id: string; name: string }[] };
  const payeeName = new Map((payeeRows ?? []).map((p) => [p.id as string, p.name as string]));
  const notBills = (hiddenRows ?? []).map((r) => {
    const key = r.bill_key as string;
    const fallback = key.startsWith("payee:") ? payeeName.get(key.slice(6)) : key.startsWith("import:") ? key.slice(7) : null;
    return { key, label: (r.label as string | null) ?? fallback ?? "A payee with no recent payments" };
  }).sort((a, b) => a.label.localeCompare(b.label));

  // Offer the last 12 months (and the current setting) as start options.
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
      <NotBills items={notBills} />
    </>
  );
}
