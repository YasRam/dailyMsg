// Edge Function: push
// ---------------------------------------------------------------
//  1) pg_cron every 15 min → { event: "tick" } + header x-cron-secret
//       - morning sentences whose category time has come → pushed to Sara
//       - scratch cards whose category time has come → "something new" push
//       - RECEIVER_NOTIFY_HOUR (Cairo, first quarter): important-date reminders
//         to both (10 days before and on the day)
//       - SENDER_REMINDER_HOUR (Cairo, first quarter): remind the sender which
//         categories have nothing ready for tomorrow
//     Optional { force: "sender" | "receiver" } to test immediately.
//  2) From the app (no accounts):
//       - { event: "message_opened", category, reveal_id } → sender (opens that card in ذكرياتنا)
//       - { event: "comment_added", category, body, reveal_id } → sender
//       - { event: "bonus_granted", category } → receiver
//       - { event: "shown_now", reveal_id, delivery } → receiver (sender pressed "اعرضه دلوقتي")
//
// Deploy with:  supabase functions deploy push --no-verify-jwt
// ---------------------------------------------------------------
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

type Role = "sender" | "receiver";
interface PushPayload {
  title: string;
  body: string;
  url: string;
  tag?: string;
  image?: string;
}

const env = (key: string, fallback?: string) => {
  const value = Deno.env.get(key) ?? fallback;
  if (value === undefined) throw new Error(`Missing env ${key}`);
  return value;
};

const SENDER_REMINDER_HOUR = Number(env("SENDER_REMINDER_HOUR", "21"));
const RECEIVER_NOTIFY_HOUR = Number(env("RECEIVER_NOTIFY_HOUR", "10"));
const RECEIVER_NAME = env("RECEIVER_NAME", "سارة");
const APP_URL = env("APP_URL", "/");
const mediaUrl = (path?: string | null) =>
  path ? `${env("SUPABASE_URL")}/storage/v1/object/public/media/${path}` : undefined;

webpush.setVapidDetails(
  env("VAPID_SUBJECT"),
  env("VAPID_PUBLIC_KEY"),
  env("VAPID_PRIVATE_KEY"),
);

// New projects expose SUPABASE_SECRET_KEYS (JSON dict); older ones the legacy service role JWT.
function serviceKey(): string {
  try {
    const keys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}") as Record<string, string>;
    const key = keys.default ?? Object.values(keys)[0];
    if (key) return key;
  } catch { /* fall through */ }
  return env("SUPABASE_SERVICE_ROLE_KEY");
}

const admin = createClient(env("SUPABASE_URL"), serviceKey(), {
  auth: { persistSession: false },
});

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const cairoClock = () => {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Africa/Cairo",
    hour: "numeric",
    minute: "numeric",
    hourCycle: "h23",
  }).formatToParts(new Date());
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return { hour: get("hour"), minute: get("minute") };
};

const clip = (text: string, max = 120) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

// ---------- Push ----------
async function sendTo(role: Role, payload: PushPayload) {
  const { data: subs } = await admin
    .from("push_subscriptions")
    .select("id, endpoint, p256dh, auth")
    .eq("role", role);

  const body = JSON.stringify({ ...payload, url: new URL(payload.url, APP_URL).toString() });
  let sent = 0;

  await Promise.all(
    (subs ?? []).map(async (s) => {
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          body,
          { TTL: 60 * 60 * 12, urgency: "high" },
        );
        sent++;
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) {
          await admin.from("push_subscriptions").delete().eq("id", s.id);
        } else {
          console.error("push failed", status, err);
        }
      }
    }),
  );
  return { sent };
}

// ---------- Scheduled jobs ----------
interface MorningText { emoji: string; name: string; body: string; image_path: string | null }
interface DueEvent { title: string; emoji: string; days_left: number; years: number | null }

/** "فاضل يوم واحد" / "فاضل يومين" / "فاضل ٥ أيام" / "فاضل ٣٠ يوم" */
const daysLeft = (n: number) => {
  const d = n.toLocaleString("ar-EG");
  if (n === 1) return "فاضل يوم واحد";
  if (n === 2) return "فاضل يومين";
  return n <= 10 ? `فاضل ${d} أيام` : `فاضل ${d} يوم`;
};

const sentencePush = (t: MorningText, i = 0): PushPayload => ({
  title: `صباح الخير يا ${RECEIVER_NAME} ${t.emoji}`,
  body: clip(t.body, 240) || "فيه حاجة مستنياكي 💌",
  url: "/",
  tag: `morning-${i}`,
  image: mediaUrl(t.image_path),
});

const newCardPush: PushPayload = {
  title: "💌",
  body: "فيه حاجة جديدة مستنياكي",
  url: "/",
  tag: "new-card",
};

