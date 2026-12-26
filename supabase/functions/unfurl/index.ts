// =====================================================================
//  unfurl — title + picture for a shared link (Facebook, TikTok, Instagram…)
//  POST { url, image? } → { title?, image_path? }
//  `image`: a picture URL the app already found (e.g. TikTok oEmbed in the browser) to copy
//  The picture is copied into the `media` bucket: social CDN links expire.
// =====================================================================
import { createClient } from "npm:@supabase/supabase-js@2";

const env = (name: string) => {
  const v = Deno.env.get(name);
  if (!v) throw new Error(`Missing env ${name}`);
  return v;
};

function serviceKey(): string {
  try {
    const keys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}") as Record<string, string>;
    const key = keys.default ?? Object.values(keys)[0];
    if (key) return key;
  } catch { /* fall through */ }
  return env("SUPABASE_SERVICE_ROLE_KEY");
}

const admin = createClient(env("SUPABASE_URL"), serviceKey(), { auth: { persistSession: false } });

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

// Facebook/Instagram serve their preview tags to their own crawler
const CRAWLER_UA = "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)";
// other sites answer a normal phone browser better
const BROWSER_UA =
  "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";
const MAX_HTML = 600_000;
const MAX_IMAGE = 1_000_000; // bucket limit
const IMAGE_TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

/** public web pages only — no local or private addresses */
function safeUrl(raw: unknown): URL | null {
  try {
    const u = new URL(String(raw));
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    const h = u.hostname.toLowerCase();
    if (h === "localhost" || h.endsWith(".local") || h.endsWith(".internal") || !h.includes(".")) return null;
    if (/^[\d.]+$/.test(h) || h.includes(":") || h.startsWith("[")) return null; // IP literals
    return u;
  } catch {
    return null;
  }
}

const timeout = (ms: number) => AbortSignal.timeout(ms);

function decode(s: string) {
  return s
    .replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/\s+/g, " ").trim();
}

function metaTag(html: string, names: string[]): string | null {
  for (const name of names) {
    const re = new RegExp(
      `<meta[^>]+(?:property|name)=["']${name}["'][^>]*content=["']([^"']+)["']|<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["']${name}["']`,
      "i",
    );
    const m = html.match(re);
    if (m) return decode(m[1] ?? m[2]);
  }
  return null;
}

async function readText(res: Response): Promise<string> {
  const reader = res.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (size < MAX_HTML) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.length;
  }
  reader.cancel().catch(() => undefined);
  const all = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    all.set(c, at);
    at += c.length;
  }
  return new TextDecoder().decode(all);
}

async function fromTikTok(url: URL) {
  const res = await fetch(`https://www.tiktok.com/oembed?url=${encodeURIComponent(url.href)}`, {
    signal: timeout(5000),
    headers: { "User-Agent": BROWSER_UA },
  });
  if (!res.ok) return null;
  const d = (await res.json()) as { title?: string; author_name?: string; thumbnail_url?: string };
  return { title: d.title || d.author_name || null, image: d.thumbnail_url ?? null };
}

async function fromPage(url: URL, ua = CRAWLER_UA): Promise<{ title: string | null; image: string | null } | null> {
  const res = await fetch(url, {
    redirect: "follow",
    signal: timeout(6000),
    headers: { "User-Agent": ua, "Accept-Language": "ar,en;q=0.8", Accept: "text/html" },
  });
  if (!res.ok || !(res.headers.get("content-type") ?? "").includes("html")) return null;
  const html = await readText(res);
  const pageTitle = html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1];
  const title = metaTag(html, ["og:title", "twitter:title"]) ?? (pageTitle ? decode(pageTitle) : null);
  let image = metaTag(html, ["og:image", "og:image:url", "twitter:image"]);
  if (image) image = new URL(image, res.url).href;
  if (!title && !image && ua === CRAWLER_UA) return fromPage(url, BROWSER_UA);
  return { title, image };
}

async function copyImage(src: string): Promise<string | null> {
  const u = safeUrl(src);
  if (!u) return null;
  const res = await fetch(u, { signal: timeout(6000), headers: { "User-Agent": CRAWLER_UA } });
  const type = (res.headers.get("content-type") ?? "").split(";")[0].trim();
  const ext = IMAGE_TYPES[type];
  if (!res.ok || !ext) return null;
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.length > MAX_IMAGE) return null;
  const path = `links/${crypto.randomUUID()}.${ext}`;
  const { error } = await admin.storage.from("media").upload(path, bytes, { contentType: type });
  return error ? null : path;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "method" }, 405);

  const payload = await req.json().catch(() => null);
  const url = safeUrl(payload?.url);
  if (!url) return json({ error: "bad_url" }, 400);

  try {
    const isTikTok = /(^|\.)tiktok\.com$/i.test(url.hostname);
    const found = (isTikTok ? await fromTikTok(url).catch(() => null) : null) ?? (await fromPage(url).catch(() => null));
    const hint = typeof payload?.image === "string" ? payload.image : null;
    if (!found && !hint) return json({});
    const title = found?.title && !/^(facebook|instagram|tiktok|log in|تسجيل الدخول)/i.test(found.title) ? found.title.slice(0, 200) : undefined;
    const src = found?.image ?? hint;
    const image_path = src ? await copyImage(src).catch(() => null) : null;
    return json({ ...(title ? { title } : {}), ...(image_path ? { image_path } : {}) });
  } catch {
    return json({});
  }
});
