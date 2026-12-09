import { useEffect, useState } from "react";
import { cardTitle, type CategoryRef, type Item } from "../lib/api";
import { RECEIVER_NAME } from "../lib/config";
import { ScratchCard } from "./ScratchCard";
import { MessageCard } from "./MessageCard";
import { CardContent } from "./CardContent";
import { QuoteBanner } from "./QuoteBanner";

interface PreviewModalProps {
  item: Item;
  category: CategoryRef;
  onClose: () => void;
}

/** Shows an item exactly as Sara will see it — nothing is saved or marked opened. */
export function PreviewModal({ item, category, onClose }: PreviewModalProps) {
  const [round, setRound] = useState(0); // "scratch again" remounts the card

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [onClose]);

  const content = <CardContent body={item.body} url={item.url} meta={item.meta} imagePath={item.image_path} />;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="معاينة"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4 sm:items-center"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90dvh] w-full max-w-md flex-col gap-4 overflow-y-auto rounded-[28px] bg-[radial-gradient(120%_70%_at_50%_0%,#55264a_0%,#2a1424_60%,#1a0b16_100%)] p-5 text-petal-100"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <p className="text-sm text-gold-300/90">👀 معاينة، كده {RECEIVER_NAME} هتشوفها</p>
          <button type="button" onClick={onClose} className="rounded-full px-3 py-1 text-petal-100/70 hover:bg-white/10">
            ✕
          </button>
        </div>

        {category.delivery === "scratch" && (
          <>
            <h3 className="font-display text-2xl text-petal-200">{cardTitle(category)}</h3>
            <ScratchCard key={round}>
              <MessageCard emoji={category.emoji}>{content}</MessageCard>
            </ScratchCard>
            <button type="button" onClick={() => setRound((r) => r + 1)} className="text-sm text-gold-300 underline">
              اخربش تاني
            </button>
          </>
        )}

        {category.delivery === "notification" && (
          <div className="flex gap-3 rounded-2xl bg-white p-4 text-ink shadow">
            <img src="/icons/icon-192.png" alt="" className="h-10 w-10 rounded-lg" />
            <div className="min-w-0 text-start">
              <p className="text-sm font-bold">
                صباح الخير يا {RECEIVER_NAME} {category.emoji}
              </p>
              <p className="text-sm text-stone-600">{item.body ?? item.url}</p>
              {item.image_path && <CardContent body={null} url={null} meta={null} imagePath={item.image_path} />}
            </div>
          </div>
        )}

        {category.delivery === "banner" && (
          <QuoteBanner banner={{ body: item.body, emoji: category.emoji, image_path: item.image_path }} />
        )}

        <p className="text-center text-xs text-petal-100/50">المعاينة مش بتتحسب ولا بتوصل لـ{RECEIVER_NAME}.</p>
      </div>
    </div>
  );
}
