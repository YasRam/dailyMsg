import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, errorText, type EventRow } from "../../lib/api";
import { daysLeftText, formatFullDate } from "../../lib/date";
import { FullScreenSpinner } from "../../components/Layout";
import { Countdown } from "../../components/Countdown";
import { ConfirmButton } from "../../components/ConfirmButton";
import { RECEIVER_NAME } from "../../lib/config";

export function EventsTab() {
  const queryClient = useQueryClient();
  const [editingId, setEditingId] = useState<number | null>(null);
  const events = useQuery({ queryKey: ["events"], queryFn: api.listEvents });

  const remove = useMutation({
    mutationFn: api.deleteEvent,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["events"] }),
    onError: (error) => toast.error(errorText(error)),
  });

  if (events.isLoading) return <FullScreenSpinner />;
  if (events.isError) return <p className="text-center text-stone-500">{errorText(events.error)}</p>;

  const { upcoming, all } = events.data!;
  const upcomingById = new Map(upcoming.map((e) => [e.id, e]));

  return (
    <>
      <Countdown events={upcoming} tone="light" />
      <EventForm />
      <p className="text-xs text-stone-500">
        🔔 العد التنازلي والإشعار بيوصلوا لكم انتو الاتنين، من قبل كل ميعاد بالمدة اللي تختارها (العادي ١٠ أيام)، وكمان يوم الميعاد نفسه الساعة ١٠ الصبح.
      </p>
      <ul className="flex flex-col gap-3">
        {all.map((e) => {
          const next = upcomingById.get(e.id);
          if (editingId === e.id) {
            return (
              <li key={e.id}>
                <EventForm event={e} onDone={() => setEditingId(null)} />
              </li>
            );
          }
          return (
            <li key={e.id} className="flex items-center gap-3 rounded-2xl bg-white p-4 shadow-sm">
              <span className="text-3xl">{e.emoji}</span>
              <div className="min-w-0 flex-1">
                <p className="font-bold">{e.title}</p>
                <p className="text-xs text-stone-500">
                  {formatFullDate(e.event_date)} {e.yearly ? "· كل سنة" : ""} · 🔔 قبلها بـ{" "}
                  {e.remind_days.toLocaleString("ar-EG")} {e.remind_days <= 10 ? "أيام" : "يوم"}
                </p>
              </div>
              <span className="text-sm font-bold text-brand-700">{next ? daysLeftText(next.days_left) : "عدّى"}</span>
              <button
                type="button"
                onClick={() => setEditingId(e.id)}
                className="text-xs text-stone-400 hover:text-stone-700"
              >
                تعديل
              </button>
              <ConfirmButton onConfirm={() => remove.mutate(e.id)} className="text-xs text-stone-400 hover:text-brand-700">
                مسح
              </ConfirmButton>
            </li>
          );
        })}
      </ul>
    </>
  );
}

function EventForm({ event, onDone }: { event?: EventRow; onDone?: () => void }) {
  const queryClient = useQueryClient();
  const [title, setTitle] = useState(event?.title ?? "");
  const [emoji, setEmoji] = useState(event?.emoji ?? "");
  const [date, setDate] = useState(event?.event_date ?? "");
  const [yearly, setYearly] = useState(event?.yearly ?? true);
  const [remindDays, setRemindDays] = useState(event?.remind_days ?? 10);

  const save = useMutation({
    mutationFn: () =>
      api.saveEvent({
        id: event?.id,
        title: title.trim(),
        emoji: emoji.trim(),
        event_date: date,
        yearly,
        remind_days: Math.min(365, Math.max(1, remindDays || 10)),
      }),
    onSuccess: () => {
      toast.success(event ? "اتعدّل ✅" : "اتضاف 📅");
      if (!event) {
        setTitle("");
        setEmoji("");
        setDate("");
        setYearly(true);
        setRemindDays(10);
      }
      queryClient.invalidateQueries({ queryKey: ["events"] });
      onDone?.();
    },
    onError: (error) => toast.error(errorText(error)),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (title.trim() && date) save.mutate();
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-3 rounded-3xl bg-white p-5 shadow-sm">
      <h2 className="font-bold">{event ? "تعديل الميعاد" : "ميعاد مهم ➕"}</h2>
      <div className="flex gap-2">
        <input
          value={emoji}
          onChange={(e) => setEmoji(e.target.value)}
          placeholder="🎂"
          maxLength={4}
          className="w-16 rounded-xl border border-stone-200 px-3 py-2 text-center text-xl outline-none focus:border-brand-500"
          aria-label="إيموجي"
        />
        <input
          required
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={80}
          placeholder={`مثلاً: عيد ميلاد ${RECEIVER_NAME}، أول خروجة، الخطوبة`}
          className="min-w-0 flex-1 rounded-xl border border-stone-200 px-3 py-2 outline-none focus:border-brand-500"
        />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <input
          required
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          className="min-w-0 max-w-full rounded-xl border border-stone-200 px-3 py-2 outline-none focus:border-brand-500"
        />
        <label className="flex items-center gap-2 text-sm">
          العد التنازلي يبدأ قبلها بـ
          <input
            type="number"
            min={1}
            max={365}
            value={remindDays}
            onChange={(e) => setRemindDays(Number(e.target.value))}
            aria-label="يبدأ قبلها بكام يوم"
            className="w-16 rounded-xl border border-stone-200 px-2 py-1 text-center outline-none focus:border-brand-500"
          />
          يوم
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={yearly} onChange={(e) => setYearly(e.target.checked)} />
          بيتكرر كل سنة
        </label>
        <span className="ms-auto flex gap-2">
          {event && (
            <button type="button" onClick={onDone} className="rounded-xl px-4 py-2 text-sm text-stone-500">
              إلغاء
            </button>
          )}
          <button
            disabled={save.isPending || !title.trim() || !date}
            className="rounded-xl bg-brand-600 px-5 py-2 text-sm font-bold text-white disabled:opacity-40"
          >
            {event ? "حفظ" : "ضيف"}
          </button>
        </span>
      </div>
      {date && (
        <p className="text-xs text-stone-400">
          {formatFullDate(date)}
          {yearly ? " — وهيتحسب العد التنازلي لأقرب مرة جاية" : ""}
        </p>
      )}
    </form>
  );
}
