import { useState } from "react";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { api, errorText } from "../lib/api";

/** The receiver's ❤️ on a card they opened — favourites can be filtered in ذكرياتنا. */
export function FavoriteButton({ revealId, initial }: { revealId: number; initial: boolean }) {
  const queryClient = useQueryClient();
  const [on, setOn] = useState(initial);
  const [busy, setBusy] = useState(false);

  const toggle = async () => {
    if (busy) return;
    const next = !on;
    setOn(next); // optimistic
    setBusy(true);
    try {
      await api.setFavorite(revealId, next);
      queryClient.invalidateQueries({ queryKey: ["archive"] });
    } catch (error) {
      setOn(!next);
      toast.error(errorText(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={on}
      aria-label={on ? "شيليها من المفضلة" : "حطيها في المفضلة"}
      className={`self-center rounded-full border px-4 py-1.5 text-sm font-bold transition active:scale-95 ${
        on ? "animate-pop border-brand-600 bg-brand-600 text-white" : "border-brand-200 bg-white text-brand-700 hover:bg-brand-50"
      }`}
    >
      {on ? "❤️ في المفضلة" : "🤍 عجبتني"}
    </button>
  );
}
