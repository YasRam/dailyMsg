-- Business-logic tests. Every check is an ASSERT; the run stops at the first failure.
\set ON_ERROR_STOP 1

\o /dev/null
-- pin the clock after the default release times (cards 12:00, sentences 10:00)
set app.now_time = '13:00';

-- helpers -------------------------------------------------------------
create or replace function pg_temp.reset() returns void language sql as $$
  truncate public.comments, public.bonus_grants, public.reveals, public.items,
           public.banner_log, public.events restart identity cascade;
$$;
-- simulate "the next day": move every reveal one day back
create or replace function pg_temp.next_day() returns void language sql as $$
  update public.reveals set reveal_date = reveal_date - 1;
$$;
create or replace function pg_temp.cards(p_cat bigint default null) returns jsonb language sql as $$
  select coalesce(jsonb_agg(c), '[]') from jsonb_array_elements(public.get_today() -> 'cards') c
  where p_cat is null or (c -> 'category' ->> 'id')::bigint = p_cat;
$$;

-- 1. empty queue → fallback "صباح الخير" for رسالة only ---------------
select pg_temp.reset();
do $$ declare c jsonb; begin
  set local role anon;
  c := pg_temp.cards();
  assert jsonb_array_length(c) = 1, 'only رسالة has a fallback: ' || c;
  assert (c -> 0 ->> 'is_fallback')::bool, 'card should be the fallback';
  assert c -> 0 ->> 'body' is null, 'body hidden before scratching';
end $$;

-- 2. unopened fallback is replaced when a real message is added --------
do $$ declare c jsonb; begin
  set local role anon;
  perform public.add_items(1, '[{"body":"حقيقية"}]');
  c := pg_temp.cards(1);
  assert jsonb_array_length(c) = 1 and not (c -> 0 ->> 'is_fallback')::bool, 'fallback upgraded: ' || c;
  assert public.open_reveal((c -> 0 ->> 'id')::bigint) ->> 'body' = 'حقيقية';
end $$;

-- 3. one queue card per day, stable across calls, unopened carries over -
select pg_temp.reset();
do $$ declare c jsonb; begin
  set local role anon;
  perform public.add_items(1, '[{"body":"q1"},{"body":"q2"}]');
  c := pg_temp.cards(1);
  assert jsonb_array_length(c) = 1, 'one queue card per day';
  assert pg_temp.cards(1) -> 0 ->> 'id' = c -> 0 ->> 'id', 'same card on refresh';
end $$;
select pg_temp.next_day();
do $$ begin
  set local role anon;
  assert jsonb_array_length(pg_temp.cards(1)) = 1, 'unopened card carried over, no extra queue card';
  assert public.open_reveal((pg_temp.cards(1) -> 0 ->> 'id')::bigint) ->> 'body' = 'q1', 'q1 first';
end $$;
select pg_temp.next_day();
do $$ begin
  set local role anon;
  assert public.open_reveal((pg_temp.cards(1) -> 0 ->> 'id')::bigint) ->> 'body' = 'q2', 'then q2';
end $$;

-- 4. everything dated for today shows today (all of them) -----------------
select pg_temp.reset();
do $$ declare today date := (now() at time zone 'Africa/Cairo')::date; begin
  set local role anon;
  perform public.add_items(1, jsonb_build_array(
    jsonb_build_object('body', 'd1', 'scheduled_for', today),
    jsonb_build_object('body', 'd2', 'scheduled_for', today),
    jsonb_build_object('body', 'queued')));
end $$;
do $$ begin
  set local role anon;
  assert jsonb_array_length(pg_temp.cards(1)) = 2, 'both dated cards today, queue waits';
end $$;

-- 5. queue order follows reorder_items -----------------------------------
select pg_temp.reset();
do $$ begin
  set local role anon;
  perform public.add_items(1, '[{"body":"a"},{"body":"b"},{"body":"c"}]');
  perform public.reorder_items(1, array[3, 1, 2]::bigint[]);
  assert public.open_reveal((pg_temp.cards(1) -> 0 ->> 'id')::bigint) ->> 'body' = 'c', 'reordered queue';
end $$;

