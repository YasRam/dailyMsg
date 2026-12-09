import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, errorText, type Category, type NewItem } from "../../lib/api";
import { addDays, parseBulk, parseSingle } from "../../lib/bulk";
import { cairoDate } from "../../lib/date";
import { deleteImage, uploadImage } from "../../lib/media";
import { fetchYouTubeMeta, getYouTubeId, youTubeThumbnail } from "../../lib/youtube";

type Mode = "single" | "multi";

const PLACEHOLDER: Record<Mode, string> = {
  single: "اكتب الرسالة… تقدر تكتبها في كذا سطر عادي.\nولو عايز أغنية معاها، حط لينك YouTube في أي سطر.",
  multi:
    "كل سطر = كارت لوحده.\nلو رسالة فيهم أكتر من سطر، سيب سطر فاضي بين كل رسالة والتانية.\nلينك YouTube تحت الكلام بيبقى معاه في نفس الكارت.",
};

interface Draft {
  body: string | null;
  url: string | null;
  file: File | null;
  preview: string | null;
}

/**
 * Pairs text entries with photos in order: photo 1 ↔ line 1, photo 2 ↔ line 2…
 * Extra photos get no text; extra lines become text-only items.
 */
function buildDrafts(texts: ReturnType<typeof parseBulk>, files: File[], previews: string[]): Draft[] {
  const n = Math.max(texts.length, files.length);
  return Array.from({ length: n }, (_, i) => ({
    body: texts[i]?.body ?? null,
    url: texts[i]?.url ?? null,
    file: files[i] ?? null,
    preview: previews[i] ?? null,
  }));
}

