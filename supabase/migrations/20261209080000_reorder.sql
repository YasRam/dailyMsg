-- =====================================================================
--  v8: the sender can reorder the undated queue (drag & drop).
--      items.position decides queue order (then created_at, id).
-- =====================================================================
alter table public.items add column position double precision;

update public.items i
   set position = s.rn
  from (select id, row_number() over (partition by category_id order by created_at, id) as rn
        from public.items) s
 where s.id = i.id;

create index items_queue_idx on public.items (category_id, position);

-- Queue order now follows position.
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
  order by i.scheduled_for nulls last, i.position nulls last, i.created_at, i.id
  limit 1
  for update of i skip locked
$$;

-- New items go to the end of their category's queue, in the order given.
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

-- p_ids = the queue of one category in the new order.
create or replace function public.reorder_items(p_category_id bigint, p_ids bigint[])
returns void
language sql volatile security definer set search_path = ''
as $$
  update public.items i
     set position = o.ord
    from unnest(p_ids) with ordinality as o(id, ord)
   where i.id = o.id and i.category_id = p_category_id
$$;

revoke execute on function public.reorder_items(bigint, bigint[]) from public;
grant execute on function public.reorder_items(bigint, bigint[]) to anon, authenticated, service_role;
