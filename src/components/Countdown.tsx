import { useState } from "react";
import type { EventOccurrence } from "../lib/api";
import { daysLeftText, formatFullDate } from "../lib/date";

export function Countdown({ events, tone = "night" }: { events: EventOccurrence[]; tone?: "night" | "light" }) {
  const [open, setOpen] = useState(false);
  if (!events.length) return null;

  const [next, ...rest] = events;
  const isToday = next.days_left === 0;
  const near = next.days_left <= 10;
  const night = tone === "night";

  return (
    <section
      className={`overflow-hidden rounded-[28px] ring-1 ${
        night ? "bg-night-700/60 text-petal-100 ring-gold-400/30 backdrop-blur-sm" : "bg-white text-ink ring-petal-200"
      } ${isToday ? "animate-glow" : ""}`}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-4 p-5 text-start"
        aria-expanded={open}
      >
        <span className={`text-5xl ${near ? "animate-heartbeat" : ""}`} aria-hidden>
          {next.emoji}
        </span>
        <div className="flex-1">
          <p className="font-display text-2xl leading-snug">{next.title}</p>
          <p className={`text-sm ${night ? "text-gold-300/80" : "text-ink/60"}`}>{formatFullDate(next.next_date)}</p>
        </div>
        <div className="text-center">
          {isToday ? (
            <span className="font-display text-2xl text-gold-300">النهارده</span>
          ) : (
            <>
              <span className={`block font-display text-5xl leading-none ${night ? "text-gold-300" : "text-brand-600"}`}>
                {next.days_left.toLocaleString("ar-EG")}
              </span>
              <span className="text-xs opacity-80">{next.days_left <= 10 ? "أيام" : "يوم"}</span>
            </>
          )}
        </div>
      </button>

      {open && rest.length > 0 && (
        <ul className={`flex animate-rise flex-col gap-2 px-5 py-4 text-sm ${night ? "bg-night-900/40" : "bg-petal-50"}`}>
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
