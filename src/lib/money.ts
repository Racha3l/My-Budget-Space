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
