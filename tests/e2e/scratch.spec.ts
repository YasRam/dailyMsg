import { test, expect, mockBackend, newState, emptyToday, card, categories, scratchAll } from "./fixtures";

const VIDEO = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";

test.describe("scratch card", () => {
  test("scratching a song card removes the foil and the video can be played", async ({ page }) => {
    const state = newState({
      today: emptyToday({ cards: [card({ id: 11, category: categories.song })] }),
      contents: { 11: { body: "الأغنية دي ليكي", url: VIDEO, meta: { title: "Test Song" } } },
    });
    await mockBackend(page, state);
    await page.goto("/");

    await expect(page.getByRole("heading", { name: "أغنيتك النهارده 🎶" })).toBeVisible();
    await scratchAll(page);

    // foil gone, letter open, player clickable
    await expect(page.locator("canvas")).toHaveCount(0);
    await expect(page.getByText("الأغنية دي ليكي")).toBeVisible();
    const player = page.locator("article.yt-lite, .yt-lite").first();
    await player.click();
    await expect(page.locator("iframe")).toHaveCount(1);

    expect(state.calls.filter((c) => c.fn === "open_reveal")).toHaveLength(1);
  });

  test("a message card opens after ~30% is scratched", async ({ page }) => {
    const state = newState({
      today: emptyToday({ cards: [card({ id: 21, category: categories.message })] }),
      contents: { 21: { body: "بحبك" } },
    });
    await mockBackend(page, state);
    await page.goto("/");
    await scratchAll(page, 0, 0.45);
    await expect(page.locator("canvas")).toHaveCount(0);
    await expect(page.getByText("بحبك")).toBeVisible();
  });
});
