import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAll } from "@/lib/fetch-all";
import { addDays, daysBetween, type IsoDate } from "@/lib/dates/iso";
import { compareKeys, keysBetween, periodByKey, periodFor, type PayPeriod } from "@/lib/dates/pay-period";
import { getStandingOrderIds, makeCategoryResolver } from "@/lib/budget/categories";
import { getBudgetContext, type BudgetContext } from "@/lib/budget/load";
import { pace, runWeeks, standingOrderDays, weekFor, weeklyAllowance, type Pace, type WeekResult } from "./weeks";

export type WeekSetupNeeded = { ready: false; missing: ("weekday" | "spending-account" | "weekly-categories")[] };

export interface PeriodWeeks {
  period: PayPeriod;
  /** Total assigned to weekly-spending categories this pay period. */
  spendingMoney: number;
  allowance: number;
  standingOrderDays: IsoDate[];
  weeks: WeekResult[];
}

export interface WeekData {
  ready: true;
  ctx: BudgetContext;
  week: WeekResult;
  isCurrentWeek: boolean;
  pace: Pace | null;
  periodWeeks: PeriodWeeks;
  byCategory: Map<string, number>;
  transactionIds: string[];
  prevStart: IsoDate | null;
  nextStart: IsoDate;
}

interface Loaded {
  ctx: BudgetContext;
  results: WeekResult[];
  byWeekCategory: Map<IsoDate, Map<string, number>>;
  idsByWeek: Map<IsoDate, string[]>;
  baseByPeriod: Map<string, number>;
  assignedByPeriod: Map<string, number>;
}

/**
 * Works out every week from the budget start up to `untilDate`: allowance
 * from that pay period's weekly-spending money, spending from the Spending
 * account and the credit card, and the rollover between weeks.
 */
async function loadWeeks(db: SupabaseClient, untilDate: IsoDate): Promise<Loaded | WeekSetupNeeded> {
  const ctx = await getBudgetContext(db);
  const { settings, payConfig, categories } = ctx;
  const weekly = new Set(categories.filter((c) => c.weekly).map((c) => c.id));

  const missing: WeekSetupNeeded["missing"] = [];
  if (settings.standing_order_weekday == null) missing.push("weekday");
  if (!settings.spending_account_id) missing.push("spending-account");
  if (weekly.size === 0) missing.push("weekly-categories");
  if (missing.length) return { ready: false, missing };
  const startDay = settings.standing_order_weekday!;

  const startDate = periodByKey(ctx.startKey, payConfig).start;
  const firstWeek = weekFor(startDate, startDay).start;
  const lastWeek = weekFor(untilDate, startDay).start;

  // Weekly-spending money assigned per pay period.
  const lastKey = periodFor(lastWeek, payConfig).key;
  const keys = keysBetween(ctx.startKey, compareKeys(lastKey, ctx.startKey) < 0 ? ctx.startKey : lastKey);
  const { data: assignments } = await db
    .from("assignments").select("period_key,category_id,amount").in("period_key", keys);
  const assignedByPeriod = new Map<string, number>();
  for (const a of assignments ?? []) {
    if (!weekly.has(a.category_id)) continue;
    assignedByPeriod.set(a.period_key, (assignedByPeriod.get(a.period_key) ?? 0) + Number(a.amount));
  }
  const baseByPeriod = new Map(keys.map((k) => [k, weeklyAllowance(assignedByPeriod.get(k) ?? 0)]));

  // Spending in the Spending account and on the credit card.
  const accounts = [settings.spending_account_id!, settings.credit_card_account_id].filter(Boolean) as string[];
  const { data: onBudget } = await db.from("accounts").select("id").eq("on_budget", true);
  const onBudgetIds = new Set((onBudget ?? []).map((a) => a.id as string));
  type Row = { id: string; account_id: string; date: string; amount: number; ynab_category_id: string | null; app_category_id: string | null; transfer_account_id: string | null };
  const lastDay = addDays(lastWeek, 6);
  const [txns, standingOrders] = await Promise.all([
    fetchAll<Row>((a, b) => db.from("transactions")
      .select("id,account_id,date,amount,ynab_category_id,app_category_id,transfer_account_id")
      .eq("deleted", false).in("account_id", accounts).gte("date", firstWeek).lte("date", lastDay)
      .order("id").range(a, b)),
    getStandingOrderIds(db, settings, firstWeek, lastDay),
  ]);
  type Sub = { transaction_id: string; amount: number; ynab_category_id: string | null; app_category_id: string | null; transfer_account_id: string | null };
  const ids = txns.map((t) => t.id);
  const subs: Sub[] = [];
  for (let i = 0; i < ids.length; i += 300) {
    const { data } = await db.from("subtransactions")
      .select("transaction_id,amount,ynab_category_id,app_category_id,transfer_account_id")
      .eq("deleted", false).in("transaction_id", ids.slice(i, i + 300));
    subs.push(...(data ?? []));
  }
  const subsByTxn = new Map<string, Sub[]>();
  for (const s of subs) subsByTxn.set(s.transaction_id, [...(subsByTxn.get(s.transaction_id) ?? []), s]);

  const resolve = makeCategoryResolver(categories, settings.rta_ynab_category_id);
  const spentByWeek = new Map<IsoDate, number>();
  const byWeekCategory = new Map<IsoDate, Map<string, number>>();
  const idsByWeek = new Map<IsoDate, string[]>();
  for (const t of txns) {
    if (standingOrders.has(t.id)) continue;
    const wk = weekFor(t.date, startDay).start;
    let counted = false;
    for (const part of subsByTxn.get(t.id) ?? [t]) {
      if (part.transfer_account_id && onBudgetIds.has(part.transfer_account_id)) continue;
      const cat = resolve(part);
      // Weekly categories count wherever they're spent from; uncategorised
      // spending from the Spending account counts too.
      const key = cat && weekly.has(cat) ? cat : !cat && t.account_id === settings.spending_account_id ? "uncategorised" : null;
      if (!key) continue;
      const spent = -Number(part.amount);
      spentByWeek.set(wk, (spentByWeek.get(wk) ?? 0) + spent);
      const m = byWeekCategory.get(wk) ?? new Map<string, number>();
      m.set(key, (m.get(key) ?? 0) + spent);
      byWeekCategory.set(wk, m);
      counted = true;
    }
    if (counted) idsByWeek.set(wk, [...(idsByWeek.get(wk) ?? []), t.id]);
  }

  const weeks: { start: IsoDate; base: number; spent: number }[] = [];
  for (let w = firstWeek; w <= lastWeek; w = addDays(w, 7)) {
    // A week's allowance comes from the pay period its standing order is in.
    const key = periodFor(w, payConfig).key;
    weeks.push({ start: w, base: compareKeys(key, ctx.startKey) < 0 ? 0 : baseByPeriod.get(key) ?? 0, spent: spentByWeek.get(w) ?? 0 });
  }
  // If the budget starts part-way through a week, that first week gets a
  // share of the allowance for the days it covers.
  if (weeks.length && weeks[0].start < startDate) {
    const days = daysBetween(startDate, addDays(weeks[0].start, 6)) + 1;
    weeks[0].base = Math.round(((baseByPeriod.get(ctx.startKey) ?? 0) * days) / 7 / 10) * 10;
  }

  return { ctx, results: runWeeks(weeks), byWeekCategory, idsByWeek, baseByPeriod, assignedByPeriod };
}

