import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAll } from "@/lib/fetch-all";
import { addDays, type IsoDate } from "@/lib/dates/iso";
import { periodByKey, periodFor, type PayPeriod } from "@/lib/dates/pay-period";
import { getStandingOrderIds, makeCategoryResolver } from "@/lib/budget/categories";
import { getBudgetContext, type BudgetContext } from "@/lib/budget/load";
import { pace, planWeek, standingOrderDays, weekFor, weeklyStandingOrder, type Pace, type WeekResult } from "./weeks";

export type WeekSetupNeeded = { ready: false; missing: ("weekday" | "spending-account" | "weekly-categories")[] };

export interface PeriodWeeks {
  period: PayPeriod;
  /** Assigned to weekly-spending categories this month. */
  spendingMoney: number;
  /** What the weekly standing order should be this month. */
  standingOrder: number;
  /** True when the weekly maximum is worked out (not one you set). */
  maxIsAuto: boolean;
  /** What the weekly categories started the month with. */
  monthMoney: number;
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
  /** Spent this week, by category id (and "uncategorised"). */
  byCategory: Map<string, number>;
  transactionIds: string[];
  prevStart: IsoDate | null;
  nextStart: IsoDate;
}

function setupMissing(ctx: BudgetContext): WeekSetupNeeded | null {
  const missing: WeekSetupNeeded["missing"] = [];
  if (ctx.settings.standing_order_weekday == null) missing.push("weekday");
  if (!ctx.settings.spending_account_id) missing.push("spending-account");
  if (!ctx.categories.some((c) => c.weekly)) missing.push("weekly-categories");
  return missing.length ? { ready: false, missing } : null;
}

interface MonthWeeks extends PeriodWeeks {
  spentByWeek: Map<IsoDate, Map<string, number>>;
  idsByWeek: Map<IsoDate, string[]>;
}

/**
 * Every week of a month, worked out from the month's figures (YNAB's, for
 * linked categories) so the weekly view always agrees with the Month tab.
 * Spending in weekly categories counts from any budget account; uncategorised
 * spending from the Spending account counts too.
 */
