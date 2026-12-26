import { supabase } from "./supabase";
import type { Role } from "./api";

const VAPID_PUBLIC_KEY = import.meta.env.VITE_VAPID_PUBLIC_KEY as string;

export type PushStatus = "unsupported" | "denied" | "subscribed" | "unsubscribed";

const supported = () =>
  "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

function urlBase64ToUint8Array(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

// accounts version: the subscription belongs to the signed-in person, whatever page asked
async function saveSubscription(_role: Role, sub: PushSubscription) {
  const { endpoint, keys } = sub.toJSON();
  if (!endpoint || !keys?.p256dh || !keys?.auth) throw new Error("invalid subscription");
  const { error } = await supabase.rpc("save_push_subscription", {
    p_endpoint: endpoint,
    p_p256dh: keys.p256dh,
    p_auth: keys.auth,
  });
  if (error) throw error;
}

async function subscribe(reg: ServiceWorkerRegistration) {
  return (
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
    }))
  );
}

/**
 * Called on every page load. If permission is already granted, make sure the
 * device is subscribed and registered for this role (survives SW updates,
 * expired subscriptions and DB resets), so notifications never silently stop.
 */
export async function getPushStatus(role: Role): Promise<PushStatus> {
  if (!supported()) return "unsupported";
  if (Notification.permission === "denied") return "denied";
  if (Notification.permission !== "granted") return "unsubscribed";

  const reg = await navigator.serviceWorker.ready;
  const sub = await subscribe(reg);
  await saveSubscription(role, sub).catch(() => undefined);
  return "subscribed";
}

/** Must be called from a user gesture (button click). */
export async function enablePush(role: Role): Promise<PushStatus> {
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return permission === "denied" ? "denied" : "unsubscribed";

  const reg = await navigator.serviceWorker.ready;
  await saveSubscription(role, await subscribe(reg));
  return "subscribed";
}
