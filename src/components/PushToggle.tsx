import { useEffect, useState } from "react";
import { toast } from "sonner";
import type { Role } from "../lib/api";
import { enablePush, getPushStatus, type PushStatus } from "../lib/push";

const COPY: Record<Role, { title: string; body: string }> = {
  receiver: {
    title: "فعّلي الإشعارات 🔔",
    body: "عشان توصلك جملة حلوة كل يوم الساعة ١٠ الصبح، وتعرفي لما يكون فيه حاجة جديدة مستنياكي.",
  },
  sender: {
    title: "فعّل الإشعارات 🔔",
    body: "عشان يجيلك تذكير بالليل لو بكرة ناقصه حاجات، وتعرف لما سارة تفتح أو تعلّق.",
  },
};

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
          من Chrome: اضغط على 🔒 جنب اللينك ← Permissions ← Notifications ← Allow، وبعدها اعمل refresh.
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

  const copy = COPY[role];
  return (
    <div className="flex flex-col gap-3 rounded-3xl border-2 border-brand-200 bg-white p-5 shadow-sm">
      <div>
        <p className="font-bold text-brand-700">{copy.title}</p>
        <p className="mt-1 text-sm text-stone-500">{copy.body}</p>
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
