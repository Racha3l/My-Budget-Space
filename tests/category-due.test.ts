import { describe, expect, it } from "vitest";
import { categoryDue } from "@/lib/bills/category-due";
import { ordinal } from "@/lib/dates/iso";

const p = { start: "2026-12-10", end: "2027-01-08" };

describe("categoryDue", () => {
  it("guesses the day from the latest payment", () => {
    expect(categoryDue(["2026-10-18", "2026-11-17"], null, p, "2026-12-14"))
      .toEqual({ day: 17, noSetDay: false, guessed: true, expected: "2026-12-17", paidOn: null, late: false });
  });
  it("uses the day you set and spots payments this period", () => {
    expect(categoryDue(["2026-12-12"], 3, p, "2026-12-14"))
      .toMatchObject({ day: 3, guessed: false, expected: "2027-01-03", paidOn: "2026-12-12", late: false });
  });
  it("is late once the day passes with nothing paid", () => {
    expect(categoryDue(["2026-11-11"], null, p, "2026-12-14")).toMatchObject({ expected: "2026-12-11", late: true });
  });
  it("has no due date or lateness with no set day (N/A)", () => {
    expect(categoryDue(["2026-11-11"], 0, p, "2026-12-14")).toMatchObject({ noSetDay: true, late: false, expected: p.end });
  });
  it("returns null with no day and no payments", () => {
    expect(categoryDue([], null, p, "2026-12-14")).toBeNull();
  });
});

describe("ordinal", () => {
  it("names days", () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 31].map(ordinal)).toEqual(
      ["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "23rd", "31st"]);
  });
});
