import { describe, expect, it } from "vitest";
import { formatMilliunits, poundsToMilliunits } from "@/lib/money";

describe("money", () => {
  it("formats YNAB milliunits as pounds", () => {
    expect(formatMilliunits(1234560)).toBe("£1,234.56");
    expect(formatMilliunits(-45990)).toBe("-£45.99");
    expect(formatMilliunits(0)).toBe("£0.00");
  });
  it("never shows minus zero", () => {
    expect(formatMilliunits(-4)).toBe("£0.00");
  });
  it("converts pounds to milliunits without float drift", () => {
    expect(poundsToMilliunits(0.1 + 0.2)).toBe(300);
    expect(poundsToMilliunits(-12.5)).toBe(-12500);
  });
});
