import type { SupabaseClient } from "@supabase/supabase-js";
import { loadBudgetViews } from "@/lib/budget/views";
import { groupsIn } from "@/lib/budget/homes";
import { compareKeys, parseKey, paydayFor, periodByKey, shiftKey } from "@/lib/dates/pay-period";
import { formatShort } from "@/lib/dates/iso";
import { ViewToggle } from "./ViewToggle";
import { PlanView, type PlanSection } from "./PlanView";
import { Purchases, type PurchaseView } from "./Purchases";

const SECTIONS = [
  { home: "period", title: "Month" },
  { home: "week", title: "This week" },
  { home: "bills", title: "Bills" },
] as const;
/** How far ahead you can plan. */
const MAX_AHEAD = 6;

/** Plan tab: share out a coming pay before it arrives, and save up for future purchases. */
export async function PlanPage({ db, periodKey }: { db: SupabaseClient; periodKey?: string }) {
  // This month: for your usual pay, what's assigned now, and purchases.
  const now = await loadBudgetViews(db);
  const currentKey = now.ctx.current.key;
  const lastKey = shiftKey(currentKey, MAX_AHEAD);
  let key = periodKey && /^\d{4}-\d{2}$/.test(periodKey) ? periodKey : shiftKey(currentKey, 1);
  // This month can be opened too (to see a plan made for it), not earlier ones.
  if (compareKeys(key, currentKey) < 0) key = shiftKey(currentKey, 1);
  if (compareKeys(key, lastKey) > 0) key = lastKey;
  const period = periodByKey(key, now.ctx.payConfig);

  // The coming month: what targets will need then.
  const [ahead, planRes, amountsRes] = await Promise.all([
    loadBudgetViews(db, key),
    db.from("pay_plans").select("expected_income").eq("period_key", key).maybeSingle(),
    db.from("plan_amounts").select("category_id,amount").eq("period_key", key),
  ]);
  const planned = new Map((amountsRes.data ?? []).map((r) => [r.category_id as string, Number(r.amount)]));
  const assignedNow = new Map(now.all.map((c) => [c.id, c.assigned]));

  const sections: PlanSection[] = SECTIONS.map((s) => ({
    title: s.title,
    groups: groupsIn(ahead.groups, s.home).map((g) => ({
      name: g.name,
      rows: g.categories.map((c) => ({
        id: c.id,
        name: c.name,
        planned: planned.get(c.id) ?? 0,
        carried: c.carried,
        activity: c.activity,
        targetNeeded: c.target?.needed ?? null,
        assignedNow: assignedNow.get(c.id) ?? 0,
      })),
    })),
  })).filter((s) => s.groups.length > 0);

  // Future purchases, as they stand this month.
  const purchaseIds = new Set(now.ctx.categories.filter((c) => c.purchase && !c.hidden).map((c) => c.id));
  const byId = new Map(now.ctx.categories.map((c) => [c.id, c]));
  const purchases: PurchaseView[] = now.all
    .filter((c) => purchaseIds.has(c.id))
    .map((c) => {
      const cat = byId.get(c.id)!;
      return {
        id: c.id,
        name: c.name,
        cost: cat.target_amount ?? 0,
        date: cat.target_date ?? "",
        saved: c.available,
        perPeriod: c.target?.needed ?? 0,
        stillToAssign: c.target?.underfunded ?? 0,
        planned: compareKeys(key, currentKey) > 0 ? planned.get(c.id) ?? 0 : 0,
      };
    })
    .sort((a, b) => a.date.localeCompare(b.date));

  return (
    <>
      <ViewToggle view="plan" />
      <PlanView
        showActivity={now.ctx.settings.show_activity}
        period={{
          key,
          label: `${formatShort(period.start)} – ${formatShort(period.end)}`,
          payday: formatShort(paydayFor(parseKey(key).year, parseKey(key).month, now.ctx.payConfig)),
          prevKey: compareKeys(shiftKey(key, -1), currentKey) > 0 ? shiftKey(key, -1) : null,
          nextKey: compareKeys(key, lastKey) < 0 ? shiftKey(key, 1) : null,
          isNext: key === shiftKey(currentKey, 1),
          isCurrent: key === currentKey,
        }}
        expectedIncome={planRes.data?.expected_income == null ? null : Number(planRes.data.expected_income)}
        usualIncome={now.budget.income}
        sections={sections}
      />
      <Purchases
        purchases={purchases}
        planLabel={`${formatShort(period.start)} – ${formatShort(period.end)}`}
        periodKey={currentKey}
        all={now.all}
        readyToAssign={now.budget.readyToAssign}
      />
    </>
  );
}
