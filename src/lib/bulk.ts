import type { NewItem } from "./api";

const URL_RE = /https?:\/\/\S+/i;

/**
 * Turns the bulk textarea into items:
 * - If there are blank lines, every block separated by a blank line is one item
 *   (so one message can span several lines).
 * - Otherwise every line is one item.
 * - A link inside an item becomes its url; the rest is its text.
 */
export function parseBulk(text: string): Pick<NewItem, "body" | "url">[] {
  const normalized = text.replace(/\r\n/g, "\n").trim();
  if (!normalized) return [];

  const blocks = /\n\s*\n/.test(normalized) ? normalized.split(/\n\s*\n/) : normalized.split("\n");

  return blocks
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => {
      const url = block.match(URL_RE)?.[0] ?? null;
      const body = (url ? block.replace(url, "") : block).trim() || null;
      return { body, url };
    });
}

/** YYYY-MM-DD + n days (date-only, no timezone drift). */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
