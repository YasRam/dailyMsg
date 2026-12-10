import { useState, type FormEvent, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, errorText, notify, type Item } from "../../lib/api";
import { cairoDate, formatDateTime, formatDay } from "../../lib/date";
import { fetchYouTubeMeta, getYouTubeId } from "../../lib/youtube";
import { deleteImage, mediaUrl, uploadImage } from "../../lib/media";
import { ConfirmButton } from "../../components/ConfirmButton";
import { PreviewModal } from "../../components/PreviewModal";
import { CommentBody } from "../../components/CommentBody";
import type { Category } from "../../lib/api";

export function ItemRow({
  item,
  meta,
  category,
  handle,
}: {
  item: Item;
  meta: string;
  category: Category;
  /** drag handle (queue only) */
  handle?: ReactNode;
}) {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [body, setBody] = useState(item.body ?? "");
  const [url, setUrl] = useState(item.url ?? "");
  const [date, setDate] = useState(item.scheduled_for ?? "");
  const [imagePath, setImagePath] = useState(item.image_path);
  const [newFile, setNewFile] = useState<File | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const editable = !item.reveal?.opened_at && !item.is_fallback;

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["items"] });
    queryClient.invalidateQueries({ queryKey: ["categories"] });
  };

  const save = useMutation({
    mutationFn: async () => {
      const uploaded = newFile ? await uploadImage(newFile) : null;
      const finalPath = uploaded ?? imagePath;
      try {
        await api.saveItem({
          id: item.id,
          body: body.trim() || null,
          url: url.trim() || null,
          meta: url.trim() && getYouTubeId(url) ? await fetchYouTubeMeta(url.trim()) : {},
          image_path: finalPath,
          scheduled_for: date || null,
        });
      } catch (error) {
        await deleteImage(uploaded);
        throw error;
      }
      // old image replaced or removed → clean it up
      if (item.image_path && item.image_path !== finalPath) await deleteImage(item.image_path);
    },
    onSuccess: () => {
      setNewFile(null);
      toast.success("اتعدّلت ✅");
      setEditing(false);
      refresh();
    },
    onError: (error) => toast.error(errorText(error)),
  });

  const remove = useMutation({
    mutationFn: async () => {
      await api.deleteItem(item.id);
      await deleteImage(item.image_path);
    },
    onSuccess: () => {
      toast.success("اتمسحت");
      refresh();
    },
    onError: (error) => toast.error(errorText(error)),
  });

  const shownToday = !!item.reveal && item.reveal.reveal_date === cairoDate();
  const canShowNow = !item.is_fallback && !item.reveal?.opened_at && !shownToday && category.delivery !== "banner";
  const showNow = useMutation({
    mutationFn: () => api.showNow(item.id),
    onSuccess: (r) => {
      notify("shown_now", { reveal_id: r.reveal_id, delivery: r.delivery });
      toast.success(r.delivery === "notification" ? "اتبعتتلها دلوقتي 🔔" : "ظهرتلها دلوقتي 💌");
      refresh();
    },
    onError: (error) => toast.error(errorText(error)),
  });

  const relock = useMutation({
    mutationFn: () => api.relockItem(item.id),
    onSuccess: () => {
      toast.success("رجعت مقفولة ↩️ هتظهرلها النهارده تخربشها تاني");
      refresh();
    },
    onError: (error) => toast.error(errorText(error)),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (body.trim() || url.trim() || imagePath || newFile) save.mutate();
  };

  if (editing) {
    return (
      <li className="rounded-2xl border border-brand-100 bg-white p-4 shadow-sm">
        <form onSubmit={submit} className="flex flex-col gap-2">
          <textarea
            rows={3}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="النص"
            className="rounded-xl border border-stone-200 px-3 py-2 outline-none focus:border-brand-500"
          />
          <input
            dir="ltr"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://youtube.com/…"
            className="rounded-xl border border-stone-200 px-3 py-2 outline-none focus:border-brand-500"
          />
          <div className="flex items-center gap-3">
            {(newFile || imagePath) && (
              <img
                src={newFile ? URL.createObjectURL(newFile) : mediaUrl(imagePath)!}
                alt=""
                className="h-16 w-16 rounded-lg object-cover"
              />
            )}
            <label className="cursor-pointer text-sm font-bold text-brand-700">
              📷 {imagePath || newFile ? "غيّر الصورة" : "ضيف صورة"}
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={(e) => setNewFile(e.target.files?.[0] ?? null)}
              />
            </label>
            {(imagePath || newFile) && (
              <button
                type="button"
                onClick={() => {
                  setNewFile(null);
                  setImagePath(null);
                }}
                className="text-xs text-stone-400 underline"
              >
                شيل الصورة
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="rounded-xl border border-stone-200 px-3 py-2 text-sm"
            />
            <button type="button" onClick={() => setEditing(false)} className="ms-auto px-3 text-sm text-stone-500">
              إلغاء
            </button>
            <button disabled={save.isPending} className="rounded-xl bg-brand-600 px-4 py-2 text-sm font-bold text-white">
              حفظ
            </button>
          </div>
        </form>
      </li>
    );
  }

  const title = item.meta?.title;
  const thumb = mediaUrl(item.image_path) ?? item.meta?.thumbnail;

  return (
    <li className="rounded-2xl border border-stone-100 bg-white p-4 shadow-sm">
      <div className="flex gap-3">
        {handle}
        {thumb && <img src={thumb} alt="" className="h-16 w-16 shrink-0 rounded-lg object-cover" loading="lazy" />}
        <div className="min-w-0 flex-1">
          {title && <p className="truncate text-sm font-bold">{title}</p>}
          {item.body && <p className="whitespace-pre-wrap leading-relaxed">{item.body}</p>}
          {item.url && !title && (
            <p dir="ltr" className="truncate text-left text-xs text-stone-400">
              {item.url}
            </p>
          )}
        </div>
      </div>

      <div className="mt-2 flex items-center justify-between gap-2 text-xs text-stone-400">
        <span>{meta}</span>
        <span className="flex gap-3">
          <button type="button" onClick={() => setPreviewing(true)} className="hover:text-stone-700">
            👀 معاينة
          </button>
          {canShowNow && (
            <ConfirmButton
              onConfirm={() => showNow.mutate()}
              confirmText="تظهرلها دلوقتي؟"
              className="hover:text-brand-700"
            >
              ⚡ اعرضها دلوقتي
            </ConfirmButton>
          )}
          {item.reveal?.opened_at && category.delivery === "scratch" && (
            <ConfirmButton
              onConfirm={() => relock.mutate()}
              confirmText="ترجع مقفولة؟"
              className="hover:text-brand-700"
            >
              ↩️ تتخربش تاني
            </ConfirmButton>
          )}
          {editable && (
            <button type="button" onClick={() => setEditing(true)} className="hover:text-stone-700">
              تعديل
            </button>
          )}
          <ConfirmButton
            onConfirm={() => remove.mutate()}
            confirmText={item.reveal?.opened_at ? "هتتمسح من ذكرياتنا كمان، متأكد؟" : "متأكد؟"}
            className="hover:text-brand-700"
          >
            مسح
          </ConfirmButton>
        </span>
      </div>

      {previewing && <PreviewModal item={item} category={category} onClose={() => setPreviewing(false)} />}

      {!!item.reveal?.comments.length && (
        <ul className="mt-3 flex flex-col gap-1 border-t border-brand-50 pt-2">
          {item.reveal.comments.map((c) => (
            <li key={c.id} className="rounded-xl bg-brand-50 px-3 py-1.5 text-sm">
              <CommentBody body={`💬 ${c.body}`} />
              <span className="text-[11px] text-stone-400">{formatDateTime(c.created_at)}</span>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

export const itemMeta = {
  waiting: (i: Item) => `${i.reveal!.kind === "bonus" ? "🎁 زيادة" : "مستنية تتخربش"} · ${formatDay(i.reveal!.reveal_date)}`,
  scheduled: (i: Item) => `📅 ${formatDay(i.scheduled_for!)}`,
  queue: (_: Item, index: number) => `#${index + 1} في الدور`,
  sent: (i: Item) =>
    `${i.is_fallback ? "☀️ افتراضية · " : ""}${i.reveal!.kind === "bonus" ? "🎁 زيادة · " : ""}اتفتحت ${formatDateTime(i.reveal!.opened_at!)}`,
};
