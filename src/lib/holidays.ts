import "server-only";
import { cacheLife } from "next/cache";
import { buildHolidaySet } from "@/lib/dates/bank-holidays";

/**
 * gov.uk's official England & Wales bank holidays, cached for a day.
 * If gov.uk can't be reached, the built-in rules are used instead.
 */
async function officialHolidays(): Promise<string[]> {
  "use cache";
  cacheLife("days");
  try {
    const res = await fetch("https://www.gov.uk/bank-holidays.json", { signal: AbortSignal.timeout(4000) });
    if (!res.ok) return [];
    const json = await res.json();
    const events: { date: string }[] = json?.["england-and-wales"]?.events ?? [];
    return events.map((e) => e.date).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d));
  } catch {
    return [];
  }
}

export async function getHolidays(): Promise<Set<string>> {
  const year = new Date().getUTCFullYear();
  return buildHolidaySet(year - 15, year + 15, await officialHolidays());
}
