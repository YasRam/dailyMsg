// Edge Function: push
// ---------------------------------------------------------------
// Two ways to call it:
//  1) pg_cron every hour  → { event: "tick" }  + header x-cron-secret
//       - at SENDER_REMINDER_HOUR (Cairo)  → remind sender to write
//       - at RECEIVER_NOTIFY_HOUR (Cairo)  → tell receiver today's card arrived
//     Optional { force: "sender" | "receiver" } to test immediately.
//  2) From the app (user JWT):
//       - receiver → { event: "message_opened", kind } → notifies sender
//       - sender   → { event: "bonus_granted" }        → notifies receiver
//
// Deploy with:  supabase functions deploy push --no-verify-jwt
// (auth is verified inside, because cron calls carry no user JWT)
// ---------------------------------------------------------------
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

type Role = "sender" | "receiver";
interface PushPayload {
  title: string;
  body: string;
  url: string;
  tag?: string;
}

const env = (key: string, fallback?: string) => {
  const value = Deno.env.get(key) ?? fallback;
  if (value === undefined) throw new Error(`Missing env ${key}`);
  return value;
};

const SENDER_REMINDER_HOUR = Number(env("SENDER_REMINDER_HOUR", "21"));
const RECEIVER_NOTIFY_HOUR = Number(env("RECEIVER_NOTIFY_HOUR", "8"));
const APP_URL = env("APP_URL", "/");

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

// ---------- Cairo time helpers ----------
const cairoHour = () =>
  Number(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "Africa/Cairo",
      hour: "numeric",
      hourCycle: "h23",
    }).format(new Date()),
  );

const cairoDate = (offsetDays = 0) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" }).format(
    new Date(Date.now() + offsetDays * 86_400_000),
  ); // YYYY-MM-DD

// ---------- Push ----------
async function sendTo(role: Role, payload: PushPayload) {
  const { data: profile, error } = await admin
    .from("profiles")
    .select("id")
    .eq("role", role)
    .single();
  if (error || !profile) return { sent: 0 };

  const { data: subs } = await admin
    .from("push_subscriptions")
    .select("id, endpoint, p256dh, auth")
    .eq("user_id", profile.id);

  const body = JSON.stringify({ ...payload, url: new URL(payload.url, APP_URL).toString() });
  let sent = 0;

  await Promise.all(
    (subs ?? []).map(async (s) => {
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          body,
          { TTL: 60 * 60 * 12 },
        );
        sent++;
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode;
        // subscription expired / revoked → clean up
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

async function remindSender() {
  const { data: stats } = await admin.rpc("queue_stats", { p_date: cairoDate(1) });
  const ready = Number(stats?.ready ?? 0);
  return sendTo("sender", {
    title: ready === 0 ? "مفيش رسالة لبكرة ✍️" : "رسالة بكرة 💌",
    body:
      ready === 0
        ? "اكتب رسالة دلوقتي، وإلا هتتبعت صباح الخير الافتراضية."
        : `عندك ${ready} ${ready === 1 ? "رسالة جاهزة" : "رسايل جاهزة"}. تحب تضيف واحدة جديدة؟`,
    url: "/sender",
    tag: "sender-reminder",
  });
}

const notifyReceiverDaily = () =>
  sendTo("receiver", {
    title: "رسالتك النهارده وصلت 💌",
    body: "ادخل اخربش الكارت وشوف مكتوب فيه إيه ✨",
    url: "/",
    tag: "daily-card",
  });

// ---------- Handler ----------
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const payload = await req.json().catch(() => ({}));
  const event = payload?.event as string | undefined;

  // 1) cron tick
  if (event === "tick") {
    if (req.headers.get("x-cron-secret") !== env("CRON_SECRET")) {
      return json({ error: "unauthorized" }, 401);
    }
    const hour = cairoHour();
    const force = payload?.force as Role | undefined;
    const result: Record<string, unknown> = { hour };

    if (force === "sender" || (!force && hour === SENDER_REMINDER_HOUR)) {
      result.sender = await remindSender();
    }
    if (force === "receiver" || (!force && hour === RECEIVER_NOTIFY_HOUR)) {
      result.receiver = await notifyReceiverDaily();
    }
    return json(result);
  }

  // 2) user-triggered events
  const token = req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "unauthorized" }, 401);

  const { data: userData, error: userError } = await admin.auth.getUser(token);
  if (userError || !userData.user) return json({ error: "unauthorized" }, 401);

  const { data: profile } = await admin
    .from("profiles")
    .select("role, display_name")
    .eq("id", userData.user.id)
    .single();
  if (!profile) return json({ error: "forbidden" }, 403);

  if (event === "message_opened" && profile.role === "receiver") {
    const isBonus = payload?.kind === "bonus";
    return json(
      await sendTo("sender", {
        title: isBonus ? "الرسالة الزيادة اتفتحت 🎁" : "رسالتك اتفتحت 💖",
        body: `${profile.display_name} خربش الكارت وقرا رسالتك.`,
        url: "/sender",
        tag: "message-opened",
      }),
    );
  }

  if (event === "bonus_granted" && profile.role === "sender") {
    return json(
      await sendTo("receiver", {
        title: "فيه رسالة زيادة مستنياك 🎁",
        body: "اتفتحلك كارت إضافي، ادخل اخربشه.",
        url: "/",
        tag: "bonus",
      }),
    );
  }

  return json({ error: "bad_request" }, 400);
});
