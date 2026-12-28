import { test as base, expect, type Page } from "@playwright/test";

export type Json = Record<string, unknown>;

const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" }).format(new Date());

export const categories = {
  message: { id: 1, name: "رسالة", emoji: "💌", delivery: "scratch", card_title: null },
  song: { id: 2, name: "أغنية", emoji: "🎵", delivery: "scratch", card_title: "أغنيتك النهارده 🎶" },
  morning: { id: 4, name: "جملة الصبح", emoji: "🔔", delivery: "notification", card_title: null },
};

export function card(over: Partial<Json> & { id: number; category: Json }): Json {
  return {
    kind: "daily",
    reveal_date: today(),
    opened_at: null,
    body: null,
    url: null,
    meta: null,
    image_path: null,
    is_fallback: false,
    comments: [],
    ...over,
  };
}

/** Full content returned by open_reveal for each card id. */
export type Contents = Record<number, { body?: string | null; url?: string | null; meta?: Json | null }>;

export interface MockState {
  today: Json;
  contents: Contents;
  archive: Json[];
  calls: { fn: string; args: Json }[];
  /** per-RPC overrides */
  handlers: Record<string, (args: Json, state: MockState) => unknown>;
}

export function emptyToday(over: Partial<Json> = {}): Json {
  return { morning: [], cards: [], bonus_pending: [], bonus_available: [], banner: null, events: [], ...over };
}

/**
 * Mocks Supabase RPCs, the push edge function, YouTube/noembed, and the Web Push
 * API so the receiver gate can be passed with granted notifications.
 */
export const ME = { id: "00000000-0000-0000-0000-00000000000a", name: "ياسر", code: "ABC234" };
export const PARTNER = { id: "00000000-0000-0000-0000-00000000000b", name: "سارة" };

/** whoami: linked to سارة unless a test says otherwise */
export function whoami(over: Partial<Json> = {}): Json {
  return { me: ME, partner: PARTNER, pair_id: 1, incoming: [], outgoing: [], ...over };
}

