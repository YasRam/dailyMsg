-- =====================================================================
--  v2: categories (message / song / film / morning sentence / quote ...),
--      comments, important dates (events) with countdown + reminders.
--  Forward migration: keeps existing messages as the "رسالة" category.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Categories — the sender can add more at any time
--   delivery = scratch       → a daily card she scratches in the app
--            = notification  → sent as the morning push text
--            = banner        → a sentence always shown at the top (rotates daily)
-- ---------------------------------------------------------------------
create type public.delivery_kind as enum ('scratch', 'notification', 'banner');

create table public.categories (
  id            bigint generated always as identity primary key,
  name          text not null check (char_length(name) between 1 and 40),
  emoji         text not null default '💌',
  delivery      public.delivery_kind not null default 'scratch',
  fallback_text text,                     -- shown when the queue is empty (null = skip the day)
  sort_order    int not null default 0,
  is_active     boolean not null default true,
  created_at    timestamptz not null default now()
);

insert into public.categories (name, emoji, delivery, fallback_text, sort_order) values
  ('رسالة',       '💌', 'scratch',      'صباح الخير يا سارة ☀️ يومك يبقى حلو زيك', 10),
  ('أغنية',       '🎵', 'scratch',      null, 20),
  ('فيلم',        '🎬', 'scratch',      null, 30),
  ('جملة الصبح',  '🔔', 'notification', null, 40),
  ('جملة لسارة',  '✨', 'banner',       null, 50);

-- ---------------------------------------------------------------------
-- messages → items (+ category, url, meta)
-- ---------------------------------------------------------------------
alter table public.messages rename to items;
alter index public.messages_scheduled_for_idx rename to items_scheduled_for_idx;

alter table public.items
  add column category_id bigint references public.categories (id) on delete cascade,
  add column url  text check (url is null or char_length(url) <= 500),
  add column meta jsonb not null default '{}'::jsonb;

update public.items
   set category_id = (select id from public.categories where sort_order = 10);
alter table public.items alter column category_id set not null;
alter table public.items alter column body drop not null;
alter table public.items add constraint items_has_content check (body is not null or url is not null);
create index items_category_idx on public.items (category_id);

-- reveals: per category, one daily card per day per category
alter table public.reveals rename column message_id to item_id;
alter table public.reveals add column category_id bigint references public.categories (id) on delete cascade;
update public.reveals r set category_id = i.category_id from public.items i where i.id = r.item_id;
alter table public.reveals alter column category_id set not null;
drop index public.reveals_one_daily_per_day;
create unique index reveals_one_daily_per_category_day
  on public.reveals (category_id, reveal_date) where kind = 'daily';

-- bonus grants belong to a category
alter table public.bonus_grants add column category_id bigint references public.categories (id) on delete cascade;
update public.bonus_grants set category_id = (select id from public.categories where sort_order = 10);
alter table public.bonus_grants alter column category_id set not null;

