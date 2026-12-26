import type { ItemMeta } from "./api";
import { supabase } from "./supabase";

const YT_ID = /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/|music\.youtube\.com\/watch\?(?:.*&)?v=)([\w-]{11})/i;

export function getYouTubeId(url: string | null | undefined): string | null {
  if (!url) return null;
  return url.match(YT_ID)?.[1] ?? null;
}

export const youTubeThumbnail = (id: string) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;

/** Title + thumbnail via noembed (CORS-friendly oEmbed proxy). Never throws. */
/** Title (and a picture copied into storage) for any other shared link — Facebook, TikTok, Instagram… */
export async function fetchLinkMeta(url: string): Promise<{ meta: ItemMeta; image_path: string | null }> {
  try {
    const { data } = await supabase.functions.invoke<{ title?: string; image_path?: string }>("unfurl", { body: { url } });
    return { meta: data?.title ? { title: data.title } : {}, image_path: data?.image_path ?? null };
  } catch {
    return { meta: {}, image_path: null }; // the link still works without them
  }
}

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
