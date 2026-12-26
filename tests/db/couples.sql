-- =====================================================================
--  couples (accounts version): pairing, sending both ways, privacy
-- =====================================================================
\o /dev/null
set app.now_time = '13:00';

create or replace function pg_temp.as_user(p_id uuid) returns void language sql as $$
  select set_config('request.jwt.claim.sub', p_id::text, false)
$$;

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000a', 'yasser@x.test', '{"name":"ياسر"}'),
  ('00000000-0000-0000-0000-00000000000b', 'sara@x.test',   '{"full_name":"سارة"}'),
  ('00000000-0000-0000-0000-00000000000c', 'other@x.test',  '{}');

-- 1. a profile + default categories for every new account
do $$ begin
  assert (select count(*) from couples.profiles) = 3, 'profiles created';
  assert (select display_name from couples.profiles where id = '00000000-0000-0000-0000-00000000000b') = 'سارة';
  assert (select display_name from couples.profiles where id = '00000000-0000-0000-0000-00000000000c') = 'other';
  assert (select count(*) from couples.categories where owner = '00000000-0000-0000-0000-00000000000a') = 6, 'seeded';
end $$;

-- 2. cards can be prepared before linking; nothing is delivered yet
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
do $$ declare w jsonb; v_cat bigint; begin
  set local role authenticated;
  w := couples.whoami();
  assert w -> 'partner' = 'null'::jsonb, 'not linked';
  select (c ->> 'id')::bigint into v_cat from jsonb_array_elements(couples.list_categories()) c where c ->> 'name' = 'رسالة';
  perform couples.add_items(v_cat, '[{"body":"من ياسر"}]');
  assert jsonb_array_length(couples.get_today() -> 'cards') = 0;
end $$;

-- 3. link by code: Yasser asks for Sara's code, Sara accepts
do $$ declare v_code text; v_own text; begin
  select link_code into v_code from couples.profiles where id = '00000000-0000-0000-0000-00000000000b';
  select link_code into v_own from couples.profiles where id = '00000000-0000-0000-0000-00000000000a';
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
  set local role authenticated;
  perform couples.request_by_code(lower(v_code));
  begin
    perform couples.request_by_code(v_own);
    assert false, 'own code refused';
  exception when sqlstate 'P0001' then null; end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$ declare w jsonb; begin
  set local role authenticated;
  w := couples.whoami();
  assert jsonb_array_length(w -> 'incoming') = 1, 'Sara sees the request';
  assert w -> 'incoming' -> 0 -> 'from' ->> 'name' = 'ياسر';
  perform couples.respond_request((w -> 'incoming' -> 0 ->> 'id')::bigint, true);
  w := couples.whoami();
  assert w -> 'partner' ->> 'name' = 'ياسر', 'linked';
end $$;

-- 4. a third person cannot link with someone already linked
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
do $$ declare v_code text; begin
  select link_code into v_code from couples.profiles where id = '00000000-0000-0000-0000-00000000000a';
  set local role authenticated;
  begin
    perform couples.request_by_code(v_code);
    assert false, 'already linked';
  exception when sqlstate 'P0001' then null; end;
  -- and sees nothing of theirs
  assert jsonb_array_length(couples.get_archive()) = 0;
  assert jsonb_array_length(couples.list_items()) = 0;
end $$;

-- 5. Sara receives Yasser's prepared card, opens it, both comment; she sends one back
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$ declare t jsonb; r bigint; v_cat bigint; begin
  set local role authenticated;
  t := couples.get_today();
  assert jsonb_array_length(t -> 'cards') = 1, 'card delivered after linking: ' || (t -> 'cards');
  r := (t -> 'cards' -> 0 ->> 'id')::bigint;
  assert couples.open_reveal(r) ->> 'body' = 'من ياسر';
  perform couples.add_comment(r, 'حلوة 🥹');
  perform couples.set_favorite(r, true);
  select (c ->> 'id')::bigint into v_cat from jsonb_array_elements(couples.list_categories()) c where c ->> 'name' = 'رسالة';
  perform couples.add_items(v_cat, '[{"body":"من سارة"}]');
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
do $$ declare t jsonb; a jsonb; r bigint; begin
  set local role authenticated;
  t := couples.get_today();
  assert t -> 'cards' -> 0 -> 'from' ->> 'name' = 'سارة', 'Yasser gets Sara''s card';
  r := (t -> 'cards' -> 0 ->> 'id')::bigint;
  perform couples.open_reveal(r);
  -- Yasser comments on the card HE sent
  a := couples.get_archive();
  perform couples.add_comment(((select i ->> 'id' from jsonb_array_elements(a -> 0 -> 'items') i where (i ->> 'from_me')::boolean))::bigint, 'وانتي كمان');
  a := couples.get_archive();
  assert jsonb_array_length(a -> 0 -> 'items') = 2, 'shared memories: both directions';
  assert jsonb_array_length((select i -> 'comments' from jsonb_array_elements(a -> 0 -> 'items') i where (i ->> 'from_me')::boolean)) = 2,
    'both comments on the same card';
  -- he cannot open or favourite what was sent to Sara
  begin
    perform couples.open_reveal((select (i ->> 'id')::bigint from jsonb_array_elements(a -> 0 -> 'items') i where (i ->> 'from_me')::boolean));
    assert false, 'only the recipient opens';
  exception when sqlstate 'P0002' then null; end;
