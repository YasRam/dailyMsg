import { test, expect, mockBackend, newState, scratchAll, type MockState, type Json } from "./fixtures";

const cat = (over: Json) => ({
  fallback_text: null,
  card_title: null,
  sort_order: 10,
  is_active: true,
  ready_tomorrow: 1,
  undated: 1,
  unused_bonus: 0,
  today_opened: false,
  ...over,
});

const item = (over: Json) => ({
  category_id: 1,
  body: null,
  url: null,
  meta: {},
  image_path: null,
  position: 1,
  scheduled_for: null,
  is_fallback: false,
  created_at: "2026-12-10T08:00:00Z",
  reveal: null,
  ...over,
});

function senderState(items: Json[] = []): MockState {
  return newState({
    handlers: {
      list_categories: () => [
        cat({ id: 1, name: "رسالة", emoji: "💌", delivery: "scratch" }),
        cat({ id: 2, name: "أغنية", emoji: "🎵", delivery: "scratch", sort_order: 20 }),
        cat({ id: 4, name: "جملة الصبح", emoji: "🔔", delivery: "notification", sort_order: 40 }),
      ],
      list_items: () => items,
      list_events: () => ({ upcoming: [], all: [] }),
      add_items: (args) => (args.p_items as unknown[]).length,
    },
  });
}

const added = (s: MockState) => s.calls.filter((c) => c.fn === "add_items").map((c) => c.args.p_items as Json[]);

test.describe("sender page", () => {
  test("'واحدة' mode saves a multi-line message as ONE card", async ({ page }) => {
    const state = senderState();
    await mockBackend(page, state);
    await page.goto("/sender");

    await page.getByPlaceholder(/اكتب الرسالة/).fill("ازاى لوحدك كده\nمن غيرى");
    await page.getByRole("button", { name: "ضيف", exact: true }).click();

    await expect.poll(() => added(state).length).toBe(1);
    expect(added(state)[0]).toHaveLength(1);
    expect(added(state)[0][0].body).toBe("ازاى لوحدك كده\nمن غيرى");
  });

  test("'كذا واحدة' mode: each line is a card, and a link under text joins it", async ({ page }) => {
    const state = senderState();
    await mockBackend(page, state);
    await page.goto("/sender");

    await page.getByRole("radio", { name: "كذا واحدة" }).click();
    await page
      .getByPlaceholder(/كل سطر = كارت/)
      .fill("الأغنية دي ليكي\nhttps://youtu.be/dQw4w9WgXcQ\nوحشتيني\nبحبك");
    await expect(page.getByText("هيتضاف ٣ كروت:").or(page.getByText("هيتضاف 3 كروت:"))).toBeVisible();
    await page.getByRole("button", { name: /^ضيف/ }).click();

    await expect.poll(() => added(state).length).toBe(1);
    const items = added(state)[0];
    expect(items.map((i) => i.body)).toEqual(["الأغنية دي ليكي", "وحشتيني", "بحبك"]);
    expect(items[0].url).toBe("https://youtu.be/dQw4w9WgXcQ");
    expect((items[0].meta as Json).title).toBe("Test Song");
  });

  test("asks for confirmation before putting several cards on the same day", async ({ page }) => {
    const state = senderState();
    await mockBackend(page, state);
    await page.goto("/sender");

    await page.getByRole("radio", { name: "كذا واحدة" }).click();
    await page.getByPlaceholder(/كل سطر = كارت/).fill("أ\nب\nج");
    await page.locator('input[type="date"]').first().fill("2026-12-20");
    await page.getByRole("radio", { name: "كلهم في اليوم ده" }).click();

    await page.getByRole("button", { name: /^ضيف/ }).click();
    await expect(page.getByText("متأكد؟ 🤔")).toBeVisible();
    expect(added(state)).toHaveLength(0);

    await page.getByRole("button", { name: "أيوه ضيف" }).click();
    await expect.poll(() => added(state).length).toBe(1);
    expect(added(state)[0].map((i) => i.scheduled_for)).toEqual(["2026-12-20", "2026-12-20", "2026-12-20"]);
  });

  test("'يوم ورا يوم' spreads cards over consecutive days", async ({ page }) => {
    const state = senderState();
    await mockBackend(page, state);
    await page.goto("/sender");

    await page.getByRole("radio", { name: "كذا واحدة" }).click();
    await page.getByPlaceholder(/كل سطر = كارت/).fill("أ\nب\nج");
    await page.locator('input[type="date"]').first().fill("2026-12-30");
    await page.getByRole("radio", { name: "يوم ورا يوم" }).click();
    await page.getByRole("button", { name: /^ضيف/ }).click();

    await expect.poll(() => added(state).length).toBe(1);
    expect(added(state)[0].map((i) => i.scheduled_for)).toEqual(["2026-12-30", "2026-12-31", "2027-01-01"]);
  });

  test("preview lets you scratch without opening the card for Sara", async ({ page }) => {
    const state = senderState([item({ id: 30, body: "رسالة سرية" })]);
    await mockBackend(page, state);
    await page.goto("/sender");

    await page.getByRole("button", { name: "👀 معاينة" }).click();
    const dialog = page.getByRole("dialog", { name: "معاينة" });
    await expect(dialog).toBeVisible();
    await scratchAll(page);
    await expect(dialog.getByText("رسالة سرية")).toBeVisible();
    expect(state.calls.some((c) => c.fn === "open_reveal")).toBe(false);
  });

  test("delete needs two taps; an opened card can be re-locked", async ({ page }) => {
    const state = senderState([
      item({ id: 40, body: "في الطابور" }),
      item({
        id: 41,
        body: "اتفتحت",
        reveal: { id: 9, kind: "daily", reveal_date: "2026-12-10", opened_at: "2026-12-10T09:00:00Z", comments: [] },
      }),
    ]);
    await mockBackend(page, state);
    await page.goto("/sender");

    const queued = page.locator("li", { hasText: "في الطابور" });
    await queued.getByRole("button", { name: "مسح" }).click();
    expect(state.calls.some((c) => c.fn === "delete_item")).toBe(false);
    await queued.getByRole("button", { name: "متأكد؟" }).click();
    await expect.poll(() => state.calls.find((c) => c.fn === "delete_item")?.args.p_id).toBe(40);

    const opened = page.locator("li", { hasText: "اتفتحت" }).last();
    await opened.getByRole("button", { name: "↩️ تتخربش تاني" }).click();
    await opened.getByRole("button", { name: "ترجع مقفولة؟" }).click();
    await expect.poll(() => state.calls.find((c) => c.fn === "relock_item")?.args.p_item_id).toBe(41);
  });
});
