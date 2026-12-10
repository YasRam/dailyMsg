-- =====================================================================
--  v10: cards appear at a time of day, not at midnight.
--   * categories.release_time — when that category's card appears
--       (cards 12:00, morning sentences 10:00)
--   * show_now(item) — the sender can release a card right away
--   * before today's cards are released, Sara still sees the previous day's
--   * a service function releases due cards so the edge function can push
-- =====================================================================
alter table public.categories add column release_time time not null default '12:00';
update public.categories set release_time = '10:00' where delivery = 'notification';

-- Cairo wall-clock time. `app.now_time` lets the SQL tests pin the clock;
-- PostgREST clients cannot set it.
create or replace function public.cairo_now_time()
returns time
language sql stable set search_path = ''
as $$
  select coalesce(nullif(current_setting('app.now_time', true), '')::time,
                  (now() at time zone 'Africa/Cairo')::time)
$$;
revoke execute on function public.cairo_now_time() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- ensure_daily now honours release times and returns how many cards it created
-- ---------------------------------------------------------------------
drop function if exists public.ensure_daily(bigint, boolean) cascade;

create or replace function public.ensure_daily(p_category_id bigint, p_opened boolean default false)
returns int
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_today   date := public.cairo_today();
  v_now     time := public.cairo_now_time();
  v_default time;
  v_item_id bigint;
  v_old     bigint;
  v_reveal  public.reveals;
  v_new     int := 0;
  v_n       int;
begin
  perform pg_advisory_xact_lock(hashtext('daily'), p_category_id::int);
  select release_time into v_default from public.categories where id = p_category_id;

  -- 1) carry over every unopened card from previous days
  update public.reveals
     set reveal_date = v_today
   where category_id = p_category_id and kind = 'daily'
     and opened_at is null and reveal_date < v_today;

  -- 2) dated items whose day and time have come
  insert into public.reveals (item_id, category_id, kind, reveal_date, opened_at)
  select i.id, p_category_id, 'daily', v_today, case when p_opened then now() end
  from public.items i
  where i.category_id = p_category_id
    and not i.is_fallback
    and i.scheduled_for is not null
    and (i.scheduled_for < v_today or (i.scheduled_for = v_today and v_default <= v_now))
    and not exists (select 1 from public.reveals r where r.item_id = i.id)
  order by i.scheduled_for, i.position nulls last, i.id;
  get diagnostics v_n = row_count;
  v_new := v_new + v_n;

  -- 3) nothing today yet and no dated item still waiting for later today
  --    → one item from the queue, else the fallback — once the release time has come
  if not exists (
       select 1 from public.reveals
       where category_id = p_category_id and kind = 'daily' and reveal_date = v_today)
     and not exists (
       select 1 from public.items i
       where i.category_id = p_category_id and not i.is_fallback and i.scheduled_for = v_today
         and not exists (select 1 from public.reveals r where r.item_id = i.id))
  then
    if v_default > v_now then
      return v_new;
    end if;
    v_item_id := public.next_item_id(p_category_id, false);
    if v_item_id is not null then
      insert into public.reveals (item_id, category_id, kind, reveal_date, opened_at)
      values (v_item_id, p_category_id, 'daily', v_today, case when p_opened then now() end);
      v_new := v_new + 1;
    else
      v_item_id := public.create_fallback_item(p_category_id);
      if v_item_id is not null then
        insert into public.reveals (item_id, category_id, kind, reveal_date, opened_at)
        values (v_item_id, p_category_id, 'daily', v_today, case when p_opened then now() end);
        v_new := v_new + 1;
      end if;
    end if;
    return v_new;
  end if;

  -- 4) an unopened fallback gives way to real content
  select r.* into v_reveal
  from public.reveals r
  join public.items i on i.id = r.item_id
  where r.category_id = p_category_id and r.kind = 'daily' and r.reveal_date = v_today
    and r.opened_at is null and i.is_fallback
  limit 1;

  if v_reveal.id is not null then
    if exists (
      select 1 from public.reveals r join public.items i on i.id = r.item_id
      where r.category_id = p_category_id and r.kind = 'daily'
        and r.reveal_date = v_today and not i.is_fallback
    ) then
      delete from public.items where id = v_reveal.item_id;
    else
      v_item_id := public.next_item_id(p_category_id, false);
      if v_item_id is not null then
        v_old := v_reveal.item_id;
        update public.reveals set item_id = v_item_id where id = v_reveal.id;
        delete from public.items where id = v_old;
      end if;
    end if;
  end if;

  return v_new;
end
$$;
revoke execute on function public.ensure_daily(bigint, boolean) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Sara's page: + "previous" (last day's cards) until today's are released
-- ---------------------------------------------------------------------
create or replace function public.get_today()
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_cat    record;
  v_banner jsonb := public.today_banner();
  v_today  date := public.cairo_today();
  v_prev   date;