end $$;

-- 6. shared dates
do $$ begin
  set local role authenticated;
  perform couples.save_event(null, 'عيد ميلاد', '🎂', couples.cairo_today() + 3, true);
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$ begin
  set local role authenticated;
  assert jsonb_array_length(couples.list_events() -> 'all') = 1, 'Sara sees the shared date';
  assert jsonb_array_length(couples.get_today() -> 'events') = 1;
end $$;

-- 7. unlink: Sara keeps memories, Yasser deletes his side; unopened cards go back to the queue
do $$ declare v_cat bigint; begin
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
  set local role authenticated;
  select (c ->> 'id')::bigint into v_cat from jsonb_array_elements(couples.list_categories()) c where c ->> 'name' = 'أغنية';
  perform couples.add_items(v_cat, '[{"url":"https://youtu.be/a"}]');
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$ begin
  set local role authenticated;
  assert jsonb_array_length(couples.get_today() -> 'cards') = 2, 'song waiting unopened';
  perform couples.unlink(false);
  assert couples.whoami() -> 'partner' = 'null'::jsonb;
  assert jsonb_array_length(couples.get_archive()) = 1, 'Sara keeps memories';
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
do $$ begin
  set local role authenticated;
  assert (select count(*) from jsonb_array_elements(couples.list_items()) i where i -> 'reveal' = 'null'::jsonb) = 1,
    'unopened song is back in the queue';
  perform couples.delete_old_memories();
  assert jsonb_array_length(couples.get_archive()) = 0, 'Yasser deleted his side';
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
do $$ begin
  set local role authenticated;
  assert jsonb_array_length(couples.get_archive()) = 1, 'Sara still has hers';
  perform couples.delete_old_memories();
end $$;
do $$ begin
  assert (select count(*) from couples.pairs) = 0, 'both deleted → gone for good';
end $$;

-- 8. invite link
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
do $$ declare tok text; begin
  set local role authenticated;
  tok := couples.invite_link_token();
  assert couples.invite_link_token() = tok, 'one link per person';
  perform set_config('test.tok', tok, false);
end $$;
do $$ begin
  set local role anon;
  assert couples.invite_info(current_setting('test.tok')) -> 'from' ->> 'name' = 'other', 'anon sees who invited';
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
do $$ begin
  set local role authenticated;
  perform couples.accept_invite(current_setting('test.tok'));
  assert couples.whoami() -> 'partner' ->> 'name' = 'other', 'linked by link';
end $$;

-- 8b. deleting a category: seen cards stay in memories, the rest goes
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
do $$ declare v_cat bigint; r bigint; begin
  set local role authenticated;
  select (c ->> 'id')::bigint into v_cat from jsonb_array_elements(couples.list_categories()) c where c ->> 'name' = 'فيلم';
  perform couples.add_items(v_cat, '[{"body":"فيلم اتشاف"},{"body":"فيلم لسه"}]');
  perform set_config('test.cat', v_cat::text, false);
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
do $$ declare t jsonb; begin
  set local role authenticated;
  t := couples.get_today();
  perform couples.open_reveal((select (c ->> 'id')::bigint from jsonb_array_elements(t -> 'cards') c where c -> 'category' ->> 'name' = 'فيلم'));
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-00000000000c');
do $$ declare n int; begin
  set local role authenticated;
  n := jsonb_array_length(couples.list_categories());
  perform couples.delete_category(current_setting('test.cat')::bigint);
  assert jsonb_array_length(couples.list_categories()) = n - 1, 'category gone from the list';
  assert (select count(*) from jsonb_array_elements(couples.get_archive() -> 0 -> 'items') i where i ->> 'body' = 'فيلم اتشاف') = 1,
    'seen card still in memories';
  assert (select count(*) from jsonb_array_elements(couples.list_items()) i where i ->> 'body' = 'فيلم لسه') = 0, 'unseen card removed';
  -- an empty category is deleted for good
  perform couples.delete_category((select (c ->> 'id')::bigint from jsonb_array_elements(couples.list_categories()) c where c ->> 'name' = 'صورة'));
end $$;
do $$ begin
  assert not exists (select 1 from couples.categories where owner = '00000000-0000-0000-0000-00000000000c' and name = 'صورة'), 'empty one removed';
end $$;

-- 9. the API needs a signed-in user
select set_config('request.jwt.claim.sub', '', false);
do $$ begin
  set local role anon;
  begin
    perform couples.get_today();
    assert false, 'anon cannot call';
  exception when insufficient_privilege then null; end;
end $$;

\o
select 'ALL COUPLES DB TESTS PASSED' as result;
