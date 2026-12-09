import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, errorText, type ArchiveDay } from "../../lib/api";
import { formatDay } from "../../lib/date";
import { FullScreenSpinner } from "../../components/Layout";
import { CardContent } from "../../components/CardContent";
import { CommentBox } from "../../components/CommentBox";
import { QuoteBanner } from "../../components/QuoteBanner";

export function Archive() {
  const archive = useQuery({ queryKey: ["archive"], queryFn: api.getArchive });

  if (archive.isLoading) return <FullScreenSpinner />;
  if (archive.isError) return <p className="text-center text-stone-500">{errorText(archive.error)}</p>;

  return (
    <>
      <div>
        <h2 className="text-2xl font-extrabold">ذكرياتنا 🤍</h2>
        <p className="text-sm text-stone-400">كل يوم وكل اللي اتبعتلك فيه</p>
      </div>

      {!archive.data?.length ? (
        <p className="py-16 text-center text-stone-400">لسه بنبدأ نعمل ذكريات… 💌</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {archive.data.map((day) => (
            <DayRow key={day.date} day={day} />
          ))}
        </ul>
      )}
    </>
  );
}

function DayRow({ day }: { day: ArchiveDay }) {
  const [open, setOpen] = useState(false);
  const emojis = Array.from(
    new Set([...(day.banner ? [day.banner.emoji] : []), ...day.items.map((i) => i.category.emoji)]),
  ).join(" ");

  return (
    <li className="overflow-hidden rounded-3xl border border-brand-100 bg-white shadow-sm">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-3 p-5 text-start"
      >
        <span className="font-bold">{formatDay(day.date)}</span>
        <span className="text-lg">{emojis}</span>
      </button>

      {open && (
        <div className="flex flex-col gap-6 border-t border-brand-50 p-5">
          {day.banner && <QuoteBanner banner={day.banner} />}
          {day.items.map((item) => (
            <div key={item.id} className="flex flex-col items-center gap-3">
              <p className="self-start text-sm font-bold text-stone-500">
                {item.category.emoji} {item.category.name}
                {item.kind === "bonus" && " · زيادة 🎁"}
              </p>
              <CardContent body={item.body} url={item.url} meta={item.meta} imagePath={item.image_path} />
              <CommentBox revealId={item.id} categoryName={item.category.name} initial={item.comments} />
            </div>
          ))}
        </div>
      )}
    </li>
  );
}
