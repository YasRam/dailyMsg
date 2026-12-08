import { useMemo, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, errorText, notify, type MessageRow } from "../../lib/api";
import { cairoDate, formatDateTime, formatDay } from "../../lib/date";
import { FullScreenSpinner } from "../../components/Layout";
import { MessageForm } from "./MessageForm";

function groupMessages(rows: MessageRow[]) {
  const scheduled: MessageRow[] = [];
  const queue: MessageRow[] = [];
  const waiting: MessageRow[] = [];
  const sent: MessageRow[] = [];

  for (const row of rows) {
    if (row.reveal?.opened_at) sent.push(row);
    else if (row.reveal) waiting.push(row);
    else if (row.is_fallback) continue;
    else if (row.scheduled_for) scheduled.push(row);
    else queue.push(row);
  }

  scheduled.sort((a, b) => a.scheduled_for!.localeCompare(b.scheduled_for!));
  sent.sort((a, b) => b.reveal!.opened_at!.localeCompare(a.reveal!.opened_at!));
  return { scheduled, queue, waiting, sent };
}

export function Messages() {
  const queryClient = useQueryClient();
  const [editingId, setEditingId] = useState<number | null>(null);

  const messages = useQuery({ queryKey: ["messages"], queryFn: api.listMessages });
  const stats = useQuery({ queryKey: ["queue-stats"], queryFn: () => api.queueStats(cairoDate(1)) });

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["messages"] });
    queryClient.invalidateQueries({ queryKey: ["queue-stats"] });
  };

  const save = useMutation({
    mutationFn: api.saveMessage,
    onSuccess: (_data, vars) => {
      toast.success(vars.id ? "اتعدّلت ✅" : "اتضافت 💌");
      setEditingId(null);
      refresh();
    },
    onError: (error) => toast.error(errorText(error)),
  });

  const remove = useMutation({
    mutationFn: api.deleteMessage,
    onSuccess: () => {
      toast.success("اتمسحت");
      refresh();
    },
    onError: (error) => toast.error(errorText(error)),
  });

  const grant = useMutation({
    mutationFn: api.grantBonus,
    onSuccess: () => {
      toast.success("اتفعّلت رسالة زيادة 🎁");
      notify("bonus_granted");
      refresh();
    },
    onError: (error) => toast.error(errorText(error)),
  });

  const groups = useMemo(() => groupMessages(messages.data ?? []), [messages.data]);

  if (messages.isLoading) return <FullScreenSpinner />;
  if (messages.isError) return <p className="text-center text-stone-500">{errorText(messages.error)}</p>;

  const s = stats.data;
  const canGrant = s ? s.undated > s.unused_bonus : false;

  const renderItem = (row: MessageRow, meta: string, editable: boolean) => (
    <li key={row.id} className="rounded-2xl border border-stone-100 bg-white p-4 shadow-sm">
      {editingId === row.id ? (
        <MessageForm
          initial={{ body: row.body, scheduled_for: row.scheduled_for }}
          submitLabel="حفظ"
          busy={save.isPending}
          onSubmit={(values) => save.mutate({ id: row.id, ...values })}
          onCancel={() => setEditingId(null)}
        />
      ) : (
        <>
          <p className="whitespace-pre-wrap leading-relaxed">{row.body}</p>
          <div className="mt-2 flex items-center justify-between gap-2 text-xs text-stone-400">
            <span>{meta}</span>
            {editable && (
              <span className="flex gap-3">
                <button type="button" onClick={() => setEditingId(row.id)} className="hover:text-stone-700">
                  تعديل
                </button>
                <button
                  type="button"
                  onClick={() => confirm("تمسح الرسالة دي؟") && remove.mutate(row.id)}
                  className="hover:text-brand-700"
                >
                  مسح
                </button>
              </span>
            )}
          </div>
        </>
      )}
    </li>
  );

  return (
    <>
      {/* status */}
      {s && (
        <section className="grid grid-cols-3 gap-3 text-center">
          <Stat label="جاهز لبكرة" value={s.ready} warn={s.ready === 0} />
          <Stat label="في الطابور" value={s.undated} />
          <Stat label="النهارده" value={s.today_opened ? "اتفتحت 💖" : "لسه"} />
        </section>
      )}

      {/* new message */}
      <section className="rounded-3xl bg-white p-5 shadow-sm">
        <h2 className="mb-3 font-bold">رسالة جديدة ✍️</h2>
        <MessageForm submitLabel="إضافة" busy={save.isPending && editingId === null} onSubmit={(v) => save.mutate(v)} />
      </section>

      {/* bonus */}
      <section className="flex items-center justify-between gap-3 rounded-3xl border-2 border-dashed border-brand-200 bg-white p-5">
        <div>
          <h2 className="font-bold">🎁 رسالة زيادة</h2>
          <p className="text-sm text-stone-500">
            {s?.unused_bonus ? `فيه ${s.unused_bonus} مستنية تتفتح` : "تظهر للمستقبل زرار «واحدة تانية»"}
          </p>
        </div>
        <button
          type="button"
          onClick={() => grant.mutate()}
          disabled={!canGrant || grant.isPending}
          title={canGrant ? undefined : "محتاج رسايل من غير تاريخ في الطابور"}
          className="shrink-0 rounded-xl bg-brand-600 px-4 py-2 text-sm font-bold text-white transition hover:bg-brand-700 disabled:opacity-40"
        >
          فعّل واحدة
        </button>
      </section>

      <Section title="مستنية تتخربش" rows={groups.waiting}>
        {groups.waiting.map((r) =>
          renderItem(r, `${r.reveal!.kind === "bonus" ? "🎁 زيادة" : "💌"} · ${formatDay(r.reveal!.reveal_date)}`, true),
        )}
      </Section>

      <Section title="متجدولة بتاريخ" rows={groups.scheduled}>
        {groups.scheduled.map((r) => renderItem(r, `📅 ${formatDay(r.scheduled_for!)}`, true))}
      </Section>

      <Section title="الطابور (من غير تاريخ)" rows={groups.queue}>
        {groups.queue.map((r, i) => renderItem(r, `#${i + 1} في الدور`, true))}
      </Section>

      <Section title="اتفتحت" rows={groups.sent}>
        {groups.sent.map((r) =>
          renderItem(
            r,
            `${r.is_fallback ? "☀️ افتراضية" : r.reveal!.kind === "bonus" ? "🎁 زيادة" : "💌"} · اتفتحت ${formatDateTime(r.reveal!.opened_at!)}`,
            false,
          ),
        )}
      </Section>
    </>
  );
}

function Section({ title, rows, children }: { title: string; rows: MessageRow[]; children: ReactNode }) {
  if (!rows.length) return null;
  return (
    <section className="flex flex-col gap-3">
      <h2 className="font-bold text-stone-600">
        {title} <span className="text-stone-400">({rows.length})</span>
      </h2>
      <ul className="flex flex-col gap-3">{children}</ul>
    </section>
  );
}

function Stat({ label, value, warn }: { label: string; value: number | string; warn?: boolean }) {
  return (
    <div className={`rounded-2xl p-3 ${warn ? "bg-amber-50 text-amber-800" : "bg-white"} shadow-sm`}>
      <div className="text-lg font-extrabold">{value}</div>
      <div className="text-xs text-stone-500">{label}</div>
    </div>
  );
}
