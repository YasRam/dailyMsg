import { useRef, useState } from "react";
import confetti from "canvas-confetti";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { api, errorText, notify, type Card } from "../lib/api";
import { ScratchCard } from "./ScratchCard";
import { MessageCard } from "./MessageCard";

export function RevealableCard({ card }: { card: Card }) {
  const queryClient = useQueryClient();
  const [body, setBody] = useState(card.body);
  const [done, setDone] = useState(Boolean(card.opened_at));
  const opening = useRef(false);

  // On the first stroke: mark opened server-side and fetch the body.
  // The body is never sent to the browser before this, so no peeking.
  const handleStart = async () => {
    if (opening.current || body) return;
    opening.current = true;
    try {
      const result = await api.openReveal(card.id);
      setBody(result.body);
      if (result.first_open) notify("message_opened", { kind: card.kind });
    } catch (error) {
      opening.current = false;
      toast.error(errorText(error));
    }
  };

  const handleComplete = () => {
    setDone(true);
    confetti({ particleCount: 120, spread: 75, origin: { y: 0.6 }, colors: ["#e11d48", "#fb7185", "#fecdd3", "#fbbf24"] });
    queryClient.invalidateQueries({ queryKey: ["today"] });
    queryClient.invalidateQueries({ queryKey: ["archive"] });
  };

  if (done) return <MessageCard body={body} kind={card.kind} />;

  return (
    <ScratchCard
      onScratchStart={handleStart}
      onComplete={handleComplete}
      label={card.kind === "bonus" ? "رسالة زيادة 🎁 اخربشي" : "اخربشي هنا ✨"}
    >
      <MessageCard body={body} kind={card.kind} />
    </ScratchCard>
  );
}
