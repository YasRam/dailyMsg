import { useQuery } from "@tanstack/react-query";
import { api, errorText } from "../../lib/api";
import { formatDateTime } from "../../lib/date";
import { FullScreenSpinner } from "../../components/Layout";

export function Archive() {
  const archive = useQuery({ queryKey: ["archive"], queryFn: api.getArchive });

  if (archive.isLoading) return <FullScreenSpinner />;
  if (archive.isError) return <p className="text-center text-stone-500">{errorText(archive.error)}</p>;
  if (!archive.data?.length) {
    return <p className="py-16 text-center text-stone-400">لسه مفيش رسايل اتفتحت 💌</p>;
  }

  return (
    <ul className="flex flex-col gap-3">
      {archive.data.map((card) => (
        <li key={card.id} className="rounded-3xl border border-brand-100 bg-white p-5 shadow-sm">
          <div className="mb-2 flex items-center justify-between text-xs text-stone-400">
            <span>{card.kind === "bonus" ? "🎁 رسالة زيادة" : "💌 رسالة اليوم"}</span>
            {card.opened_at && <time dateTime={card.opened_at}>{formatDateTime(card.opened_at)}</time>}
          </div>
          <p className="whitespace-pre-wrap leading-relaxed">{card.body}</p>
        </li>
      ))}
    </ul>
  );
}