begin
  for v_cat in
    select id from public.categories
    where is_active and delivery = 'scratch'
    order by sort_order, id
  loop
    perform public.ensure_daily(v_cat.id);
  end loop;

  if v_banner is not null then
    insert into public.banner_log (day, body, emoji, image_path)
    values (v_today, v_banner ->> 'body', v_banner ->> 'emoji', v_banner ->> 'image_path')
    on conflict (day) do nothing;
  end if;

  if not exists (
    select 1 from public.reveals r join public.categories c on c.id = r.category_id
    where r.kind = 'daily' and r.reveal_date = v_today and c.delivery = 'scratch'
  ) then
    select max(r.reveal_date) into v_prev
    from public.reveals r join public.categories c on c.id = r.category_id
    where r.kind = 'daily' and r.reveal_date < v_today and c.delivery = 'scratch';
  end if;

  return jsonb_build_object(
    'morning', (
      select coalesce(jsonb_agg(public.reveal_json(r) order by c.sort_order, c.id, r.id), '[]'::jsonb)
      from public.reveals r
      join public.categories c on c.id = r.category_id
      where r.kind = 'daily' and r.reveal_date = v_today
        and r.opened_at is not null and c.delivery = 'notification'
    ),
    'cards', (
      select coalesce(jsonb_agg(public.reveal_json(r) order by c.sort_order, c.id, r.id), '[]'::jsonb)
      from public.reveals r
      join public.categories c on c.id = r.category_id
      where r.kind = 'daily' and r.reveal_date = v_today
        and c.is_active and c.delivery = 'scratch'
    ),
    'previous', (
      select coalesce(jsonb_agg(public.reveal_json(r) order by c.sort_order, c.id, r.id), '[]'::jsonb)
      from public.reveals r
      join public.categories c on c.id = r.category_id
      where v_prev is not null and r.kind = 'daily' and r.reveal_date = v_prev
        and c.delivery = 'scratch' and r.opened_at is not null
    ),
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
    'banner', v_banner,
    'events', public.upcoming_events()
  );
end
$$;

-- ---------------------------------------------------------------------
-- Edge-function jobs (every 15 minutes)
-- ---------------------------------------------------------------------

-- Morning sentences that are due now (each sent once).
create or replace function public.take_morning_notifications()
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_cat record;
  v_out jsonb := '[]'::jsonb;
begin
  for v_cat in
    select id, name, emoji from public.categories
    where is_active and delivery = 'notification'
    order by sort_order, id
  loop
    perform public.ensure_daily(v_cat.id, true);   -- created already opened (= sent)

    v_out := v_out || coalesce((
      select jsonb_agg(jsonb_build_object(
               'emoji', v_cat.emoji, 'name', v_cat.name,
               'body', coalesce(i.body, i.url, ''), 'image_path', i.image_path) order by r.id)
      from public.reveals r
      join public.items i on i.id = r.item_id
      where r.category_id = v_cat.id and r.kind = 'daily'
        and r.reveal_date = public.cairo_today()
        and r.created_at >= now()                    -- created in this call
    ), '[]'::jsonb);
  end loop;
  return v_out;
end
$$;

-- Scratch cards whose time has come → created now; returns how many are new.
create or replace function public.release_due_cards()
returns int
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_cat record;
  v_new int := 0;
begin
  for v_cat in
    select id from public.categories where is_active and delivery = 'scratch' order by sort_order, id
  loop
    v_new := v_new + public.ensure_daily(v_cat.id);
  end loop;
  return v_new;
end
$$;

revoke execute on function public.take_morning_notifications(), public.release_due_cards()
  from public, anon, authenticated;
grant execute on function public.take_morning_notifications(), public.release_due_cards() to service_role;

-- ---------------------------------------------------------------------
-- Sender API: times
-- ---------------------------------------------------------------------
create or replace function public.list_items()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', i.id, 'category_id', i.category_id, 'body', i.body, 'url', i.url, 'meta', i.meta,
    'image_path', i.image_path, 'position', i.position,
    'scheduled_for', i.scheduled_for, 'is_fallback', i.is_fallback, 'created_at', i.created_at,
    'reveal', case when r.id is null then null else jsonb_build_object(
      'id', r.id, 'kind', r.kind, 'reveal_date', r.reveal_date, 'opened_at', r.opened_at,
      'comments', public.comments_json(r.id)
    ) end
  ) order by i.position nulls last, i.created_at, i.id), '[]'::jsonb)
  from public.items i
  left join public.reveals r on r.item_id = i.id
$$;

