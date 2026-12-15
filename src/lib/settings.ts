import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getHolidays } from "@/lib/holidays";
import type { PayConfig } from "@/lib/dates/pay-period";

export interface Settings {
  payday_day: number;
  budget_start_period: string | null;
  bills_account_id: string | null;
  spending_account_id: string | null;
  credit_card_account_id: string | null;
  rta_ynab_category_id: string | null;
  standing_order_weekday: number | null;
  /** Most you can spend in a week, across your weekly categories (null = no maximum). */
  weekly_max: number | null;
  /** Show the Activity column on the budget screens. */
  show_activity: boolean;
}

export async function getSettings(db: SupabaseClient): Promise<Settings> {
  const { data, error } = await db
    .from("settings")
    .select("payday_day,budget_start_period,bills_account_id,spending_account_id,credit_card_account_id,rta_ynab_category_id,standing_order_weekday,weekly_max,show_activity")
    .eq("id", 1)
    .single();
  if (error) throw new Error(`Couldn't load settings: ${error.message}`);
  return { ...(data as Settings), weekly_max: data.weekly_max == null ? null : Number(data.weekly_max) };
}

export async function getPayConfig(settings: Settings): Promise<PayConfig> {
  return { paydayDay: settings.payday_day, holidays: await getHolidays() };
}
