import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, errorText } from "../../lib/api";
import { daysLeftText, formatFullDate } from "../../lib/date";
import { FullScreenSpinner } from "../../components/Layout";
import { Countdown } from "../../components/Countdown";
import { ConfirmButton } from "../../components/ConfirmButton";

export function EventsTab() {
  const queryClient = useQueryClient();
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
        🔔 هيوصلكم انتو الاتنين إشعار قبل كل مناسبة بـ ١٠ أيام، ويوم المناسبة نفسها الساعة ١٠ الصبح.
      </p>
      <ul className="flex flex-col gap-3">
        {all.map((e) => {
          const next = upcomingById.get(e.id);
          return (
            <li key={e.id} className="flex items-center gap-3 rounded-2xl bg-white p-4 shadow-sm">
              <span className="text-3xl">{e.emoji}</span>
              <div className="flex-1">
                <p className="font-bold">{e.title}</p>
                <p className="text-xs text-stone-500">
                  {formatFullDate(e.event_date)} {e.yearly ? "· كل سنة" : ""}
                </p>
              </div>
              <span className="text-sm font-bold text-brand-700">{next ? daysLeftText(next.days_left) : "عدّى"}</span>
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

function EventForm() {
  const queryClient = useQueryClient();
  const [title, setTitle] = useState("");
  const [emoji, setEmoji] = useState("");
  const [date, setDate] = useState("");
  const [yearly, setYearly] = useState(true);

  const save = useMutation({
    mutationFn: () => api.saveEvent({ title: title.trim(), emoji: emoji.trim(), event_date: date, yearly }),
    onSuccess: () => {
      toast.success("اتضاف 📅");
      setTitle("");
      setEmoji("");
      setDate("");
      setYearly(true);
      queryClient.invalidateQueries({ queryKey: ["events"] });
    },
    onError: (error) => toast.error(errorText(error)),
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (title.trim() && date) save.mutate();
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-3 rounded-3xl bg-white p-5 shadow-sm">
      <h2 className="font-bold">ميعاد مهم ➕</h2>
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
          placeholder="مثلاً: عيد ميلاد سارة، أول خروجة، الخطوبة"
          className="flex-1 rounded-xl border border-stone-200 px-3 py-2 outline-none focus:border-brand-500"
        />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <input
          required
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          className="rounded-xl border border-stone-200 px-3 py-2 outline-none focus:border-brand-500"
        />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={yearly} onChange={(e) => setYearly(e.target.checked)} />
          بيتكرر كل سنة
        </label>
        <button
          disabled={save.isPending || !title.trim() || !date}
          className="ms-auto rounded-xl bg-brand-600 px-5 py-2 text-sm font-bold text-white disabled:opacity-40"
        >
          ضيف
        </button>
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
