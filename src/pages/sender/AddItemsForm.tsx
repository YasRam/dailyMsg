import { useMemo, useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, errorText, type Category, type NewItem } from "../../lib/api";
import { addDays, parseBulk } from "../../lib/bulk";
import { cairoDate } from "../../lib/date";
import { fetchYouTubeMeta, getYouTubeId } from "../../lib/youtube";

const PLACEHOLDER: Record<string, string> = {
  scratch: "اكتب هنا… كل سطر حاجة لوحدها.\nلو الرسالة أكتر من سطر، سيب سطر فاضي بين كل رسالة والتانية.\nلينكات YouTube بتشتغل جوّه الكارت.",
  notification: "كل سطر جملة هتوصلها إشعار الساعة ١٠ الصبح.",
  banner: "كل سطر جملة هتظهر فوق في الصفحة (بتتغير كل يوم).",
};

export function AddItemsForm({ category }: { category: Category }) {
  const queryClient = useQueryClient();
  const [text, setText] = useState("");
  const [startDate, setStartDate] = useState("");

  const parsed = useMemo(() => parseBulk(text), [text]);

  const add = useMutation({
    mutationFn: async () => {
      const items: NewItem[] = await Promise.all(
        parsed.map(async (p, i) => ({
          body: p.body,
          url: p.url,
          meta: p.url && getYouTubeId(p.url) ? await fetchYouTubeMeta(p.url) : {},
          scheduled_for: startDate ? addDays(startDate, i) : null,
        })),
      );
      return api.addItems(category.id, items);
    },
    onSuccess: (count) => {
      toast.success(count === 1 ? "اتضافت 💌" : `اتضاف ${count} 💌`);
      setText("");
      setStartDate("");
      queryClient.invalidateQueries({ queryKey: ["items"] });
      queryClient.invalidateQueries({ queryKey: ["categories"] });
    },
    onError: (error) => toast.error(errorText(error)),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (parsed.length) add.mutate();
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-3 rounded-3xl bg-white p-5 shadow-sm">
      <h2 className="font-bold">
        ضيف {category.emoji} {category.name}
      </h2>
      <textarea
        rows={5}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={PLACEHOLDER[category.delivery]}
        className="resize-y rounded-2xl border border-stone-200 bg-white px-4 py-3 leading-relaxed outline-none focus:border-brand-500"
      />
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm text-stone-500">
          {parsed.length > 1 ? "وزّعهم من يوم" : "تاريخ (اختياري)"}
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
          disabled={add.isPending || parsed.length === 0}
          className="ms-auto rounded-xl bg-brand-600 px-5 py-2 text-sm font-bold text-white transition hover:bg-brand-700 disabled:opacity-40"
        >
          {add.isPending ? "بيتضاف…" : parsed.length > 1 ? `ضيف ${parsed.length}` : "ضيف"}
        </button>
      </div>
      <p className="text-xs text-stone-400">
        {startDate
          ? parsed.length > 1
            ? `هيتوزعوا يوم ورا يوم ابتداءً من التاريخ ده.`
            : "هتظهر في اليوم ده بالظبط."
          : "من غير تاريخ ← بتدخل الطابور، وواحدة بتظهر كل يوم."}
      </p>
    </form>
  );
}
