import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { api, errorText, notify, type Comment } from "../lib/api";
import { formatDateTime } from "../lib/date";
import { CommentBody, commentPreview } from "./CommentBody";

const QUICK = ["❤️", "🥹", "😍", "😂", "🔥", "🤍"];

interface CommentBoxProps {
  revealId: number;
  categoryName: string;
  initial: Comment[];
}

export function CommentBox({ revealId, categoryName, initial }: CommentBoxProps) {
  const queryClient = useQueryClient();
  const [comments, setComments] = useState(initial);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);

  const send = async (body: string) => {
    const trimmed = body.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    try {
      const comment = await api.addComment(revealId, trimmed);
      setComments((prev) => [...prev, comment]);
      setText("");
      notify("comment_added", { category: categoryName, body: commentPreview(trimmed), reveal_id: revealId });
      queryClient.invalidateQueries({ queryKey: ["archive"] });
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusy(false);
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    send(text);
  };

  return (
    <div className="flex w-full flex-col gap-3 border-t border-brand-50 pt-4 text-start">
      {comments.length > 0 && (
        <ul className="flex flex-col gap-2">
          {comments.map((c) => (
            <li key={c.id} className="animate-rise rounded-2xl rounded-tr-sm bg-brand-50 px-4 py-2">
              {c.author_name && <p className="text-[11px] font-bold text-brand-700">{c.author_name}</p>}
              <CommentBody body={c.body} />
              <time className="text-[11px] text-stone-400" dateTime={c.created_at}>
                {formatDateTime(c.created_at)}
              </time>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap justify-center gap-2">
        {QUICK.map((emoji) => (
          <button
            key={emoji}
            type="button"
            disabled={busy}
            onClick={() => send(emoji)}
            className="rounded-full border border-brand-100 bg-white px-3 py-1 text-xl transition hover:scale-110 hover:bg-brand-50 active:animate-pop disabled:opacity-50"
            aria-label={`رد بـ ${emoji}`}
          >
            {emoji}
          </button>
        ))}
      </div>

      <form onSubmit={submit} className="flex gap-2">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={1000}
          placeholder="اكتبي كومنت… أو حطي لينك أغنية 🎵"
          className="min-w-0 flex-1 rounded-2xl border border-stone-200 bg-white px-4 py-2 outline-none placeholder:text-stone-400 focus:border-brand-500"
        />
        <button
          disabled={busy || !text.trim()}
          className="rounded-2xl bg-brand-600 px-4 py-2 font-bold text-white transition hover:bg-brand-700 active:scale-95 disabled:opacity-40"
        >
          ابعتي
        </button>
      </form>
    </div>
  );
}
