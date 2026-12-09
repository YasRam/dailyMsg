import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, cardTitle, errorText } from "../../lib/api";
import { cairoDate, formatDay } from "../../lib/date";
import { RevealableCard } from "../../components/RevealableCard";
import { Countdown } from "../../components/Countdown";
import { QuoteBanner } from "../../components/QuoteBanner";
import { FullScreenSpinner } from "../../components/Layout";

/** "عندك النهارده ٣ رسايل مهمة تبيّن حبي ليكي" with correct Arabic counting. */
function headline(count: number) {
  if (count === 0) return "حبي ليكي موجود كل يوم، حتى من غير كروت 🤍";
  const phrase =
    count === 1
      ? "رسالة مهمة"
      : count === 2
        ? "رسالتين مهمين"
        : count <= 10
          ? `${count.toLocaleString("ar-EG")} رسايل مهمة`
          : `${count.toLocaleString("ar-EG")} رسالة مهمة`;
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
    return <p className="text-center text-petal-100/70">{errorText(today.error)}</p>;
  }

  const { cards, bonus_pending, bonus_available, banner, events } = today.data;

  return (
    <>
      <div className="flex flex-col gap-2">
        <p className="text-sm text-gold-300/80">{formatDay(cairoDate())}</p>
        <h2 className="animate-ink-in font-display text-4xl leading-[1.6] text-petal-100">
          {headline(cards.length + bonus_pending.length)}
        </h2>
      </div>

      <Countdown events={events} />

      {cards.map((card) => (
        <section key={card.id} className="flex flex-col gap-3">
          <h3 className="font-display text-2xl text-petal-200">{cardTitle(card.category)}</h3>
          <RevealableCard card={card} />
        </section>
      ))}

      {bonus_pending.map((card) => (
        <section key={card.id} className="flex flex-col gap-3">
          <h3 className="font-display text-2xl text-gold-300">🎁 {card.category.name} زيادة</h3>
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
            className="animate-glow rounded-[28px] border border-gold-400/60 bg-night-700/50 py-5 font-display text-2xl text-gold-300 backdrop-blur-sm transition hover:bg-night-600/60 active:scale-[0.98] disabled:opacity-50"
          >
            🎁 فيه {b.name} زيادة مستنياكي {b.emoji}
          </button>
        ))}

      {/* fixed sentence lives alone at the bottom so it never pushes the cards down */}
      <section className="mt-6 pt-4">
        <QuoteBanner banner={banner} />
      </section>
    </>
  );
}
