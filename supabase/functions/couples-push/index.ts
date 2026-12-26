// =====================================================================
//  couples-push — Web Push for the accounts version (schema `couples`).
//  The original `push` function (Sara's app) is untouched.
//
//  1) pg_cron every 15 min → { event: "tick" } + header x-cron-secret
//       - morning sentences whose time came → pushed to their recipient
//       - scratch cards whose time came → "something new" to the recipient
//       - RECEIVER_NOTIFY_HOUR (first quarter): important-date reminders to both
//       - SENDER_REMINDER_HOUR (first quarter): each sender, if a category is empty for tomorrow
//  2) From the app, signed in (Authorization: Bearer <user JWT>):
//       - { event: "message_opened", reveal_id }   → the card's sender
//       - { event: "comment_added", reveal_id, body } → the other person of the card
//       - { event: "shown_now" | "bonus_granted" } → my partner
//       - { event: "pair_request" }                → whoever I just asked (by code)
//       - { event: "pair_accepted" }               → my new partner
//     The target is always worked out here from the database, never taken from the request.
// =====================================================================
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

interface PushPayload { title: string; body: string; url: string; tag?: string; image?: string }

const env = (key: string, fallback?: string) => {
  const value = Deno.env.get(key) ?? fallback;
  if (value === undefined) throw new Error(`Missing env ${key}`);
  return value;
};

const SENDER_REMINDER_HOUR = Number(env("SENDER_REMINDER_HOUR", "21"));
const RECEIVER_NOTIFY_HOUR = Number(env("RECEIVER_NOTIFY_HOUR", "10"));
const APP_URL = env("COUPLES_APP_URL", "/");
const mediaUrl = (path?: string | null) =>
  path ? `${env("SUPABASE_URL")}/storage/v1/object/public/media/${path}` : undefined;

webpush.setVapidDetails(env("VAPID_SUBJECT"), env("VAPID_PUBLIC_KEY"), env("VAPID_PRIVATE_KEY"));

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
  db: { schema: "couples" },
});

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const cairoClock = () => {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Africa/Cairo", hour: "numeric", minute: "numeric", hourCycle: "h23",
  }).formatToParts(new Date());
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return { hour: get("hour"), minute: get("minute") };
};
const clip = (text: string, max = 120) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);
const daysLeft = (n: number) => {
  const d = n.toLocaleString("ar-EG");
  if (n === 1) return "فاضل يوم واحد";
  if (n === 2) return "فاضل يومين";
  return n <= 10 ? `فاضل ${d} أيام` : `فاضل ${d} يوم`;
};

// ---------- Push ----------
async function sendTo(userId: string, payload: PushPayload) {
  const { data: subs } = await admin
    .from("push_subscriptions").select("id, endpoint, p256dh, auth").eq("user_id", userId);
  const body = JSON.stringify({ ...payload, url: new URL(payload.url, APP_URL).toString() });
  let sent = 0;
  await Promise.all((subs ?? []).map(async (s) => {
    try {
      await webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, body,
        { TTL: 60 * 60 * 12, urgency: "high" });
      sent++;
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) await admin.from("push_subscriptions").delete().eq("id", s.id);
      else console.error("push failed", status, err);
    }
  }));
  return { sent };
}

const partnerOf = async (userId: string): Promise<string | null> => {
  const { data } = await admin.rpc("partner_of", { p_user: userId });
  return (data as string | null) ?? null;
};

// ---------- Scheduled jobs ----------
interface Sentence { recipient: string; from_name: string; emoji: string; body: string; image_path: string | null; reveal_id: number }
interface Released { recipient: string; from_name: string; count: number }
interface DueEvent { title: string; emoji: string; days_left: number; years: number | null; users: string[] }
interface EmptyTomorrow { user_id: string; partner_name: string; categories: string[] }

async function dueSentences() {
  const { data } = await admin.rpc("take_morning_notifications");
  const out = [];
  for (const t of (data ?? []) as Sentence[]) {
    out.push(await sendTo(t.recipient, {
      title: `${t.from_name} ${t.emoji}`,
      body: clip(t.body, 240) || "فيه حاجة مستنياك 💌",
      url: "/",
      tag: `morning-${t.reveal_id}`,
      image: mediaUrl(t.image_path),
    }));
  }
  return out;
}

async function dueCards() {
  const { data } = await admin.rpc("release_due_cards");
  const out = [];
  for (const r of (data ?? []) as Released[]) {
    out.push(await sendTo(r.recipient, {
      title: `💌 من ${r.from_name}`, body: "فيه حاجة جديدة مستنياك", url: "/", tag: "new-card",
    }));
  }
  return out;
}