-- ---------------------------------------------------------------------
-- Comments (Sara on an opened card; author kept for future replies)
-- ---------------------------------------------------------------------
create table public.comments (
  id         bigint generated always as identity primary key,
  reveal_id  bigint not null references public.reveals (id) on delete cascade,
  author     public.user_role not null default 'receiver',
  body       text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index comments_reveal_idx on public.comments (reveal_id);

-- ---------------------------------------------------------------------
-- Important dates
-- ---------------------------------------------------------------------
create table public.events (
  id         bigint generated always as identity primary key,
  title      text not null check (char_length(title) between 1 and 80),
  emoji      text not null default '📅',
  event_date date not null,
  yearly     boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.categories enable row level security;
alter table public.comments   enable row level security;
alter table public.events     enable row level security;
revoke all on public.categories, public.items, public.comments, public.events
  from anon, authenticated;

-- ---------------------------------------------------------------------
-- Drop v1 functions (signatures changed)
-- ---------------------------------------------------------------------
drop function if exists
  public.next_message_id(boolean),
  public.create_fallback_message(),
  public.reveal_json(public.reveals),
  public.is_message_opened(bigint),
  public.get_today(),
  public.open_reveal(bigint),
  public.claim_bonus(),
  public.get_archive(),
  public.list_messages(),
  public.save_message(bigint, text, date),
  public.delete_message(bigint),
  public.queue_stats(date),
  public.grant_bonus();

-- ---------------------------------------------------------------------
-- Internal helpers
-- ---------------------------------------------------------------------

-- Next item of a category: overdue/today dated first, then the undated queue (FIFO).
create or replace function public.next_item_id(p_category_id bigint, p_include_dated boolean)
returns bigint
language sql volatile security definer set search_path = ''
as $$
  select i.id
  from public.items i
  where i.category_id = p_category_id
    and not i.is_fallback
    and not exists (select 1 from public.reveals r where r.item_id = i.id)
    and (
      i.scheduled_for is null
      or (p_include_dated and i.scheduled_for <= public.cairo_today())
    )
  order by i.scheduled_for nulls last, i.created_at, i.id
  limit 1
  for update of i skip locked
$$;

create or replace function public.create_fallback_item(p_category_id bigint)
returns bigint
language sql volatile security definer set search_path = ''
as $$
  insert into public.items (category_id, body, is_fallback)
  select c.id, c.fallback_text, true
  from public.categories c
  where c.id = p_category_id and c.fallback_text is not null
  returning id
$$;

create or replace function public.is_item_opened(p_item_id bigint)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.reveals r
    where r.item_id = p_item_id and r.opened_at is not null
  )
$$;

create or replace function public.comments_json(p_reveal_id bigint)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', c.id, 'author', c.author, 'body', c.body, 'created_at', c.created_at
         ) order by c.created_at), '[]'::jsonb)
  from public.comments c
  where c.reveal_id = p_reveal_id
$$;

-- Content is only included once the card has been opened.
create or replace function public.reveal_json(p_reveal public.reveals)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'id',          p_reveal.id,
    'kind',        p_reveal.kind,
    'reveal_date', p_reveal.reveal_date,
    'opened_at',   p_reveal.opened_at,
    'category',    jsonb_build_object('id', c.id, 'name', c.name, 'emoji', c.emoji, 'delivery', c.delivery),
    'body',        case when p_reveal.opened_at is not null then i.body end,
    'url',         case when p_reveal.opened_at is not null then i.url end,
    'meta',        case when p_reveal.opened_at is not null then i.meta end,
    'is_fallback', i.is_fallback,
    'comments',    case when p_reveal.opened_at is not null
                        then public.comments_json(p_reveal.id) else '[]'::jsonb end
  )
  from public.items i
  join public.categories c on c.id = i.category_id
  where i.id = p_reveal.item_id
$$;

-- Today's daily card for one scratch category (created / carried over / upgraded).
create or replace function public.daily_reveal_for(p_category_id bigint)
returns public.reveals
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_today         date := public.cairo_today();
  v_reveal        public.reveals;
  v_item_id       bigint;
  v_old_item_id   bigint;
  v_made_fallback boolean := false;
begin
  -- 1) today's card
  select * into v_reveal from public.reveals
  where category_id = p_category_id and kind = 'daily' and reveal_date = v_today;

  -- 2) carry over the oldest unopened card
  if v_reveal.id is null then
    update public.reveals set reveal_date = v_today
     where id = (
       select id from public.reveals
       where category_id = p_category_id and kind = 'daily' and opened_at is null
       order by reveal_date limit 1
       for update skip locked
     )
    returning * into v_reveal;
  end if;

  if v_reveal.id is null then
    -- 3) new card (or fallback, or nothing)
    v_item_id := public.next_item_id(p_category_id, true);
    if v_item_id is null then
      v_item_id := public.create_fallback_item(p_category_id);
      v_made_fallback := v_item_id is not null;
    end if;
    if v_item_id is null then
      return null;                      -- nothing for this category today
    end if;

    insert into public.reveals (item_id, category_id, kind, reveal_date)
    values (v_item_id, p_category_id, 'daily', v_today)
    on conflict (category_id, reveal_date) where kind = 'daily' do nothing
    returning * into v_reveal;

    if v_reveal.id is null then         -- a concurrent request won
      if v_made_fallback then
        delete from public.items where id = v_item_id;
      end if;
      select * into v_reveal from public.reveals
      where category_id = p_category_id and kind = 'daily' and reveal_date = v_today;
    end if;

  elsif v_reveal.opened_at is null
        and (select is_fallback from public.items where id = v_reveal.item_id) then
    -- 4) upgrade an unopened fallback when a real item exists now
    v_item_id := public.next_item_id(p_category_id, true);
    if v_item_id is not null then
      v_old_item_id := v_reveal.item_id;
      update public.reveals set item_id = v_item_id where id = v_reveal.id
      returning * into v_reveal;
      delete from public.items where id = v_old_item_id;
    end if;
  end if;

  return v_reveal;
