import type { Item } from "./api";
import { getYouTubeId } from "./youtube";

/** Loose text key: Arabic letter variants, diacritics, punctuation/emoji and spacing ignored. */
export function textKey(s: string | null | undefined): string {
  if (!s) return "";
  return s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[ً-ٰٟـ]/g, "") // tashkeel + tatweel
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function linkKey(url: string | null | undefined): string {
  if (!url) return "";
  const yt = getYouTubeId(url);
  if (yt) return `yt:${yt}`;
  try {
    const u = new URL(url);
    return `${u.hostname.replace(/^www\.|^m\./, "")}${u.pathname.replace(/\/$/, "")}`.toLowerCase();
  } catch {
    return url.trim().toLowerCase();
  }
}

export interface Duplicate {
  /** index of the new card in the drafts list */
  index: number;
  item: Item;
  /** what matched */
  by: "link" | "text";
}

/** Finds new cards that repeat something already added (any category, sent or not). */
export function findDuplicates(
  drafts: { body: string | null; url: string | null }[],
  items: Item[],
): Duplicate[] {
  const out: Duplicate[] = [];
  drafts.forEach((d, index) => {
    const link = linkKey(d.url);
    const text = textKey(d.body);
    const match = items.find((it) => {
      if (it.is_fallback) return false;
      if (link && link === linkKey(it.url)) return true;
      if (text.length >= 2 && (text === textKey(it.body) || text === textKey(it.meta?.title))) return true;
      return false;
    });
    if (match) out.push({ index, item: match, by: link && link === linkKey(match.url) ? "link" : "text" });
  });
  return out;
}
