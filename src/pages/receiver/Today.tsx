import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, errorText } from "../../lib/api";
import { RECEIVER_NAME } from "../../lib/config";
import { cairoDate, cairoHour, formatDay } from "../../lib/date";
import { RevealableCard } from "../../components/RevealableCard";
import { Countdown } from "../../components/Countdown";
import { QuoteBanner } from "../../components/QuoteBanner";
import { FullScreenSpinner } from "../../components/Layout";

function greeting() {
  const h = cairoHour();
  if (h >= 5 && h < 12) return `صباح الخير يا ${RECEIVER_NAME} ☀️`;
  if (h >= 12 && h < 18) return `أهلاً يا ${RECEIVER_NAME} 🌸`;
  return `مساء الخير يا ${RECEIVER_NAME} 🌙`;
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
        <h2 className="text-2xl font-extrabold">{greeting()}</h2>
        <p className="text-sm text-stone-400">{formatDay(cairoDate())}</p>
      </div>

      <QuoteBanner banner={banner} />
      <Countdown events={events} />

      {cards.length === 0 && (
        <p className="rounded-3xl bg-white p-8 text-center text-stone-500 shadow-sm">
          مفيش كروت النهارده… بس أكيد فيه حد بيفكر فيكي 🤍
        </p>
      )}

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
    </>
  );
}
