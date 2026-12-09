-- =====================================================================
--  v6: the sender can "re-lock" an opened card so Sara scratches it again.
--      It becomes unopened and shows up in today's cards (carry-over moves
--      it to today); its comments are kept. Scratch categories only.
-- =====================================================================
create or replace function public.relock_item(p_item_id bigint)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_reveal public.reveals;
begin
  select r.* into v_reveal
  from public.reveals r
  join public.categories c on c.id = r.category_id
  where r.item_id = p_item_id and r.opened_at is not null and c.delivery = 'scratch'
  for update of r;

  if v_reveal.id is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;

  update public.reveals
     set opened_at = null,
         reveal_date = public.cairo_today()
   where id = v_reveal.id;
end
$$;

revoke execute on function public.relock_item(bigint) from public;
grant execute on function public.relock_item(bigint) to anon, authenticated, service_role;
