import { supabase } from "./supabase";

export type Role = "sender" | "receiver";
export type Delivery = "scratch" | "notification" | "banner";
export type RevealKind = "daily" | "bonus";

export interface CategoryRef {
  id: number;
  name: string;
  emoji: string;
  delivery: Delivery;
  card_title?: string | null;
}

/** Title above a card on the receiver's page (custom, or "<emoji> <name> النهارده"). */
export const cardTitle = (c: CategoryRef) => c.card_title?.trim() || `${c.emoji} ${c.name} النهارده`;

export interface Comment {
  id: number;
  author: Role;
  author_id?: string;
  author_name?: string;
  body: string;
  created_at: string;
}

export interface Person {
  id: string;
  name: string;
}

export interface WhoAmI {
  me: Person & { code: string };
  partner: Person | null;
  pair_id: number | null;
  incoming: { id: number; from: Person; created_at: string }[];
  outgoing: { id: number; to: Person; created_at: string }[];
}

export interface ItemMeta {
  title?: string;
  thumbnail?: string;
}

export interface Card {
  id: number;
  kind: RevealKind;
  reveal_date: string;
  opened_at: string | null;
  category: CategoryRef;
  body: string | null;
  url: string | null;
  meta: ItemMeta | null;
  image_path: string | null;
  is_fallback: boolean;
  favorite?: boolean;
  /** accounts version: who sent it */
  from_me?: boolean;
  from?: Person;
  comments: Comment[];
}

export interface EventOccurrence {
  id: number;
  title: string;
  emoji: string;
  event_date: string;
  yearly: boolean;
  remind_days: number;
  next_date: string;
  days_left: number;
  years: number | null;
}

export interface EventRow {
  id: number;
  title: string;
  emoji: string;
  event_date: string;
  yearly: boolean;
  remind_days: number;
}

export interface TodayState {
  /** today's morning sentences (already delivered as a notification) */
  morning: Card[];
  cards: Card[];
  /** the last day's opened cards, shown until today's cards are released */
  previous?: Card[];
  bonus_pending: Card[];
  bonus_available: { category_id: number; name: string; emoji: string; count: number }[];
  banner: Banner | null;
  events: EventOccurrence[];
}

export interface Banner {
  body: string | null;
  emoji: string;
  image_path: string | null;
}

export interface ArchiveDay {
  date: string;
  banner: Banner | null;
  items: Card[];
}

export interface Category extends CategoryRef {
  fallback_text: string | null;
  /** "HH:MM" Cairo time the category's card appears */
  release_time: string;
  sort_order: number;
  is_active: boolean;
  ready_tomorrow: number;
  undated: number;
  unused_bonus: number;
  today_opened: boolean;
}

export interface Item {
  id: number;
  category_id: number;
  body: string | null;
  url: string | null;
  meta: ItemMeta;
  image_path: string | null;
  position: number | null;
  scheduled_for: string | null;
  is_fallback: boolean;
  created_at: string;
  reveal: {
    id: number;
    kind: RevealKind;
    reveal_date: string;
    opened_at: string | null;
    comments: Comment[];
  } | null;
}

export interface NewItem {
  body: string | null;
  url: string | null;
  meta?: ItemMeta;
  image_path?: string | null;
  scheduled_for: string | null;
}