create or replace function public.add_items(p_category_id bigint, p_items jsonb)
returns int
language sql volatile security definer set search_path = ''
as $$
  with base as (
    select coalesce(max(position), 0) as p from public.items where category_id = p_category_id
  ),
  ins as (
    insert into public.items (category_id, body, url, meta, image_path, scheduled_for, position)
    select p_category_id,
           nullif(btrim(e.val ->> 'body'), ''),
           nullif(btrim(e.val ->> 'url'), ''),
           coalesce(e.val -> 'meta', '{}'::jsonb),
           nullif(btrim(e.val ->> 'image_path'), ''),
           (e.val ->> 'scheduled_for')::date,
           base.p + e.ord
    from jsonb_array_elements(p_items) with ordinality as e(val, ord), base
    returning 1
  )
  select count(*)::int from ins
$$;

-- Release one card right away, whatever the category's time.
-- Notification sentences are marked sent (the edge function pushes them).
create or replace function public.show_now(p_item_id bigint)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_item   public.items;
  v_cat    public.categories;
  v_reveal public.reveals;
begin
  select * into v_item from public.items where id = p_item_id for update;
  if v_item.id is null or v_item.is_fallback then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  select * into v_cat from public.categories where id = v_item.category_id;
  if v_cat.delivery = 'banner' then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select * into v_reveal from public.reveals where item_id = p_item_id;
  if v_reveal.opened_at is not null then
    raise exception 'locked' using errcode = 'P0001';     -- already seen
  end if;

  if v_reveal.id is not null then
    update public.reveals set reveal_date = public.cairo_today()
     where id = v_reveal.id
    returning * into v_reveal;
  else
    insert into public.reveals (item_id, category_id, kind, reveal_date, opened_at)
    values (p_item_id, v_cat.id, 'daily', public.cairo_today(),
            case when v_cat.delivery = 'notification' then now() end)
    returning * into v_reveal;
  end if;

  return jsonb_build_object('reveal_id', v_reveal.id, 'delivery', v_cat.delivery, 'category', v_cat.name);
end
$$;
revoke execute on function public.show_now(bigint) from public;
grant execute on function public.show_now(bigint) to anon, authenticated, service_role;

-- edge function: content of one released notification sentence (for "show now")
create or replace function public.sent_sentence(p_reveal_id bigint)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('emoji', c.emoji, 'name', c.name,
                            'body', coalesce(i.body, i.url, ''), 'image_path', i.image_path)
  from public.reveals r
  join public.items i on i.id = r.item_id
  join public.categories c on c.id = r.category_id
  where r.id = p_reveal_id and c.delivery = 'notification' and r.opened_at is not null
    and r.reveal_date = public.cairo_today()
$$;
revoke execute on function public.sent_sentence(bigint) from public, anon, authenticated;
grant execute on function public.sent_sentence(bigint) to service_role;

create or replace function public.list_categories()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id, 'name', c.name, 'emoji', c.emoji, 'delivery', c.delivery,
    'fallback_text', c.fallback_text, 'card_title', c.card_title,
    'release_time', to_char(c.release_time, 'HH24:MI'),
    'sort_order', c.sort_order, 'is_active', c.is_active,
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

drop function if exists public.save_category(bigint, text, text, public.delivery_kind, text, boolean, text);
create or replace function public.save_category(
  p_id bigint, p_name text, p_emoji text, p_delivery public.delivery_kind,
  p_fallback_text text, p_is_active boolean, p_card_title text default null,
  p_release_time time default null
)
returns bigint
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_id bigint;
begin
  if p_id is null then
    insert into public.categories (name, emoji, delivery, fallback_text, card_title, is_active, sort_order, release_time)
    values (btrim(p_name), coalesce(nullif(btrim(p_emoji), ''), '💌'), p_delivery,
            nullif(btrim(p_fallback_text), ''), nullif(btrim(p_card_title), ''),
            coalesce(p_is_active, true),
            coalesce((select max(sort_order) from public.categories), 0) + 10,
            coalesce(p_release_time, case when p_delivery = 'notification' then '10:00'::time else '12:00'::time end))
    returning id into v_id;
  else
    update public.categories
       set name = btrim(p_name),
           emoji = coalesce(nullif(btrim(p_emoji), ''), emoji),
           delivery = p_delivery,
           fallback_text = nullif(btrim(p_fallback_text), ''),
           card_title = nullif(btrim(p_card_title), ''),
           is_active = coalesce(p_is_active, is_active),
           release_time = coalesce(p_release_time, release_time)
     where id = p_id
    returning id into v_id;
  end if;
  if v_id is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  return v_id;
end
$$;
revoke execute on function public.save_category(bigint, text, text, public.delivery_kind, text, boolean, text, time) from public;
grant execute on function public.save_category(bigint, text, text, public.delivery_kind, text, boolean, text, time)
  to anon, authenticated, service_role;
