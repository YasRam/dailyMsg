import { test, expect, mockBackend, newState, emptyToday, card, categories, scratchAll } from "./fixtures";

test.describe("Sara's page", () => {
  test("shows nothing but the enable button until notifications are on, and loads no data", async ({ page }) => {
    const state = newState({ today: emptyToday({ cards: [card({ id: 1, category: categories.message })] }) });
    await mockBackend(page, state, { notifications: "default" });
    await page.goto("/");

    const enable = page.getByRole("button", { name: /فعّلي الإشعارات/ });
    await expect(enable).toBeVisible();
    await expect(page.getByText("النهارده", { exact: true })).toHaveCount(0);
    expect(state.calls.find((c) => c.fn === "get_today")).toBeUndefined();

    await enable.click();
    await expect(page.getByRole("heading", { name: /عندك النهارده/ })).toBeVisible();
    expect(state.calls.some((c) => c.fn === "save_push_subscription" && c.args.p_role === "receiver")).toBe(true);
  });

  test("headline counts today's cards in Arabic", async ({ page }) => {
    const state = newState({
      today: emptyToday({
        cards: [card({ id: 1, category: categories.message }), card({ id: 2, category: categories.song })],
        morning: [card({ id: 3, category: categories.morning, opened_at: "2026-12-10T08:00:00Z", body: "صباح الفل" })],
      }),
    });
    await mockBackend(page, state);
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "عندك النهارده ٣ رسايل مهمة تبيّن حبي ليكي 🤍" })).toBeVisible();
  });

  test("before today's cards come out, yesterday's cards stay on the page", async ({ page }) => {
    const state = newState({
      today: emptyToday({
        previous: [
          card({ id: 9, category: categories.message, reveal_date: "2026-12-09", opened_at: "2026-12-09T13:00:00Z", body: "رسالة امبارح" }),
        ],
      }),
    });
    await mockBackend(page, state);
    await page.goto("/");
    await expect(page.getByText("من امبارح 🤍")).toBeVisible();
    await expect(page.getByText("رسالة امبارح")).toBeVisible();
  });

  test("the morning sentence shows open at the top and is still there after a refresh", async ({ page }) => {
    const state = newState({
      today: emptyToday({
        morning: [card({ id: 3, category: categories.morning, opened_at: "2026-12-10T08:00:00Z", body: "صباح الورد يا سارة" })],
        cards: [card({ id: 1, category: categories.message })],
      }),
    });
    await mockBackend(page, state);
    await page.goto("/");

    const sections = page.locator("main section");
    await expect(sections.first()).toContainText("صباح الورد يا سارة");
    await expect(sections.first().locator("canvas")).toHaveCount(0); // no scratch

    await page.reload();
    await expect(page.getByText("صباح الورد يا سارة")).toBeVisible();
  });

  test("a comment can be text, an emoji, or a YouTube song that plays inline", async ({ page }) => {
    const state = newState({
      today: emptyToday({
        cards: [card({ id: 5, category: categories.message, opened_at: "2026-12-10T08:00:00Z", body: "وحشتيني" })],
      }),
    });
    await mockBackend(page, state);
    await page.goto("/");

    await page.getByRole("button", { name: "رد بـ ❤️" }).click();
    await page.getByPlaceholder(/اكتبي كومنت/).fill("دي ليك https://youtu.be/dQw4w9WgXcQ");
    await page.getByRole("button", { name: "ابعتي" }).click();

    await expect(page.getByText("دي ليك")).toBeVisible();
    await expect(page.locator(".yt-lite")).toHaveCount(1);

    const comments = state.calls.filter((c) => c.fn === "add_comment").map((c) => c.args.p_body);
    expect(comments).toEqual(["❤️", "دي ليك https://youtu.be/dQw4w9WgXcQ"]);
  });

  test("opening a card notifies the sender once", async ({ page }) => {
    const state = newState({
      today: emptyToday({ cards: [card({ id: 7, category: categories.message })] }),
      contents: { 7: { body: "بعشقك" } },
    });
    const pushes: unknown[] = [];
    await mockBackend(page, state);
    await page.route("**/functions/v1/push", async (route) => {
      pushes.push(route.request().postDataJSON());
      await route.fulfill({ status: 200, body: "{}" });
    });
    await page.goto("/");
    await scratchAll(page);
    await expect(page.getByText("بعشقك")).toBeVisible();
    expect(pushes).toEqual([{ event: "message_opened", category: "رسالة" }]);
  });

  test("ذكرياتنا lists days and opens one to show what was sent", async ({ page }) => {
    const state = newState({
      archive: [
        {
          date: "2026-12-09",
          banner: { body: "وجودك بيحلّي أي يوم", emoji: "✨", image_path: null },
          items: [
            card({ id: 9, category: categories.morning, opened_at: "2026-12-09T08:00:00Z", body: "صباح الخير" }),
            card({ id: 10, category: categories.message, opened_at: "2026-12-09T09:00:00Z", body: "بحبك" }),
          ],
        },
      ],
    });
    await mockBackend(page, state);
    await page.goto("/archive");

    await expect(page.getByText("خلينا نفتكر كل الحاجات الحلوة اللي بينا 🤍")).toBeVisible();
    await page.getByRole("button", { name: /ديسمبر/ }).click();
    await expect(page.getByText("وجودك بيحلّي أي يوم")).toBeVisible();
    const order = await page.locator("main li p.font-bold").allInnerTexts();
    expect(order[0]).toContain("جملة الصبح");
    expect(order[1]).toContain("رسالة");
  });
});