end
$$;

-- The always-visible sentence: dated one for today, else rotate daily through undated ones.
create or replace function public.today_banner()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  with pool as (
    select i.*, c.emoji,
           row_number() over (order by i.id) - 1 as rn,
           count(*) over () as n
    from public.items i
    join public.categories c on c.id = i.category_id
    where c.delivery = 'banner' and c.is_active and i.scheduled_for is null and i.body is not null
  )
  select coalesce(
    (select jsonb_build_object('body', i.body, 'emoji', c.emoji)
       from public.items i join public.categories c on c.id = i.category_id
      where c.delivery = 'banner' and c.is_active and i.scheduled_for = public.cairo_today()
      order by i.id limit 1),
    (select jsonb_build_object('body', p.body, 'emoji', p.emoji)
       from pool p
      where p.rn = ((public.cairo_today() - date '2026-01-01') % greatest(p.n, 1)))
  )
$$;

-- Upcoming occurrences of important dates with days left.
create or replace function public.upcoming_events()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  with t as (select public.cairo_today() as today),
  occ as (
    select e.*,
      case
        when not e.yearly then e.event_date
        when (e.event_date + make_interval(years => extract(year from t.today)::int - extract(year from e.event_date)::int))::date >= t.today
          then (e.event_date + make_interval(years => extract(year from t.today)::int - extract(year from e.event_date)::int))::date
        else (e.event_date + make_interval(years => extract(year from t.today)::int + 1 - extract(year from e.event_date)::int))::date
      end as next_date,
      t.today
    from public.events e, t
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', o.id, 'title', o.title, 'emoji', o.emoji,
           'event_date', o.event_date, 'yearly', o.yearly,
           'next_date', o.next_date, 'days_left', o.next_date - o.today,
           'years', case when o.yearly then extract(year from o.next_date)::int - extract(year from o.event_date)::int end
         ) order by o.next_date, o.id), '[]'::jsonb)
  from occ o
  where o.next_date >= o.today
$$;

-- ---------------------------------------------------------------------
-- Receiver RPCs
-- ---------------------------------------------------------------------
create or replace function public.get_today()
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_cat    record;
  v_reveal public.reveals;
  v_cards  jsonb := '[]'::jsonb;
begin
  for v_cat in
    select id from public.categories
    where is_active and delivery = 'scratch'
    order by sort_order, id
  loop
    v_reveal := public.daily_reveal_for(v_cat.id);
    if v_reveal.id is not null then
      v_cards := v_cards || jsonb_build_array(public.reveal_json(v_reveal));
    end if;
  end loop;

  return jsonb_build_object(
    'cards', v_cards,
    'bonus_pending', (
      select coalesce(jsonb_agg(public.reveal_json(r) order by r.id), '[]'::jsonb)
      from public.reveals r
      where r.kind = 'bonus' and r.opened_at is null
    ),
    'bonus_available', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'category_id', c.id, 'name', c.name, 'emoji', c.emoji, 'count', g.n)
             order by c.sort_order), '[]'::jsonb)
      from (select category_id, count(*) as n from public.bonus_grants
            where used_at is null group by category_id) g
      join public.categories c on c.id = g.category_id
    ),
    'banner', public.today_banner(),
    'events', public.upcoming_events()
  );
