/**
 * Reads what was shared into the sender app from Android's share sheet
 * (manifest share_target → /sender?title=…&text=…&url=…).
 * YouTube and Facebook usually put the link inside `text`; `title` is often
 * just the video/page title.
 */
export function readSharedText(search: string): string | null {
  const q = new URLSearchParams(search);
  const title = q.get("title")?.trim() ?? "";
  const text = q.get("text")?.trim() ?? "";
  const url = q.get("url")?.trim() ?? "";
  if (!title && !text && !url) return null;

  const parts: string[] = [];
  if (text) parts.push(text);
  if (url && !text.includes(url)) parts.push(url);
  // keep the title only when no link came with it (a YouTube title is fetched from the link anyway)
  if (!parts.length && title) parts.push(title);
  return parts.join("\n").trim() || null;
}

/** Removes the shared params so a refresh doesn't bring the link back. */
export function clearSharedParams() {
  history.replaceState(null, "", location.pathname);
}
