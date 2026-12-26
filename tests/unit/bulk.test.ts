import { describe, expect, it } from "vitest";
import { addDays, parseBulk, parseSingle } from "../../src/lib/bulk";

describe("parseSingle (mode 'واحدة')", () => {
  it("keeps a multi-line message as one item", () => {
    expect(parseSingle("ازاى لوحدك كده\nمن غيرى")).toEqual({ body: "ازاى لوحدك كده\nمن غيرى", url: null });
  });
  it("pulls a link out as the url", () => {
    expect(parseSingle("دي ليكي\nhttps://youtu.be/abc")).toEqual({ body: "دي ليكي", url: "https://youtu.be/abc" });
  });
  it("returns null for blank input", () => {
    expect(parseSingle("   \n ")).toBeNull();
  });
});

describe("parseBulk (mode 'كذا واحدة')", () => {
  it("one card per line", () => {
    expect(parseBulk("أ\nب\nج").map((i) => i.body)).toEqual(["أ", "ب", "ج"]);
  });
  it("a lone link joins the text above it", () => {
    expect(parseBulk("الأغنية دي\nhttps://youtu.be/a")).toEqual([{ body: "الأغنية دي", url: "https://youtu.be/a" }]);
  });
  it("text below a lone link becomes its caption", () => {
    expect(parseBulk("https://youtu.be/a\nاسمعيها")).toEqual([{ body: "اسمعيها", url: "https://youtu.be/a" }]);
  });
  it("pairs several text+link couples", () => {
    expect(parseBulk("أولى\nhttps://youtu.be/a\nتانية\nhttps://youtu.be/b")).toEqual([
      { body: "أولى", url: "https://youtu.be/a" },
      { body: "تانية", url: "https://youtu.be/b" },
    ]);
  });
  it("links only → one card each", () => {
    expect(parseBulk("https://youtu.be/a\nhttps://youtu.be/b")).toHaveLength(2);
  });
  it("blank lines separate multi-line messages", () => {
    expect(parseBulk("سطر ١\nسطر ٢\n\nرسالة تانية").map((i) => i.body)).toEqual(["سطر ١\nسطر ٢", "رسالة تانية"]);
  });
});

describe("addDays", () => {
  it("crosses month and year boundaries", () => {
    expect(addDays("2026-12-30", 2)).toBe("2027-01-01");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
  });
});

describe("serializeBulk", () => {
  it("parses back to the same cards, so one card can be removed from the box", async () => {
    const { serializeBulk } = await import("../../src/lib/bulk");
    const text = "أول رسالة\nhttps://youtu.be/dQw4w9WgXcQ\nتانية\nhttps://fb.watch/x";
    const parsed = parseBulk(text);
    parsed.splice(0, 1);
    expect(parseBulk(serializeBulk(parsed))).toEqual([{ body: "تانية", url: "https://fb.watch/x" }]);
    const all = parseBulk(text);
    expect(parseBulk(serializeBulk(all))).toEqual(all);
  });
});

