import { useEffect, useState, type ReactNode } from "react";
import { enablePush, getPushStatus, type PushStatus } from "../lib/push";
import { NightSky } from "./NightSky";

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
    <div className="relative isolate grid min-h-dvh place-items-center px-6 text-petal-100">
      <NightSky />
      {status !== "loading" && (
        <div className="flex animate-rise flex-col items-center gap-8 text-center">
          <Envelope />
          {status === "unsupported" ? (
            <p className="font-display text-2xl">افتحي اللينك من Chrome 🤍</p>
          ) : status === "denied" ? (
            <>
              <p className="max-w-xs text-base text-petal-100/80">
                الإشعارات مقفولة. من Chrome: 🔒 جنب اللينك ← Permissions ← Notifications ← Allow
              </p>
              <button
                type="button"
                onClick={() => location.reload()}
                className="rounded-full px-6 py-3 font-display text-xl text-gold-300 ring-1 ring-gold-400/60"
              >
                خلاص فعّلتها
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={enable}
              disabled={busy}
              className="animate-glow rounded-full bg-petal-200 px-9 py-4 font-display text-2xl text-night-800 transition active:scale-95 disabled:opacity-60"
            >
              فعّلي الإشعارات 🔔
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** Sealed envelope with a gently glowing wax seal. */
function Envelope() {
  return (
    <svg viewBox="0 0 160 112" className="w-44 drop-shadow-[0_18px_30px_rgba(0,0,0,0.35)]" aria-hidden>
      <defs>
        <linearGradient id="env" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff4ec" />
          <stop offset="1" stopColor="#f6dccf" />
        </linearGradient>
        <radialGradient id="wax" cx="0.4" cy="0.35" r="0.75">
          <stop offset="0" stopColor="#e06a8f" />
          <stop offset="0.6" stopColor="#a5294f" />
          <stop offset="1" stopColor="#5e0f2b" />
        </radialGradient>
      </defs>
      <rect x="4" y="8" width="152" height="100" rx="12" fill="url(#env)" />
      <path d="M8 14 L80 66 L152 14" fill="none" stroke="#e8c27a" strokeWidth="1.6" />
      <path d="M8 104 L64 56 M152 104 L96 56" fill="none" stroke="#e8c27a" strokeOpacity="0.5" strokeWidth="1.2" />
      <g className="origin-[80px_66px] animate-heartbeat">
        <circle cx="80" cy="66" r="17" fill="url(#wax)" />
        <circle cx="80" cy="66" r="12" fill="none" stroke="#ffd6b4" strokeOpacity="0.4" />
        <path
          d="M80 73 C72 67 74 60 80 63.5 C86 60 88 67 80 73 Z"
          fill="#f0d49b"
        />
      </g>
    </svg>
  );
}