function periodSummary(l: Loaded, period: PayPeriod): PeriodWeeks {
  const days = standingOrderDays(period, l.ctx.settings.standing_order_weekday!);
  return {
    period,
    spendingMoney: l.assignedByPeriod.get(period.key) ?? 0,
    allowance: l.baseByPeriod.get(period.key) ?? 0,
    standingOrderDays: days,
    weeks: l.results.filter((w) => days.includes(w.start)),
  };
}

export async function loadWeek(db: SupabaseClient, requestedStart?: string): Promise<WeekData | WeekSetupNeeded> {
  const ctx0 = await getBudgetContext(db);
  const startDay = ctx0.settings.standing_order_weekday ?? 0;
  const thisWeek = weekFor(ctx0.today, startDay);
  let target = requestedStart && /^\d{4}-\d{2}-\d{2}$/.test(requestedStart) ? weekFor(requestedStart, startDay) : thisWeek;

  const loaded = await loadWeeks(db, target.end > thisWeek.end ? target.end : thisWeek.end);
  if (!("results" in loaded)) return loaded;
  const { ctx, results } = loaded;
  if (target.start < results[0].start) target = { start: results[0].start, end: results[0].end };
  const week = results.find((w) => w.start === target.start)!;
  const isCurrentWeek = week.start === thisWeek.start;

  return {
    ready: true,
    ctx,
    week,
    isCurrentWeek,
    pace: isCurrentWeek ? pace(week, ctx.today) : null,
    periodWeeks: periodSummary(loaded, periodFor(week.start, ctx.payConfig)),
    byCategory: loaded.byWeekCategory.get(week.start) ?? new Map(),
    transactionIds: loaded.idsByWeek.get(week.start) ?? [],
    prevStart: week.start > results[0].start ? addDays(week.start, -7) : null,
    nextStart: addDays(week.start, 7),
  };
}

/** Weeks of one pay period, for the payday summary. */
export async function loadPeriodWeeks(db: SupabaseClient, periodKey: string): Promise<PeriodWeeks | WeekSetupNeeded> {
  const ctx = await getBudgetContext(db);
  const period = periodByKey(periodKey, ctx.payConfig);
  const loaded = await loadWeeks(db, period.end);
  if (!("results" in loaded)) return loaded;
  return periodSummary(loaded, period);
}
