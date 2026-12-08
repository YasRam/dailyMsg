import { useState } from "react";
import type { EventOccurrence } from "../lib/api";
import { daysLeftText, formatFullDate } from "../lib/date";

export function Countdown({ events }: { events: EventOccurrence[] }) {
  const [open, setOpen] = useState(false);
  if (!events.length) return null;

  const [next, ...rest] = events;
  const isToday = next.days_left === 0;

  return (
    <section className="overflow-hidden rounded-3xl bg-gradient-to-l from-brand-600 to-rose-400 text-white shadow-sm">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-4 p-5 text-start"
        aria-expanded={open}
      >
        <span className="text-5xl" aria-hidden>{next.emoji}</span>
        <div className="flex-1">
          <p className="text-sm opacity-90">{isToday ? "النهارده" : "العد التنازلي"}</p>
          <p className="text-lg font-extrabold leading-snug">{next.title}</p>
          <p className="text-sm opacity-90">{formatFullDate(next.next_date)}</p>
        </div>
        <div className="text-center">
          {isToday ? (
            <span className="text-2xl font-extrabold">🎉</span>
          ) : (
            <>
              <span className="block text-4xl font-extrabold leading-none">{next.days_left}</span>
              <span className="text-xs">{next.days_left === 1 ? "يوم" : "يوم"}</span>
            </>
          )}
        </div>
      </button>

      {open && rest.length > 0 && (
        <ul className="flex flex-col gap-1 bg-white/10 px-5 py-3 text-sm">
          {rest.map((e) => (
            <li key={e.id} className="flex items-center justify-between gap-2">
              <span>
                {e.emoji} {e.title}
              </span>
              <span className="font-bold">{daysLeftText(e.days_left)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
