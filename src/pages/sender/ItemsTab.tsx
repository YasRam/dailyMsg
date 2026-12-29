import { useMemo, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, errorText, notify, type Category, type Item } from "../../lib/api";
import { FullScreenSpinner } from "../../components/Layout";
import { AddItemsForm } from "./AddItemsForm";
import { ItemRow, itemMeta } from "./ItemRow";
import { SortableQueue } from "./SortableQueue";
import { clearSharedParams, readSharedText } from "../../lib/share";
import { RECEIVER_NAME } from "../../lib/config";

function group(items: Item[]) {
  const waiting: Item[] = [];
  const scheduled: Item[] = [];
  const queue: Item[] = [];
  const sent: Item[] = [];
  for (const i of items) {
    if (i.reveal?.opened_at) sent.push(i);
    else if (i.reveal) waiting.push(i);
    else if (i.is_fallback) continue;
    else if (i.scheduled_for) scheduled.push(i);
    else queue.push(i);
  }
  scheduled.sort((a, b) => a.scheduled_for!.localeCompare(b.scheduled_for!));
  queue.sort((a, b) => (a.position ?? Infinity) - (b.position ?? Infinity) || a.id - b.id);
  sent.sort((a, b) => b.reveal!.opened_at!.localeCompare(a.reveal!.opened_at!));
  return { waiting, scheduled, queue, sent };
}

export function ItemsTab() {
  const categories = useQuery({ queryKey: ["categories"], queryFn: api.listCategories });
  const items = useQuery({ queryKey: ["items"], queryFn: api.listItems });
  const [selectedId, setSelectedId] = useState<number | null>(null);
  // a link shared from YouTube/Facebook → waits here until it's added to a category
  const [shared, setShared] = useState(() => readSharedText(location.search));
  const doneSharing = () => {
    setShared(null);
    clearSharedParams();
  };

  const active = (categories.data ?? []).filter((c) => c.is_active);
  const selected = active.find((c) => c.id === selectedId) ?? active[0];

  const groups = useMemo(
    () => group((items.data ?? []).filter((i) => i.category_id === selected?.id)),
    [items.data, selected?.id],
  );

  if (categories.isLoading || items.isLoading) return <FullScreenSpinner />;
  if (categories.isError || items.isError) {
    return <p className="text-center text-stone-500">{errorText(categories.error ?? items.error)}</p>;
  }
  if (!selected) return <p className="text-center text-stone-500">ضيف قسم من تاب «الأقسام».</p>;

  return (
    <>
      {shared && (
        <div className="flex items-start gap-3 rounded-2xl border-2 border-dashed border-brand-300 bg-brand-50 p-4 text-sm">
          <span className="text-2xl">🔗</span>
          <div className="min-w-0 flex-1">
            <p className="font-bold text-brand-800">جالك من الشير — اختار القسم اللي تحطه فيه</p>
            <p dir="auto" className="truncate text-xs text-stone-500">{shared}</p>
          </div>
          <button type="button" onClick={doneSharing} className="text-xs text-stone-400 hover:text-stone-700">
            إلغاء
          </button>
        </div>
      )}

      {/* category chips with "nothing ready" warning */}
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
        {active.map((c) => {
          const empty = c.delivery !== "banner" && c.ready_tomorrow === 0;
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => setSelectedId(c.id)}
              className={`relative shrink-0 rounded-full border px-4 py-2 text-sm font-bold transition ${
                c.id === selected.id
                  ? "border-brand-600 bg-brand-600 text-white"
                  : "border-stone-200 bg-white text-stone-600 hover:bg-brand-50"
              }`}
            >
              {c.emoji} {c.name}
              {empty && <span className="absolute -top-1 -left-1 h-3 w-3 rounded-full bg-amber-400" title="مفيش حاجة لبكرة" />}
            </button>
          );
        })}
      </div>

      <Stats category={selected} />
      <AddItemsForm
        key={`${selected.id}-${shared ?? ""}`}
        category={selected}
        initialText={shared ?? undefined}
        onAdded={shared ? doneSharing : undefined}
      />
      {selected.delivery === "scratch" && <BonusCard category={selected} />}

      <Section title="مستنية تتخربش" items={groups.waiting}>
        {groups.waiting.map((i) => <ItemRow key={i.id} item={i} category={selected} meta={itemMeta.waiting(i)} />)}
      </Section>
      <Section title="متجدولة بتاريخ" items={groups.scheduled}>
        {groups.scheduled.map((i) => <ItemRow key={i.id} item={i} category={selected} meta={itemMeta.scheduled(i)} />)}
      </Section>
      {groups.queue.length > 0 && (
        <section className="flex flex-col gap-3">
          <h3 className="font-bold text-stone-600">
            {selected.delivery === "banner" ? "الجمل (بتتبدل كل يوم)" : "الطابور"}{" "}
            <span className="text-stone-400">({groups.queue.length})</span>
          </h3>
          {groups.queue.length > 1 && <p className="-mt-2 text-xs text-stone-400">امسك ⠿ واسحب عشان تغيّر الترتيب</p>}
          <SortableQueue items={groups.queue} category={selected} />
        </section>
      )}
      <Section title={selected.delivery === "notification" ? "اتبعتت" : "اتفتحت"} items={groups.sent}>
        {groups.sent.map((i) => <ItemRow key={i.id} item={i} category={selected} meta={itemMeta.sent(i)} />)}
      </Section>
    </>
  );
}

