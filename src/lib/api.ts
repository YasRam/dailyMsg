import { supabase } from "./supabase";

export type Role = "sender" | "receiver";
export type RevealKind = "daily" | "bonus";

export interface Profile {
  id: string;
  display_name: string;
  role: Role;
}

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
  not_found: "الكارت ده مش موجود.",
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

  async listMessages(): Promise<MessageRow[]> {
    const { data, error } = await supabase
      .from("messages")
      .select("id, body, scheduled_for, is_fallback, created_at, reveals(id, kind, reveal_date, opened_at)")
      .order("created_at", { ascending: true });
    if (error) throw error;
    return (data ?? []).map(({ reveals, ...row }) => ({
      ...row,
      // one-to-one relation: PostgREST may return an object or an array
      reveal: (Array.isArray(reveals) ? reveals[0] : reveals) ?? null,
    })) as MessageRow[];
  },

  async saveMessage(input: { id?: number; body: string; scheduled_for: string | null }) {
    const { id, ...values } = input;
    const query = id
      ? supabase.from("messages").update(values).eq("id", id)
      : supabase.from("messages").insert(values);
    const { error } = await query;
    if (error) throw error;
  },

  async deleteMessage(id: number) {
    const { error } = await supabase.from("messages").delete().eq("id", id);
    if (error) throw error;
  },
};

/** Fire-and-forget push to the other user. */
export function notify(event: "message_opened" | "bonus_granted", extra?: Record<string, unknown>) {
  supabase.functions.invoke("push", { body: { event, ...extra } }).catch(() => undefined);
}
