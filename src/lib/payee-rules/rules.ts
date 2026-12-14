/** Pure logic for payee rules: "always put this payee's payments in this category". */

export interface RuleTxn {
  id: string;
  payee_id: string | null;
  import_payee_name: string | null;
  transfer_account_id: string | null;
  approved: boolean;
  deleted?: boolean;
  ynab_category_id: string | null;
  app_category_id: string | null;
}

export interface RuleCategory { id: string; ynab_category_id: string | null }

/** The payee a rule is keyed on, or null for transfers and payments with no payee. */
export function payeeKey(t: Pick<RuleTxn, "payee_id" | "import_payee_name" | "transfer_account_id">): string | null {
  if (t.transfer_account_id) return null;
  if (t.payee_id) return `payee:${t.payee_id}`;
  // Same form as the Bills tab's keys, so a bill and its rule match.
  const name = (t.import_payee_name ?? "").toLowerCase();
  return name.trim() ? `import:${name}` : null;
}

export interface RuleChange {
  id: string;
  /** Set in YNAB and locally (null when the category only exists in this app). */
  ynab_category_id: string | null;
  app_category_id: string | null;
}

/**
 * Which payments a set of rules changes: new imports (not yet approved) and
 * anything uncategorised, from a payee with a rule, not already in the rule's
 * category. Approved, categorised payments are left as you set them; so are
 * transfers and split payments.
 */
export function ruleChanges(
  txns: RuleTxn[],
  rules: Map<string, string>,
  categories: Map<string, RuleCategory>,
  splitIds: Set<string> = new Set(),
): RuleChange[] {
  const out: RuleChange[] = [];
  for (const t of txns) {
    if (t.deleted || splitIds.has(t.id)) continue;
    const key = payeeKey(t);
    const catId = key ? rules.get(key) : undefined;
    const cat = catId ? categories.get(catId) : undefined;
    if (!cat) continue;
    const uncategorised = !t.ynab_category_id && !t.app_category_id;
    if (t.approved && !uncategorised) continue;
    const already = cat.ynab_category_id
      ? t.ynab_category_id === cat.ynab_category_id && !t.app_category_id
      : t.app_category_id === cat.id;
    if (already) continue;
    out.push(cat.ynab_category_id
      ? { id: t.id, ynab_category_id: cat.ynab_category_id, app_category_id: null }
      : { id: t.id, ynab_category_id: t.ynab_category_id, app_category_id: cat.id });
  }
  return out;
}
