import { useEffect, useState, type ReactNode } from "react";
import { enablePush, getPushStatus, type PushStatus } from "../lib/push";

/**
 * Sara sees nothing until notifications are on — no cards, no titles, and no
 * data is requested (so no daily card is created before that).
 */
export function ReceiverGate({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<PushStatus | "loading">("loading");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getPushStatus("receiver").then(setStatus).catch(() => setStatus("unsubscribed"));
  }, []);

  if (status === "subscribed") return <>{children}</>;
  if (status === "loading") return <div className="min-h-dvh" />;

  const enable = async () => {
    setBusy(true);
    try {
      setStatus(await enablePush("receiver"));
    } catch {
      setStatus("unsubscribed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid min-h-dvh place-items-center px-6">
      <div className="flex flex-col items-center gap-5 text-center">
        <span className="text-6xl" aria-hidden>
          💌
        </span>

        {status === "unsupported" ? (
          <p className="text-stone-500">افتحي اللينك من Chrome 🤍</p>
        ) : status === "denied" ? (
          <>
            <p className="max-w-xs text-sm text-stone-500">
              الإشعارات مقفولة. من Chrome: 🔒 جنب اللينك ← Permissions ← Notifications ← Allow
            </p>
            <button
              type="button"
              onClick={() => location.reload()}
              className="rounded-full border border-brand-200 bg-white px-6 py-3 font-bold text-brand-700"
            >
              خلاص فعّلتها
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={enable}
            disabled={busy}
            className="rounded-full bg-brand-600 px-8 py-4 text-lg font-bold text-white shadow-sm transition hover:bg-brand-700 disabled:opacity-50"
          >
            🔔 فعّلي الإشعارات
          </button>
        )}
      </div>
    </div>
  );
}