async function loadMonthWeeks(db: SupabaseClient, ctx: BudgetContext, monthKey: string): Promise<MonthWeeks> {
  const { settings, categories } = ctx;
  const startDay = settings.standing_order_weekday!;
  const period = periodByKey(monthKey);
  const days = standingOrderDays(period, startDay);
  const weekly = categories.filter((c) => c.weekly);
  const weeklyIds = new Set(weekly.map((c) => c.id));
  const lastDay = addDays(days.at(-1) ?? period.end, 6);

  // Money each weekly category had at the start of the month, and what was assigned.
  const ynabIds = weekly.map((c) => c.ynab_category_id).filter(Boolean) as string[];
  const [{ data: figures }, { data: assignments }, { data: onBudget }] = await Promise.all([
    ynabIds.length
      ? db.from("ynab_month_categories").select("ynab_category_id,budgeted,activity,balance").eq("month", monthKey).in("ynab_category_id", ynabIds)
      : Promise.resolve({ data: [] as { ynab_category_id: string; budgeted: number; activity: number; balance: number }[] }),
    db.from("assignments").select("category_id,amount").eq("period_key", monthKey).in("category_id", [...weeklyIds]),
    db.from("accounts").select("id").eq("on_budget", true).eq("deleted", false),
  ]);
  const fig = new Map((figures ?? []).map((f) => [f.ynab_category_id as string, f]));
  const assignedById = new Map((assignments ?? []).map((a) => [a.category_id as string, Number(a.amount)]));
  const startOfMonth = new Map(weekly.map((c) => {
    const f = c.ynab_category_id ? fig.get(c.ynab_category_id) : undefined;
    return [c.id, f ? Number(f.balance) - Number(f.activity) : assignedById.get(c.id) ?? 0];
  }));
  const spendingMoney = weekly.reduce((n, c) => {
    const f = c.ynab_category_id ? fig.get(c.ynab_category_id) : undefined;
    return n + (f ? Number(f.budgeted) : assignedById.get(c.id) ?? 0);
  }, 0);

  // Spending from the 1st of the month to the end of its last week.
  const onBudgetIds = (onBudget ?? []).map((a) => a.id as string);
  const onBudgetSet = new Set(onBudgetIds);
  type Row = { id: string; account_id: string; date: string; amount: number; ynab_category_id: string | null; app_category_id: string | null; transfer_account_id: string | null };
  const [txns, standingOrders] = await Promise.all([
    onBudgetIds.length
      ? fetchAll<Row>((a, b) => db.from("transactions")
          .select("id,account_id,date,amount,ynab_category_id,app_category_id,transfer_account_id")
          .eq("deleted", false).in("account_id", onBudgetIds).gte("date", period.start).lte("date", lastDay)
          .order("id").range(a, b))
      : Promise.resolve([] as Row[]),
    getStandingOrderIds(db, settings, period.start, lastDay),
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
  for (const sub of subs) subsByTxn.set(sub.transaction_id, [...(subsByTxn.get(sub.transaction_id) ?? []), sub]);

  const resolve = makeCategoryResolver(categories, settings.rta_ynab_category_id);
  const BEFORE = "before";
  const spentByWeek = new Map<IsoDate, Map<string, number>>(); // week start (or "before") → category → spent
  const idsByWeek = new Map<IsoDate, string[]>();
  for (const t of txns) {
    if (standingOrders.has(t.id)) continue;
    const wk = days[0] && t.date >= days[0] ? weekFor(t.date, startDay).start : BEFORE;
    let counted = false;
    for (const part of subsByTxn.get(t.id) ?? [t]) {
      if (part.transfer_account_id && onBudgetSet.has(part.transfer_account_id)) continue;
      const cat = resolve(part);
      const key = cat && weeklyIds.has(cat) ? cat : !cat && t.account_id === settings.spending_account_id ? "uncategorised" : null;
      if (!key) continue;
      const m = spentByWeek.get(wk) ?? new Map<string, number>();
      m.set(key, (m.get(key) ?? 0) - Number(part.amount));
      spentByWeek.set(wk, m);
      counted = true;
    }
    if (counted && wk !== BEFORE) idsByWeek.set(wk, [...(idsByWeek.get(wk) ?? []), t.id]);
  }

  // Run the weeks in order: spending in earlier weeks (dated this month)
  // comes off what's left for the later ones.
  // The weekly maximum is worked out unless you set your own: the money the
  // weekly categories started the month with, shared evenly over its weeks.
  // Spending less doesn't raise later weeks above it; the rest stays saved.
  const startTotal = weekly.reduce((n, c) => n + Math.max(0, startOfMonth.get(c.id) ?? 0), 0);
  const autoMax = Math.floor(startTotal / Math.max(1, days.length) / 10) * 10;
  const max = settings.weekly_max ?? autoMax;
  const spentBefore = new Map<string, number>(spentByWeek.get(BEFORE) ?? []);
  const weeks: WeekResult[] = days.map((start, i) => {
    const thisWeek = spentByWeek.get(start) ?? new Map<string, number>();
    const result = planWeek(
      { start, end: addDays(start, 6) },
      days.length - i,
      weekly.map((c) => ({
        id: c.id,
        startOfMonth: startOfMonth.get(c.id) ?? 0,
        spentBefore: spentBefore.get(c.id) ?? 0,
        spentThisWeek: thisWeek.get(c.id) ?? 0,
      })),
      max,
      thisWeek.get("uncategorised") ?? 0,
    );
    for (const [cat, amount] of thisWeek) spentBefore.set(cat, (spentBefore.get(cat) ?? 0) + amount);
    return result;
  });

  return {
    period,
    spendingMoney,
    standingOrder: weeklyStandingOrder(spendingMoney, days.length, settings.weekly_max),
    maxIsAuto: settings.weekly_max == null,
    monthMoney: startTotal,
    standingOrderDays: days,
    weeks,
    spentByWeek,
    idsByWeek,
  };
}

export async function loadWeek(db: SupabaseClient, requestedStart?: string): Promise<WeekData | WeekSetupNeeded> {
  const ctx = await getBudgetContext(db);
  const missing = setupMissing(ctx);
  if (missing) return missing;
  const startDay = ctx.settings.standing_order_weekday!;
  const thisWeek = weekFor(ctx.today, startDay);
  let target = requestedStart && /^\d{4}-\d{2}-\d{2}$/.test(requestedStart) ? weekFor(requestedStart, startDay) : thisWeek;
  // The first week is the first one that starts in the budget's first month.
  const firstWeek = standingOrderDays(periodByKey(ctx.startKey), startDay)[0];
  if (target.start < firstWeek) target = { start: firstWeek, end: addDays(firstWeek, 6) };

  const monthKey = periodFor(target.start).key;
  const month = await loadMonthWeeks(db, ctx, monthKey);
  const week = month.weeks.find((w) => w.start === target.start)!;
  const isCurrentWeek = week.start === thisWeek.start;
  const { spentByWeek, idsByWeek, ...periodWeeks } = month;

  return {
    ready: true,
    ctx,
    week,
    isCurrentWeek,
    pace: isCurrentWeek ? pace(week, ctx.today) : null,
    periodWeeks,
    byCategory: spentByWeek.get(week.start) ?? new Map(),
    transactionIds: idsByWeek.get(week.start) ?? [],
    prevStart: week.start > firstWeek ? addDays(week.start, -7) : null,
    nextStart: addDays(week.start, 7),
  };
}

/** Weeks of one month, for the month summary. */
export async function loadPeriodWeeks(db: SupabaseClient, periodKey: string): Promise<PeriodWeeks | WeekSetupNeeded> {
  const ctx = await getBudgetContext(db);
  const missing = setupMissing(ctx);
  if (missing) return missing;
  const { spentByWeek, idsByWeek, ...rest } = await loadMonthWeeks(db, ctx, periodKey);
  void spentByWeek; void idsByWeek;
  return rest;
}
