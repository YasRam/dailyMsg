import { useRef, useState } from "react";
import confetti from "canvas-confetti";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { api, errorText, notify, type Card } from "../lib/api";
import { ScratchCard } from "./ScratchCard";
import { MessageCard } from "./MessageCard";
import { CardContent } from "./CardContent";
import { CommentBox } from "./CommentBox";

export function RevealableCard({ card }: { card: Card }) {
  const queryClient = useQueryClient();
  const [opened, setOpened] = useState<Card | null>(card.opened_at ? card : null);
  const [done, setDone] = useState(Boolean(card.opened_at));
  const opening = useRef(false);

  // First stroke: mark opened and fetch the content (never sent before → no peeking).
  const handleStart = async () => {
    if (opening.current || opened) return;
    opening.current = true;
    try {
      const result = await api.openReveal(card.id);
      setOpened(result);
      if (result.first_open) notify("message_opened", { category: card.category.name });
    } catch (error) {
      opening.current = false;
      toast.error(errorText(error));
    }
  };

  const handleComplete = () => {
    setDone(true);
    confetti({ particleCount: 120, spread: 75, origin: { y: 0.6 }, colors: ["#e11d48", "#fb7185", "#fecdd3", "#fbbf24"] });
    queryClient.invalidateQueries({ queryKey: ["archive"] });
  };

  const content = opened ? (
    <CardContent body={opened.body} url={opened.url} meta={opened.meta} imagePath={opened.image_path} />
  ) : null;

  if (done && opened) {
    return (
      <MessageCard
        emoji={card.category.emoji}
        footer={<CommentBox revealId={card.id} categoryName={card.category.name} initial={opened.comments} />}
      >
        {content}
      </MessageCard>
    );
  }

  return (
    <ScratchCard
      onScratchStart={handleStart}
      onComplete={handleComplete}
      label={`${card.kind === "bonus" ? "زيادة 🎁 " : ""}اخربشي هنا ✨`}
    >
      <MessageCard emoji={card.category.emoji} loading={!opened}>
        {content}
      </MessageCard>
    </ScratchCard>
  );
}