export async function mockBackend(
  page: Page,
  state: MockState,
  opts: { notifications?: "granted" | "default"; signedIn?: boolean; freshGuide?: boolean } = {},
) {
  const permission = opts.notifications ?? "granted";

  // the first-visit guide would cover the page: mark it seen unless a test wants it
  if (!opts.freshGuide) {
    await page.addInitScript(() => {
      for (const p of ["/", "/archive", "/send", "/account"]) localStorage.setItem(`guide-seen:${p}`, "1");
    });
  }

  // a signed-in Supabase session (supabase-js reads it from localStorage)
  if (opts.signedIn !== false) {
    await page.addInitScript((user) => {
      const session = {
        access_token: "test-access-token",
        refresh_token: "test-refresh-token",
        token_type: "bearer",
        expires_in: 3600 * 24,
        expires_at: Math.floor(Date.now() / 1000) + 3600 * 24,
        user: { id: user.id, aud: "authenticated", role: "authenticated", email: "yasser@x.test", app_metadata: {}, user_metadata: {} },
      };
      localStorage.setItem("sb-mock-auth-token", JSON.stringify(session));
    }, ME);
  }

  await page.addInitScript((perm) => {
    const fakeSub = {
      endpoint: "https://push.example.test/sub/1",
      toJSON: () => ({ endpoint: "https://push.example.test/sub/1", keys: { p256dh: "p", auth: "a" } }),
      unsubscribe: async () => true,
    };
    let current: string = perm;
    Object.defineProperty(window, "Notification", {
      configurable: true,
      value: Object.assign(function Notification() {}, {
        get permission() {
          return current;
        },
        requestPermission: async () => {
          current = "granted";
          return "granted";
        },
      }),
    });
    const pm = { getSubscription: async () => (current === "granted" ? fakeSub : null), subscribe: async () => fakeSub };
    (window as unknown as { PushManager: unknown }).PushManager = function PushManager() {};
    const reg = { pushManager: pm, update: async () => undefined };
    Object.defineProperty(navigator, "serviceWorker", {
      configurable: true,
      value: {
        ready: Promise.resolve(reg),
        controller: null,
        register: async () => reg,
        getRegistration: async () => reg,
        getRegistrations: async () => [reg],
        addEventListener: () => undefined,
      },
    });
  }, permission);

  await page.route("**/rest/v1/rpc/**", async (route) => {
    const fn = route.request().url().split("/rpc/")[1].split("?")[0];
    const args = (route.request().postDataJSON() ?? {}) as Json;
    state.calls.push({ fn, args });

    const custom = state.handlers[fn];
    let body: unknown;
    if (custom) body = custom(args, state);
    else if (fn === "get_today") body = state.today;
    else if (fn === "open_reveal") {
      const id = Number(args.p_reveal_id);
      const all = [
        ...(state.today.cards as Json[]),
        ...(state.today.bonus_pending as Json[]),
        ...(state.today.morning as Json[]),
      ];
      const c = all.find((x) => x.id === id);
      body = { ...c, ...state.contents[id], opened_at: new Date().toISOString(), first_open: true };
    } else if (fn === "get_archive") body = state.archive;
    else if (fn === "whoami") body = whoami();
    else if (fn === "add_comment")
      body = { id: Date.now(), author: "receiver", body: args.p_body, created_at: new Date().toISOString() };
    else if (fn === "save_push_subscription") body = null;
    else body = null;

    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  });

  await page.route("**/functions/v1/couples-push", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: '{"sent":0}' }),
  );
  await page.route("https://www.tiktok.com/oembed**", (route) => route.fulfill({ status: 404, body: "" }));
  await page.route("**/functions/v1/unfurl", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(state.handlers.unfurl ? state.handlers.unfurl(route.request().postDataJSON() as Json) : {}),
    }),
  );
  await page.route("https://noembed.com/**", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: '{"title":"Test Song"}' }),
  );
  // YouTube thumbnails/iframes: answer locally so tests stay offline
  await page.route(
    (url) => /(^|\.)(ytimg\.com|youtube-nocookie\.com|youtube\.com)$/.test(url.hostname),
    (route) =>
    route.fulfill({ status: 200, contentType: "text/html", body: "<html><body>yt</body></html>" }),
  );
  await page.route(/fonts\.(googleapis|gstatic)\.com/, (route) => route.fulfill({ status: 200, body: "" }));
}

export function newState(over: Partial<MockState> = {}): MockState {
  return { today: emptyToday(), contents: {}, archive: [], calls: [], handlers: {}, ...over };
}

/** Scratch across the whole canvas (mouse or real touch events). */
export async function scratchAll(page: Page, canvasIndex = 0, coverage = 1) {
  const canvas = page.locator("canvas").nth(canvasIndex);
  await canvas.scrollIntoViewIfNeeded();
  const box = (await canvas.boundingBox())!;
  const hasTouch = await page.evaluate(() => navigator.maxTouchPoints > 0);
  const rows = Math.max(6, Math.round((box.height / 24) * coverage));
  const pts: { x: number; y: number }[] = [];
  for (let r = 0; r <= rows; r++) {
    const y = box.y + 8 + ((box.height - 16) * r) / rows;
    const [x1, x2] = r % 2 ? [box.x + box.width - 8, box.x + 8] : [box.x + 8, box.x + box.width - 8];
    for (let s = 0; s <= 12; s++) pts.push({ x: x1 + ((x2 - x1) * s) / 12, y });
  }

  if (!hasTouch) {
    await page.mouse.move(pts[0].x, pts[0].y);
    await page.mouse.down();
    for (const p of pts) await page.mouse.move(p.x, p.y);
    await page.mouse.up();
    return;
  }

  // real touch: CDP touch events → pointer events with pointerType "touch"
  const cdp = await page.context().newCDPSession(page);
  const send = (type: string, p?: { x: number; y: number }) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints: p ? [{ x: p.x, y: p.y }] : [] });
  await send("touchStart", pts[0]);
  for (const p of pts) await send("touchMove", p);
  await send("touchEnd");
}

export const test = base;
export { expect };
