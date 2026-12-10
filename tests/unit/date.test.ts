import { describe, expect, it } from "vitest";
import { daysLeftText } from "../../src/lib/date";

describe("daysLeftText", () => {
  it("speaks Egyptian Arabic with Arabic digits", () => {
    expect(daysLeftText(0)).toBe("النهارده! 🎉");
    expect(daysLeftText(1)).toBe("بكرة");
    expect(daysLeftText(2)).toBe("بعد بكرة");
    expect(daysLeftText(8)).toBe("فاضل ٨ أيام");
    expect(daysLeftText(25)).toBe("فاضل ٢٥ يوم");
  });
});