/** Morning sentences whose time has come (each is sent once). */
async function dueSentences() {
  const { data } = await admin.rpc("take_morning_notifications");
  const texts = (data ?? []) as MorningText[];
  const results = [];
  for (const [i, t] of texts.entries()) results.push(await sendTo("receiver", sentencePush(t, i)));
  return results;
}

/** Scratch cards whose time has come → one "something new" push. */
async function dueCards() {
  const { data } = await admin.rpc("release_due_cards");
  const released = Number(data ?? 0);
  return released > 0 ? { released, push: await sendTo("receiver", newCardPush) } : { released };
}

async function eventReminders() {
  const { data } = await admin.rpc("due_event_reminders");
  const events = (data ?? []) as DueEvent[];
  const results = [];

  for (const e of events) {
    const isToday = e.days_left === 0;
    const anniversary = e.years && e.years > 0 ? ` (${e.years} سنة)` : "";
    const payload = (role: Role): PushPayload => ({
      title: isToday ? `النهارده ${e.title} ${e.emoji}` : `${daysLeft(e.days_left)} على ${e.title} ${e.emoji}`,
      body: isToday
        ? `يوم حلو${anniversary} — كل سنة وإحنا مع بعض 🤍`
        : role === "sender"
          ? "لسه فيه وقت تجهّز حاجة حلوة 😉"
          : "العد التنازلي بدأ ⏳",
      url: role === "sender" ? "/sender" : "/",
      tag: `event-${e.title}`,
    });
    results.push(await sendTo("receiver", payload("receiver")), await sendTo("sender", payload("sender")));
  }
  return results;
}

async function eveningForSender() {
  const { data } = await admin.rpc("empty_categories_tomorrow");
  const empty = (data ?? []) as string[];
  return sendTo("sender", {
    title: empty.length ? "بكرة ناقصه حاجات ✍️" : "بكرة جاهز 💌",
    body: empty.length
      ? `مفيش حاجة جاهزة في: ${empty.join("، ")}`
      : `كل حاجة جاهزة لـ${RECEIVER_NAME}. تحب تضيف حاجة كمان؟`,
    url: "/sender",
    tag: "sender-reminder",
  });
}

// ---------- Handler ----------
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const payload = await req.json().catch(() => ({}));
  const event = payload?.event as string | undefined;
  const category = typeof payload?.category === "string" ? payload.category : "";

  // 1) cron tick
  if (event === "tick") {
    if (req.headers.get("x-cron-secret") !== env("CRON_SECRET")) {
      return json({ error: "unauthorized" }, 401);
    }
    const { hour, minute } = cairoClock();
    const firstQuarter = minute < 15; // the tick runs every 15 minutes
    const force = payload?.force as Role | undefined;
    const result: Record<string, unknown> = { hour, minute };

    result.sentences = await dueSentences();
    result.cards = await dueCards();

    if (force === "receiver" || (!force && hour === RECEIVER_NOTIFY_HOUR && firstQuarter)) {
      result.events = await eventReminders();
    }
    if (force === "sender" || (!force && hour === SENDER_REMINDER_HOUR && firstQuarter)) {
      result.sender = await eveningForSender();
    }
    return json(result);
  }

  // 2) app events
  // tapping the notification opens that card in the sender's ذكرياتنا
  const revealId = Number(payload?.reveal_id);
  const memoryUrl = Number.isInteger(revealId) && revealId > 0 ? `/sender?memory=${revealId}` : "/sender";

  if (event === "message_opened") {
    return json(
      await sendTo("sender", {
        title: `${RECEIVER_NAME} فتحت ${category || "الكارت"} 💖`,
        body: "خربشت الكارت وشافته.",
        url: memoryUrl,
        tag: "opened",
      }),
    );
  }

  if (event === "comment_added") {
    const body = typeof payload?.body === "string" ? payload.body : "";
    return json(
      await sendTo("sender", {
        title: `${RECEIVER_NAME} علّقت على ${category || "الكارت"} 💬`,
        body: clip(body) || "كتبتلك كومنت.",
        url: memoryUrl,
        tag: "comment",
      }),
    );
  }

  if (event === "bonus_granted") {
    return json(
      await sendTo("receiver", {
        title: `فيه ${category || "حاجة"} زيادة مستنياكي 🎁`,
        body: "اتفتحلك كارت إضافي، ادخلي اخربشيه.",
        url: "/",
        tag: "bonus",
      }),
    );
  }

  if (event === "shown_now") {
    const revealId = Number(payload?.reveal_id);
    if (payload?.delivery === "notification" && revealId) {
      const { data } = await admin.rpc("sent_sentence", { p_reveal_id: revealId });
      if (data) return json(await sendTo("receiver", sentencePush(data as MorningText)));
      return json({ error: "not_found" }, 404);
    }
    return json(await sendTo("receiver", newCardPush));
  }

  return json({ error: "bad_request" }, 400);
});
