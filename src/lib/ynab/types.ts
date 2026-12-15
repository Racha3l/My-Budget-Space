// Shapes returned by GET /budgets/{budget_id} (the "budget detail" endpoint).
// Only the fields this app uses are listed. Amounts are milliunits.

export interface YnabAccount {
  id: string;
  name: string;
  type: string;
  on_budget: boolean;
  closed: boolean;
  note?: string | null;
  balance: number;
  cleared_balance: number;
  uncleared_balance: number;
  transfer_payee_id?: string | null;
  deleted: boolean;
}

export interface YnabPayee {
  id: string;
  name: string;
  transfer_account_id?: string | null;
  deleted: boolean;
}

export interface YnabCategoryGroup {
  id: string;
  name: string;
  hidden: boolean;
  deleted: boolean;
}

export interface YnabCategory {
  id: string;
  category_group_id: string;
  category_group_name?: string;
  name: string;
  hidden: boolean;
  deleted: boolean;
}

export interface YnabTransactionSummary {
  id: string;
  date: string; // YYYY-MM-DD
  amount: number;
  memo?: string | null;
  cleared: "cleared" | "uncleared" | "reconciled";
  approved: boolean;
  flag_color?: string | null;
  account_id: string;
  payee_id?: string | null;
  category_id?: string | null;
  transfer_account_id?: string | null;
  transfer_transaction_id?: string | null;
  matched_transaction_id?: string | null;
  import_id?: string | null;
  import_payee_name?: string | null;
  deleted: boolean;
}

export interface YnabSubTransaction {
  id: string;
  transaction_id: string;
  amount: number;
  memo?: string | null;
  payee_id?: string | null;
  category_id?: string | null;
  transfer_account_id?: string | null;
  deleted: boolean;
}

export interface YnabMonthCategory {
  id: string;
  budgeted: number;
  activity: number;
  balance: number;
  deleted: boolean;
}

/** One budget month ("2026-12-01"): Ready to Assign and each category's figures. */
export interface YnabMonth {
  month: string;
  income: number;
  budgeted: number;
  activity: number;
  to_be_budgeted: number;
  deleted: boolean;
  categories?: YnabMonthCategory[];
}

export interface YnabBudgetDetail {
  id: string;
  name: string;
  accounts?: YnabAccount[];
  payees?: YnabPayee[];
  category_groups?: YnabCategoryGroup[];
  categories?: YnabCategory[];
  transactions?: YnabTransactionSummary[];
  subtransactions?: YnabSubTransaction[];
  months?: YnabMonth[];
}

export interface YnabBudgetDetailResponse {
  data: { budget: YnabBudgetDetail; server_knowledge: number };
}
