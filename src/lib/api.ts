import { supabase } from "./supabase";

export type Role = "sender" | "receiver";
export type RevealKind = "daily" | "bonus";

export interface Card {
  id: number;
  kind: RevealKind;
  reveal_date: string;
  opened_at: string | null;
  body: string | null;
  is_fallback: boolean;
}

export interface TodayState {
  daily: Card;
  bonus_pending: Card | null;
  bonus_available: number;
}

export interface QueueStats {
  for_date: string;
  ready: number;
  undated: number;
  unused_bonus: number;
  today_opened: boolean;
}

export interface MessageRow {
  id: number;
  body: string;
  scheduled_for: string | null;
  is_fallback: boolean;
  created_at: string;
  reveal: Pick<Card, "id" | "kind" | "reveal_date" | "opened_at"> | null;
}

const ERROR_MESSAGES: Record<string, string> = {
  no_messages: "مفيش رسايل من غير تاريخ كفاية في الطابور.",
  no_bonus: "مفيش رسالة زيادة متاحة دلوقتي.",
  forbidden: "مش مسموح لك تعمل ده.",
  not_found: "مش موجود.",
  locked: "الرسالة دي اتفتحت خلاص، مينفعش تتعدّل أو تتمسح.",
};

export function errorText(error: unknown): string {
  const message = (error as { message?: string })?.message ?? "";
  return ERROR_MESSAGES[message] ?? "حصلت مشكلة، جرّب تاني.";
}

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw error;
  return data as T;
}

export const api = {
  // receiver
  getToday: () => rpc<TodayState>("get_today"),
  openReveal: (id: number) =>
    rpc<Card & { first_open: boolean }>("open_reveal", { p_reveal_id: id }),
  claimBonus: () => rpc<Card>("claim_bonus"),
  getArchive: () => rpc<Card[]>("get_archive"),

  // sender
  queueStats: (date?: string) => rpc<QueueStats>("queue_stats", { p_date: date ?? null }),
  grantBonus: () => rpc<{ unused_bonus: number }>("grant_bonus"),

  listMessages: () => rpc<MessageRow[]>("list_messages"),
  saveMessage: (input: { id?: number; body: string; scheduled_for: string | null }) =>
    rpc<number>("save_message", {
      p_id: input.id ?? null,
      p_body: input.body,
      p_scheduled_for: input.scheduled_for,
    }),
  deleteMessage: (id: number) => rpc<void>("delete_message", { p_id: id }),
};

/** Fire-and-forget push to the other user. */
export function notify(event: "message_opened" | "bonus_granted", extra?: Record<string, unknown>) {
  supabase.functions.invoke("push", { body: { event, ...extra } }).catch(() => undefined);
}
