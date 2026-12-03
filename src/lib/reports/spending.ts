/** Pure spending maths for the reports page (tested in tests/reports.test.ts). */

export const UNCATEGORISED = "uncategorised";

export interface SpendingPart {
  /** Pay period key, "YYYY-MM". */
  key: string;
  /** App category id, or UNCATEGORISED. */
  category: string;
  /** YNAB milliunits: outflows negative, refunds positive. */
  amount: number;
}

/** Spending (outflows minus refunds, as a positive number) by period, then category. */
export function spendingByPeriod(parts: SpendingPart[]): Map<string, Map<string, number>> {
  const out = new Map<string, Map<string, number>>();
  for (const p of parts) {
    let byCat = out.get(p.key);
    if (!byCat) out.set(p.key, (byCat = new Map()));
    byCat.set(p.category, (byCat.get(p.category) ?? 0) - p.amount);
  }
  return out;
}

export interface RankedRow { category: string; amount: number; share: number }

/**
 * Categories ranked by spending, biggest first. Categories that are net refunds
 * aren't listed, but still reduce `total` (so it matches the over-time chart).
 * Shares are of the listed spending. After `top` rows, the rest fold into "other".
 */
export function rankCategories(byCat: Map<string, number> | undefined, top = 10): { rows: RankedRow[]; other: RankedRow | null; total: number } {
  const spent = [...(byCat ?? [])].filter(([, a]) => a > 0).sort((a, b) => b[1] - a[1]);
  const gross = spent.reduce((n, [, a]) => n + a, 0);
  let total = 0;
  for (const a of (byCat ?? new Map()).values()) total += a;
  const share = (a: number) => (gross > 0 ? a / gross : 0);
  const rows = spent.slice(0, top).map(([category, amount]) => ({ category, amount, share: share(amount) }));
  const rest = spent.slice(top).reduce((n, [, a]) => n + a, 0);
  return { rows, other: rest > 0 ? { category: "other", amount: rest, share: share(rest) } : null, total };
}

/** One value per period (oldest first) for one category, or all spending. */
export function seriesFor(byPeriod: Map<string, Map<string, number>>, keys: string[], category?: string): number[] {
  return keys.map((k) => {
    const byCat = byPeriod.get(k);
    if (!byCat) return 0;
    if (category) return byCat.get(category) ?? 0;
    let n = 0;
    for (const a of byCat.values()) n += a;
    return n;
  });
}
