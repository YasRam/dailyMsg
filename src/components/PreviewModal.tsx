import { useEffect, useState } from "react";
import type { Delivery, Item } from "../lib/api";
import { RECEIVER_NAME } from "../lib/config";
import { ScratchCard } from "./ScratchCard";
import { MessageCard } from "./MessageCard";
import { CardContent } from "./CardContent";
import { QuoteBanner } from "./QuoteBanner";

interface PreviewModalProps {
  item: Item;
  category: { name: string; emoji: string; delivery: Delivery };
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
        className="flex max-h-[90dvh] w-full max-w-md flex-col gap-4 overflow-y-auto rounded-3xl bg-[#fff7f5] p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <p className="text-sm font-bold text-stone-500">👀 معاينة — كده {RECEIVER_NAME} هتشوفها</p>
          <button type="button" onClick={onClose} className="rounded-full px-3 py-1 text-stone-500 hover:bg-stone-100">
            ✕
          </button>
        </div>

        {category.delivery === "scratch" && (
          <>
            <h3 className="text-lg font-bold text-stone-600">
              {category.emoji} {category.name} النهارده
            </h3>
            <ScratchCard key={round}>
              <MessageCard emoji={category.emoji}>{content}</MessageCard>
            </ScratchCard>
            <button type="button" onClick={() => setRound((r) => r + 1)} className="text-sm text-brand-700 underline">
              اخربش تاني
            </button>
          </>
        )}

        {category.delivery === "notification" && (
          <div className="flex gap-3 rounded-2xl bg-white p-4 shadow">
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

        <p className="text-center text-xs text-stone-400">المعاينة مش بتتحسب ولا بتوصل لـ{RECEIVER_NAME}.</p>
      </div>
    </div>
  );
}
