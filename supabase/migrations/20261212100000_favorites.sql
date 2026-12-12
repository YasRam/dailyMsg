-- =====================================================================
--  v12: Sara can mark opened cards as favourites (❤️) to filter later.
-- =====================================================================
alter table public.reveals add column favorite boolean not null default false;

create or replace function public.reveal_json(p_reveal public.reveals)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'id',          p_reveal.id,
    'kind',        p_reveal.kind,
    'reveal_date', p_reveal.reveal_date,
    'opened_at',   p_reveal.opened_at,
    'favorite',    p_reveal.favorite,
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

-- only cards she has already seen can be favourites
create or replace function public.set_favorite(p_reveal_id bigint, p_on boolean)
returns boolean
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_on boolean;
begin
  update public.reveals set favorite = coalesce(p_on, false)
   where id = p_reveal_id and opened_at is not null
  returning favorite into v_on;
  if v_on is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  return v_on;
end
$$;
revoke execute on function public.set_favorite(bigint, boolean) from public;
grant execute on function public.set_favorite(bigint, boolean) to anon, authenticated, service_role;

-- a relocked card starts fresh
create or replace function public.clear_favorite_on_relock()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if old.opened_at is not null and new.opened_at is null then
    new.favorite := false;
  end if;
  return new;
end
$$;
create trigger reveals_clear_favorite before update of opened_at on public.reveals
  for each row execute function public.clear_favorite_on_relock();
