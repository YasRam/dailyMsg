-- =====================================================================
--  Daily Messages — schema, security and business logic
--  Two users only: one "sender" and one "receiver".
--  All "today" calculations use Africa/Cairo.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------
create type public.user_role   as enum ('sender', 'receiver');
create type public.reveal_kind as enum ('daily', 'bonus');

-- ---------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------
create table public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  display_name text not null,
  role         public.user_role not null unique   -- exactly one sender + one receiver
);

create table public.messages (
  id            bigint generated always as identity primary key,
  body          text not null check (char_length(body) between 1 and 2000),
  scheduled_for date,                               -- null = goes to the general queue
  is_fallback   boolean not null default false,     -- auto "صباح الخير" when the queue is empty
  created_by    uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at    timestamptz not null default now()
);
create index messages_scheduled_for_idx on public.messages (scheduled_for);

-- A reveal = a message assigned to the receiver on a given day.
create table public.reveals (
  id          bigint generated always as identity primary key,
  message_id  bigint not null unique references public.messages (id) on delete cascade,
  kind        public.reveal_kind not null,
  reveal_date date not null,
  opened_at   timestamptz,                          -- set on first scratch
  created_at  timestamptz not null default now()
);
-- Only one daily card per day (bonus cards are unlimited, gated by grants).
create unique index reveals_one_daily_per_day
  on public.reveals (reveal_date) where kind = 'daily';
create index reveals_unopened_idx on public.reveals (kind, reveal_date) where opened_at is null;

-- The sender manually unlocks an extra card.
create table public.bonus_grants (
  id         bigint generated always as identity primary key,
  granted_by uuid references public.profiles (id) on delete set null default auth.uid(),
  granted_at timestamptz not null default now(),
  used_at    timestamptz,
  reveal_id  bigint unique references public.reveals (id) on delete set null
);

create table public.push_subscriptions (
  id         bigint generated always as identity primary key,
  user_id    uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  endpoint   text not null unique,
  p256dh     text not null,
  auth       text not null,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Helpers (used by RLS policies → callable by authenticated)
-- ---------------------------------------------------------------------
create or replace function public.my_role()
returns public.user_role
language sql stable security definer set search_path = ''
as $$ select role from public.profiles where id = auth.uid() $$;

create or replace function public.cairo_today()
returns date
language sql stable set search_path = ''
as $$ select (now() at time zone 'Africa/Cairo')::date $$;

create or replace function public.is_message_opened(p_message_id bigint)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.reveals r
    where r.message_id = p_message_id and r.opened_at is not null
  )
$$;

-- ---------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------
alter table public.profiles           enable row level security;
alter table public.messages           enable row level security;
alter table public.reveals            enable row level security;
alter table public.bonus_grants       enable row level security;
alter table public.push_subscriptions enable row level security;

create policy "profiles: read" on public.profiles
  for select to authenticated using (true);

-- Receiver has NO direct access to messages → can't peek before scratching.
create policy "messages: sender read" on public.messages
  for select to authenticated
  using ((select public.my_role()) = 'sender');

create policy "messages: sender insert" on public.messages
  for insert to authenticated
  with check ((select public.my_role()) = 'sender' and not is_fallback);

create policy "messages: sender update unopened" on public.messages
  for update to authenticated
  using ((select public.my_role()) = 'sender' and not is_fallback and not public.is_message_opened(id))
  with check ((select public.my_role()) = 'sender' and not is_fallback);

create policy "messages: sender delete unopened" on public.messages
  for delete to authenticated
  using ((select public.my_role()) = 'sender' and not public.is_message_opened(id));

create policy "reveals: sender read" on public.reveals
  for select to authenticated
  using ((select public.my_role()) = 'sender');

create policy "bonus_grants: sender read" on public.bonus_grants
  for select to authenticated
  using ((select public.my_role()) = 'sender');

create policy "push_subscriptions: own rows" on public.push_subscriptions
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------
-- Internal functions (not exposed to clients)
-- ---------------------------------------------------------------------

-- Next message to show: overdue/today dated messages first (oldest date first),
-- then the undated queue (FIFO).
create or replace function public.next_message_id(p_include_dated boolean)
returns bigint
language sql volatile security definer set search_path = ''
as $$
  select m.id
  from public.messages m
  where not m.is_fallback
    and not exists (select 1 from public.reveals r where r.message_id = m.id)
    and (
      m.scheduled_for is null
      or (p_include_dated and m.scheduled_for <= public.cairo_today())
    )
  order by m.scheduled_for nulls last, m.created_at, m.id
  limit 1
  for update of m skip locked
