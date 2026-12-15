const gbp = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" });

/** YNAB stores money in milliunits: 1000 = £1.00. */
export function formatMilliunits(milliunits: number): string {
  // Avoid "-£0.00" for tiny negative values.
  const pounds = Math.round(milliunits / 10) / 100;
  return gbp.format(pounds === 0 ? 0 : pounds);
}

export function poundsToMilliunits(pounds: number): number {
  return Math.round(pounds * 100) * 10;
}

/**
 * Parses what you type into an amount box ("12.50", "£1,200", "-5") into
 * milliunits. Returns null if it isn't a number.
 */
export function parsePoundsInput(input: string): number | null {
  const cleaned = input.replace(/[£,\s]/g, "");
  if (!/^[-+]?(\d+\.?\d{0,2}|\.\d{1,2})$/.test(cleaned)) return null;
  return poundsToMilliunits(Number(cleaned));
}

/**
 * An amount typed over an existing one. "+20" adds £20 and "-5" takes off £5
 * (like YNAB); anything else replaces it. Null if it isn't an amount.
 */
export function applyAmountInput(input: string, current: number): number | null {
  const t = input.trim();
  const change = /^[+-]/.test(t) ? parsePoundsInput(t.slice(1)) : null;
  if (change !== null) return t.startsWith("+") ? current + change : current - change;
  return parsePoundsInput(t);
}

/** Milliunits → "12.50" for an input box. */
export function milliunitsToInput(milliunits: number): string {
  return (milliunits / 1000).toFixed(2);
}