end
$$;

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
    update public.reveals set opened_at = now() where id = p_reveal_id
    returning * into v_reveal;
  end if;

  return public.reveal_json(v_reveal) || jsonb_build_object('first_open', v_first);
end
$$;

create or replace function public.claim_bonus(p_category_id bigint)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_reveal  public.reveals;
  v_grant   public.bonus_grants;
  v_item_id bigint;
begin
  select * into v_reveal from public.reveals
  where kind = 'bonus' and category_id = p_category_id and opened_at is null
  order by id limit 1;
  if v_reveal.id is not null then
    return public.reveal_json(v_reveal);
  end if;

  select * into v_grant from public.bonus_grants
  where used_at is null and category_id = p_category_id
  order by id limit 1
  for update skip locked;
  if v_grant.id is null then
    raise exception 'no_bonus' using errcode = 'P0001';
  end if;

  v_item_id := public.next_item_id(p_category_id, false);   -- never takes a dated item
  if v_item_id is null then
    raise exception 'no_messages' using errcode = 'P0001';
  end if;

  insert into public.reveals (item_id, category_id, kind, reveal_date)
  values (v_item_id, p_category_id, 'bonus', public.cairo_today())
  returning * into v_reveal;

  update public.bonus_grants set used_at = now(), reveal_id = v_reveal.id
   where id = v_grant.id;

  return public.reveal_json(v_reveal);
end
$$;

create or replace function public.add_comment(p_reveal_id bigint, p_body text)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_comment public.comments;
begin
  if not exists (select 1 from public.reveals where id = p_reveal_id and opened_at is not null) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  insert into public.comments (reveal_id, author, body)
  values (p_reveal_id, 'receiver', btrim(p_body))
  returning * into v_comment;
  return jsonb_build_object('id', v_comment.id, 'author', v_comment.author,
                            'body', v_comment.body, 'created_at', v_comment.created_at);
end
$$;

-- ذكرياتنا: opened cards grouped by day (newest first).
create or replace function public.get_archive()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(d.day_json order by d.reveal_date desc), '[]'::jsonb)
  from (
    select r.reveal_date,
           jsonb_build_object(
             'date', r.reveal_date,
             'items', jsonb_agg(public.reveal_json(r) order by c.sort_order, r.id)
           ) as day_json
    from public.reveals r
    join public.categories c on c.id = r.category_id
    where r.opened_at is not null
    group by r.reveal_date
  ) d
$$;

-- ---------------------------------------------------------------------
-- Sender RPCs
-- ---------------------------------------------------------------------
create or replace function public.list_categories()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id, 'name', c.name, 'emoji', c.emoji, 'delivery', c.delivery,
    'fallback_text', c.fallback_text, 'sort_order', c.sort_order, 'is_active', c.is_active,
    'ready_tomorrow', (
      select count(*) from public.items i
      where i.category_id = c.id and not i.is_fallback
        and not exists (select 1 from public.reveals r where r.item_id = i.id)
        and (i.scheduled_for is null or i.scheduled_for <= public.cairo_today() + 1)
    ),
    'undated', (
      select count(*) from public.items i
      where i.category_id = c.id and not i.is_fallback and i.scheduled_for is null
        and not exists (select 1 from public.reveals r where r.item_id = i.id)
    ),
    'unused_bonus', (select count(*) from public.bonus_grants g
                     where g.category_id = c.id and g.used_at is null),
    'today_opened', exists (
      select 1 from public.reveals r
      where r.category_id = c.id and r.kind = 'daily'
        and r.reveal_date = public.cairo_today() and r.opened_at is not null
    )
  ) order by c.sort_order, c.id), '[]'::jsonb)
  from public.categories c
$$;

