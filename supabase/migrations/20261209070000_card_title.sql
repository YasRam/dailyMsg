-- =====================================================================
--  v7: custom title shown above a category's card on Sara's page
--      (null → "<emoji> <name> النهارده").
-- =====================================================================
alter table public.categories
  add column card_title text check (card_title is null or char_length(card_title) <= 80);

create or replace function public.reveal_json(p_reveal public.reveals)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'id',          p_reveal.id,
    'kind',        p_reveal.kind,
    'reveal_date', p_reveal.reveal_date,
    'opened_at',   p_reveal.opened_at,
    'category',    jsonb_build_object('id', c.id, 'name', c.name, 'emoji', c.emoji,
                                      'delivery', c.delivery, 'card_title', c.card_title),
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

create or replace function public.list_categories()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id, 'name', c.name, 'emoji', c.emoji, 'delivery', c.delivery,
    'fallback_text', c.fallback_text, 'card_title', c.card_title,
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

drop function if exists public.save_category(bigint, text, text, public.delivery_kind, text, boolean);
create or replace function public.save_category(
  p_id bigint, p_name text, p_emoji text, p_delivery public.delivery_kind,
  p_fallback_text text, p_is_active boolean, p_card_title text default null
)
returns bigint
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_id bigint;
begin
  if p_id is null then
    insert into public.categories (name, emoji, delivery, fallback_text, card_title, is_active, sort_order)
    values (btrim(p_name), coalesce(nullif(btrim(p_emoji), ''), '💌'), p_delivery,
            nullif(btrim(p_fallback_text), ''), nullif(btrim(p_card_title), ''),
            coalesce(p_is_active, true),
            coalesce((select max(sort_order) from public.categories), 0) + 10)
    returning id into v_id;
  else
    update public.categories
       set name = btrim(p_name),
           emoji = coalesce(nullif(btrim(p_emoji), ''), emoji),
           delivery = p_delivery,
           fallback_text = nullif(btrim(p_fallback_text), ''),
           card_title = nullif(btrim(p_card_title), ''),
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

revoke execute on function public.save_category(bigint, text, text, public.delivery_kind, text, boolean, text) from public;
grant execute on function public.save_category(bigint, text, text, public.delivery_kind, text, boolean, text)
  to anon, authenticated, service_role;