$$;

create or replace function public.create_fallback_message()
returns bigint
language sql volatile security definer set search_path = ''
as $$
  insert into public.messages (body, is_fallback, created_by)
  values ('صباح الخير ☀️ يومك يبقى حلو زيك', true, null)
  returning id
$$;

-- Body is only included once the card has been opened.
create or replace function public.reveal_json(p_reveal public.reveals)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'id',          p_reveal.id,
    'kind',        p_reveal.kind,
    'reveal_date', p_reveal.reveal_date,
    'opened_at',   p_reveal.opened_at,
    'body',        case when p_reveal.opened_at is not null then m.body end,
    'is_fallback', m.is_fallback
  )
  from public.messages m
  where m.id = p_reveal.message_id
$$;

-- ---------------------------------------------------------------------
-- Receiver RPCs
-- ---------------------------------------------------------------------

-- Returns today's daily card (creating it if needed) + bonus state.
-- Rules:
--   * One daily card per Cairo day.
--   * An unopened card from a previous day is carried over to today.
--   * If the queue is empty → fallback "صباح الخير".
--   * An unopened fallback is upgraded if the sender adds a real message later.
create or replace function public.get_today()
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_today           date := public.cairo_today();
  v_reveal          public.reveals;
  v_bonus_pending   public.reveals;
  v_msg_id          bigint;
  v_old_msg_id      bigint;
  v_made_fallback   boolean := false;
  v_bonus_available int;
begin
  if public.my_role() is distinct from 'receiver' then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  -- 1) today's card
  select * into v_reveal
  from public.reveals
  where kind = 'daily' and reveal_date = v_today;

  -- 2) carry over the oldest unopened card
  if v_reveal.id is null then
    update public.reveals
       set reveal_date = v_today
     where id = (
       select id from public.reveals
       where kind = 'daily' and opened_at is null
       order by reveal_date
       limit 1
       for update skip locked
     )
    returning * into v_reveal;
  end if;

  if v_reveal.id is null then
    -- 3) brand-new card
    v_msg_id := public.next_message_id(true);
    if v_msg_id is null then
      v_msg_id := public.create_fallback_message();
      v_made_fallback := true;
    end if;

    insert into public.reveals (message_id, kind, reveal_date)
    values (v_msg_id, 'daily', v_today)
    on conflict (reveal_date) where kind = 'daily' do nothing
    returning * into v_reveal;

    if v_reveal.id is null then
      -- a concurrent request created it first
      if v_made_fallback then
        delete from public.messages where id = v_msg_id;
      end if;
      select * into v_reveal
      from public.reveals
      where kind = 'daily' and reveal_date = v_today;
    end if;

  elsif v_reveal.opened_at is null
        and (select is_fallback from public.messages where id = v_reveal.message_id) then
    -- 4) upgrade an unopened fallback if a real message is available now
    v_msg_id := public.next_message_id(true);
    if v_msg_id is not null then
      v_old_msg_id := v_reveal.message_id;
      update public.reveals set message_id = v_msg_id
       where id = v_reveal.id
      returning * into v_reveal;
      delete from public.messages where id = v_old_msg_id;
    end if;
  end if;

  -- bonus state
  select * into v_bonus_pending
  from public.reveals
  where kind = 'bonus' and opened_at is null
  order by id
  limit 1;

  select count(*) into v_bonus_available
  from public.bonus_grants
  where used_at is null;

  return jsonb_build_object(
    'daily',           public.reveal_json(v_reveal),
    'bonus_pending',   case when v_bonus_pending.id is null then null
                            else public.reveal_json(v_bonus_pending) end,
    'bonus_available', v_bonus_available
  );
end
$$;

-- Called on the first scratch: marks the card opened and returns the body.
create or replace function public.open_reveal(p_reveal_id bigint)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_reveal public.reveals;
  v_first  boolean;
begin
  if public.my_role() is distinct from 'receiver' then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select * into v_reveal from public.reveals where id = p_reveal_id for update;
  if v_reveal.id is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v_reveal.reveal_date > public.cairo_today() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  v_first := v_reveal.opened_at is null;
  if v_first then
    update public.reveals set opened_at = now()
     where id = p_reveal_id
    returning * into v_reveal;
  end if;

  return public.reveal_json(v_reveal) || jsonb_build_object('first_open', v_first);