create or replace function public.save_category(
  p_id bigint, p_name text, p_emoji text, p_delivery public.delivery_kind,
  p_fallback_text text, p_is_active boolean
)
returns bigint
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_id bigint;
begin
  if p_id is null then
    insert into public.categories (name, emoji, delivery, fallback_text, is_active, sort_order)
    values (btrim(p_name), coalesce(nullif(btrim(p_emoji), ''), '💌'), p_delivery,
            nullif(btrim(p_fallback_text), ''), coalesce(p_is_active, true),
            coalesce((select max(sort_order) from public.categories), 0) + 10)
    returning id into v_id;
  else
    update public.categories
       set name = btrim(p_name),
           emoji = coalesce(nullif(btrim(p_emoji), ''), emoji),
           delivery = p_delivery,
           fallback_text = nullif(btrim(p_fallback_text), ''),
           is_active = coalesce(p_is_active, is_active)
     where id = p_id
    returning id into v_id;
  end if;
  if v_id is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  return v_id;
end
$$;

create or replace function public.list_items()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', i.id, 'category_id', i.category_id, 'body', i.body, 'url', i.url, 'meta', i.meta,
    'scheduled_for', i.scheduled_for, 'is_fallback', i.is_fallback, 'created_at', i.created_at,
    'reveal', case when r.id is null then null else jsonb_build_object(
      'id', r.id, 'kind', r.kind, 'reveal_date', r.reveal_date, 'opened_at', r.opened_at,
      'comments', public.comments_json(r.id)
    ) end
  ) order by i.created_at, i.id), '[]'::jsonb)
  from public.items i
  left join public.reveals r on r.item_id = i.id
$$;

-- Bulk insert: p_items = [{ body, url, meta, scheduled_for }, ...]
create or replace function public.add_items(p_category_id bigint, p_items jsonb)
returns int
language sql volatile security definer set search_path = ''
as $$
  with ins as (
    insert into public.items (category_id, body, url, meta, scheduled_for)
    select p_category_id,
           nullif(btrim(x.body), ''),
           nullif(btrim(x.url), ''),
           coalesce(x.meta, '{}'::jsonb),
           x.scheduled_for
    from jsonb_to_recordset(p_items) as x(body text, url text, meta jsonb, scheduled_for date)
    returning 1
  )
  select count(*)::int from ins
$$;

create or replace function public.save_item(
  p_id bigint, p_body text, p_url text, p_meta jsonb, p_scheduled_for date
)
returns bigint
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_id bigint;
begin
  if public.is_item_opened(p_id) then
    raise exception 'locked' using errcode = 'P0001';
  end if;
  update public.items
     set body = nullif(btrim(p_body), ''),
         url = nullif(btrim(p_url), ''),
         meta = coalesce(p_meta, meta),
         scheduled_for = p_scheduled_for
   where id = p_id and not is_fallback
  returning id into v_id;
  if v_id is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  return v_id;
end
$$;

create or replace function public.delete_item(p_id bigint)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if public.is_item_opened(p_id) then
    raise exception 'locked' using errcode = 'P0001';
  end if;
  delete from public.items where id = p_id;
end
$$;

create or replace function public.grant_bonus(p_category_id bigint)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_undated int;
  v_unused  int;
begin
  select count(*) into v_undated
  from public.items i
  where i.category_id = p_category_id and not i.is_fallback and i.scheduled_for is null
    and not exists (select 1 from public.reveals r where r.item_id = i.id);

  select count(*) into v_unused from public.bonus_grants
  where used_at is null and category_id = p_category_id;

  if v_undated <= v_unused then
    raise exception 'no_messages' using errcode = 'P0001';
  end if;

  insert into public.bonus_grants (category_id) values (p_category_id);
  return jsonb_build_object('unused_bonus', v_unused + 1);
end
$$;

create or replace function public.list_events()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'upcoming', public.upcoming_events(),
    'all', coalesce((select jsonb_agg(jsonb_build_object(
              'id', e.id, 'title', e.title, 'emoji', e.emoji,
              'event_date', e.event_date, 'yearly', e.yearly) order by e.event_date)
            from public.events e), '[]'::jsonb)
  )
$$;

