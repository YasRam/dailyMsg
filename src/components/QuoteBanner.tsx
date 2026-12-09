import type { Banner } from "../lib/api";
import { DEFAULT_QUOTES } from "../lib/config";
import { dayIndex } from "../lib/date";
import { mediaUrl } from "../lib/media";

export function QuoteBanner({ banner }: { banner: Banner | null }) {
  const body = banner ? banner.body : DEFAULT_QUOTES[dayIndex() % DEFAULT_QUOTES.length];
  const emoji = banner?.emoji ?? "✨";
  const image = mediaUrl(banner?.image_path);

  return (
    <blockquote className="overflow-hidden rounded-3xl border border-brand-100 bg-white/70 text-center shadow-sm">
      {image && <img src={image} alt="" className="max-h-64 w-full object-cover" loading="lazy" />}
      {body && (
        <p className="px-5 py-4 text-lg leading-relaxed font-semibold text-stone-700">
          <span aria-hidden>{emoji} </span>
          {body}
        </p>
      )}
    </blockquote>
  );
}
