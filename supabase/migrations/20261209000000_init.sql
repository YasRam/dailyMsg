-- =====================================================================
--  Daily Messages — schema and business logic (no accounts)
--  Two fixed roles: the sender page (/sender) and the receiver page (/).
--  Tables are closed to the API; everything goes through RPCs.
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
create table public.messages (
  id            bigint generated always as identity primary key,
  body          text not null check (char_length(body) between 1 and 2000),
  scheduled_for date,                               -- null = general queue
  is_fallback   boolean not null default false,     -- auto "صباح الخير" when the queue is empty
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
create unique index reveals_one_daily_per_day
  on public.reveals (reveal_date) where kind = 'daily';
create index reveals_unopened_idx on public.reveals (kind, reveal_date) where opened_at is null;

-- The sender manually unlocks an extra card.
create table public.bonus_grants (
  id         bigint generated always as identity primary key,
  granted_at timestamptz not null default now(),
  used_at    timestamptz,
  reveal_id  bigint unique references public.reveals (id) on delete set null
);

create table public.push_subscriptions (
  id         bigint generated always as identity primary key,
  role       public.user_role not null,
  endpoint   text not null unique,
  p256dh     text not null,
  auth       text not null,
  created_at timestamptz not null default now()
);
create index push_subscriptions_role_idx on public.push_subscriptions (role);

-- Closed to the Data API: RLS on, no policies, no grants.
alter table public.messages           enable row level security;
alter table public.reveals            enable row level security;
alter table public.bonus_grants       enable row level security;
alter table public.push_subscriptions enable row level security;
revoke all on public.messages, public.reveals, public.bonus_grants, public.push_subscriptions
  from anon, authenticated;

-- ---------------------------------------------------------------------
-- Internal helpers
-- ---------------------------------------------------------------------
create or replace function public.cairo_today()
returns date
language sql stable set search_path = ''
as $$ select (now() at time zone 'Africa/Cairo')::date $$;

-- Overdue/today dated messages first (oldest date first), then the undated queue (FIFO).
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
  insert into public.messages (body, is_fallback)
  values ('صباح الخير ☀️ يومك يبقى حلو زيك', true)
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
-- Receiver RPCs
-- ---------------------------------------------------------------------

-- Today's card (created if needed) + bonus state.
--   * One daily card per Cairo day.
--   * An unopened card from a previous day is carried over to today.
--   * Empty queue → fallback "صباح الخير".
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

-- First scratch: marks the card opened and returns the body.
create or replace function public.open_reveal(p_reveal_id bigint)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_reveal public.reveals;
  v_first  boolean;
begin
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

  -- bonus never takes a dated message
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
  order by r.opened_at desc
$$;

-- ---------------------------------------------------------------------
-- Sender RPCs
-- ---------------------------------------------------------------------
create or replace function public.list_messages()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id',            m.id,
      'body',          m.body,
      'scheduled_for', m.scheduled_for,
      'is_fallback',   m.is_fallback,
      'created_at',    m.created_at,
      'reveal', case when r.id is null then null else jsonb_build_object(
        'id', r.id, 'kind', r.kind, 'reveal_date', r.reveal_date, 'opened_at', r.opened_at
      ) end
    ) order by m.created_at, m.id
  ), '[]'::jsonb)
  from public.messages m
  left join public.reveals r on r.message_id = m.id
$$;

-- Insert (p_id null) or update an unopened message.
create or replace function public.save_message(p_id bigint, p_body text, p_scheduled_for date)
returns bigint
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_id bigint;
begin
  if p_id is null then
    insert into public.messages (body, scheduled_for)
    values (btrim(p_body), p_scheduled_for)
    returning id into v_id;
    return v_id;
  end if;

  if public.is_message_opened(p_id) then
    raise exception 'locked' using errcode = 'P0001';
  end if;

  update public.messages
     set body = btrim(p_body), scheduled_for = p_scheduled_for
   where id = p_id and not is_fallback
  returning id into v_id;

  if v_id is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  return v_id;
end
$$;

create or replace function public.delete_message(p_id bigint)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if public.is_message_opened(p_id) then
    raise exception 'locked' using errcode = 'P0001';
  end if;
  delete from public.messages where id = p_id;
end
$$;

create or replace function public.queue_stats(p_date date default null)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'for_date', coalesce(p_date, public.cairo_today() + 1),
    -- messages that can be shown on that date (undated + dated up to that day)
    'ready', (
      select count(*) from public.messages m
      where not m.is_fallback
        and not exists (select 1 from public.reveals r where r.message_id = m.id)
        and (m.scheduled_for is null or m.scheduled_for <= coalesce(p_date, public.cairo_today() + 1))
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
  )
$$;

create or replace function public.grant_bonus()
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_undated int;
  v_unused  int;
begin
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
-- Push subscriptions (one row per device; role = which page subscribed)
-- ---------------------------------------------------------------------
create or replace function public.save_push_subscription(
  p_role public.user_role, p_endpoint text, p_p256dh text, p_auth text
)
returns void
language sql volatile security definer set search_path = ''
as $$
  insert into public.push_subscriptions (role, endpoint, p256dh, auth)
  values (p_role, p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update
    set role = excluded.role, p256dh = excluded.p256dh, auth = excluded.auth
$$;

create or replace function public.delete_push_subscription(p_endpoint text)
returns void
language sql volatile security definer set search_path = ''
as $$ delete from public.push_subscriptions where endpoint = p_endpoint $$;

-- ---------------------------------------------------------------------
-- Function privileges
-- ---------------------------------------------------------------------
revoke execute on function
  public.cairo_today(),
  public.next_message_id(boolean),
  public.create_fallback_message(),
  public.reveal_json(public.reveals),
  public.is_message_opened(bigint)
from public, anon, authenticated;

grant execute on function
  public.get_today(),
  public.open_reveal(bigint),
  public.claim_bonus(),
  public.get_archive(),
  public.list_messages(),
  public.save_message(bigint, text, date),
  public.delete_message(bigint),
  public.queue_stats(date),
  public.grant_bonus(),
  public.save_push_subscription(public.user_role, text, text, text),
  public.delete_push_subscription(text)
to anon, authenticated, service_role;