-- 6. comments, archive order, relock --------------------------------------
do $$ declare r bigint; begin
  set local role anon;
  r := (pg_temp.cards(1) -> 0 ->> 'id')::bigint;
  perform public.add_comment(r, 'حلوة');
  assert jsonb_array_length(public.get_archive() -> 0 -> 'items' -> 0 -> 'comments') = 1, 'comment in archive';
  perform public.relock_item(3);
  assert (pg_temp.cards(1) -> 0 ->> 'opened_at') is null, 'relocked card is closed again';
  assert jsonb_array_length(public.open_reveal(r) -> 'comments') = 1, 'comments kept after relock';
end $$;

-- 7. opened items can't be edited but can be deleted ---------------------
do $$ begin
  set local role anon;
  begin
    perform public.save_item(3, 'x', null, null, null, null);
    assert false, 'editing an opened item must fail';
  exception when others then
    assert sqlerrm = 'locked', 'expected locked, got ' || sqlerrm;
  end;
  perform public.delete_item(3);
  assert not exists (select 1 from jsonb_array_elements(public.list_items()) e where (e ->> 'id')::int = 3);
end $$;

-- 8. bonus: needs undated items, adds a second card -----------------------
select pg_temp.reset();
do $$ begin
  set local role anon;
  perform public.add_items(1, '[{"body":"today"},{"body":"extra"}]');
  perform pg_temp.cards();
  perform public.grant_bonus(1);
  assert public.claim_bonus(1) ->> 'kind' = 'bonus';
  begin
    perform public.grant_bonus(1);
    assert false, 'no undated items left → grant must fail';
  exception when others then
    assert sqlerrm = 'no_messages', sqlerrm;
  end;
end $$;

-- 9. morning sentences: sent once a day, shown in the app and first in ذكرياتنا
select pg_temp.reset();
do $$ begin
  set local role anon;
  perform public.add_items(4, '[{"body":"صباح الفل"},{"body":"بكرة"}]');
  perform public.add_items(1, '[{"body":"رسالة"}]');
end $$;
do $$ begin
  set local role service_role;
  assert jsonb_array_length(public.take_morning_notifications()) = 1, 'one sentence sent';
end $$;
do $$ begin   -- next cron run = a new transaction
  set local role service_role;
  assert jsonb_array_length(public.take_morning_notifications()) = 0, 'not sent twice';
end $$;
do $$ declare t jsonb; begin
  set local role anon;
  t := public.get_today();
  assert t -> 'morning' -> 0 ->> 'body' = 'صباح الفل', 'morning sentence in the app: ' || (t -> 'morning');
  perform public.open_reveal((t -> 'cards' -> 0 ->> 'id')::bigint);
  assert public.get_archive() -> 0 -> 'items' -> 0 -> 'category' ->> 'name' = 'جملة الصبح', 'morning first in archive';
end $$;

-- 10. security: tables closed to the API, internal functions locked -------
do $$ begin
  set local role anon;
  begin
    perform 1 from public.items;
    assert false, 'anon must not read items directly';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.take_morning_notifications();
    assert false, 'anon must not call service functions';
  exception when insufficient_privilege then null;
  end;
end $$;

-- 11. events: 10-day and same-day reminders -------------------------------
select pg_temp.reset();
do $$ declare today date := (now() at time zone 'Africa/Cairo')::date; begin
  set local role anon;
  perform public.save_event(null, 'بعد ١٠', '🎂', today + 10, false);
  perform public.save_event(null, 'النهارده', '💍', today, false);
  perform public.save_event(null, 'بعد ٣', '🎉', today + 3, false);
  set local role service_role;
  assert jsonb_array_length(public.due_event_reminders()) = 2, 'reminders at 10 days and on the day';
end $$;
do $$ declare today date := (now() at time zone 'Africa/Cairo')::date; t jsonb; begin
  set local role anon;
  perform public.save_event(null, 'بعد ٣٠', '💐', today + 30, false, 30);
  perform public.save_event(null, 'بعد ٢٠', '🌙', today + 20, false);       -- default 10 → hidden for now
  t := public.get_today();
  assert jsonb_array_length(t -> 'events') = 4, 'Sara sees only dates inside their window: ' || (t -> 'events');
  assert jsonb_array_length(public.list_events() -> 'upcoming') = 5, 'sender sees all';
  set local role service_role;
  assert jsonb_array_length(public.due_event_reminders()) = 3, 'reminder 30 days before for the 30-day one';
