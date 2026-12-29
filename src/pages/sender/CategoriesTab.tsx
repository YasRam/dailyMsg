import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, cardTitle, errorText, type Category, type Delivery } from "../../lib/api";
import { FullScreenSpinner } from "../../components/Layout";
import { ConfirmButton } from "../../components/ConfirmButton";
import { RECEIVER_NAME } from "../../lib/config";

const DELIVERY: Record<Delivery, { label: string; hint: string }> = {
  scratch: { label: "كارت تخربشه", hint: "يظهرلها كارت كل يوم في الأبلكيشن" },
  notification: { label: "إشعار ١٠ الصبح", hint: "توصلها كإشعار من غير خربشة" },
  banner: { label: "جملة ثابتة فوق", hint: "تظهر فوق في الصفحة وتتبدل كل يوم" },
};

export function CategoriesTab() {
  const categories = useQuery({ queryKey: ["categories"], queryFn: api.listCategories });

  if (categories.isLoading) return <FullScreenSpinner />;
  if (categories.isError) return <p className="text-center text-stone-500">{errorText(categories.error)}</p>;

  return (
    <>
      <CategoryForm />
      <ul className="flex flex-col gap-3">
        {categories.data!.map((c) => (
          <CategoryRow key={c.id} category={c} />
        ))}
      </ul>
    </>
  );
}

function CategoryRow({ category }: { category: Category }) {
  const [editing, setEditing] = useState(false);
  const queryClient = useQueryClient();
  // seen cards stay in ذكرياتنا; what wasn't sent yet is removed
  const remove = useMutation({
    mutationFn: () => api.deleteCategory(category.id),
    onSuccess: () => {
      toast.success(`اتمسح «${category.name}»`);
      queryClient.invalidateQueries({ queryKey: ["categories"] });
      queryClient.invalidateQueries({ queryKey: ["items"] });
    },
    onError: (error) => toast.error(errorText(error)),
  });
  if (editing) {
    return (
      <li>
        <CategoryForm category={category} onDone={() => setEditing(false)} />
      </li>
    );
  }
  return (
    <li className={`flex items-center gap-3 rounded-2xl bg-white p-4 shadow-sm ${category.is_active ? "" : "opacity-50"}`}>
      <span className="text-3xl">{category.emoji}</span>
      <div className="min-w-0 flex-1">
        <p className="font-bold">
          {category.name} {!category.is_active && <span className="text-xs text-stone-400">(متوقف)</span>}
        </p>
        <p className="text-xs text-stone-500">
          {DELIVERY[category.delivery].label}
          {category.delivery !== "banner" && ` · «${cardTitle(category)}» · ⏰ ${timeLabel(category.release_time)}`}
        </p>
        {category.fallback_text && (
          <p className="text-xs text-stone-400">لو فاضي: «{category.fallback_text}»</p>
        )}
      </div>
      <div className="flex flex-col items-end gap-1">
        <button type="button" onClick={() => setEditing(true)} className="text-sm text-stone-500 hover:text-stone-800">
          تعديل
        </button>
        <ConfirmButton
          onConfirm={() => remove.mutate()}
          confirmText="متأكد؟ اللي لسه متبعتش هيتمسح"
          className="text-xs text-stone-400 hover:text-red-600"
        >
          مسح
        </ConfirmButton>
      </div>
    </li>
  );
}

