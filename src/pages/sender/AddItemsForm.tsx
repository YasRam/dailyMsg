import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, errorText, type Category, type NewItem } from "../../lib/api";
import { addDays, parseBulk, parseSingle, serializeBulk } from "../../lib/bulk";
import { cairoDate, formatDay } from "../../lib/date";
import { deleteImage, uploadImage } from "../../lib/media";
import { findDuplicates } from "../../lib/duplicates";
import { fetchLinkMeta, fetchYouTubeMeta, getYouTubeId, youTubeThumbnail } from "../../lib/youtube";
import { RECEIVER_NAME } from "../../lib/config";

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

export function AddItemsForm({
  category,
  initialText,
  onAdded,
}: {
  category: Category;
  /** text shared into the app (Android share sheet) */
  initialText?: string;
  onAdded?: () => void;
}) {
  const queryClient = useQueryClient();
  const fileInput = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<Mode>("single");
  const [text, setText] = useState(initialText ?? "");
  const [startDate, setStartDate] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [progress, setProgress] = useState<string | null>(null);
  const [spread, setSpread] = useState(false); // multi + date: same day (default) or one per day
  const [confirming, setConfirming] = useState(false);
  const items = useQuery({ queryKey: ["items"], queryFn: api.listItems });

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

  // repeats of something already added: a heads-up only, adding still works
  const categories = useQuery({ queryKey: ["categories"], queryFn: api.listCategories });
  const duplicates = useMemo(() => findDuplicates(drafts, items.data ?? []), [drafts, items.data]);
  const duplicateIndexes = useMemo(() => new Set(duplicates.map((d) => d.index)), [duplicates]);
  // drop one new card (a repeat) from the box above, with its photo
  const removeDraft = (index: number) => {
    if (mode === "single") {
      setText("");
      setFiles([]);
    } else {
      const parsed = parseBulk(text);
      parsed.splice(index, 1);
      setText(serializeBulk(parsed));
      setFiles((fs) => fs.filter((_, i) => i !== index));
    }
    if (fileInput.current) fileInput.current.value = "";
    setConfirming(false);
  };
  const where = (it: (typeof duplicates)[number]["item"]) => {
    const cat = categories.data?.find((c) => c.id === it.category_id);
    const inCat = cat && cat.id !== category.id ? ` في «${cat.name}»` : "";
    if (it.reveal?.opened_at) return `اتبعتت قبل كده${inCat} (${formatDay(it.reveal.reveal_date)})`;
    if (it.reveal) return `ظاهرة عند ${RECEIVER_NAME} دلوقتي${inCat}`;
    if (it.scheduled_for) return `متجدولة${inCat} يوم ${formatDay(it.scheduled_for)}`;
    return `موجودة في الطابور${inCat}`;
  };

  const dateFor = (i: number) => (startDate ? (spread ? addDays(startDate, i) : startDate) : null);

  // days that will end up with more than one card in this category → ask first
  const crowded = useMemo(() => {
    if (!startDate) return [];
    const counts = new Map<string, number>();
    for (const it of items.data ?? []) {
      if (it.category_id === category.id && it.scheduled_for && !it.reveal) {
        counts.set(it.scheduled_for, (counts.get(it.scheduled_for) ?? 0) + 1);
      }
    }
    drafts.forEach((_, i) => {
      const d = dateFor(i)!;
      counts.set(d, (counts.get(d) ?? 0) + 1);
    });
    const touched = new Set(drafts.map((_, i) => dateFor(i)!));
    return [...counts.entries()].filter(([d, n]) => touched.has(d) && n > 1).sort(([a], [b]) => a.localeCompare(b));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startDate, spread, drafts, items.data, category.id]);

  const switchMode = (next: Mode) => {
    setMode(next);
    setFiles([]);
    if (fileInput.current) fileInput.current.value = "";
  };

  const reset = () => {
    setText("");
    setStartDate("");
    setFiles([]);
    setConfirming(false);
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
          let meta = {};
          if (d.url && getYouTubeId(d.url)) meta = await fetchYouTubeMeta(d.url);
          else if (d.url) {
            setProgress("بيجيب عنوان اللينك…");
            const link = await fetchLinkMeta(d.url);
            meta = link.meta;
            // the link's picture, unless a photo was picked for this card
            if (link.image_path) {
              if (image_path) await deleteImage(link.image_path);
              else {
                image_path = link.image_path;
                uploaded.push(image_path);
              }
            }
          }
          items.push({
            body: d.body,
            url: d.url,
            meta,
            image_path,
            scheduled_for: dateFor(i),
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
      onAdded?.();
      queryClient.invalidateQueries({ queryKey: ["items"] });
      queryClient.invalidateQueries({ queryKey: ["categories"] });
    },
    onError: (error) => toast.error(errorText(error)),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!drafts.length) return;
    if (crowded.length && !confirming) {
      setConfirming(true); // first press: show the confirmation
      return;
    }
    add.mutate();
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
        onChange={(e) => {
          setText(e.target.value);
          setConfirming(false);
        }}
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
                <li
                  key={i}
                  className={`relative overflow-hidden rounded-xl border bg-stone-50 text-xs ${
                    duplicateIndexes.has(i) ? "border-amber-400 ring-2 ring-amber-300" : "border-stone-100"
                  }`}
                >
                  {duplicateIndexes.has(i) && (
                    <span className="absolute start-1 top-1 rounded-full bg-amber-400 px-2 py-0.5 font-bold text-amber-950">
                      ⚠️ متكرر
                    </span>
                  )}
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
          تاريخ (اختياري)
          <input
            type="date"
            min={cairoDate()}
            value={startDate}
            onChange={(e) => {
              setStartDate(e.target.value);
              setConfirming(false);
            }}
            className="rounded-xl border border-stone-200 bg-white px-3 py-2 outline-none focus:border-brand-500"
          />
        </label>
        {startDate && (
          <button type="button" onClick={() => setStartDate("")} className="text-xs text-stone-400 underline">
            شيل التاريخ
          </button>
        )}
        {startDate && drafts.length > 1 && (
          <div className="flex rounded-full bg-stone-100 p-1 text-xs font-bold" role="radiogroup">
            {[false, true].map((v) => (
              <button
                key={String(v)}
                type="button"
                role="radio"
                aria-checked={spread === v}
                onClick={() => {
                  setSpread(v);
                  setConfirming(false);
                }}
                className={`rounded-full px-3 py-1 ${spread === v ? "bg-white text-brand-700 shadow-sm" : "text-stone-500"}`}
              >
                {v ? "يوم ورا يوم" : "كلهم في اليوم ده"}
              </button>
            ))}
          </div>
        )}
        <button
          disabled={add.isPending || drafts.length === 0}
          className="ms-auto rounded-xl bg-brand-600 px-5 py-2 text-sm font-bold text-white transition hover:bg-brand-700 disabled:opacity-40"
        >
          {progress ?? (confirming ? "أيوه ضيف" : drafts.length > 1 ? `ضيف ${drafts.length}` : "ضيف")}
        </button>
      </div>
      {duplicates.length > 0 && (
        <div role="note" className="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          <p className="font-bold">⚠️ فيه حاجة متكررة — تقدر تضيفها عادي</p>
          <ul className="mt-1 flex flex-col gap-0.5">
            {duplicates.map((d) => (
              <li key={d.index} className="flex items-center justify-between gap-2">
                <span>
                  {drafts.length > 1 && `الكارت ${(d.index + 1).toLocaleString("ar-EG")}: `}
                  {d.by === "link" ? "نفس اللينك" : "نفس الكلام"} {where(d.item)}
                </span>
                <button
                  type="button"
                  onClick={() => removeDraft(d.index)}
                  className="shrink-0 rounded-full bg-white px-3 py-1 font-bold text-amber-800 hover:bg-amber-100"
                >
                  🗑️ شيله
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {confirming && crowded.length > 0 && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <p className="font-bold">متأكد؟ 🤔</p>
          <ul className="mt-1 list-inside list-disc">
            {crowded.map(([d, n]) => (
              <li key={d}>
                {formatDay(d)} هيبقى فيه {n === 2 ? "رسالتين" : `${n} ${category.name === "رسالة" ? "رسايل" : "حاجات"}`} مع بعض
              </li>
            ))}
          </ul>
          <button type="button" onClick={() => setConfirming(false)} className="mt-2 text-xs underline">
            لأ، هرجع أعدّل
          </button>
        </div>
      )}
      <p className="text-xs text-stone-400">
        {startDate
          ? drafts.length > 1 && spread
            ? "هيتوزعوا يوم ورا يوم ابتداءً من التاريخ ده."
            : "كل اللي ليه نفس التاريخ بيظهر كله في اليوم ده."
          : "من غير تاريخ ← بتدخل الطابور، وواحدة بتظهر كل يوم مفيهوش رسايل بتاريخ."}
      </p>
    </form>
  );
}
