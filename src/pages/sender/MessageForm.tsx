import { useState, type FormEvent } from "react";
import { cairoDate } from "../../lib/date";

interface MessageFormProps {
  initial?: { body: string; scheduled_for: string | null };
  submitLabel: string;
  busy?: boolean;
  onSubmit: (values: { body: string; scheduled_for: string | null }) => void;
  onCancel?: () => void;
}

export function MessageForm({ initial, submitLabel, busy, onSubmit, onCancel }: MessageFormProps) {
  const [body, setBody] = useState(initial?.body ?? "");
  const [date, setDate] = useState(initial?.scheduled_for ?? "");

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = body.trim();
    if (!trimmed) return;
    onSubmit({ body: trimmed, scheduled_for: date || null });
    if (!initial) {
      setBody("");
      setDate("");
    }
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <textarea
        required
        rows={3}
        maxLength={2000}
        placeholder="اكتب الرسالة…"
        value={body}
        onChange={(e) => setBody(e.target.value)}
        className="resize-y rounded-2xl border border-stone-200 bg-white px-4 py-3 leading-relaxed outline-none focus:border-brand-500"
      />
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm text-stone-500">
          تاريخ (اختياري)
          <input
            type="date"
            min={cairoDate()}
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="rounded-xl border border-stone-200 bg-white px-3 py-2 outline-none focus:border-brand-500"
          />
        </label>
        {date && (
          <button type="button" onClick={() => setDate("")} className="text-xs text-stone-400 underline">
            شيل التاريخ
          </button>
        )}
        <div className="ms-auto flex gap-2">
          {onCancel && (
            <button type="button" onClick={onCancel} className="rounded-xl px-4 py-2 text-sm text-stone-500 hover:bg-stone-100">
              إلغاء
            </button>
          )}
          <button
            disabled={busy || !body.trim()}
            className="rounded-xl bg-brand-600 px-5 py-2 text-sm font-bold text-white transition hover:bg-brand-700 disabled:opacity-50"
          >
            {submitLabel}
          </button>
        </div>
      </div>
      <p className="text-xs text-stone-400">
        من غير تاريخ ← تدخل الطابور وتظهر في أول يوم فاضي. بتاريخ ← تظهر في يومها.
      </p>
    </form>
  );
}
