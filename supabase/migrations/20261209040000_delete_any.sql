-- =====================================================================
--  v4: the sender can delete any item, including ones already opened
--      (it disappears from ذكرياتنا too). Editing opened items stays locked.
--  Its image becomes deletable from storage once the item is gone
--  (is_media_locked only protects images of existing opened items).
-- =====================================================================
create or replace function public.delete_item(p_id bigint)
returns void
language sql volatile security definer set search_path = ''
as $$ delete from public.items where id = p_id $$;
