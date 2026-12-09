-- =====================================================================
--  v5: every item dated for a day shows on that day (all of them);
--      on days with no dated items, one item comes from the queue.
--      Unopened cards still carry over to the next day.
-- =====================================================================

-- More than one daily card per category per day is now allowed.
drop index if exists public.reveals_one_daily_per_category_day;
create index if not exists reveals_category_day_idx on public.reveals (category_id, reveal_date, kind);

drop function if exists public.daily_reveal_for(bigint);

-- Makes sure today's daily cards exist for one category. Serialized per category.
create or replace function public.ensure_daily(p_category_id bigint, p_opened boolean default false)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_today   date := public.cairo_today();
  v_item_id bigint;
  v_old     bigint;
  v_reveal  public.reveals;
begin
  perform pg_advisory_xact_lock(hashtext('daily'), p_category_id::int);

  -- 1) carry over every unopened card from previous days
  update public.reveals
     set reveal_date = v_today
   where category_id = p_category_id and kind = 'daily'
     and opened_at is null and reveal_date < v_today;

  -- 2) every item dated for today (or overdue and never shown) → a card today
  insert into public.reveals (item_id, category_id, kind, reveal_date, opened_at)
  select i.id, p_category_id, 'daily', v_today, case when p_opened then now() end
  from public.items i
  where i.category_id = p_category_id
    and not i.is_fallback
    and i.scheduled_for is not null and i.scheduled_for <= v_today
    and not exists (select 1 from public.reveals r where r.item_id = i.id)
  order by i.scheduled_for, i.created_at, i.id;

  -- 3) nothing today yet → one from the undated queue, else the fallback
  if not exists (
    select 1 from public.reveals
    where category_id = p_category_id and kind = 'daily' and reveal_date = v_today
  ) then
    v_item_id := coalesce(public.next_item_id(p_category_id, false),
                          public.create_fallback_item(p_category_id));
    if v_item_id is not null then
      insert into public.reveals (item_id, category_id, kind, reveal_date, opened_at)
      values (v_item_id, p_category_id, 'daily', v_today, case when p_opened then now() end);
    end if;
    return;
  end if;

  -- 4) an unopened fallback is replaced as soon as a real queued item exists
  select r.* into v_reveal
  from public.reveals r
  join public.items i on i.id = r.item_id
  where r.category_id = p_category_id and r.kind = 'daily' and r.reveal_date = v_today
    and r.opened_at is null and i.is_fallback
  limit 1;

  if v_reveal.id is not null then
    if exists (                                     -- dated cards arrived → drop the fallback
      select 1 from public.reveals r join public.items i on i.id = r.item_id
      where r.category_id = p_category_id and r.kind = 'daily'
        and r.reveal_date = v_today and not i.is_fallback
    ) then
      v_old := v_reveal.item_id;
      delete from public.items where id = v_old;    -- cascades its reveal
    else
      v_item_id := public.next_item_id(p_category_id, false);
      if v_item_id is not null then
        v_old := v_reveal.item_id;
        update public.reveals set item_id = v_item_id where id = v_reveal.id;
        delete from public.items where id = v_old;
      end if;
    end if;
  end if;
end
$$;

create or replace function public.get_today()
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_cat    record;
  v_banner jsonb := public.today_banner();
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
    values (public.cairo_today(), v_banner ->> 'body', v_banner ->> 'emoji', v_banner ->> 'image_path')
    on conflict (day) do nothing;
  end if;

  return jsonb_build_object(
    'cards', (
      select coalesce(jsonb_agg(public.reveal_json(r) order by c.sort_order, c.id, r.id), '[]'::jsonb)
      from public.reveals r
      join public.categories c on c.id = r.category_id
      where r.kind = 'daily' and r.reveal_date = public.cairo_today()
        and c.is_active and c.delivery = 'scratch'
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

-- Morning push: all of today's dated sentences (or one from the queue), once a day.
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
    continue when exists (
      select 1 from public.reveals
      where category_id = v_cat.id and kind = 'daily' and reveal_date = public.cairo_today()
    );
    perform public.ensure_daily(v_cat.id, true);   -- created already opened (sent)

    v_out := v_out || coalesce((
      select jsonb_agg(jsonb_build_object(
               'emoji', v_cat.emoji, 'name', v_cat.name,
               'body', coalesce(i.body, i.url, ''), 'image_path', i.image_path) order by r.id)
      from public.reveals r
      join public.items i on i.id = r.item_id
      where r.category_id = v_cat.id and r.kind = 'daily' and r.reveal_date = public.cairo_today()
    ), '[]'::jsonb);
  end loop;
  return v_out;
end
$$;

-- "ready for tomorrow" now counts dated-for-tomorrow + queue the same way as before
revoke execute on function public.ensure_daily(bigint, boolean) from public, anon, authenticated;
