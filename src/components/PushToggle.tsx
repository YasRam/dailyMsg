import { useEffect, useState } from "react";
import { toast } from "sonner";
import type { Role } from "../lib/api";
import { RECEIVER_NAME } from "../lib/config";
import { enablePush, getPushStatus, type PushStatus } from "../lib/push";


export function PushToggle({ role }: { role: Role }) {
  const [status, setStatus] = useState<PushStatus | "loading">("loading");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getPushStatus(role).then(setStatus).catch(() => setStatus("unsubscribed"));
  }, [role]);

  if (status === "loading" || status === "subscribed") return null;

  if (status === "unsupported") {
    return (
      <p className="rounded-2xl bg-stone-100 px-4 py-3 text-sm text-stone-600">
        المتصفح ده مش بيدعم الإشعارات. افتح الموقع من Chrome.
      </p>
    );
  }

  if (status === "denied") {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
        <p className="font-bold">الإشعارات مقفولة 🔕</p>
        <p className="mt-1">
          {role === "receiver"
            ? "من Chrome: 🔒 جنب اللينك ← Permissions ← Notifications ← Allow"
            : "من Chrome: اضغط على 🔒 جنب اللينك ← Permissions ← Notifications ← Allow، وبعدها اعمل refresh."}
        </p>
      </div>
    );
  }

  const enable = async () => {
    setBusy(true);
    try {
      const next = await enablePush(role);
      setStatus(next);
      if (next === "subscribed") toast.success("الإشعارات اتفعلت 🔔");
    } catch {
      toast.error("مقدرناش نفعّل الإشعارات، جرّب تاني.");
    } finally {
      setBusy(false);
    }
  };

  if (role === "receiver") {
    // minimal on purpose: no hint about schedules or daily messages
    return (
      <button
        type="button"
        onClick={enable}
        disabled={busy}
        className="self-start rounded-full border border-brand-200 bg-white px-4 py-2 text-sm font-bold text-brand-700 transition hover:bg-brand-50 disabled:opacity-50"
      >
        🔔 فعّلي الإشعارات
      </button>
    );
  }

  return (
    <div className="flex flex-col gap-3 rounded-3xl border-2 border-brand-200 bg-white p-5 shadow-sm">
      <div>
        <p className="font-bold text-brand-700">فعّل الإشعارات 🔔</p>
        <p className="mt-1 text-sm text-stone-500">
          {`عشان يجيلك اللي بيتبعتلك، وتعرف لما ${RECEIVER_NAME} يفتح أو يعلّق.`}
        </p>
      </div>
      <button
        type="button"
        onClick={enable}
        disabled={busy}
        className="rounded-2xl bg-brand-600 py-3 font-bold text-white transition hover:bg-brand-700 disabled:opacity-50"
      >
        فعّل الإشعارات
      </button>
    </div>
  );
}
