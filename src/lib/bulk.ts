import type { NewItem } from "./api";

const URL_RE = /https?:\/\/\S+/i;
const URL_ONLY_RE = /^https?:\/\/\S+$/i;

type Parsed = Pick<NewItem, "body" | "url">;

function toItem(block: string): Parsed {
  const url = block.match(URL_RE)?.[0] ?? null;
  const body = (url ? block.replace(url, "") : block).trim() || null;
  return { body, url };
}

/** The whole text as one item (any number of lines); a link inside becomes its url. */
export function parseSingle(text: string): Parsed | null {
  const normalized = text.replace(/\r\n/g, "\n").trim();
  return normalized ? toItem(normalized) : null;
}

/**
 * Turns the bulk textarea into items:
 * - Blank lines present → every block between blank lines is one item
 *   (so one message can span several lines).
 * - Otherwise every line is one item, BUT a line that is only a link joins the
 *   text right before it (or right after it, if the link comes first), so
 *   "كلام" + "لينك YouTube" on two lines stays one card.
 */
export function parseBulk(text: string): Parsed[] {
  const normalized = text.replace(/\r\n/g, "\n").trim();
  if (!normalized) return [];

  if (/\n\s*\n/.test(normalized)) {
    return normalized
      .split(/\n\s*\n/)
      .map((b) => b.trim())
      .filter(Boolean)
      .map(toItem);
  }

  const items: Parsed[] = [];
  for (const raw of normalized.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    const prev = items[items.length - 1];

    if (URL_ONLY_RE.test(line)) {
      // link alone → attach to the previous text that has no link yet
      if (prev && prev.body && !prev.url) prev.url = line;
      else items.push({ body: null, url: line });
    } else {
      const item = toItem(line);
      // text right after a lone link → it's that link's caption
      if (prev && !prev.body && prev.url && !item.url) prev.body = item.body;
      else items.push(item);
    }
  }
  return items;
}

/** Text for the bulk box that parses back to these items (blank line between cards). */
export function serializeBulk(items: Parsed[]): string {
  return items.map((i) => [i.body, i.url].filter(Boolean).join("\n")).join("\n\n");
}

/** YYYY-MM-DD + n days (date-only, no timezone drift). */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
