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
      className={`relative flex min-h-72 flex-col items-center justify-center gap-5 overflow-hidden rounded-[28px] border border-brand-100 bg-white p-7 text-center text-stone-800 shadow-sm ${
        unfold ? "animate-unfold" : ""
      }`}
    >
      <span className="relative text-4xl" aria-hidden>
        {emoji}
      </span>
      <div className="relative flex w-full flex-col items-center gap-5">
        {loading ? (
          <span className="h-6 w-6 animate-spin rounded-full border-2 border-brand-200 border-t-brand-600" />
        ) : (
          children
        )}
        {footer}
      </div>
    </div>
  );
}
