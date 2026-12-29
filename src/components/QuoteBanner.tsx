import type { Banner } from "../lib/api";
import { DEFAULT_QUOTES } from "../lib/config";
import { dayIndex } from "../lib/date";
import { mediaUrl } from "../lib/media";

/** The day's sentence (bottom of the receiver's page and in ذكرياتنا). */
export function QuoteBanner({ banner }: { banner: Banner | null; tone?: "night" | "paper" }) {
  const body = banner ? banner.body : DEFAULT_QUOTES[dayIndex() % DEFAULT_QUOTES.length];
  const emoji = banner?.emoji ?? "✨";
  const image = mediaUrl(banner?.image_path);

  return (
    <blockquote className="overflow-hidden rounded-[28px] border border-brand-100 bg-white/70 text-center shadow-sm">
      {image && <img src={image} alt="" className="max-h-72 w-full object-cover" loading="lazy" />}
      {body && (
        <p className="px-5 py-5 font-display text-2xl leading-[1.7] text-stone-700">
          <span aria-hidden>{emoji} </span>
          {body}
        </p>
      )}
    </blockquote>
  );
}
