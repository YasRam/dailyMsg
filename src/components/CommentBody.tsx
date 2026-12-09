import LiteYouTubeEmbed from "react-lite-youtube-embed";
import "react-lite-youtube-embed/dist/LiteYouTubeEmbed.css";
import { getYouTubeId } from "../lib/youtube";

const URL_RE = /https?:\/\/\S+/i;

/** Comment text; a YouTube link plays inline, any other link is clickable. */
export function CommentBody({ body }: { body: string }) {
  const url = body.match(URL_RE)?.[0] ?? null;
  const videoId = getYouTubeId(url);
  const text = (url ? body.replace(url, "") : body).trim();

  return (
    <div className="flex flex-col gap-2">
      {text && <p className="whitespace-pre-wrap">{text}</p>}
      {videoId ? (
        <div className="overflow-hidden rounded-xl" dir="ltr">
          <LiteYouTubeEmbed id={videoId} title="🎵" poster="hqdefault" noCookie />
        </div>
      ) : (
        url && (
          <a href={url} target="_blank" rel="noreferrer" dir="ltr" className="truncate text-left text-sm text-brand-700 underline">
            {url}
          </a>
        )
      )}
    </div>
  );
}

/** Short text for the push notification about a comment. */
export function commentPreview(body: string): string {
  const url = body.match(URL_RE)?.[0] ?? null;
  const text = (url ? body.replace(url, "") : body).trim();
  if (getYouTubeId(url)) return text ? `🎵 ${text}` : "🎵 بعتتلك أغنية";
  return text || body;
}
