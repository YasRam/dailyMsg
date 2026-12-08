import { useEffect, useState } from "react";
import { toast } from "sonner";
import { disablePush, enablePush, getPushStatus, syncPushSubscription, type PushStatus } from "../lib/push";

export function PushToggle() {
  const [status, setStatus] = useState<PushStatus | "loading">("loading");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getPushStatus().then((s) => {
      setStatus(s);
      if (s === "subscribed") syncPushSubscription();
    });
  }, []);

  if (status === "loading" || status === "unsupported") return null;

  if (status === "needs-install") {
    return (
      <p className="rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
        عشان توصلك الإشعارات على الآيفون: اضغط زرار المشاركة ⬆️ ← «Add to Home Screen»، وافتح الموقع من الأيقونة.
      </p>
    );
  }

  if (status === "denied") {
    return (
      <p className="rounded-2xl bg-stone-100 px-4 py-3 text-sm text-stone-600">
        الإشعارات مقفولة من إعدادات المتصفح. فعّلها من الإعدادات عشان توصلك.
      </p>
    );
  }

  const toggle = async () => {
    setBusy(true);
    try {
      const next = status === "subscribed" ? await disablePush() : await enablePush();
      setStatus(next);
      if (next === "subscribed") toast.success("الإشعارات اتفعلت 🔔");
    } catch {
      toast.error("مقدرناش نفعّل الإشعارات.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      type="button"
      onClick={toggle}
      disabled={busy}
      className="rounded-full border border-brand-200 bg-white px-4 py-2 text-sm font-semibold text-brand-700 transition hover:bg-brand-50 disabled:opacity-50"
    >
      {status === "subscribed" ? "🔔 الإشعارات شغالة" : "🔕 فعّل الإشعارات"}
    </button>
  );
}
