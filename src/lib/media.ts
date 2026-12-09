import imageCompression from "browser-image-compression";
import { supabase } from "./supabase";

const BUCKET = "media";
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string;

/** Public URL of an image stored in the media bucket. */
export function mediaUrl(path: string | null | undefined): string | null {
  return path ? `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${path}` : null;
}

/** Phone photo (3–5 MB) → WebP ~200–300 KB, max 1600px. */
async function compress(file: File): Promise<File> {
  return imageCompression(file, {
    maxSizeMB: 0.3,
    maxWidthOrHeight: 1600,
    fileType: "image/webp",
    initialQuality: 0.82,
    useWebWorker: false, // avoids loading the worker script from a CDN
  });
}

/** Compress + upload; returns the storage path (random, unguessable name). */
export async function uploadImage(file: File): Promise<string> {
  const compressed = await compress(file);
  const month = new Date().toISOString().slice(0, 7);
  const path = `${month}/${crypto.randomUUID()}.webp`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, compressed, {
    contentType: "image/webp",
    cacheControl: "31536000",
    upsert: false,
  });
  if (error) throw error;
  return path;
}

/** Best-effort delete (only allowed for images nobody has opened yet). */
export async function deleteImage(path: string | null | undefined) {
  if (!path) return;
  await supabase.storage.from(BUCKET).remove([path]).catch(() => undefined);
}
