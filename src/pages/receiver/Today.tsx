import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, cardTitle, errorText } from "../../lib/api";
import { cairoDate, formatDay } from "../../lib/date";
import { RevealableCard } from "../../components/RevealableCard";
import { Countdown } from "../../components/Countdown";
import { QuoteBanner } from "../../components/QuoteBanner";
import { FullScreenSpinner } from "../../components/Layout";
import { useAccount } from "../../lib/account";
import { Link } from "react-router";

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
  const account = useAccount();
  if (account.data && !account.data.partner) return <NotLinked />;
  return <TodayLinked />;
}

/** before linking: nothing to receive yet */
function NotLinked() {
  return (
    <div className="flex flex-col items-center gap-4 py-12 text-center">
      <span className="text-6xl">💞</span>
      <p className="font-display text-3xl text-stone-800">لسه مش مربوط بحد</p>
      <p className="text-stone-500">اتربط باللي بتحبه عشان تبعتوا لبعض. وتقدر تجهّز كروت من دلوقتي من «ابعت».</p>
      <Link to="/account" className="rounded-2xl bg-brand-600 px-6 py-3 font-bold text-white">
        اتربط دلوقتي
      </Link>
    </div>
  );
}

function TodayLinked() {
  const queryClient = useQueryClient();
  // re-check every few minutes so a card released at its time shows up while the page is open
  const today = useQuery({ queryKey: ["today"], queryFn: api.getToday, refetchInterval: 5 * 60_000 });

  const claimBonus = useMutation({
    mutationFn: api.claimBonus,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["today"] }),
    onError: (error) => toast.error(errorText(error)),
  });

  if (today.isLoading) return <FullScreenSpinner />;
  if (today.isError || !today.data) {
    return <p className="text-center text-stone-500">{errorText(today.error)}</p>;
  }

  const { morning = [], cards, previous = [], bonus_pending, bonus_available, banner, events } = today.data;

  return (
    <>
      <div className="flex flex-col gap-2">
        <p className="text-sm text-stone-400">{formatDay(cairoDate())}</p>
        <h2 className="animate-ink-in font-display text-4xl leading-[1.6] text-stone-800">
          {headline(morning.length + cards.length + bonus_pending.length)}
        </h2>
      </div>

      <Countdown events={events} />

      {/* the morning sentence she got as a notification — already open — then today's cards */}
      {[...morning, ...cards].map((card) => (
        <section key={card.id} className="flex flex-col gap-3">
          <h3 className="font-display text-2xl text-stone-600">{cardTitle(card.category)}</h3>
          <RevealableCard card={card} />
        </section>
      ))}

      {/* before today's cards come out, yesterday's stay with her */}
      {cards.length === 0 && previous.length > 0 && (
        <>
          <p className="text-center text-sm text-stone-400">من امبارح 🤍</p>
          {previous.map((card) => (
            <section key={card.id} className="flex flex-col gap-3">
              <h3 className="font-display text-2xl text-stone-600">
                {card.category.emoji} {card.category.name}
              </h3>
              <RevealableCard card={card} />
            </section>
          ))}
        </>
      )}

      {bonus_pending.map((card) => (
        <section key={card.id} className="flex flex-col gap-3">
          <h3 className="font-display text-2xl text-stone-600">🎁 {card.category.name} زيادة</h3>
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
            className="animate-glow rounded-[28px] border-2 border-dashed border-brand-200 bg-white py-5 font-display text-2xl text-brand-700 transition hover:bg-brand-50 active:scale-[0.98] disabled:opacity-50"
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