function CategoryForm({ category, onDone }: { category?: Category; onDone?: () => void }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState(category?.name ?? "");
  const [emoji, setEmoji] = useState(category?.emoji ?? "");
  const [delivery, setDelivery] = useState<Delivery>(category?.delivery ?? "scratch");
  const [fallback, setFallback] = useState(category?.fallback_text ?? "");
  const [title, setTitle] = useState(category?.card_title ?? "");
  const [active, setActive] = useState(category?.is_active ?? true);
  const [time, setTime] = useState(category?.release_time ?? "");
  const defaultTime = delivery === "notification" ? "10:00" : "12:00";

  const save = useMutation({
    mutationFn: () =>
      api.saveCategory({
        id: category?.id,
        name: name.trim(),
        emoji: emoji.trim(),
        delivery,
        fallback_text: fallback.trim() || null,
        card_title: title.trim() || null,
        release_time: time || category?.release_time || defaultTime,
        is_active: active,
      }),
    onSuccess: () => {
      toast.success(category ? "اتعدّل ✅" : "القسم اتضاف 🎉");
      queryClient.invalidateQueries({ queryKey: ["categories"] });
      if (!category) {
        setName("");
        setEmoji("");
        setFallback("");
        setTitle("");
        setTime("");
        setDelivery("scratch");
      }
      onDone?.();
    },
    onError: (error) => toast.error(errorText(error)),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (name.trim()) save.mutate();
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-3 rounded-3xl bg-white p-5 shadow-sm">
      <h2 className="font-bold">{category ? "تعديل القسم" : "قسم جديد ➕"}</h2>
      <div className="flex gap-2">
        <input
          value={emoji}
          onChange={(e) => setEmoji(e.target.value)}
          placeholder="📸"
          maxLength={4}
          className="w-16 rounded-xl border border-stone-200 px-3 py-2 text-center text-xl outline-none focus:border-brand-500"
          aria-label="إيموجي"
        />
        <input
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={40}
          placeholder="اسم القسم (مثلاً: صورة، ذكرى، نكتة)"
          className="min-w-0 flex-1 rounded-xl border border-stone-200 px-3 py-2 outline-none focus:border-brand-500"
        />
      </div>

      <fieldset className="grid gap-2 sm:grid-cols-3">
        {(Object.keys(DELIVERY) as Delivery[]).map((d) => (
          <label
            key={d}
            className={`cursor-pointer rounded-xl border p-3 text-sm ${
              delivery === d ? "border-brand-600 bg-brand-50" : "border-stone-200"
            }`}
          >
            <input type="radio" name="delivery" value={d} checked={delivery === d} onChange={() => setDelivery(d)} className="sr-only" />
            <span className="block font-bold">{DELIVERY[d].label}</span>
            <span className="text-xs text-stone-500">{DELIVERY[d].hint}</span>
          </label>
        ))}
      </fieldset>

      {delivery !== "banner" && (
        <label className="flex flex-col gap-1 text-xs text-stone-500">
          {`العنوان اللي فوق الكارت عند ${RECEIVER_NAME}`}
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={80}
            placeholder={cardTitle({ id: 0, name: name || "القسم", emoji: emoji || "💌", delivery })}
            className="rounded-xl border border-stone-200 px-3 py-2 text-sm text-stone-800 outline-none focus:border-brand-500"
          />
        </label>
      )}

      {delivery !== "banner" && (
        <label className="flex items-center justify-between gap-3 text-xs text-stone-500">
          <span>
            {delivery === "notification" ? "الإشعار يوصلها الساعة كام؟" : "الكارت يظهرلها الساعة كام؟"}
            <span className="block text-stone-400">قبلها تفضل شايفة كروت امبارح</span>
          </span>
          <input
            type="time"
            step={900}
            value={time || category?.release_time || defaultTime}
            onChange={(e) => setTime(e.target.value)}
            aria-label="وقت الظهور"
            className="min-w-0 shrink-0 rounded-xl border border-stone-200 px-3 py-2 text-sm text-stone-800 outline-none focus:border-brand-500"
          />
        </label>
      )}

      {delivery !== "banner" && (
        <input
          value={fallback}
          onChange={(e) => setFallback(e.target.value)}
          placeholder="لو مفيش حاجة في الطابور، يظهر إيه؟ (سيبه فاضي = مايظهرش حاجة)"
          className="rounded-xl border border-stone-200 px-3 py-2 text-sm outline-none focus:border-brand-500"
        />
      )}

      <div className="flex items-center gap-3">
        {category && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
            شغّال
          </label>
        )}
        {onDone && (
          <button type="button" onClick={onDone} className="ms-auto text-sm text-stone-500">
            إلغاء
          </button>
        )}
        <button
          disabled={save.isPending || !name.trim()}
          className={`${onDone ? "" : "ms-auto"} rounded-xl bg-brand-600 px-5 py-2 text-sm font-bold text-white disabled:opacity-40`}
        >
          {category ? "حفظ" : "ضيف القسم"}
        </button>
      </div>
    </form>
  );
}

/** "12:00" → "12 الظهر", "21:30" → "9:30 بالليل" */
function timeLabel(hhmm: string) {
  const [h, m] = hhmm.split(":").map(Number);
  const h12 = h % 12 || 12;
  const part = h < 5 ? "بالليل" : h < 12 ? "الصبح" : h < 15 ? "الظهر" : h < 18 ? "العصر" : "بالليل";
  return `${h12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${part}`;
}
