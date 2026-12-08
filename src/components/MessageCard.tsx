import type { RevealKind } from "../lib/api";

interface MessageCardProps {
  body: string | null;
  kind: RevealKind;
  date?: string;
}

export function MessageCard({ body, kind, date }: MessageCardProps) {
  return (
    <div className="flex min-h-64 flex-col items-center justify-center gap-4 rounded-3xl border border-brand-100 bg-white p-8 text-center shadow-sm">
      <span className="text-4xl" aria-hidden>
        {kind === "bonus" ? "🎁" : "💌"}
      </span>
      {body ? (
        <p className="whitespace-pre-wrap text-xl leading-relaxed font-semibold text-stone-800">{body}</p>
      ) : (
        <span className="h-6 w-6 animate-spin rounded-full border-2 border-brand-200 border-t-brand-600" />
      )}
      {date && <span className="text-sm text-stone-400">{date}</span>}
    </div>
  );
}
