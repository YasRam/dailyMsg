import { describe, expect, it } from "vitest";
import { findDuplicates, textKey } from "../../src/lib/duplicates";
import type { Item } from "../../src/lib/api";

const item = (over: Partial<Item>): Item =>
  ({
    id: 1, category_id: 1, body: null, url: null, meta: {}, image_path: null, position: 1,
    scheduled_for: null, is_fallback: false, created_at: "", reveal: null, ...over,
  }) as Item;

describe("textKey", () => {
  it("ignores Arabic letter variants, diacritics, emoji and spacing", () => {
    expect(textKey("  بحبّك يا سارة ❤️ ")).toBe(textKey("بحبك  يا ساره"));
    expect(textKey("أنا")).toBe(textKey("انا"));
  });
});

describe("findDuplicates", () => {
  const items = [
    item({ id: 1, body: "صباح الفل يا سارة" }),
    item({ id: 2, url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", meta: { title: "Never Gonna" } }),
    item({ id: 3, body: "Inception", category_id: 3 }),
  ];

  it("same YouTube video, different link form", () => {
    const d = findDuplicates([{ body: null, url: "https://youtu.be/dQw4w9WgXcQ?si=x" }], items);
    expect(d).toEqual([expect.objectContaining({ index: 0, by: "link" })]);
    expect(d[0].item.id).toBe(2);
  });
  it("same sentence written slightly differently", () => {
    expect(findDuplicates([{ body: "صباح الفل يا ساره 🌸", url: null }], items)[0].item.id).toBe(1);
  });
  it("same film name", () => {
    expect(findDuplicates([{ body: "inception", url: null }], items)[0].item.id).toBe(3);
  });
  it("new content is not flagged", () => {
    expect(findDuplicates([{ body: "وحشتيني", url: "https://youtu.be/aaaaaaaaaaa" }], items)).toEqual([]);
  });
});
