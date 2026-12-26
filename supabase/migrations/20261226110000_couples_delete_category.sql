-- =====================================================================
--  couples: a person can delete one of their categories.
--  Cards already seen stay in ذكرياتنا (the category is only hidden then);
--  everything not seen yet is removed.
-- =====================================================================
alter table couples.categories add column deleted_at timestamptz;

create or replace function couples.delete_category(p_id bigint) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  if not couples.owns_category(p_id) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  delete from couples.reveals where category_id = p_id and opened_at is null;
  delete from couples.bonus_grants where category_id = p_id and used_at is null;
  if exists (select 1 from couples.reveals where category_id = p_id) then
    delete from couples.items i
     where i.category_id = p_id and not exists (select 1 from couples.reveals r where r.item_id = i.id);
    update couples.categories set is_active = false, deleted_at = now() where id = p_id;
  else
    delete from couples.categories where id = p_id;
  end if;
end $$;
revoke execute on function couples.delete_category(bigint) from public, anon;
grant execute on function couples.delete_category(bigint) to authenticated, service_role;

-- deleted categories no longer show in the sender's list
create or replace function couples.list_categories() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id, 'name', c.name, 'emoji', c.emoji, 'delivery', c.delivery,
    'fallback_text', c.fallback_text, 'card_title', c.card_title,
    'release_time', to_char(c.release_time, 'HH24:MI'),
    'sort_order', c.sort_order, 'is_active', c.is_active,
    'ready_tomorrow', (
      select count(*) from couples.items i
      where i.category_id = c.id and not i.is_fallback
        and not exists (select 1 from couples.reveals r where r.item_id = i.id)
        and (i.scheduled_for is null or i.scheduled_for <= couples.cairo_today() + 1)),
    'undated', (
      select count(*) from couples.items i
      where i.category_id = c.id and not i.is_fallback and i.scheduled_for is null
        and not exists (select 1 from couples.reveals r where r.item_id = i.id)),
    'unused_bonus', (select count(*) from couples.bonus_grants g where g.category_id = c.id and g.used_at is null),
    'today_opened', exists (
      select 1 from couples.reveals r
      where r.category_id = c.id and r.kind = 'daily'
        and r.reveal_date = couples.cairo_today() and r.opened_at is not null)
  ) order by c.sort_order, c.id), '[]'::jsonb)
  from couples.categories c
  where c.owner = couples.me() and c.deleted_at is null
$$;

-- a deleted category can't be edited back to life
create or replace function couples.owns_category(p_category_id bigint) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from couples.categories
                 where id = p_category_id and owner = couples.me() and deleted_at is null)
$$;

create or replace function couples.save_category(
  p_id bigint, p_name text, p_emoji text, p_delivery couples.delivery_kind,
  p_fallback_text text, p_is_active boolean, p_card_title text default null, p_release_time time default null
) returns bigint
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_me uuid := couples.me();
  v_id bigint;
begin
  if p_id is null then
    insert into couples.categories (owner, name, emoji, delivery, fallback_text, card_title, is_active, sort_order, release_time)
    values (v_me, btrim(p_name), coalesce(nullif(btrim(p_emoji), ''), '💌'), p_delivery,
            nullif(btrim(p_fallback_text), ''), nullif(btrim(p_card_title), ''), coalesce(p_is_active, true),
            coalesce((select max(sort_order) from couples.categories where owner = v_me), 0) + 10,
            coalesce(p_release_time, case when p_delivery = 'notification' then '10:00'::time else '12:00'::time end))
    returning id into v_id;
  else
    update couples.categories
       set name = btrim(p_name), emoji = coalesce(nullif(btrim(p_emoji), ''), emoji), delivery = p_delivery,
           fallback_text = nullif(btrim(p_fallback_text), ''), card_title = nullif(btrim(p_card_title), ''),
           is_active = coalesce(p_is_active, is_active), release_time = coalesce(p_release_time, release_time)
     where id = p_id and owner = v_me and deleted_at is null
    returning id into v_id;
  end if;
  if v_id is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  return v_id;
end $$;