function Stats({ category }: { category: Category }) {
  if (category.delivery === "banner") {
    return (
      <p className="rounded-2xl bg-white px-4 py-3 text-sm text-stone-500 shadow-sm">
        {`الجمل دي بتظهر في صفحة ${RECEIVER_NAME} على طول، واحدة كل يوم بالدور.`} لو حطيت تاريخ، الجملة دي هتظهر اليوم ده بس.
      </p>
    );
  }
  return (
    <section className="grid grid-cols-3 gap-3 text-center">
      <Stat label="جاهز لبكرة" value={category.ready_tomorrow} warn={category.ready_tomorrow === 0} />
      <Stat label="في الطابور" value={category.undated} />
      <Stat
        label="النهارده"
        value={category.delivery === "notification" ? "١٠ الصبح 🔔" : category.today_opened ? "اتفتحت 💖" : "لسه"}
      />
    </section>
  );
}

function Stat({ label, value, warn }: { label: string; value: number | string; warn?: boolean }) {
  return (
    <div className={`rounded-2xl p-3 shadow-sm ${warn ? "bg-amber-50 text-amber-800" : "bg-white"}`}>
      <div className="text-lg font-extrabold">{value}</div>
      <div className="text-xs text-stone-500">{label}</div>
    </div>
  );
}

function BonusCard({ category }: { category: Category }) {
  const queryClient = useQueryClient();
  const grant = useMutation({
    mutationFn: () => api.grantBonus(category.id),
    onSuccess: () => {
      toast.success("اتفعّلت 🎁");
      notify("bonus_granted", { category: category.name });
      queryClient.invalidateQueries({ queryKey: ["categories"] });
    },
    onError: (error) => toast.error(errorText(error)),
  });
  const canGrant = category.undated > category.unused_bonus;

  return (
    <section className="flex items-center justify-between gap-3 rounded-3xl border-2 border-dashed border-brand-200 bg-white p-5">
      <div>
        <h3 className="font-bold">🎁 {category.name} زيادة</h3>
        <p className="text-sm text-stone-500">
          {category.unused_bonus ? `فيه ${category.unused_bonus} مستنية تتفتح` : `يظهر لـ${RECEIVER_NAME} زرار «فيه واحدة زيادة»`}
        </p>
      </div>
      <button
        type="button"
        onClick={() => grant.mutate()}
        disabled={!canGrant || grant.isPending}
        title={canGrant ? undefined : "محتاج حاجات من غير تاريخ في الطابور"}
        className="shrink-0 rounded-xl bg-brand-600 px-4 py-2 text-sm font-bold text-white transition hover:bg-brand-700 disabled:opacity-40"
      >
        فعّل واحدة
      </button>
    </section>
  );
}

function Section({ title, items, children }: { title: string; items: Item[]; children: ReactNode }) {
  if (!items.length) return null;
  return (
    <section className="flex flex-col gap-3">
      <h3 className="font-bold text-stone-600">
        {title} <span className="text-stone-400">({items.length})</span>
      </h3>
      <ul className="flex flex-col gap-3">{children}</ul>
    </section>
  );
}
