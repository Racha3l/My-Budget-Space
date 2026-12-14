import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAll } from "@/lib/fetch-all";
import { addDays, type IsoDate } from "@/lib/dates/iso";

export interface CardWeeks {
  id: string;
  name: string;
  /** Your weekly limit, or null if not set. */
  limit: number | null;
  /** Spent on the card in each week (purchases minus refunds), same order as the week starts given. */
  spent: number[];
}

/**
 * How much was spent on each credit card in the given weeks. Payments to the
 * card and other transfers don't count.
 */
export async function loadCardWeeks(db: SupabaseClient, weekStarts: IsoDate[]): Promise<CardWeeks[]> {
  if (weekStarts.length === 0) return [];
  const [accountsRes, limitsRes] = await Promise.all([
    db.from("accounts").select("id,name").eq("type", "creditCard").eq("on_budget", true).eq("deleted", false).eq("closed", false).order("name"),
    db.from("card_limits").select("account_id,weekly_limit"),
  ]);
  if (accountsRes.error) throw new Error(accountsRes.error.message);
  if (limitsRes.error) throw new Error(`Couldn't load card limits: ${limitsRes.error.message}`);
  const cards = accountsRes.data ?? [];
  if (cards.length === 0) return [];
  const limits = new Map((limitsRes.data ?? []).map((l) => [l.account_id as string, Number(l.weekly_limit)]));
  const from = [...weekStarts].sort()[0];
  const to = addDays([...weekStarts].sort().reverse()[0], 6);
  const rows = await fetchAll<{ account_id: string; date: string; amount: number }>((a, b) =>
    db.from("transactions").select("account_id,date,amount")
      .eq("deleted", false).is("transfer_account_id", null)
      .in("account_id", cards.map((c) => c.id as string))
      .gte("date", from).lte("date", to).order("id").range(a, b));
  return cards.map((c) => ({
    id: c.id as string,
    name: c.name as string,
    limit: limits.get(c.id as string) ?? null,
    spent: weekStarts.map((w) => {
      const end = addDays(w, 6);
      return rows
        .filter((r) => r.account_id === c.id && r.date >= w && r.date <= end)
        .reduce((n, r) => n - Number(r.amount), 0);
    }),
  }));
}
