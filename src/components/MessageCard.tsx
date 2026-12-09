import type { ReactNode } from "react";

interface MessageCardProps {
  emoji: string;
  loading?: boolean;
  /** play the "letter unfolding" animation */
  unfold?: boolean;
  children?: ReactNode;
  footer?: ReactNode;
}

/** Letter paper: under the wax-sealed foil and once opened. */
export function MessageCard({ emoji, loading, unfold, children, footer }: MessageCardProps) {
  return (
    <div
      className={`relative flex min-h-72 flex-col items-center justify-center gap-5 overflow-hidden rounded-[28px] bg-paper p-7 text-center text-ink shadow-[0_24px_60px_-24px_rgba(233,143,166,0.55)] ring-1 ring-gold-400/40 ${
        unfold ? "animate-unfold" : ""
      }`}
    >
      {/* soft paper grain + corner glow */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(90%_60%_at_100%_0%,rgba(242,181,196,0.35),transparent_60%),radial-gradient(70%_50%_at_0%_100%,rgba(240,212,155,0.25),transparent_60%)]"
      />
      <span className="relative text-4xl" aria-hidden>
        {emoji}
      </span>
      <div className="relative flex w-full flex-col items-center gap-5">
        {loading ? (
          <span className="h-6 w-6 animate-spin rounded-full border-2 border-petal-200 border-t-brand-600" />
        ) : (
          children
        )}
        {footer}
      </div>
    </div>
  );
}