end $$;


-- 11b. favourites: only opened cards; relock clears it
select pg_temp.reset();
do $$ declare r bigint; begin
  set local role anon;
  perform public.add_items(1, '[{"body":"حلوة"}]');
  r := (pg_temp.cards(1) -> 0 ->> 'id')::bigint;
  begin
    perform public.set_favorite(r, true);
    assert false, 'unopened card cannot be a favourite';
  exception when sqlstate 'P0002' then null; end;
  perform public.open_reveal(r);
  assert public.set_favorite(r, true), 'favourite on';
  assert (public.get_archive() -> 0 -> 'items' -> 0 ->> 'favorite')::boolean, 'archive shows favourite';
  perform public.relock_item(1);
end $$;
do $$ begin
  assert not (select favorite from public.reveals where item_id = 1), 'relock clears favourite';
end $$;

-- 12. release times: nothing new before the category's time; yesterday stays visible
select pg_temp.reset();
set app.now_time = '13:00';
do $$ begin
  set local role anon;
  perform public.add_items(1, '[{"body":"امبارح"},{"body":"النهارده"}]');
  perform public.open_reveal((pg_temp.cards(1) -> 0 ->> 'id')::bigint);
end $$;
select pg_temp.next_day();
set app.now_time = '11:00';
do $$ declare t jsonb; begin
  set local role anon;
  t := public.get_today();
  assert jsonb_array_length(t -> 'cards') = 0, 'no card before 12:00: ' || (t -> 'cards');
  assert t -> 'previous' -> 0 ->> 'body' = 'امبارح', 'yesterday still visible: ' || (t -> 'previous');
end $$;
do $$ begin
  set local role service_role;
  assert public.release_due_cards() = 0, 'nothing due at 11:00';
end $$;
set app.now_time = '12:00';
do $$ begin
  set local role service_role;
  assert public.release_due_cards() = 1, 'released at 12:00';
  assert public.release_due_cards() = 0, 'released only once';
end $$;
do $$ declare t jsonb; begin
  set local role anon;
  t := public.get_today();
  assert jsonb_array_length(t -> 'cards') = 1 and jsonb_array_length(t -> 'previous') = 0, 'today replaces yesterday';
end $$;

-- 13. a category's own time
select pg_temp.reset();
update public.categories set release_time = '21:00' where id = 2;
set app.now_time = '13:00';
do $$ begin
  set local role anon;
  perform public.add_items(2, '[{"url":"https://youtu.be/a"}]');
  assert jsonb_array_length(pg_temp.cards(2)) = 0, 'song waits for 21:00';
end $$;
set app.now_time = '21:00';
do $$ begin
  set local role anon;
  assert jsonb_array_length(pg_temp.cards(2)) = 1, 'song at 21:00';
end $$;
update public.categories set release_time = '12:00' where id = 2;

-- 14. show_now releases a card immediately (and a sentence as already sent)
select pg_temp.reset();
set app.now_time = '08:00';
do $$ declare r jsonb; begin
  set local role anon;
  perform public.add_items(1, '[{"body":"دلوقتي"}]');
  perform public.add_items(4, '[{"body":"جملة دلوقتي"}]');
  assert jsonb_array_length(pg_temp.cards(1)) = 0, 'nothing at 08:00';
  r := public.show_now(1);
  assert r ->> 'delivery' = 'scratch';
  assert jsonb_array_length(pg_temp.cards(1)) = 1, 'shown now';
  r := public.show_now(2);
  assert r ->> 'delivery' = 'notification';
  assert public.get_today() -> 'morning' -> 0 ->> 'body' = 'جملة دلوقتي', 'sentence shown in the app';
end $$;
do $$ begin
  set local role service_role;
  assert public.sent_sentence(2) ->> 'body' = 'جملة دلوقتي';
end $$;
set app.now_time = '13:00';

\o
select 'ALL DB TESTS PASSED' as result;
