import { useRef, useState } from "react";
import confetti from "canvas-confetti";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { api, errorText, notify, type Card } from "../lib/api";
import { ScratchCard } from "./ScratchCard";
import { MessageCard } from "./MessageCard";
import { CardContent } from "./CardContent";
import { CommentBox } from "./CommentBox";
import { FavoriteButton } from "./FavoriteButton";

const heart = confetti.shapeFromText({ text: "❤️", scalar: 2 });
const pinkHeart = confetti.shapeFromText({ text: "💗", scalar: 2 });

function heartsBurst() {
  const base = { origin: { y: 0.55 }, disableForReducedMotion: true, ticks: 220, gravity: 0.7 };
  confetti({ ...base, particleCount: 26, spread: 80, startVelocity: 32, shapes: [heart, pinkHeart], scalar: 2 });
  confetti({ ...base, particleCount: 40, spread: 110, startVelocity: 26, shapes: ["circle"], scalar: 0.7, colors: ["#e11d48", "#fb7185", "#fecdd3", "#fbbf24"] });
}

export function RevealableCard({ card }: { card: Card }) {
  const queryClient = useQueryClient();
  const [opened, setOpened] = useState<Card | null>(card.opened_at ? card : null);
  const [done, setDone] = useState(Boolean(card.opened_at));
  const [justOpened, setJustOpened] = useState(false);
  const opening = useRef(false);

  // First stroke: mark opened and fetch the content (never sent before → no peeking).
  const handleStart = async () => {
    if (opening.current || opened) return;
    opening.current = true;
    try {
      const result = await api.openReveal(card.id);
      setOpened(result);
      if (result.first_open) notify("message_opened", { category: card.category.name, reveal_id: card.id });
    } catch (error) {
      opening.current = false;
      toast.error(errorText(error));
    }
  };

  const handleComplete = () => {
    setJustOpened(true);
    setDone(true);
    heartsBurst();
    queryClient.invalidateQueries({ queryKey: ["archive"] });
  };

  const content = opened ? (
    <CardContent body={opened.body} url={opened.url} meta={opened.meta} imagePath={opened.image_path} />
  ) : null;

  if (done && opened) {
    return (
      <MessageCard
        emoji={card.category.emoji}
        unfold={justOpened}
        footer={
          <>
            <FavoriteButton revealId={card.id} initial={Boolean(opened.favorite ?? card.favorite)} />
            <CommentBox revealId={card.id} categoryName={card.category.name} initial={opened.comments} />
          </>
        }
      >
        {content}
      </MessageCard>
    );
  }

  return (
    <ScratchCard
      onScratchStart={handleStart}
      onComplete={handleComplete}
      label={card.kind === "bonus" ? "زيادة… اخربشي 🎁" : "اخربشي هنا"}
    >
      <MessageCard emoji={card.category.emoji} loading={!opened}>
        {content}
      </MessageCard>
    </ScratchCard>
  );
}
