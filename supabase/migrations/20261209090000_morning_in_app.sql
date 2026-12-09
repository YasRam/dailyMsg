-- =====================================================================
--  v9: the morning sentence(s) sent as a notification also appear in the
--      app — first on today's page (already open, no scratch) and first
--      in that day in ذكرياتنا.
-- =====================================================================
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
    -- sentences already delivered as today's notification
    'morning', (
      select coalesce(jsonb_agg(public.reveal_json(r) order by c.sort_order, c.id, r.id), '[]'::jsonb)
      from public.reveals r
      join public.categories c on c.id = r.category_id
      where r.kind = 'daily' and r.reveal_date = public.cairo_today()
        and r.opened_at is not null and c.delivery = 'notification'
    ),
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

-- ذكرياتنا: morning sentences first in each day, then the cards.
create or replace function public.get_archive()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  with days as (
    select reveal_date as day from public.reveals where opened_at is not null
    union
    select day from public.banner_log
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'date', d.day,
    'banner', (select jsonb_build_object('body', b.body, 'emoji', b.emoji, 'image_path', b.image_path)
                 from public.banner_log b where b.day = d.day),
    'items', coalesce((
      select jsonb_agg(public.reveal_json(r)
                       order by (c.delivery = 'notification') desc, c.sort_order, r.id)
      from public.reveals r
      join public.categories c on c.id = r.category_id
      where r.reveal_date = d.day and r.opened_at is not null
    ), '[]'::jsonb)
  ) order by d.day desc), '[]'::jsonb)
  from days d
$$;
