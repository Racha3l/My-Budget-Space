import { describe, expect, it } from "vitest";
import { payeeKey, ruleChanges, type RuleTxn } from "@/lib/payee-rules/rules";

const txn = (o: Partial<RuleTxn>): RuleTxn => ({
  id: "t1", payee_id: "p1", import_payee_name: null, transfer_account_id: null,
  approved: false, ynab_category_id: null, app_category_id: null, ...o,
});
const rules = new Map([["payee:p1", "rent"], ["import:landlord ltd", "app-only"]]);
const cats = new Map([
  ["rent", { id: "rent", ynab_category_id: "y-rent" }],
  ["app-only", { id: "app-only", ynab_category_id: null }],
]);

describe("payeeKey", () => {
  it("uses the payee, else the bank's name, and skips transfers", () => {
    expect(payeeKey(txn({}))).toBe("payee:p1");
    expect(payeeKey(txn({ payee_id: null, import_payee_name: "Landlord LTD" }))).toBe("import:landlord ltd");
    expect(payeeKey(txn({ transfer_account_id: "a2" }))).toBeNull();
    expect(payeeKey(txn({ payee_id: null }))).toBeNull();
  });
});

describe("ruleChanges", () => {
  it("categorises new imports, overriding YNAB's guess", () => {
    expect(ruleChanges([txn({ ynab_category_id: "y-groc" })], rules, cats))
      .toEqual([{ id: "t1", ynab_category_id: "y-rent", app_category_id: null }]);
  });
  it("categorises approved payments only if they have no category", () => {
    expect(ruleChanges([txn({ approved: true })], rules, cats)).toHaveLength(1);
    expect(ruleChanges([txn({ approved: true, ynab_category_id: "y-groc" })], rules, cats)).toEqual([]);
  });
  it("leaves payments already in the category, splits, deleted and transfers alone", () => {
    expect(ruleChanges([txn({ ynab_category_id: "y-rent" })], rules, cats)).toEqual([]);
    expect(ruleChanges([txn({})], rules, cats, new Set(["t1"]))).toEqual([]);
    expect(ruleChanges([txn({ deleted: true })], rules, cats)).toEqual([]);
    expect(ruleChanges([txn({ transfer_account_id: "a2" })], rules, cats)).toEqual([]);
    expect(ruleChanges([txn({ payee_id: "other" })], rules, cats)).toEqual([]);
  });
  it("uses the app's own category when it isn't in YNAB", () => {
    expect(ruleChanges([txn({ payee_id: null, import_payee_name: "Landlord Ltd", ynab_category_id: "y-x" })], rules, cats))
      .toEqual([{ id: "t1", ynab_category_id: "y-x", app_category_id: "app-only" }]);
    expect(ruleChanges([txn({ payee_id: null, import_payee_name: "landlord ltd", app_category_id: "app-only" })], rules, cats)).toEqual([]);
  });
});
