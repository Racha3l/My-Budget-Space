import { describe, expect, it } from "vitest";
import { buildHolidaySet, easterSunday, englandAndWalesBankHolidays } from "@/lib/dates/bank-holidays";

describe("Easter", () => {
  it.each([
    [2020, "2020-04-12"], [2023, "2023-04-09"], [2024, "2024-03-31"],
    [2025, "2025-04-20"], [2026, "2026-04-05"], [2027, "2027-03-28"], [2039, "2039-04-10"],
  ])("Easter Sunday %i is %s", (y, d) => expect(easterSunday(y)).toBe(d));
});

describe("England & Wales bank holidays", () => {
  it("2025 (ordinary year)", () => {
    expect(englandAndWalesBankHolidays(2025)).toEqual([
      "2025-01-01", "2025-04-18", "2025-04-21", "2025-05-05",
      "2025-05-26", "2025-08-25", "2025-12-25", "2025-12-26",
    ]);
  });
  it("2026 (Boxing Day on a Saturday → Monday 28th)", () => {
    expect(englandAndWalesBankHolidays(2026)).toEqual([
      "2026-01-01", "2026-04-03", "2026-04-06", "2026-05-04",
      "2026-05-25", "2026-08-31", "2026-12-25", "2026-12-28",
    ]);
  });
  it("2027 (Christmas on a Saturday → 27th and 28th)", () => {
    expect(englandAndWalesBankHolidays(2027)).toEqual([
      "2027-01-01", "2027-03-26", "2027-03-29", "2027-05-03",
      "2027-05-31", "2027-08-30", "2027-12-27", "2027-12-28",
    ]);
  });
  it("2022 (New Year on Saturday, Jubilee move, funeral, Christmas on Sunday)", () => {
    expect(englandAndWalesBankHolidays(2022)).toEqual([
      "2022-01-03", "2022-04-15", "2022-04-18", "2022-05-02", "2022-06-02",
      "2022-06-03", "2022-08-29", "2022-09-19", "2022-12-26", "2022-12-27",
    ]);
  });
  it("2020 (early May moved to VE Day)", () => {
    expect(englandAndWalesBankHolidays(2020)).toContain("2020-05-08");
    expect(englandAndWalesBankHolidays(2020)).not.toContain("2020-05-04");
  });
  it("2023 (New Year on Sunday, coronation)", () => {
    expect(englandAndWalesBankHolidays(2023)).toEqual([
      "2023-01-02", "2023-04-07", "2023-04-10", "2023-05-01", "2023-05-08",
      "2023-05-29", "2023-08-28", "2023-12-25", "2023-12-26",
    ]);
  });

  it("prefers gov.uk's official list for the years it covers", () => {
    const official = ["2026-01-01", "2026-06-15"]; // pretend a one-off holiday was announced
    const set = buildHolidaySet(2026, 2027, official);
    expect(set.has("2026-06-15")).toBe(true);
    expect(set.has("2026-12-25")).toBe(false); // 2026 comes only from the official list
    expect(set.has("2027-12-27")).toBe(true); // 2027 falls back to the rules
  });
});
