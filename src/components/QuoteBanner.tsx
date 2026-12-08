import { DEFAULT_QUOTES } from "../lib/config";
import { dayIndex } from "../lib/date";

export function QuoteBanner({ banner }: { banner: { body: string; emoji: string } | null }) {
  const body = banner?.body ?? DEFAULT_QUOTES[dayIndex() % DEFAULT_QUOTES.length];
  const emoji = banner?.emoji ?? "✨";

  return (
    <blockquote className="rounded-3xl border border-brand-100 bg-white/70 px-5 py-4 text-center shadow-sm">
      <p className="text-lg leading-relaxed font-semibold text-stone-700">
        <span aria-hidden>{emoji} </span>
        {body}
      </p>
    </blockquote>
  );
}
