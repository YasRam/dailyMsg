import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, errorText, type ArchiveDay, type Card } from "../lib/api";
import { formatDateTime, formatDay } from "../lib/date";
import { FullScreenSpinner } from "./Layout";
import { CardContent } from "./CardContent";
import { CommentBox } from "./CommentBox";
import { CommentBody } from "./CommentBody";
import { QuoteBanner } from "./QuoteBanner";
import { FavoriteButton } from "./FavoriteButton";
import { RECEIVER_NAME } from "../lib/config";

type Role = "sender" | "receiver";

/**
 * ذكرياتنا — every day and what appeared in it.
 * receiver: comments + ❤️; sender: read-only, and `focusId` opens and highlights one card
 * (from a notification tap).
 */
export function Memories({ role, focusId }: { role: Role; focusId?: number | null }) {
  const archive = useQuery({
    queryKey: ["archive"],
    queryFn: api.getArchive,
    staleTime: role === "sender" ? 0 : undefined,
  });
  const [onlyFavorites, setOnlyFavorites] = useState(false);

  const days = useMemo(() => {
    const all = archive.data ?? [];
    if (!onlyFavorites) return all;
    return all
      .map((d) => ({ ...d, banner: null, items: d.items.filter((i) => i.favorite) }))
      .filter((d) => d.items.length > 0);
  }, [archive.data, onlyFavorites]);

  const favoritesCount = (archive.data ?? []).reduce((n, d) => n + d.items.filter((i) => i.favorite).length, 0);

  if (archive.isLoading) return <FullScreenSpinner />;
  if (archive.isError) return <p className="text-center text-stone-500">{errorText(archive.error)}</p>;

  return (
    <>
      <div className="flex flex-col gap-2">
        <h2 className="animate-ink-in font-display text-4xl text-stone-800">ذكرياتنا</h2>
        <p className="text-lg text-stone-500">خلينا نفتكر كل الحاجات الحلوة اللي بينا 🤍</p>
      </div>

      {(archive.data?.length ?? 0) > 0 && (
        <div role="radiogroup" aria-label="فلتر" className="flex gap-2">
          {[
            { v: false, label: "الكل" },
            { v: true, label: `❤️ المفضلة${favoritesCount ? ` (${favoritesCount.toLocaleString("ar-EG")})` : ""}` },
          ].map((o) => (
            <button
              key={String(o.v)}
              type="button"
              role="radio"
              aria-checked={onlyFavorites === o.v}
              onClick={() => setOnlyFavorites(o.v)}
              className={`rounded-full border px-4 py-1.5 text-sm font-bold transition ${
                onlyFavorites === o.v ? "border-brand-600 bg-brand-600 text-white" : "border-brand-100 bg-white text-stone-600"
              }`}
            >
              {o.label}
            </button>
          ))}
        </div>
      )}

      {!archive.data?.length ? (
        <p className="py-16 text-center font-display text-2xl text-stone-400">لسه بنبدأ نعمل ذكريات… 💌</p>
      ) : !days.length ? (
        <p className="py-12 text-center text-stone-400">
          {role === "receiver" ? "لسه مفيش حاجة في المفضلة — دوسي 🤍 على اللي يعجبك" : "لسه مفيش حاجة في المفضلة"}
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {days.map((day) => (
            <DayRow
              key={day.date}
              day={day}
              role={role}
              focusId={focusId}
              startOpen={onlyFavorites || day.items.some((i) => i.id === focusId)}
            />
          ))}
        </ul>
      )}
    </>
  );
}

function DayRow({ day, role, focusId, startOpen }: { day: ArchiveDay; role: Role; focusId?: number | null; startOpen: boolean }) {
  const [open, setOpen] = useState(startOpen);
  useEffect(() => {
    if (startOpen) setOpen(true);
  }, [startOpen]);

  const emojis = Array.from(
    new Set([...(day.banner ? [day.banner.emoji] : []), ...day.items.map((i) => i.category.emoji)]),
  ).join(" ");
  const hasFavorite = day.items.some((i) => i.favorite);

  return (
    <li className="overflow-hidden rounded-[28px] border border-brand-100 bg-white shadow-sm">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-3 p-5 text-start"
      >
        <span className="font-display text-xl text-stone-800">{formatDay(day.date)}</span>
        <span className="text-lg">
          {hasFavorite && "❤️ "}
          {emojis}
        </span>
      </button>

      {open && (
        <div className="flex animate-rise flex-col gap-6 border-t border-brand-50 p-4">
          {day.banner && <QuoteBanner banner={day.banner} />}
          {day.items.map((item) => (
            <MemoryCard key={item.id} item={item} role={role} focused={item.id === focusId} />
          ))}
        </div>
      )}
    </li>
  );
}

function MemoryCard({ item, role, focused }: { item: Card; role: Role; focused: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (focused) ref.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [focused]);

  return (
    <div
      ref={ref}
      data-focused={focused || undefined}
      className={`flex flex-col items-center gap-4 rounded-[24px] bg-brand-50/40 p-5 text-stone-800 ${
        focused ? "ring-2 ring-brand-500 ring-offset-2" : ""
      }`}
    >
      <p className="flex w-full items-center justify-between text-sm font-bold text-stone-500">
        <span>
          {item.category.emoji} {item.category.name}
          {item.kind === "bonus" && " · زيادة 🎁"}
        </span>
        {role === "sender" && item.favorite && <span aria-label="في المفضلة">❤️</span>}
      </p>
      <CardContent body={item.body} url={item.url} meta={item.meta} imagePath={item.image_path} />
      {role === "receiver" ? (
        <>
          {item.from_me ? (
            <p className="text-xs text-stone-400">
              انت بعتها {item.favorite && "· ❤️ عجبته"}
            </p>
          ) : (
            <FavoriteButton revealId={item.id} initial={Boolean(item.favorite)} />
          )}
          <CommentBox revealId={item.id} categoryName={item.category.name} initial={item.comments} />
        </>
      ) : (
        item.comments.length > 0 && (
          <ul className="flex w-full flex-col gap-2 border-t border-brand-50 pt-4 text-start">
            {item.comments.map((c) => (
              <li key={c.id} className="rounded-2xl rounded-tr-sm bg-white px-4 py-2">
                <p className="text-[11px] font-bold text-brand-700">💬 {c.author_name ?? RECEIVER_NAME}</p>
                <CommentBody body={c.body} />
                <time className="text-[11px] text-stone-400" dateTime={c.created_at}>
                  {formatDateTime(c.created_at)}
                </time>
              </li>
            ))}
          </ul>
        )
      )}
    </div>
  );
}