export function AddItemsForm({ category }: { category: Category }) {
  const queryClient = useQueryClient();
  const fileInput = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<Mode>("single");
  const [text, setText] = useState("");
  const [startDate, setStartDate] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [progress, setProgress] = useState<string | null>(null);

  const previews = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files]);
  useEffect(() => () => previews.forEach((u) => URL.revokeObjectURL(u)), [previews]);

  const drafts = useMemo(() => {
    if (mode === "single") {
      // the whole text (any number of lines) + first photo = one card
      const single = parseSingle(text);
      if (!single && !files.length) return [];
      return [{ body: single?.body ?? null, url: single?.url ?? null, file: files[0] ?? null, preview: previews[0] ?? null }];
    }
    return buildDrafts(parseBulk(text), files, previews);
  }, [mode, text, files, previews]);

  const switchMode = (next: Mode) => {
    setMode(next);
    setFiles([]);
    if (fileInput.current) fileInput.current.value = "";
  };

  const reset = () => {
    setText("");
    setStartDate("");
    setFiles([]);
    if (fileInput.current) fileInput.current.value = "";
  };

  const add = useMutation({
    mutationFn: async () => {
      const uploaded: string[] = [];
      try {
        const items: NewItem[] = [];
        for (const [i, d] of drafts.entries()) {
          let image_path: string | null = null;
          if (d.file) {
            setProgress(`بيترفع ${uploaded.length + 1} من ${files.length}…`);
            image_path = await uploadImage(d.file);
            uploaded.push(image_path);
          }
          items.push({
            body: d.body,
            url: d.url,
            meta: d.url && getYouTubeId(d.url) ? await fetchYouTubeMeta(d.url) : {},
            image_path,
            scheduled_for: startDate ? addDays(startDate, i) : null,
          });
        }
        setProgress("بيتحفظ…");
        return await api.addItems(category.id, items);
      } catch (error) {
        await Promise.all(uploaded.map(deleteImage)); // don't leave orphan images
        throw error;
      } finally {
        setProgress(null);
      }
    },
    onSuccess: (count) => {
      toast.success(count === 1 ? "اتضافت 💌" : `اتضاف ${count} 💌`);
      reset();
      queryClient.invalidateQueries({ queryKey: ["items"] });
      queryClient.invalidateQueries({ queryKey: ["categories"] });
    },
    onError: (error) => toast.error(errorText(error)),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (drafts.length) add.mutate();
  };

  // preview whenever there's a photo, a link, or more than one card
  const showPreview = mode === "multi" && drafts.length > 0;

  return (
    <form onSubmit={submit} className="flex flex-col gap-3 rounded-3xl bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-bold">
          ضيف {category.emoji} {category.name}
        </h2>
        <div className="flex rounded-full bg-stone-100 p-1 text-xs font-bold" role="radiogroup">
          {(["single", "multi"] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={mode === m}
              onClick={() => switchMode(m)}
              className={`rounded-full px-3 py-1 transition ${mode === m ? "bg-white text-brand-700 shadow-sm" : "text-stone-500"}`}
            >
              {m === "single" ? "واحدة" : "كذا واحدة"}
            </button>
          ))}
        </div>
      </div>
      <textarea
        rows={files.length ? 3 : 5}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={
          mode === "multi" && files.length
            ? "كلام مع الصور (اختياري) — السطر الأول للصورة الأولى وهكذا…"
            : PLACEHOLDER[mode]
        }
        className="resize-y rounded-2xl border border-stone-200 bg-white px-4 py-3 leading-relaxed outline-none focus:border-brand-500"
      />

      <div className="flex flex-wrap items-center gap-2">
        <label className="cursor-pointer rounded-xl border border-dashed border-brand-200 px-4 py-2 text-sm font-bold text-brand-700 hover:bg-brand-50">
          📷 {files.length ? (mode === "single" ? "صورة ✓" : `${files.length} صورة`) : mode === "single" ? "ضيف صورة" : "ضيف صور"}
          <input
            ref={fileInput}
            type="file"
            accept="image/*"
            multiple={mode === "multi"}
            className="sr-only"
            onChange={(e) => setFiles(Array.from(e.target.files ?? []))}
          />
        </label>
        {files.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setFiles([]);
              if (fileInput.current) fileInput.current.value = "";
            }}
            className="text-xs text-stone-400 underline"
          >
            شيل الصور
          </button>
        )}
      </div>

      {showPreview && (
        <div className="flex flex-col gap-2">
          <p className="text-xs font-bold text-stone-500">
            هيتضاف {drafts.length === 1 ? "كارت واحد" : drafts.length === 2 ? "كارتين" : `${drafts.length} كروت`}:
          </p>
          <ul className="grid grid-cols-3 gap-2">
            {drafts.map((d, i) => {
              const yt = getYouTubeId(d.url);
              const thumb = d.preview ?? (yt ? youTubeThumbnail(yt) : null);
              return (
                <li key={i} className="overflow-hidden rounded-xl border border-stone-100 bg-stone-50 text-xs">
                  {thumb ? (
                    <img src={thumb} alt="" className="aspect-square w-full object-cover" />
                  ) : (
                    <div className="grid aspect-square place-items-center text-2xl">{d.url ? "🔗" : "📝"}</div>
                  )}
                  <p className="truncate px-2 py-1 text-stone-600">{d.body ?? (yt ? "▶️ YouTube" : "—")}</p>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm text-stone-500">
          {drafts.length > 1 ? "وزّعهم من يوم" : "تاريخ (اختياري)"}
          <input
            type="date"
            min={cairoDate()}
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="rounded-xl border border-stone-200 bg-white px-3 py-2 outline-none focus:border-brand-500"
          />
        </label>
        {startDate && (
          <button type="button" onClick={() => setStartDate("")} className="text-xs text-stone-400 underline">
            شيل التاريخ
          </button>
        )}
        <button
          disabled={add.isPending || drafts.length === 0}
          className="ms-auto rounded-xl bg-brand-600 px-5 py-2 text-sm font-bold text-white transition hover:bg-brand-700 disabled:opacity-40"
        >
          {progress ?? (drafts.length > 1 ? `ضيف ${drafts.length}` : "ضيف")}
        </button>
      </div>
      <p className="text-xs text-stone-400">
        {startDate
          ? drafts.length > 1
            ? "هيتوزعوا يوم ورا يوم ابتداءً من التاريخ ده."
            : "هتظهر في اليوم ده بالظبط."
          : "من غير تاريخ ← بتدخل الطابور، وواحدة بتظهر كل يوم."}
      </p>
    </form>
  );
}
