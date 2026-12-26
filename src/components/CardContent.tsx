import LiteYouTubeEmbed from "react-lite-youtube-embed";
import "react-lite-youtube-embed/dist/LiteYouTubeEmbed.css";
import type { ItemMeta } from "../lib/api";
import { mediaUrl } from "../lib/media";
import { getYouTubeId } from "../lib/youtube";

interface CardContentProps {
  body: string | null;
  url: string | null;
  meta: ItemMeta | null;
  imagePath?: string | null;
}

/** Renders an item: image, YouTube player, external link and/or text. */
export function CardContent({ body, url, meta, imagePath }: CardContentProps) {
  const videoId = getYouTubeId(url);
  const image = mediaUrl(imagePath);
  const title = meta?.title ?? body ?? "";

  return (
    <div className="flex w-full flex-col items-center gap-4">
      {image && (
        <a href={image} target="_blank" rel="noreferrer" className="block w-full overflow-hidden rounded-2xl">
          <img src={image} alt={body ?? ""} className="max-h-[70dvh] w-full object-cover" loading="lazy" />
        </a>
      )}
      {videoId && (
        <div className="w-full overflow-hidden rounded-2xl" dir="ltr">
          <LiteYouTubeEmbed id={videoId} title={title || "YouTube"} poster="hqdefault" noCookie />
        </div>
      )}
      {videoId && meta?.title && <p className="text-sm text-stone-500">{meta.title}</p>}
      {body && (
        <p className="max-w-[34ch] whitespace-pre-wrap text-center text-2xl leading-[1.9] text-stone-800">{body}</p>
      )}
      {url && !videoId && meta?.title && <p className="text-center text-sm text-stone-500">{meta.title}</p>}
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
