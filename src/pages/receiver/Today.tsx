import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, errorText } from "../../lib/api";
import { cairoDate, formatDay } from "../../lib/date";
import { RevealableCard } from "../../components/RevealableCard";
import { Countdown } from "../../components/Countdown";
import { QuoteBanner } from "../../components/QuoteBanner";
import { FullScreenSpinner } from "../../components/Layout";

/** "عندك النهارده ٣ رسايل مهمة تبيّن حبي ليكي" with correct Arabic counting. */
function headline(count: number) {
  if (count === 0) return "النهارده مفيش كروت… بس حبي ليكي موجود كل يوم 🤍";
  const phrase =
    count === 1
      ? "رسالة مهمة"
      : count === 2
        ? "رسالتين مهمين"
        : count <= 10
          ? `${count} رسايل مهمة`
          : `${count} رسالة مهمة`;
  return `عندك النهارده ${phrase} تبيّن حبي ليكي 🤍`;
}

export function Today() {
  const queryClient = useQueryClient();
  const today = useQuery({ queryKey: ["today"], queryFn: api.getToday });

  const claimBonus = useMutation({
    mutationFn: api.claimBonus,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["today"] }),
    onError: (error) => toast.error(errorText(error)),
  });

  if (today.isLoading) return <FullScreenSpinner />;
  if (today.isError || !today.data) {
    return <p className="text-center text-stone-500">{errorText(today.error)}</p>;
  }

  const { cards, bonus_pending, bonus_available, banner, events } = today.data;

  return (
    <>
      <div>
        <h2 className="text-2xl leading-snug font-extrabold">{headline(cards.length + bonus_pending.length)}</h2>
        <p className="mt-1 text-sm text-stone-400">{formatDay(cairoDate())}</p>
      </div>

      <Countdown events={events} />

      {cards.map((card) => (
        <section key={card.id} className="flex flex-col gap-3">
          <h3 className="text-lg font-bold text-stone-600">
            {card.category.emoji} {card.category.name} النهارده
          </h3>
          <RevealableCard card={card} />
        </section>
      ))}

      {bonus_pending.map((card) => (
        <section key={card.id} className="flex flex-col gap-3">
          <h3 className="text-lg font-bold text-stone-600">
            🎁 {card.category.name} زيادة
          </h3>
          <RevealableCard card={card} />
        </section>
      ))}

      {bonus_available
        .filter((b) => !bonus_pending.some((p) => p.category.id === b.category_id))
        .map((b) => (
          <button
            key={b.category_id}
            type="button"
            onClick={() => claimBonus.mutate(b.category_id)}
            disabled={claimBonus.isPending}
            className="animate-pulse rounded-3xl border-2 border-dashed border-brand-200 bg-white py-5 text-lg font-bold text-brand-700 transition hover:bg-brand-50 disabled:opacity-50"
          >
            🎁 فيه {b.name} زيادة مستنياكي {b.emoji}
          </button>
        ))}

      {/* fixed sentence lives alone at the bottom so it never pushes the cards down */}
      <section className="mt-4 border-t border-brand-100 pt-6">
        <QuoteBanner banner={banner} />
      </section>
    </>
  );
}