end
$$;

-- Uses one bonus grant → assigns an undated message as an extra card.
create or replace function public.claim_bonus()
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_reveal public.reveals;
  v_grant  public.bonus_grants;
  v_msg_id bigint;
begin
  if public.my_role() is distinct from 'receiver' then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  -- already claimed but not scratched yet
  select * into v_reveal
  from public.reveals
  where kind = 'bonus' and opened_at is null
  order by id limit 1;
  if v_reveal.id is not null then
    return public.reveal_json(v_reveal);
  end if;

  select * into v_grant
  from public.bonus_grants
  where used_at is null
  order by id limit 1
  for update skip locked;
  if v_grant.id is null then
    raise exception 'no_bonus' using errcode = 'P0001';
  end if;

  -- bonus never steals a dated message
  v_msg_id := public.next_message_id(false);
  if v_msg_id is null then
    raise exception 'no_messages' using errcode = 'P0001';
  end if;

  insert into public.reveals (message_id, kind, reveal_date)
  values (v_msg_id, 'bonus', public.cairo_today())
  returning * into v_reveal;

  update public.bonus_grants
     set used_at = now(), reveal_id = v_reveal.id
   where id = v_grant.id;

  return public.reveal_json(v_reveal);
end
$$;

create or replace function public.get_archive()
returns setof jsonb
language sql stable security definer set search_path = ''
as $$
  select public.reveal_json(r)
  from public.reveals r
  where r.opened_at is not null
    and public.my_role() = 'receiver'
  order by r.opened_at desc
$$;

-- ---------------------------------------------------------------------
-- Sender RPCs (also used by the edge function with service_role)
-- ---------------------------------------------------------------------
create or replace function public.queue_stats(p_date date default null)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_date date := coalesce(p_date, public.cairo_today() + 1);
begin
  if coalesce(auth.jwt() ->> 'role', '') <> 'service_role'
     and coalesce(current_setting('role', true), '') <> 'service_role'
     and public.my_role() is distinct from 'sender' then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'for_date', v_date,
    -- messages that can be shown on v_date (undated + dated up to that day)
    'ready', (
      select count(*) from public.messages m
      where not m.is_fallback
        and not exists (select 1 from public.reveals r where r.message_id = m.id)
        and (m.scheduled_for is null or m.scheduled_for <= v_date)
    ),
    'undated', (
      select count(*) from public.messages m
      where not m.is_fallback and m.scheduled_for is null
        and not exists (select 1 from public.reveals r where r.message_id = m.id)
    ),
    'unused_bonus', (select count(*) from public.bonus_grants where used_at is null),
    'today_opened', exists (
      select 1 from public.reveals
      where kind = 'daily' and reveal_date = public.cairo_today() and opened_at is not null
    )
  );
end
$$;

create or replace function public.grant_bonus()
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_undated int;
  v_unused  int;
begin
  if public.my_role() is distinct from 'sender' then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select count(*) into v_undated
  from public.messages m
  where not m.is_fallback and m.scheduled_for is null
    and not exists (select 1 from public.reveals r where r.message_id = m.id);

  select count(*) into v_unused from public.bonus_grants where used_at is null;

  if v_undated <= v_unused then
    raise exception 'no_messages' using errcode = 'P0001';
  end if;

  insert into public.bonus_grants default values;

  return jsonb_build_object('unused_bonus', v_unused + 1);
end
$$;

-- ---------------------------------------------------------------------
-- Function privileges (Supabase grants EXECUTE to anon by default)
-- ---------------------------------------------------------------------
revoke execute on function
  public.my_role(),
  public.cairo_today(),
  public.is_message_opened(bigint),
  public.next_message_id(boolean),
  public.create_fallback_message(),
  public.reveal_json(public.reveals),
  public.get_today(),
  public.open_reveal(bigint),
  public.claim_bonus(),
  public.get_archive(),
  public.queue_stats(date),
  public.grant_bonus()
from public, anon, authenticated;

-- used inside RLS policies
grant execute on function public.my_role(), public.cairo_today(), public.is_message_opened(bigint)
  to authenticated;

-- client API
grant execute on function
  public.get_today(),
  public.open_reveal(bigint),
  public.claim_bonus(),
  public.get_archive(),
  public.queue_stats(date),
  public.grant_bonus()
to authenticated;

grant execute on function public.queue_stats(date) to service_role;
