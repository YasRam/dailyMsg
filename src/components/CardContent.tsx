import LiteYouTubeEmbed from "react-lite-youtube-embed";
import "react-lite-youtube-embed/dist/LiteYouTubeEmbed.css";
import type { ItemMeta } from "../lib/api";
import { getYouTubeId } from "../lib/youtube";

interface CardContentProps {
  body: string | null;
  url: string | null;
  meta: ItemMeta | null;
}

/** Renders an item: YouTube player, external link and/or text. */
export function CardContent({ body, url, meta }: CardContentProps) {
  const videoId = getYouTubeId(url);
  const title = meta?.title ?? body ?? "";

  return (
    <div className="flex w-full flex-col items-center gap-4">
      {videoId && (
        <div className="w-full overflow-hidden rounded-2xl" dir="ltr">
          <LiteYouTubeEmbed id={videoId} title={title || "YouTube"} poster="hqdefault" noCookie />
        </div>
      )}
      {videoId && meta?.title && <p className="text-sm font-semibold text-stone-500">{meta.title}</p>}
      {body && (
        <p className="whitespace-pre-wrap text-center text-xl leading-relaxed font-semibold text-stone-800">{body}</p>
      )}
      {url && !videoId && (
        <a
          href={url}
          target="_blank"
          rel="noreferrer"
          className="rounded-full bg-brand-50 px-5 py-2 text-sm font-bold text-brand-700 hover:bg-brand-100"
        >
          افتحي اللينك ↗
        </a>
      )}
    </div>
  );
}
