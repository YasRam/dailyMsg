-- =====================================================================
--  v3: images on any item (Supabase Storage), photo category,
--      and the archive keeps everything that appeared on each day
--      (including the top sentence of that day).
-- =====================================================================

-- ---------------------------------------------------------------------
-- Storage bucket for images (compressed to WebP in the browser)
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('media', 'media', true, 1048576, array['image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- ---------------------------------------------------------------------
-- Items get an optional image
-- ---------------------------------------------------------------------
alter table public.items add column image_path text check (image_path is null or char_length(image_path) <= 200);
alter table public.items drop constraint items_has_content;
alter table public.items add constraint items_has_content
  check (body is not null or url is not null or image_path is not null);

insert into public.categories (name, emoji, delivery, fallback_text, sort_order)
values ('صورة', '📸', 'scratch', null, 35);

-- An image can be deleted only while nobody has seen it yet.
create or replace function public.is_media_locked(p_path text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.items i
    join public.reveals r on r.item_id = i.id
    where i.image_path = p_path and r.opened_at is not null
  )
$$;
grant execute on function public.is_media_locked(text) to anon, authenticated;

create policy "media: read" on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'media');

create policy "media: upload" on storage.objects
  for insert to anon, authenticated
  with check (bucket_id = 'media');

create policy "media: delete unseen" on storage.objects
  for delete to anon, authenticated
  using (bucket_id = 'media' and not public.is_media_locked(name));

-- ---------------------------------------------------------------------
-- What the top sentence was on each day (written when Sara opens the app)
-- ---------------------------------------------------------------------
create table public.banner_log (
  day        date primary key,
  body       text,
  emoji      text,
  image_path text,
  created_at timestamptz not null default now()
);
alter table public.banner_log enable row level security;
revoke all on public.banner_log from anon, authenticated;

-- ---------------------------------------------------------------------
-- Functions updated for image_path
-- ---------------------------------------------------------------------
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
    'image_path',  case when p_reveal.opened_at is not null then i.image_path end,
    'is_fallback', i.is_fallback,
    'comments',    case when p_reveal.opened_at is not null
                        then public.comments_json(p_reveal.id) else '[]'::jsonb end
  )
  from public.items i
  join public.categories c on c.id = i.category_id
  where i.id = p_reveal.item_id
$$;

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
    where c.delivery = 'banner' and c.is_active and i.scheduled_for is null
  )
  select coalesce(
    (select jsonb_build_object('body', i.body, 'emoji', c.emoji, 'image_path', i.image_path)
       from public.items i join public.categories c on c.id = i.category_id
      where c.delivery = 'banner' and c.is_active and i.scheduled_for = public.cairo_today()
      order by i.id limit 1),
    (select jsonb_build_object('body', p.body, 'emoji', p.emoji, 'image_path', p.image_path)
       from pool p
      where p.rn = ((public.cairo_today() - date '2026-01-01') % greatest(p.n, 1)))
  )
$$;

create or replace function public.get_today()
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_cat    record;
  v_reveal public.reveals;
  v_cards  jsonb := '[]'::jsonb;
  v_banner jsonb := public.today_banner();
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

  -- remember today's top sentence for ذكرياتنا
  if v_banner is not null then
    insert into public.banner_log (day, body, emoji, image_path)
    values (public.cairo_today(), v_banner ->> 'body', v_banner ->> 'emoji', v_banner ->> 'image_path')
    on conflict (day) do nothing;
  end if;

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
    'banner', v_banner,
    'events', public.upcoming_events()
  );
end
$$;

-- ذكرياتنا: every day with everything that appeared on it (newest first).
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
      select jsonb_agg(public.reveal_json(r) order by c.sort_order, r.id)
      from public.reveals r
      join public.categories c on c.id = r.category_id
      where r.reveal_date = d.day and r.opened_at is not null
    ), '[]'::jsonb)
  ) order by d.day desc), '[]'::jsonb)
  from days d
$$;

create or replace function public.list_items()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', i.id, 'category_id', i.category_id, 'body', i.body, 'url', i.url, 'meta', i.meta,
    'image_path', i.image_path,
    'scheduled_for', i.scheduled_for, 'is_fallback', i.is_fallback, 'created_at', i.created_at,
    'reveal', case when r.id is null then null else jsonb_build_object(
      'id', r.id, 'kind', r.kind, 'reveal_date', r.reveal_date, 'opened_at', r.opened_at,
      'comments', public.comments_json(r.id)
    ) end
  ) order by i.created_at, i.id), '[]'::jsonb)
  from public.items i
  left join public.reveals r on r.item_id = i.id
$$;

-- Bulk insert: p_items = [{ body, url, meta, image_path, scheduled_for }, ...]
create or replace function public.add_items(p_category_id bigint, p_items jsonb)
returns int
language sql volatile security definer set search_path = ''
as $$
  with ins as (
    insert into public.items (category_id, body, url, meta, image_path, scheduled_for)
    select p_category_id,
           nullif(btrim(x.body), ''),
           nullif(btrim(x.url), ''),
           coalesce(x.meta, '{}'::jsonb),
           nullif(btrim(x.image_path), ''),
           x.scheduled_for
    from jsonb_to_recordset(p_items)
      as x(body text, url text, meta jsonb, image_path text, scheduled_for date)
    returning 1
  )
  select count(*)::int from ins
$$;

drop function if exists public.save_item(bigint, text, text, jsonb, date);
create or replace function public.save_item(
  p_id bigint, p_body text, p_url text, p_meta jsonb, p_scheduled_for date, p_image_path text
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
         image_path = nullif(btrim(p_image_path), ''),
         scheduled_for = p_scheduled_for
   where id = p_id and not is_fallback
  returning id into v_id;
  if v_id is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  return v_id;
end
$$;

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
      v_out := v_out || (
        select jsonb_build_array(jsonb_build_object(
          'emoji', v_cat.emoji, 'name', v_cat.name,
          'body', coalesce(i.body, i.url, ''), 'image_path', i.image_path))
        from public.items i where i.id = v_item_id
      );
    end if;
  end loop;
  return v_out;
end
$$;

revoke execute on function public.save_item(bigint, text, text, jsonb, date, text) from public;
grant execute on function public.save_item(bigint, text, text, jsonb, date, text)
  to anon, authenticated, service_role;