create or replace function public.save_event(
  p_id bigint, p_title text, p_emoji text, p_event_date date, p_yearly boolean
)
returns bigint
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_id bigint;
begin
  if p_id is null then
    insert into public.events (title, emoji, event_date, yearly)
    values (btrim(p_title), coalesce(nullif(btrim(p_emoji), ''), '📅'), p_event_date, coalesce(p_yearly, true))
    returning id into v_id;
  else
    update public.events
       set title = btrim(p_title), emoji = coalesce(nullif(btrim(p_emoji), ''), emoji),
           event_date = p_event_date, yearly = coalesce(p_yearly, yearly)
     where id = p_id
    returning id into v_id;
  end if;
  return v_id;
end
$$;

create or replace function public.delete_event(p_id bigint)
returns void
language sql volatile security definer set search_path = ''
as $$ delete from public.events where id = p_id $$;

-- ---------------------------------------------------------------------
-- Edge-function only (service_role)
-- ---------------------------------------------------------------------

-- Morning push text(s): today's item from each notification category (sent once per day).
create or replace function public.take_morning_notifications()
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_cat     record;
  v_item_id bigint;
  v_reveal  public.reveals;
  v_out     jsonb := '[]'::jsonb;
begin
  for v_cat in
    select id, name, emoji from public.categories
    where is_active and delivery = 'notification'
    order by sort_order, id
  loop
    continue when exists (
      select 1 from public.reveals
      where category_id = v_cat.id and kind = 'daily' and reveal_date = public.cairo_today()
    );
    v_item_id := coalesce(public.next_item_id(v_cat.id, true), public.create_fallback_item(v_cat.id));
    continue when v_item_id is null;

    insert into public.reveals (item_id, category_id, kind, reveal_date, opened_at)
    values (v_item_id, v_cat.id, 'daily', public.cairo_today(), now())
    on conflict (category_id, reveal_date) where kind = 'daily' do nothing
    returning * into v_reveal;

    if v_reveal.id is not null then
      v_out := v_out || jsonb_build_array(jsonb_build_object(
        'emoji', v_cat.emoji, 'name', v_cat.name,
        'body', (select coalesce(body, url) from public.items where id = v_item_id)
      ));
    end if;
  end loop;
  return v_out;
end
$$;

-- Evening reminder summary for the sender: categories with nothing ready for tomorrow.
create or replace function public.empty_categories_tomorrow()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(c.emoji || ' ' || c.name order by c.sort_order), '[]'::jsonb)
  from public.categories c
  where c.is_active and c.delivery in ('scratch', 'notification')
    and not exists (
      select 1 from public.items i
      where i.category_id = c.id and not i.is_fallback
        and not exists (select 1 from public.reveals r where r.item_id = i.id)
        and (i.scheduled_for is null or i.scheduled_for <= public.cairo_today() + 1)
    )
$$;

-- Events to remind about today (10 days before and on the day).
create or replace function public.due_event_reminders()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(e), '[]'::jsonb)
  from jsonb_array_elements(public.upcoming_events()) e
  where (e ->> 'days_left')::int in (10, 0)
$$;

-- ---------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------
revoke execute on function
  public.next_item_id(bigint, boolean),
  public.create_fallback_item(bigint),
  public.is_item_opened(bigint),
  public.comments_json(bigint),
  public.reveal_json(public.reveals),
  public.daily_reveal_for(bigint),
  public.today_banner(),
  public.upcoming_events(),
  public.take_morning_notifications(),
  public.empty_categories_tomorrow(),
  public.due_event_reminders()
from public, anon, authenticated;

grant execute on function
  public.take_morning_notifications(),
  public.empty_categories_tomorrow(),
  public.due_event_reminders()
to service_role;

grant execute on function
  public.get_today(),
  public.open_reveal(bigint),
  public.claim_bonus(bigint),
  public.add_comment(bigint, text),
  public.get_archive(),
  public.list_categories(),
  public.save_category(bigint, text, text, public.delivery_kind, text, boolean),
  public.list_items(),
  public.add_items(bigint, jsonb),
  public.save_item(bigint, text, text, jsonb, date),
  public.delete_item(bigint),
  public.grant_bonus(bigint),
  public.list_events(),
  public.save_event(bigint, text, text, date, boolean),
  public.delete_event(bigint)
to anon, authenticated, service_role;
