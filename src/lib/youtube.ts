import type { ItemMeta } from "./api";

const YT_ID = /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/|music\.youtube\.com\/watch\?(?:.*&)?v=)([\w-]{11})/i;

export function getYouTubeId(url: string | null | undefined): string | null {
  if (!url) return null;
  return url.match(YT_ID)?.[1] ?? null;
}

export const youTubeThumbnail = (id: string) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;

/** Title + thumbnail via noembed (CORS-friendly oEmbed proxy). Never throws. */
export async function fetchYouTubeMeta(url: string): Promise<ItemMeta> {
  const id = getYouTubeId(url);
  if (!id) return {};
  const meta: ItemMeta = { thumbnail: youTubeThumbnail(id) };
  try {
    const res = await fetch(`https://noembed.com/embed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}`);
    const data = (await res.json()) as { title?: string };
    if (data.title) meta.title = data.title;
  } catch {
    /* title is optional */
  }
  return meta;
}
