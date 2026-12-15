import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAll } from "@/lib/fetch-all";
import { getBudgetContext } from "@/lib/budget/load";
import { RTA, getStandingOrderIds, makeCategoryResolver } from "@/lib/budget/categories";
import { compareKeys, periodByKey, shiftKey } from "@/lib/dates/pay-period";
import { standingOrderDays } from "@/lib/weeks/weeks";
import { addDays } from "@/lib/dates/iso";
import { applyBillRules, predictUpcoming, standingOrdersLeft, type BillOut, type BillRule, type PeriodBills } from "./upcoming";

type Row = {
  id: string; date: string; amount: number; memo: string | null; payee_id: string | null;
  import_payee_name: string | null; ynab_category_id: string | null; app_category_id: string | null;
  transfer_account_id: string | null;
};

/** Everything the Bills view needs for one month. */
export async function loadBills(db: SupabaseClient, requestedKey?: string) {
  const ctx = await getBudgetContext(db);
  const { settings, payConfig, categories, today } = ctx;
  const billsId = settings.bills_account_id;
  if (!billsId) return { ready: false as const };

  // Any past month, this one, or next one (a forecast).
  const nextKey = shiftKey(ctx.current.key, 1);
  let key = requestedKey && /^\d{4}-\d{2}$/.test(requestedKey) ? requestedKey : ctx.current.key;
  if (compareKeys(key, nextKey) > 0) key = nextKey;
  const period = periodByKey(key, payConfig);
  const history = [1, 2, 3].map((i) => periodByKey(shiftKey(key, -i), payConfig));
  const from = history[2].start;

  const [accountsRes, payeesRes, ynabCatsRes, rows] = await Promise.all([
    db.from("accounts").select("id,name,balance").eq("deleted", false),
    fetchAll<{ id: string; name: string }>((a, b) => db.from("payees").select("id,name").order("id").range(a, b)),
    fetchAll<{ id: string; name: string }>((a, b) => db.from("ynab_categories").select("id,name").order("id").range(a, b)),
    fetchAll<Row>((a, b) =>
      db.from("transactions")
        .select("id,date,amount,memo,payee_id,import_payee_name,ynab_category_id,app_category_id,transfer_account_id")
        .eq("account_id", billsId).eq("deleted", false).lt("amount", 0)
        .gte("date", from).lte("date", period.end)
        .order("id").range(a, b)),
  ]);
  const accounts = new Map((accountsRes.data ?? []).map((a) => [a.id as string, a]));
  const payees = new Map(payeesRes.map((p) => [p.id, p.name]));
  const ynabNames = new Map(ynabCatsRes.map((c) => [c.id, c.name]));
  const appNames = new Map(categories.map((c) => [c.id, c.name]));
  const resolve = makeCategoryResolver(categories, settings.rta_ynab_category_id);

  const ids = rows.map((r) => r.id);
  const splitIds = new Set<string>();
  for (let i = 0; i < ids.length; i += 200) {
    const { data } = await db.from("subtransactions").select("transaction_id").eq("deleted", false).in("transaction_id", ids.slice(i, i + 200));
    for (const s of data ?? []) splitIds.add(s.transaction_id as string);
  }
  const standingOrderIds = await getStandingOrderIds(db, settings, from, period.end);
  const spendingId = settings.spending_account_id;

  const categoryOf = (r: Row) => {
    if (splitIds.has(r.id)) return "Split";
    const id = resolve(r);
    if (id === RTA) return "Ready to Assign";
    if (id) return appNames.get(id) ?? null;
    const y = r.ynab_category_id ? ynabNames.get(r.ynab_category_id) : null;
    return y && !/^(uncategori[sz]ed|split)/i.test(y) ? y : null;
  };

  const categoryIdOf = (r: Row) => {
    const id = resolve(r);
    return id === RTA ? "rta" : id ?? "";
  };

  const standingOrders: { id: string; date: string; amount: number }[] = [];
  const bills: BillOut[] = [];
  for (const r of rows) {
    const amount = -Number(r.amount);
    // The weekly standing order to Spending is shown on its own line.
    if (standingOrderIds.has(r.id) || (spendingId && r.transfer_account_id === spendingId)) {
      standingOrders.push({ id: r.id, date: r.date, amount });
      continue;
    }
    const payeeName = (r.payee_id && payees.get(r.payee_id)) || r.import_payee_name || "(no payee)";
    const to = r.transfer_account_id ? accounts.get(r.transfer_account_id) : null;
    bills.push({
      id: r.id,
      date: r.date,
      amount,
      key: r.transfer_account_id ? `transfer:${r.transfer_account_id}`
        : r.payee_id ? `payee:${r.payee_id}` : `import:${(r.import_payee_name ?? "").toLowerCase()}`,
      label: to ? `Transfer to ${to.name}` : payeeName,
      category: r.transfer_account_id ? null : categoryOf(r),
      categoryEdit: r.transfer_account_id ? "none" : splitIds.has(r.id) ? "split" : "id",
      categoryId: categoryIdOf(r),
    });
  }

  const inPeriod = (p: { start: string; end: string }) => (b: { date: string }) => b.date >= p.start && b.date <= p.end;
  const current: PeriodBills = { start: period.start, end: period.end, bills: bills.filter(inPeriod(period)) };
  const past: PeriodBills[] = history.map((h) => ({ start: h.start, end: h.end, bills: bills.filter(inPeriod(h)) }));
  // Periods before your YNAB history starts would wrongly look empty.
  const firstDate = rows.reduce<string | null>((a, r) => (a === null || r.date < a ? r.date : a), null);
  const usableHistory = past.filter((h) => firstDate !== null && h.start >= addDays(firstDate, -3));
  const predicted = predictUpcoming(current, usableHistory.length ? usableHistory : past.slice(0, 1), today);

  // Your changes: "Not a bill", your own name/amount/day, bills you added.
  const [skipRes, rulesRes] = await Promise.all([
    db.from("bill_skips").select("bill_key, label").eq("period_key", key),
    db.from("bill_rules").select("bill_key, label, hidden, amount, day_of_month, manual"),
  ]);
  if (skipRes.error) throw new Error(`Couldn't load skipped bills: ${skipRes.error.message}`);
  if (rulesRes.error) throw new Error(`Couldn't load your bill changes: ${rulesRes.error.message}`);
  const rules: BillRule[] = (rulesRes.data ?? []).map((r) => ({
    key: r.bill_key as string,
    label: (r.label as string | null) ?? null,
    hidden: Boolean(r.hidden),
    amount: r.amount == null ? null : Number(r.amount),
    dayOfMonth: (r.day_of_month as number | null) ?? null,
    manual: Boolean(r.manual),
  }));
  const ruleByKey = new Map(rules.map((r) => [r.key, r]));
  const withRules = applyBillRules(predicted, rules, period, today);

  // Bills you said you won't pay this month.
  const skipRows = skipRes.data ?? [];
  const skippedKeys = new Set(skipRows.map((r) => r.bill_key as string));
  const upcoming = withRules
    .filter((u) => !skippedKeys.has(u.key))
    .map((u) => ({ ...u, dayOfMonth: u.noSetDay ? 0 : Number(u.expected.slice(8, 10)) }));
  const skipped = skipRows
    .filter((r) => !ruleByKey.get(r.bill_key as string)?.hidden)
    .map((r) => {
      const match = withRules.find((u) => u.key === r.bill_key);
      return { key: r.bill_key as string, label: match?.label ?? (r.label as string), amount: match?.amount ?? null };
    });

  // "Not a bill": kept out of the bills lists and totals, shown separately.
  const isHidden = (k: string) => ruleByKey.get(k)?.hidden === true;
  const named = (b: BillOut) => ({ ...b, label: ruleByKey.get(b.key)?.label ?? b.label });
  const paidBills = current.bills.filter((b) => !isHidden(b.key)).map(named);
  const notBillsPaid = current.bills.filter((b) => isHidden(b.key));
  const nameOf = new Map(bills.map((b) => [b.key, b.label]));
  const hidden = rules
    .filter((r) => r.hidden)
    .map((r) => ({ key: r.key, label: r.label ?? nameOf.get(r.key) ?? "A payee with no recent payments" }));

  const soPaid = standingOrders.filter(inPeriod(period)).sort((a, b) => a.date.localeCompare(b.date));
  const weekday = settings.standing_order_weekday;
  const soDays = weekday === null || weekday === undefined ? [] : standingOrderDays(period, weekday);
  const soLeft = period.end < today ? [] : standingOrdersLeft(soDays, soPaid.map((s) => s.date), today);
  const lastSo = [...standingOrders].sort((a, b) => b.date.localeCompare(a.date))[0];
  const soAmount = lastSo?.amount ?? 0;

  const paidTotal = paidBills.reduce((n, b) => n + b.amount, 0) + soPaid.reduce((n, s) => n + s.amount, 0);
  const upcomingTotal = upcoming.reduce((n, u) => n + u.amount, 0) + soLeft.length * soAmount;
  const isCurrent = key === ctx.current.key;
  const billsAccount = accounts.get(billsId);

  return {
    ready: true as const,
    key,
    period,
    isCurrent,
    isFuture: compareKeys(key, ctx.current.key) > 0,
    prevKey: shiftKey(key, -1),
    nextKey: compareKeys(key, nextKey) < 0 ? shiftKey(key, 1) : null,
    accountName: (billsAccount?.name as string | undefined) ?? "Bills",
    balance: isCurrent ? Number(billsAccount?.balance ?? 0) : null,
    paid: [...paidBills].sort((a, b) => b.date.localeCompare(a.date)),
    notBills: [...notBillsPaid].sort((a, b) => b.date.localeCompare(a.date)),
    hidden,
    upcoming,
    skipped,
    standingOrder: { amount: soAmount, paid: soPaid, left: soLeft },
    paidTotal,
    upcomingTotal,
  };
}
