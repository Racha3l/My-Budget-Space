import { describe, expect, it } from "vitest";
import { mapBudgetDelta } from "@/lib/ynab/map";

describe("mapBudgetDelta", () => {
  it("handles an empty delta (nothing changed)", () => {
    const rows = mapBudgetDelta({ id: "b", name: "B" }, "2026-12-02T10:00:00Z");
    expect(Object.values(rows).every((r) => r.length === 0)).toBe(true);
  });

  it("maps transactions, splits, deletions and category group names", () => {
    const rows = mapBudgetDelta(
      {
        id: "b",
        name: "B",
        category_groups: [{ id: "g1", name: "Bills", hidden: false, deleted: false }],
        categories: [
          { id: "c1", category_group_id: "g1", name: "Rent", hidden: false, deleted: false },
          { id: "c2", category_group_id: "gX", category_group_name: "Fun", name: "Games", hidden: false, deleted: false },
        ],
        transactions: [
          {
            id: "t1", date: "2026-11-10", amount: -950000, cleared: "cleared", approved: true,
            account_id: "a1", payee_id: "p1", category_id: "c1", deleted: false,
          },
          {
            id: "t2", date: "2026-11-11", amount: -1000, cleared: "uncleared", approved: false,
            account_id: "a1", deleted: true,
          },
        ],
        subtransactions: [
          { id: "s1", transaction_id: "t1", amount: -500000, category_id: "c1", deleted: false },
        ],
      },
      "2026-12-02T10:00:00Z",
    );

    expect(rows.categories.map((c) => c.group_name)).toEqual(["Bills", "Fun"]);
    expect(rows.transactions[0]).toMatchObject({ id: "t1", ynab_category_id: "c1", memo: null, approved: true });
    expect(rows.transactions[1]).toMatchObject({ id: "t2", deleted: true, payee_id: null });
    expect(rows.subtransactions[0]).toMatchObject({ transaction_id: "t1", ynab_category_id: "c1" });
  });
});
