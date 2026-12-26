import { test, expect, mockBackend, newState, scratchAll, type MockState, type Json } from "./fixtures";

const cat = (over: Json) => ({
  fallback_text: null,
  card_title: null,
  release_time: "12:00",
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
        cat({ id: 4, name: "جملة الصبح", emoji: "🔔", delivery: "notification", sort_order: 40, release_time: "10:00" }),
      ],
      list_items: () => items,
      list_events: () => ({ upcoming: [], all: [] }),
      add_items: (args) => (args.p_items as unknown[]).length,
    },
  });
}

/** a date N days from today (YYYY-MM-DD) — date inputs refuse past days */
const futureDay = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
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
    const day = futureDay(5);
    await page.locator('input[type="date"]').first().fill(day);
    await page.getByRole("radio", { name: "كلهم في اليوم ده" }).click();

    await page.getByRole("button", { name: /^ضيف/ }).click();
    await expect(page.getByText("متأكد؟ 🤔")).toBeVisible();
    expect(added(state)).toHaveLength(0);

    await page.getByRole("button", { name: "أيوه ضيف" }).click();
    await expect.poll(() => added(state).length).toBe(1);
    expect(added(state)[0].map((i) => i.scheduled_for)).toEqual([day, day, day]);
  });

  test("'يوم ورا يوم' spreads cards over consecutive days", async ({ page }) => {
    const state = senderState();
    await mockBackend(page, state);
    await page.goto("/sender");

    await page.getByRole("radio", { name: "كذا واحدة" }).click();
    await page.getByPlaceholder(/كل سطر = كارت/).fill("أ\nب\nج");
    const start = futureDay(4);
    await page.locator('input[type="date"]').first().fill(start);
    await page.getByRole("radio", { name: "يوم ورا يوم" }).click();
    await page.getByRole("button", { name: /^ضيف/ }).click();

    await expect.poll(() => added(state).length).toBe(1);
    expect(added(state)[0].map((i) => i.scheduled_for)).toEqual([start, futureDay(5), futureDay(6)]);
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

  test("a queued card can be shown right away, and Sara gets a push", async ({ page }) => {
    const state = senderState([item({ id: 7, body: "مستنياكي" })]);
    state.handlers.show_now = () => ({ reveal_id: 55, delivery: "scratch", category: "رسالة" });
    const pushes: Json[] = [];
    await mockBackend(page, state);
    await page.route("**/functions/v1/push", async (route) => {
      pushes.push(route.request().postDataJSON() as Json);
      await route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
    });
    await page.goto("/sender");

    await page.getByRole("button", { name: "⚡ اعرضها دلوقتي" }).click();
    await page.getByRole("button", { name: "تظهرلها دلوقتي؟" }).click();

    await expect.poll(() => state.calls.filter((c) => c.fn === "show_now").map((c) => c.args.p_item_id)).toEqual([7]);
    await expect.poll(() => pushes).toContainEqual(expect.objectContaining({ event: "shown_now", reveal_id: 55 }));
  });

  test("each category has its own time (default noon) and it is saved", async ({ page }) => {
    const state = senderState();
    state.handlers.save_category = () => 1;
    await mockBackend(page, state);
    await page.goto("/sender");
    await page.getByRole("button", { name: "الأقسام 🗂️" }).or(page.getByRole("tab", { name: "الأقسام 🗂️" })).click();

    await expect(page.getByText("⏰ 12 الظهر").first()).toBeVisible();
    await expect(page.getByText("⏰ 10 الصبح")).toBeVisible();

    await page.getByRole("button", { name: "تعديل" }).first().click();
    const form = page.locator("form", { has: page.getByRole("heading", { name: "تعديل القسم" }) });
    await form.getByLabel("وقت الظهور").fill("21:30");
    await form.getByRole("button", { name: "حفظ" }).click();

    await expect
      .poll(() => state.calls.filter((c) => c.fn === "save_category").map((c) => c.args.p_release_time))
      .toEqual(["21:30"]);
  });

  test("an important date can be edited", async ({ page }) => {
    const state = senderState();
    const ev = { id: 3, title: "عيد ميلاد سارة", emoji: "🎂", event_date: "2027-03-05", yearly: true, remind_days: 10 };
    state.handlers.list_events = () => ({ upcoming: [], all: [ev] });
    state.handlers.save_event = () => 3;
    await mockBackend(page, state);
    await page.goto("/sender");
    await page.getByRole("tab", { name: /مواعيدنا/ }).or(page.getByRole("button", { name: /مواعيدنا/ })).first().click();

    await page.getByRole("button", { name: "تعديل" }).click();
    const form = page.locator("form", { has: page.getByRole("heading", { name: "تعديل الميعاد" }) });
    await form.locator('input[type="date"]').fill("2027-03-06");
    await form.getByLabel("يبدأ قبلها بكام يوم").fill("30");
    await form.getByRole("button", { name: "حفظ" }).click();

    await expect
      .poll(() =>
        state.calls.filter((c) => c.fn === "save_event").map((c) => [c.args.p_id, c.args.p_event_date, c.args.p_remind_days]),
      )
      .toEqual([[3, "2027-03-06", 30]]);
  });

  test("a link shared from YouTube opens the add form with it, in the chosen category", async ({ page }) => {
    const state = senderState();
    await mockBackend(page, state);
    await page.goto("/sender?title=Song&text=" + encodeURIComponent("https://youtu.be/dQw4w9WgXcQ"));

    await expect(page.getByText("جالك من الشير — اختار القسم اللي تحطه فيه")).toBeVisible();
    await page.getByRole("button", { name: /أغنية/ }).first().click();
    await expect(page.getByPlaceholder(/اكتب الرسالة/)).toHaveValue("https://youtu.be/dQw4w9WgXcQ");
    await page.getByRole("button", { name: "ضيف", exact: true }).click();

    await expect.poll(() => state.calls.filter((c) => c.fn === "add_items").map((c) => c.args.p_category_id)).toEqual([2]);
    await expect(page.getByText("جالك من الشير")).toHaveCount(0);
    expect(new URL(page.url()).search).toBe("");
  });

  test("warns about a repeated link but still adds it", async ({ page }) => {
    const state = senderState([
      item({ id: 8, category_id: 2, url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", reveal: {
        id: 1, kind: "daily", reveal_date: "2026-12-01", opened_at: "2026-12-01T12:00:00Z", comments: [] } }),
    ]);
    await mockBackend(page, state);
    await page.goto("/sender");

    await page.getByPlaceholder(/اكتب الرسالة/).fill("https://youtu.be/dQw4w9WgXcQ?si=abc");
    await expect(page.getByText("⚠️ فيه حاجة متكررة — تقدر تضيفها عادي")).toBeVisible();
    await expect(page.getByText(/نفس اللينك اتبعتت قبل كده في «أغنية»/)).toBeVisible();
    await page.getByRole("button", { name: "ضيف", exact: true }).click();
    await expect.poll(() => added(state).length).toBe(1);
  });

  test("a notification link opens that card in ذكرياتنا with Sara's comment", async ({ page }) => {
    const state = senderState();
    state.archive = [
      {
        date: "2026-12-11",
        banner: null,
        items: [
          {
            id: 31, kind: "daily", reveal_date: "2026-12-11", opened_at: "2026-12-11T12:00:00Z", favorite: true,
            category: { id: 1, name: "رسالة", emoji: "💌", delivery: "scratch", card_title: null },
            body: "وحشتيني", url: null, meta: null, image_path: null, is_fallback: false,
            comments: [{ id: 1, author: "receiver", body: "وانت كمان 🥹", created_at: "2026-12-11T12:05:00Z" }],
          },
        ],
      },
    ];
    await mockBackend(page, state);
    await page.goto("/sender?memory=31");

    await expect(page.getByRole("tab", { name: "ذكرياتنا 🤍" })).toHaveAttribute("aria-selected", "true");
    const focused = page.locator("[data-focused]");
    await expect(focused).toContainText("وحشتيني");
    await expect(focused).toContainText("وانت كمان 🥹");
    await expect(focused.getByLabel("في المفضلة")).toBeVisible();
    await expect(page.getByPlaceholder(/اكتبي كومنت/)).toHaveCount(0); // read-only for the sender
  });

  test("a repeated card is marked and can be removed from the box", async ({ page }) => {
    const state = senderState([item({ id: 8, body: "وحشتيني" })]);
    await mockBackend(page, state);
    await page.goto("/sender");

    await page.getByRole("radio", { name: "كذا واحدة" }).click();
    await page.getByPlaceholder(/./).first().fill("جديدة خالص\n\nوحشتيني\n\nكمان واحدة");
    await expect(page.getByText("⚠️ متكرر")).toHaveCount(1);
    await page.getByRole("button", { name: "🗑️ شيله" }).click();

    await expect(page.getByText("⚠️ فيه حاجة متكررة")).toHaveCount(0);
    await expect(page.locator("textarea")).toHaveValue("جديدة خالص\n\nكمان واحدة");
  });

  test("a shared Facebook/TikTok link gets its title and picture", async ({ page }) => {
    const state = senderState();
    state.handlers.unfurl = () => ({ title: "فيديو حلو", image_path: "links/x.jpg" });
    await mockBackend(page, state);
    await page.goto("/sender");

    await page.locator("textarea").fill("https://www.tiktok.com/@a/video/1");
    await page.getByRole("button", { name: "ضيف", exact: true }).click();

    await expect.poll(() => added(state)).toEqual([
      [expect.objectContaining({ url: "https://www.tiktok.com/@a/video/1", meta: { title: "فيديو حلو" }, image_path: "links/x.jpg" })],
    ]);
  });
});
