import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, errorText } from "../../lib/api";
import { formatDay, cairoDate } from "../../lib/date";
import { RevealableCard } from "../../components/RevealableCard";
import { FullScreenSpinner } from "../../components/Layout";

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

  const { daily, bonus_pending, bonus_available } = today.data;

  return (
    <>
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-bold text-stone-600">{formatDay(cairoDate())}</h2>
        {/* key → fresh scratch state when the card changes (new day) */}
        <RevealableCard key={daily.id} card={daily} />
      </section>

      {bonus_pending ? (
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-bold text-stone-600">رسالة زيادة 🎁</h2>
          <RevealableCard key={bonus_pending.id} card={bonus_pending} />
        </section>
      ) : (
        bonus_available > 0 && (
          <button
            type="button"
            onClick={() => claimBonus.mutate()}
            disabled={claimBonus.isPending}
            className="animate-pulse rounded-3xl border-2 border-dashed border-brand-200 bg-white py-5 text-lg font-bold text-brand-700 transition hover:bg-brand-50 disabled:opacity-50"
          >
            🎁 فيه واحدة تانية مستنياكي
          </button>
        )
      )}
    </>
  );
}
