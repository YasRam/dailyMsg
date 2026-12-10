import { describe, expect, it } from "vitest";
import { readSharedText } from "../../src/lib/share";

describe("readSharedText", () => {
  it("returns null when nothing was shared", () => {
    expect(readSharedText("")).toBeNull();
  });
  it("YouTube: link inside text", () => {
    expect(readSharedText("?title=Song&text=https%3A%2F%2Fyoutu.be%2FdQw4w9WgXcQ%3Fsi%3Dabc")).toBe(
      "https://youtu.be/dQw4w9WgXcQ?si=abc",
    );
  });
  it("adds url when it isn't in the text", () => {
    expect(readSharedText("?text=%D8%B4%D9%88%D9%81%D9%8A%20%D8%AF%D9%8A&url=https%3A%2F%2Ffb.watch%2Fx")).toBe(
      "شوفي دي\nhttps://fb.watch/x",
    );
  });
  it("keeps the title only when nothing else came", () => {
    expect(readSharedText("?title=hello")).toBe("hello");
  });
});
