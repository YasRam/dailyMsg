import { test, expect, mockBackend, newState, whoami, PARTNER, card, categories, emptyToday, type Json } from "./fixtures";

test.describe("accounts", () => {
  test("signed out → login page, nothing of the app is loaded", async ({ page }) => {
    const state = newState();
    await mockBackend(page, state, { signedIn: false });
    await page.goto("/");
    await expect(page.getByRole("button", { name: "ادخل بجوجل" })).toBeVisible();
    await expect(page.getByPlaceholder("الإيميل")).toBeVisible();
    expect(state.calls.map((c) => c.fn)).not.toContain("get_today");
  });

  test("the app title is the partner's name", async ({ page }) => {
    await mockBackend(page, newState());
    await page.goto("/");
    await expect(page.getByRole("heading", { name: `لـ${PARTNER.name} 💌` })).toBeVisible();
    await expect(page).toHaveTitle(`لـ${PARTNER.name} 💌`);
  });

  test("not linked: today asks to link, and the code sends a request", async ({ page }) => {
    const state = newState();
    state.handlers.whoami = () => whoami({ partner: null, pair_id: null });
    state.handlers.request_by_code = () => ({ request_id: 5, to: { id: "x", name: "منى" } });
    const pushes: Json[] = [];
    await mockBackend(page, state);
    await page.route("**/functions/v1/couples-push", async (route) => {
      pushes.push(route.request().postDataJSON() as Json);
      await route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
    });
    await page.goto("/");

    await expect(page.getByText("لسه مش مربوط بحد")).toBeVisible();
    await page.getByRole("link", { name: "اتربط دلوقتي" }).click();
    await page.getByLabel("كود الشخص").fill("xyz789");
    await page.getByRole("button", { name: "ابعت طلب" }).click();

    await expect.poll(() => state.calls.filter((c) => c.fn === "request_by_code").map((c) => c.args.p_code)).toEqual(["XYZ789"]);
    await expect.poll(() => pushes).toContainEqual({ event: "pair_request" });
  });

  test("an incoming request can be accepted", async ({ page }) => {
    const state = newState();
    let linked = false;
    state.handlers.whoami = () =>
      linked
        ? whoami()
        : whoami({ partner: null, pair_id: null, incoming: [{ id: 9, from: PARTNER, created_at: "2026-12-26T10:00:00Z" }] });
    state.handlers.respond_request = () => {
      linked = true;
      return { accepted: true };
    };
    await mockBackend(page, state);
    await page.goto("/account");

    await expect(page.getByText(`${PARTNER.name} عايز يتربط معاك 💞`)).toBeVisible();
    await page.getByRole("button", { name: "قبول" }).click();
    await expect(page.getByText(/انت مربوط مع/)).toBeVisible();
    expect(state.calls.find((c) => c.fn === "respond_request")?.args).toEqual({ p_id: 9, p_accept: true });
  });

  test("unlink asks first and can delete my memories", async ({ page }) => {
    const state = newState();
    await mockBackend(page, state);
    await page.goto("/account");
    await page.getByRole("button", { name: "فك الربط" }).click();
    await page.getByLabel("امسح الذكريات من عندي كمان").check();
    await page.getByRole("button", { name: "أيوه فك الربط" }).click();
    await expect.poll(() => state.calls.find((c) => c.fn === "unlink")?.args).toEqual({ p_delete_memories: true });
  });

  test("in ذكرياتنا both people's cards show; only received ones get ❤️, comments show who wrote them", async ({ page }) => {
    const mine = { ...card({ id: 41, category: categories.message, opened_at: "2026-12-25T12:00:00Z", body: "مني" }), from_me: true,
      comments: [{ id: 1, author: "receiver", author_name: "سارة", body: "حلوة", created_at: "2026-12-25T12:05:00Z" }] };
    const theirs = { ...card({ id: 42, category: categories.message, opened_at: "2026-12-25T13:00:00Z", body: "منها" }), from_me: false };
    const state = newState({ archive: [{ date: "2026-12-25", banner: null, items: [mine, theirs] }] });
    await mockBackend(page, state);
    await page.goto("/archive?memory=41");

    const focused = page.locator("[data-focused]");
    await expect(focused).toContainText("مني");
    await expect(focused).toContainText("انت بعتها");
    await expect(focused).toContainText("سارة");
    await expect(focused.getByRole("button", { name: "حطيها في المفضلة" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "حطيها في المفضلة" })).toHaveCount(1);
  });

  test("an invite link shows who invited, then accepting links you", async ({ page }) => {
    const state = newState({ today: emptyToday() });
    let linked = false;
    state.handlers.invite_info = () => ({ from: PARTNER, available: true });
    state.handlers.whoami = () => (linked ? whoami() : whoami({ partner: null, pair_id: null }));
    state.handlers.accept_invite = () => {
      linked = true;
      return { partner: PARTNER };
    };
    await mockBackend(page, state);
    await page.goto("/join/tok123");

    await expect(page.getByText(`${PARTNER.name} عايز يتربط معاك`)).toBeVisible();
    await page.getByRole("button", { name: "قبول 💞" }).click();
    await expect(page).toHaveURL(/\/$/);
    expect(state.calls.find((c) => c.fn === "accept_invite")?.args).toEqual({ p_token: "tok123" });
  });

  test("first visit to a page opens its guide; the whole guide can be replayed", async ({ page }) => {
    await mockBackend(page, newState(), { freshGuide: true });
    await page.goto("/");
    const guide = page.getByRole("dialog", { name: "إزاي التطبيق شغال؟" });
    await expect(guide).toContainText("دليل الصفحة دي · ١ من ٢");
    await expect(guide.getByRole("heading")).toContainText("النهارده");
    await guide.getByRole("button", { name: "التالي" }).click();
    await expect(guide.getByRole("heading")).toContainText("الإشعارات");

    await guide.getByRole("button", { name: "شغّل الدليل كله من الأول" }).click();
    await expect(guide).toContainText("الدليل كله · ١ من ٩");
    await expect(guide.getByRole("heading")).toContainText("الربط");
    await guide.getByRole("button", { name: "إغلاق" }).click();
    await expect(guide).toHaveCount(0);

    // seen → not again on this page, but the next page has its own
    await page.reload();
    await expect(page.getByRole("heading", { name: /لـ/ })).toBeVisible();
    await expect(guide).toHaveCount(0);
    await page.getByRole("link", { name: "ذكرياتنا" }).click();
    await expect(guide.getByRole("heading")).toContainText("ذكرياتنا");

    // and the ؟ button replays this page's guide
    await guide.getByRole("button", { name: "تمام 👍" }).click();
    await page.getByRole("button", { name: "إزاي التطبيق شغال؟" }).click();
    await expect(guide).toContainText("دليل الصفحة دي");
  });

  test("a category can be deleted after confirming", async ({ page }) => {
    const state = newState();
    state.handlers.list_categories = () => [
      { id: 7, name: "فيلم", emoji: "🎬", delivery: "scratch", fallback_text: null, card_title: null, release_time: "12:00",
        sort_order: 30, is_active: true, ready_tomorrow: 0, undated: 0, unused_bonus: 0, today_opened: false },
    ];
    state.handlers.list_items = () => [];
    await mockBackend(page, state);
    await page.goto("/send");
    await page.getByRole("tab", { name: /الأقسام/ }).click();
    await page.getByRole("button", { name: "مسح" }).click();
    expect(state.calls.some((c) => c.fn === "delete_category")).toBe(false);
    await page.getByRole("button", { name: "متأكد؟ اللي لسه متبعتش هيتمسح" }).click();
    await expect.poll(() => state.calls.find((c) => c.fn === "delete_category")?.args).toEqual({ p_id: 7 });
  });
});
