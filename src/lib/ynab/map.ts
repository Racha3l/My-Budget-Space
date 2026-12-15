import type { YnabBudgetDetail } from "./types";

/** Turns a YNAB budget delta into rows for our cache tables. Pure: no I/O. */
export function mapBudgetDelta(budget: YnabBudgetDetail, syncedAt: string) {
  const groupNames = new Map((budget.category_groups ?? []).map((g) => [g.id, g.name]));

  return {
    accounts: (budget.accounts ?? []).map((a) => ({
      id: a.id,
      name: a.name,
      type: a.type,
      on_budget: a.on_budget,
      closed: a.closed,
      balance: a.balance,
      cleared_balance: a.cleared_balance,
      uncleared_balance: a.uncleared_balance,
      transfer_payee_id: a.transfer_payee_id ?? null,
      note: a.note ?? null,
      deleted: a.deleted,
      synced_at: syncedAt,
    })),
    payees: (budget.payees ?? []).map((p) => ({
      id: p.id,
      name: p.name,
      transfer_account_id: p.transfer_account_id ?? null,
      deleted: p.deleted,
    })),
    categories: (budget.categories ?? []).map((c) => ({
      id: c.id,
      group_id: c.category_group_id,
      // A delta may include a category without its (unchanged) group.
      group_name: groupNames.get(c.category_group_id) ?? c.category_group_name ?? null,
      name: c.name,
      hidden: c.hidden,
      deleted: c.deleted,
    })),
    transactions: (budget.transactions ?? []).map((t) => ({
      id: t.id,
      account_id: t.account_id,
      date: t.date,
      amount: t.amount,
      memo: t.memo ?? null,
      cleared: t.cleared,
      approved: t.approved,
      flag_color: t.flag_color ?? null,
      payee_id: t.payee_id ?? null,
      ynab_category_id: t.category_id ?? null,
      transfer_account_id: t.transfer_account_id ?? null,
      transfer_transaction_id: t.transfer_transaction_id ?? null,
      matched_transaction_id: t.matched_transaction_id ?? null,
      import_id: t.import_id ?? null,
      import_payee_name: t.import_payee_name ?? null,
      deleted: t.deleted,
      synced_at: syncedAt,
    })),
    subtransactions: (budget.subtransactions ?? []).map((s) => ({
      id: s.id,
      transaction_id: s.transaction_id,
      amount: s.amount,
      memo: s.memo ?? null,
      payee_id: s.payee_id ?? null,
      ynab_category_id: s.category_id ?? null,
      transfer_account_id: s.transfer_account_id ?? null,
      deleted: s.deleted,
    })),
    months: (budget.months ?? []).map((m) => ({
      month: m.month.slice(0, 7),
      income: m.income,
      budgeted: m.budgeted,
      activity: m.activity,
      to_be_budgeted: m.to_be_budgeted,
      deleted: m.deleted,
      synced_at: syncedAt,
    })),
    monthCategories: (budget.months ?? []).flatMap((m) =>
      (m.categories ?? []).map((c) => ({
        month: m.month.slice(0, 7),
        ynab_category_id: c.id,
        budgeted: c.budgeted,
        activity: c.activity,
        balance: c.balance,
      })),
    ),
  };
}