async function eventReminders() {
  const { data } = await admin.rpc("due_event_reminders");
  const out = [];
  for (const e of (data ?? []) as DueEvent[]) {
    const isToday = e.days_left === 0;
    const anniversary = e.years && e.years > 0 ? ` (${e.years} سنة)` : "";
    const payload: PushPayload = {
      title: isToday ? `النهارده ${e.title} ${e.emoji}` : `${daysLeft(e.days_left)} على ${e.title} ${e.emoji}`,
      body: isToday ? `يوم حلو${anniversary} — كل سنة وإحنا مع بعض 🤍` : "العد التنازلي بدأ ⏳",
      url: "/", tag: `event-${e.title}`,
    };
    for (const u of e.users) out.push(await sendTo(u, payload));
  }
  return out;
}

async function eveningForSenders() {
  const { data } = await admin.rpc("empty_categories_tomorrow");
  const out = [];
  for (const s of (data ?? []) as EmptyTomorrow[]) {
    out.push(await sendTo(s.user_id, {
      title: `بكرة ناقصه حاجات لـ${s.partner_name} ✍️`,
      body: `مفيش حاجة جاهزة في: ${s.categories.join("، ")}`,
      url: "/send", tag: "sender-reminder",
    }));
  }
  return out;
}

// ---------- Events from the app ----------
interface Parties { sender: string; recipient: string; category: string; sender_name: string; recipient_name: string }

async function fromApp(userId: string, payload: Record<string, unknown>) {
  const event = payload.event;
  const { data: me } = await admin.from("profiles").select("display_name").eq("id", userId).single();
  const myName = (me?.display_name as string | undefined) ?? "";
  const revealId = Number(payload.reveal_id);

  if (event === "message_opened" || event === "comment_added") {
    if (!Number.isInteger(revealId)) return json({ error: "bad_request" }, 400);
    const { data } = await admin.rpc("reveal_parties", { p_reveal_id: revealId });
    const p = data as Parties | null;
    if (!p || (p.sender !== userId && p.recipient !== userId)) return json({ error: "not_found" }, 404);
    const other = p.sender === userId ? p.recipient : p.sender;
    if (event === "message_opened") {
      if (p.recipient !== userId) return json({ error: "forbidden" }, 403);
      return json(await sendTo(other, {
        title: `${myName} فتح ${p.category} ✨`, body: "خربش الكارت وشافه.",
        url: `/archive?memory=${revealId}`, tag: `opened-${revealId}`,
      }));
    }
    const body = typeof payload.body === "string" ? payload.body : "";
    return json(await sendTo(other, {
      title: `💬 ${myName} على ${p.category}`, body: clip(body) || "كتب كومنت.",
      url: `/archive?memory=${revealId}`, tag: `comment-${revealId}`,
    }));
  }

  if (event === "shown_now" || event === "bonus_granted") {
    const partner = await partnerOf(userId);
    if (!partner) return json({ error: "not_paired" }, 400);
    return json(await sendTo(partner, {
      title: `💌 من ${myName}`,
      body: event === "bonus_granted" ? "فيه هدية زيادة مستنياك 🎁" : "فيه حاجة جديدة مستنياك",
      url: "/", tag: event,
    }));
  }

  if (event === "pair_request") {
    // the newest pending request I sent
    const { data } = await admin.from("requests").select("to_user")
      .eq("from_user", userId).eq("status", "pending").not("to_user", "is", null)
      .order("id", { ascending: false }).limit(1).maybeSingle();
    if (!data?.to_user) return json({ error: "not_found" }, 404);
    return json(await sendTo(data.to_user as string, {
      title: `${myName} عايز يتربط معاك 💞`, body: "افتح التطبيق ودوس «قبول».", url: "/account", tag: "pair-request",
    }));
  }

  if (event === "pair_accepted") {
    const partner = await partnerOf(userId);
    if (!partner) return json({ error: "not_paired" }, 400);
    return json(await sendTo(partner, {
      title: `${myName} قبل الربط 💞`, body: "دلوقتي تقدروا تبعتوا لبعض.", url: "/", tag: "pair-accepted",
    }));
  }

  return json({ error: "bad_request" }, 400);
}

// ---------- Handler ----------
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  const payload = (await req.json().catch(() => ({}))) as Record<string, unknown>;

  if (payload.event === "tick") {
    if (req.headers.get("x-cron-secret") !== env("CRON_SECRET")) return json({ error: "unauthorized" }, 401);
    const { hour, minute } = cairoClock();
    const firstQuarter = minute < 15;
    const force = payload.force as string | undefined;
    const result: Record<string, unknown> = { hour, minute };
    result.sentences = await dueSentences();
    result.cards = await dueCards();
    if (force === "events" || (!force && hour === RECEIVER_NOTIFY_HOUR && firstQuarter)) result.events = await eventReminders();
    if (force === "senders" || (!force && hour === SENDER_REMINDER_HOUR && firstQuarter)) result.senders = await eveningForSenders();
    return json(result);
  }

  // app events: the caller must be signed in
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  const { data: auth } = await admin.auth.getUser(token);
  if (!auth?.user) return json({ error: "unauthorized" }, 401);
  return fromApp(auth.user.id, payload);
});
