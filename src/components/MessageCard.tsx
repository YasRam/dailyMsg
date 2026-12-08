import type { ReactNode } from "react";

interface MessageCardProps {
  emoji: string;
  loading?: boolean;
  children?: ReactNode;
  footer?: ReactNode;
}

/** The white card shell used under the scratch foil and once opened. */
export function MessageCard({ emoji, loading, children, footer }: MessageCardProps) {
  return (
    <div className="flex min-h-64 flex-col items-center justify-center gap-4 rounded-3xl border border-brand-100 bg-white p-6 text-center shadow-sm">
      <span className="text-4xl" aria-hidden>
        {emoji}
      </span>
      {loading ? (
        <span className="h-6 w-6 animate-spin rounded-full border-2 border-brand-200 border-t-brand-600" />
      ) : (
        children
      )}
      {footer}
    </div>
  );
}