const ERROR_MESSAGES: Record<string, string> = {
  no_messages: "مفيش حاجات من غير تاريخ كفاية في القسم ده.",
  no_bonus: "مفيش حاجة زيادة متاحة دلوقتي.",
  forbidden: "مينفعش.",
  not_found: "مش موجود.",
  locked: "دي اتفتحت خلاص، مينفعش تتعدّل (بس ممكن تتمسح).",
  code_not_found: "الكود ده مش موجود، اتأكد منه.",
  own_code: "ده الكود بتاعك 😄",
  already_paired: "انت مربوط بحد خلاص. فك الربط الأول.",
  partner_paired: "الشخص ده مربوط بحد تاني.",
  invite_not_found: "اللينك ده اتستخدم أو اتلغى.",
  own_invite: "ده لينك الدعوة بتاعك 😄",
  request_not_found: "الطلب ده مش موجود.",
  not_paired: "لازم تتربط بحد الأول.",
  not_authenticated: "سجّل دخول الأول.",
  "Invalid login credentials": "الإيميل أو الباسورد غلط.",
  "User already registered": "الإيميل ده عنده حساب. سجّل دخول.",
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
  // what I received
  getToday: () => rpc<TodayState>("get_today"),
  openReveal: (id: number) => rpc<Card & { first_open: boolean }>("open_reveal", { p_reveal_id: id }),
  claimBonus: (categoryId: number) => rpc<Card>("claim_bonus", { p_category_id: categoryId }),
  addComment: (revealId: number, body: string) =>
    rpc<Comment>("add_comment", { p_reveal_id: revealId, p_body: body }),
  getArchive: () => rpc<ArchiveDay[]>("get_archive"),
  setFavorite: (revealId: number, on: boolean) =>
    rpc<boolean>("set_favorite", { p_reveal_id: revealId, p_on: on }),

  // sender
  listCategories: () => rpc<Category[]>("list_categories"),
  saveCategory: (c: {
    id?: number;
    name: string;
    emoji: string;
    delivery: Delivery;
    fallback_text: string | null;
    card_title: string | null;
    release_time: string;
    is_active: boolean;
  }) =>
    rpc<number>("save_category", {
      p_id: c.id ?? null,
      p_name: c.name,
      p_emoji: c.emoji,
      p_delivery: c.delivery,
      p_fallback_text: c.fallback_text,
      p_is_active: c.is_active,
      p_card_title: c.card_title,
      p_release_time: c.release_time,
    }),
  listItems: () => rpc<Item[]>("list_items"),
  addItems: (categoryId: number, items: NewItem[]) =>
    rpc<number>("add_items", { p_category_id: categoryId, p_items: items }),
  saveItem: (i: {
    id: number;
    body: string | null;
    url: string | null;
    meta?: ItemMeta;
    image_path: string | null;
    scheduled_for: string | null;
  }) =>
    rpc<number>("save_item", {
      p_id: i.id,
      p_body: i.body,
      p_url: i.url,
      p_meta: i.meta ?? null,
      p_scheduled_for: i.scheduled_for,
      p_image_path: i.image_path,
    }),
  deleteItem: (id: number) => rpc<void>("delete_item", { p_id: id }),
  deleteCategory: (id: number) => rpc<void>("delete_category", { p_id: id }),
  relockItem: (id: number) => rpc<void>("relock_item", { p_item_id: id }),
  showNow: (id: number) =>
    rpc<{ reveal_id: number; delivery: Delivery; category: string }>("show_now", { p_item_id: id }),
  reorderItems: (categoryId: number, ids: number[]) =>
    rpc<void>("reorder_items", { p_category_id: categoryId, p_ids: ids }),
  grantBonus: (categoryId: number) => rpc<{ unused_bonus: number }>("grant_bonus", { p_category_id: categoryId }),
  listEvents: () => rpc<{ upcoming: EventOccurrence[]; all: EventRow[] }>("list_events"),
  saveEvent: (e: { id?: number; title: string; emoji: string; event_date: string; yearly: boolean; remind_days: number }) =>
    rpc<number>("save_event", {
      p_id: e.id ?? null,
      p_title: e.title,
      p_emoji: e.emoji,
      p_event_date: e.event_date,
      p_yearly: e.yearly,
      p_remind_days: e.remind_days,
    }),
  deleteEvent: (id: number) => rpc<void>("delete_event", { p_id: id }),

  // account & linking
  whoami: () => rpc<WhoAmI>("whoami"),
  updateProfile: (name: string) => rpc<void>("update_profile", { p_name: name }),
  requestByCode: (code: string) => rpc<{ request_id?: number; to?: Person; accepted?: boolean }>("request_by_code", { p_code: code }),
  inviteLinkToken: () => rpc<string>("invite_link_token"),
  inviteInfo: (token: string) => rpc<{ from: Person; available: boolean } | null>("invite_info", { p_token: token }),
  acceptInvite: (token: string) => rpc<{ partner: Person }>("accept_invite", { p_token: token }),
  respondRequest: (id: number, accept: boolean) => rpc<{ accepted: boolean }>("respond_request", { p_id: id, p_accept: accept }),
  cancelRequest: (id: number) => rpc<void>("cancel_request", { p_id: id }),
  unlink: (deleteMemories: boolean) => rpc<void>("unlink", { p_delete_memories: deleteMemories }),
  deleteOldMemories: () => rpc<void>("delete_old_memories"),
};

type PushEvent =
  | "message_opened" | "comment_added" | "bonus_granted" | "shown_now" | "pair_request" | "pair_accepted";

/** Fire-and-forget push to the other person (the function works out who that is). */
export function notify(event: PushEvent, extra?: Record<string, unknown>) {
  supabase.functions.invoke("couples-push", { body: { event, ...extra } }).catch(() => undefined);
}
