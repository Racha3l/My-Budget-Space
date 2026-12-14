/** Which budget tab a category lives in. */
export type CategoryHome = "period" | "week" | "bills";

/** Only the groups (and categories) that live in one tab. */
export function groupsIn<G extends { categories: { home?: CategoryHome }[] }>(groups: G[], home: CategoryHome): G[] {
  return groups
    .map((g) => ({ ...g, categories: g.categories.filter((c) => (c.home ?? "period") === home) }))
    .filter((g) => g.categories.length > 0);
}

/** Categories in a group like "Subscriptions" start out in Bills. */
export function startsInBills(groupName: string): boolean {
  return /subscription/i.test(groupName);
}
