import type { Banner } from "../lib/api";
import { DEFAULT_QUOTES } from "../lib/config";
import { dayIndex } from "../lib/date";
import { mediaUrl } from "../lib/media";

/** The day's sentence — set as calligraphy on the night sky, no box. */
export function QuoteBanner({ banner, tone = "night" }: { banner: Banner | null; tone?: "night" | "paper" }) {
  const body = banner ? banner.body : DEFAULT_QUOTES[dayIndex() % DEFAULT_QUOTES.length];
  const image = mediaUrl(banner?.image_path);
  const night = tone === "night";

  return (
    <figure className="flex flex-col items-center gap-4 px-2 text-center">
      <span aria-hidden className={`text-2xl ${night ? "text-gold-400" : "text-brand-500"}`}>
        ❦
      </span>
      {image && (
        <img
          src={image}
          alt=""
          className="max-h-72 w-full rounded-[28px] object-cover ring-1 ring-gold-400/40"
          loading="lazy"
        />
      )}
      {body && (
        <blockquote
          className={`max-w-[26ch] font-display text-3xl leading-[1.7] ${night ? "text-petal-100" : "text-ink"}`}
        >
          {body}
        </blockquote>
      )}
    </figure>
  );
}
