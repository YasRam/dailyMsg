-- =====================================================================
--  couples: the accounts version (branch `accounts`).
--  Everything lives in its own schema, so Sara's live app (schema public)
--  is not touched. The app reaches it through PostgREST with
--  db.schema = 'couples' (add "couples" to Settings → API → Exposed schemas).
--
--  People sign in (Supabase Auth). Each person links to ONE partner
--  (invite link or the partner's code + accept). Each person has their own
--  categories / queue and sends to the partner; important dates and
--  memories are shared by the pair. Both can comment on any card.
-- =====================================================================
create schema if not exists couples;
grant usage on schema couples to anon, authenticated, service_role;

create type couples.delivery_kind as enum ('scratch', 'notification', 'banner');
create type couples.reveal_kind   as enum ('daily', 'bonus');
create type couples.request_status as enum ('pending', 'accepted', 'declined', 'cancelled');

-- ---------------------------------------------------------------------
-- Tables (closed to the API: only the functions below touch them)
-- ---------------------------------------------------------------------
create table couples.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 40),
  link_code    text not null unique,
  created_at   timestamptz not null default now()
);

create table couples.pairs (
  id         bigint generated always as identity primary key,
  user_a     uuid not null references couples.profiles (id) on delete cascade,
  user_b     uuid not null references couples.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  ended_at   timestamptz,
  hidden_a   boolean not null default false,   -- memories deleted by user_a
  hidden_b   boolean not null default false,
  check (user_a <> user_b)
);
create index pairs_a_idx on couples.pairs (user_a) where ended_at is null;
create index pairs_b_idx on couples.pairs (user_b) where ended_at is null;

create table couples.requests (
  id         bigint generated always as identity primary key,
  from_user  uuid not null references couples.profiles (id) on delete cascade,
  to_user    uuid references couples.profiles (id) on delete cascade,  -- null = invite link
  token      text unique,                                               -- invite link token
  status     couples.request_status not null default 'pending',
  created_at timestamptz not null default now(),
  check (to_user is not null or token is not null)
);
create index requests_to_idx on couples.requests (to_user) where status = 'pending';

create table couples.categories (
  id            bigint generated always as identity primary key,
  owner         uuid not null references couples.profiles (id) on delete cascade,
  name          text not null check (char_length(name) between 1 and 40),
  emoji         text not null default '💌',
  delivery      couples.delivery_kind not null default 'scratch',
  fallback_text text,
  card_title    text check (card_title is null or char_length(card_title) <= 80),
  release_time  time not null default '12:00',
  sort_order    int not null default 0,
  is_active     boolean not null default true,
  created_at    timestamptz not null default now()
);
create index categories_owner_idx on couples.categories (owner);

create table couples.items (
  id            bigint generated always as identity primary key,
  category_id   bigint not null references couples.categories (id) on delete cascade,
  owner         uuid not null references couples.profiles (id) on delete cascade,
  body          text check (char_length(body) between 1 and 2000),
  url           text check (url is null or char_length(url) <= 500),
  meta          jsonb not null default '{}'::jsonb,
  image_path    text check (image_path is null or char_length(image_path) <= 200),
  scheduled_for date,
  position      double precision,
  is_fallback   boolean not null default false,
  created_at    timestamptz not null default now(),
  constraint items_has_content check (body is not null or url is not null or image_path is not null)
);
create index items_queue_idx on couples.items (category_id, position);

create table couples.reveals (
  id          bigint generated always as identity primary key,
  item_id     bigint not null unique references couples.items (id) on delete cascade,
  category_id bigint not null references couples.categories (id) on delete cascade,
  pair_id     bigint not null references couples.pairs (id) on delete cascade,
  recipient   uuid not null references couples.profiles (id) on delete cascade,
  kind        couples.reveal_kind not null,
  reveal_date date not null,
  opened_at   timestamptz,
  favorite    boolean not null default false,
  created_at  timestamptz not null default now()
);
create index reveals_category_day_idx on couples.reveals (category_id, reveal_date, kind);
create index reveals_recipient_idx on couples.reveals (recipient, reveal_date);

create table couples.comments (
  id         bigint generated always as identity primary key,
  reveal_id  bigint not null references couples.reveals (id) on delete cascade,
  author     uuid not null references couples.profiles (id) on delete cascade,
  body       text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index comments_reveal_idx on couples.comments (reveal_id);

create table couples.bonus_grants (
  id          bigint generated always as identity primary key,
  category_id bigint not null references couples.categories (id) on delete cascade,
  granted_at  timestamptz not null default now(),
  used_at     timestamptz,
  reveal_id   bigint unique references couples.reveals (id) on delete set null
);

create table couples.events (
  id          bigint generated always as identity primary key,
  pair_id     bigint not null references couples.pairs (id) on delete cascade,
  created_by  uuid references couples.profiles (id) on delete set null,
  title       text not null check (char_length(title) between 1 and 80),
  emoji       text not null default '📅',
  event_date  date not null,
  yearly      boolean not null default true,
  remind_days int not null default 10 check (remind_days between 1 and 365),
  created_at  timestamptz not null default now()
);

create table couples.banner_log (
  recipient  uuid not null references couples.profiles (id) on delete cascade,
  pair_id    bigint not null references couples.pairs (id) on delete cascade,
  day        date not null,
  body       text,
  emoji      text,
  image_path text,
  created_at timestamptz not null default now(),
  primary key (recipient, day)
);

create table couples.push_subscriptions (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references couples.profiles (id) on delete cascade,
  endpoint   text not null unique,
  p256dh     text not null,
  auth       text not null,
  created_at timestamptz not null default now()
);
create index push_subscriptions_user_idx on couples.push_subscriptions (user_id);

do $$
declare t text;
begin
  foreach t in array array['profiles','pairs','requests','categories','items','reveals','comments',
                           'bonus_grants','events','banner_log','push_subscriptions'] loop
    execute format('alter table couples.%I enable row level security', t);
    execute format('revoke all on couples.%I from anon, authenticated', t);
    execute format('grant all on couples.%I to service_role', t);
  end loop;
end $$;

create or replace function couples.clear_favorite_on_relock()
returns trigger language plpgsql set search_path = '' as $$
begin
  if old.opened_at is not null and new.opened_at is null then
    new.favorite := false;
  end if;
  return new;
end $$;
create trigger reveals_clear_favorite before update of opened_at on couples.reveals
  for each row execute function couples.clear_favorite_on_relock();

-- ---------------------------------------------------------------------
-- Who is calling, and who is their partner
-- ---------------------------------------------------------------------
create or replace function couples.cairo_today() returns date
language sql stable set search_path = '' as $$ select (now() at time zone 'Africa/Cairo')::date $$;

create or replace function couples.cairo_now_time() returns time
language sql stable set search_path = '' as $$
  select coalesce(nullif(current_setting('app.now_time', true), '')::time,
                  (now() at time zone 'Africa/Cairo')::time)
$$;

create or replace function couples.me() returns uuid
language plpgsql stable set search_path = '' as $$
declare v uuid := auth.uid();
begin
  if v is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  return v;
end $$;

create or replace function couples.active_pair(p_user uuid) returns couples.pairs
language sql stable security definer set search_path = '' as $$
  select * from couples.pairs
  where ended_at is null and (user_a = p_user or user_b = p_user)
  limit 1
$$;

create or replace function couples.partner_of(p_user uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select case when p.user_a = p_user then p.user_b else p.user_a end
  from couples.pairs p
  where p.ended_at is null and (p.user_a = p_user or p.user_b = p_user)
  limit 1
$$;

create or replace function couples.new_link_code() returns text
language plpgsql volatile set search_path = '' as $$
declare
  v text;
  -- no 0/O/1/I to avoid typos when reading the code out
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
begin
  loop
    select string_agg(substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1), '')
      into v from generate_series(1, 6);
    exit when not exists (select 1 from couples.profiles where link_code = v);
  end loop;
  return v;
end $$;

-- a profile for every new account (name from Google or the sign-up form)
create or replace function couples.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into couples.profiles (id, display_name, link_code)
  values (
    new.id,
    left(coalesce(nullif(btrim(new.raw_user_meta_data ->> 'name'), ''),
                  nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''),
                  split_part(coalesce(new.email, 'صديق'), '@', 1)), 40),
    couples.new_link_code())
  on conflict (id) do nothing;
  return new;
end $$;
create trigger couples_on_auth_user_created after insert on auth.users
  for each row execute function couples.handle_new_user();

-- ---------------------------------------------------------------------
-- Account & pairing API
-- ---------------------------------------------------------------------
create or replace function couples.profile_json(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', p.id, 'name', p.display_name) from couples.profiles p where p.id = p_id
$$;

create or replace function couples.whoami() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_me   uuid := couples.me();
  v_prof couples.profiles;
  v_pair couples.pairs;
begin
  select * into v_prof from couples.profiles where id = v_me;
  if v_prof.id is null then   -- account made before the trigger existed
    insert into couples.profiles (id, display_name, link_code)
    select u.id, left(coalesce(nullif(btrim(u.raw_user_meta_data ->> 'name'), ''),
                               nullif(btrim(u.raw_user_meta_data ->> 'full_name'), ''),
                               split_part(coalesce(u.email, 'صديق'), '@', 1)), 40),
           couples.new_link_code()
    from auth.users u where u.id = v_me
    returning * into v_prof;
  end if;
  v_pair := couples.active_pair(v_me);

  return jsonb_build_object(
    'me', jsonb_build_object('id', v_prof.id, 'name', v_prof.display_name, 'code', v_prof.link_code),
    'partner', case when v_pair.id is null then null
                    else couples.profile_json(case when v_pair.user_a = v_me then v_pair.user_b else v_pair.user_a end) end,
    'pair_id', v_pair.id,
    'incoming', (
      select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'from', couples.profile_json(r.from_user),
                                                   'created_at', r.created_at) order by r.id desc), '[]'::jsonb)
      from couples.requests r where r.to_user = v_me and r.status = 'pending'),
    'outgoing', (
      select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'to', couples.profile_json(r.to_user),
                                                   'created_at', r.created_at) order by r.id desc), '[]'::jsonb)
      from couples.requests r where r.from_user = v_me and r.to_user is not null and r.status = 'pending')
  );
end $$;

create or replace function couples.update_profile(p_name text) returns void
language plpgsql volatile security definer set search_path = '' as $$
begin
  update couples.profiles set display_name = left(btrim(p_name), 40)
   where id = couples.me() and btrim(p_name) <> '';
end $$;

-- send a request to the person who owns this code
create or replace function couples.request_by_code(p_code text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_me   uuid := couples.me();
  v_to   uuid;
  v_id   bigint;
begin
  select id into v_to from couples.profiles where link_code = upper(btrim(p_code));
  if v_to is null then
    raise exception 'code_not_found' using errcode = 'P0002';
  end if;
  if v_to = v_me then
    raise exception 'own_code' using errcode = 'P0001';
  end if;
  if (couples.active_pair(v_me)).id is not null then
    raise exception 'already_paired' using errcode = 'P0001';
  end if;
  if (couples.active_pair(v_to)).id is not null then
    raise exception 'partner_paired' using errcode = 'P0001';
  end if;

  -- they already asked me → that's a yes from both
  select id into v_id from couples.requests
   where from_user = v_to and to_user = v_me and status = 'pending' limit 1;
  if v_id is not null then
    return couples.respond_request(v_id, true);
  end if;

  select id into v_id from couples.requests
   where from_user = v_me and to_user = v_to and status = 'pending' limit 1;
  if v_id is null then
    insert into couples.requests (from_user, to_user) values (v_me, v_to) returning id into v_id;
  end if;
  return jsonb_build_object('request_id', v_id, 'to', couples.profile_json(v_to));
end $$;

-- an invite link of mine (one per person, reused)
create or replace function couples.invite_link_token() returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_me  uuid := couples.me();
  v_tok text;
begin
  select token into v_tok from couples.requests
   where from_user = v_me and to_user is null and status = 'pending' limit 1;
  if v_tok is null then
    v_tok := replace(gen_random_uuid()::text, '-', '');
    insert into couples.requests (from_user, token) values (v_me, v_tok);
  end if;
  return v_tok;
end $$;

-- who invited me (shown on /join before and after signing in)
create or replace function couples.invite_info(p_token text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('from', couples.profile_json(r.from_user),
                            'available', (couples.active_pair(r.from_user)).id is null)
  from couples.requests r
  where r.token = p_token and r.status = 'pending' and r.to_user is null
$$;

create or replace function couples.make_pair(p_a uuid, p_b uuid) returns bigint
language plpgsql volatile security definer set search_path = '' as $$
declare v_id bigint;
begin
  -- one pair at a time for each person
  perform pg_advisory_xact_lock(hashtext('pair'), hashtext(least(p_a::text, p_b::text)));
  if (couples.active_pair(p_a)).id is not null or (couples.active_pair(p_b)).id is not null then
    raise exception 'already_paired' using errcode = 'P0001';
  end if;
  insert into couples.pairs (user_a, user_b) values (p_a, p_b) returning id into v_id;
  -- other open requests of either person are no longer needed
  update couples.requests set status = 'cancelled'
   where status = 'pending' and (from_user in (p_a, p_b) or to_user in (p_a, p_b));
  return v_id;
end $$;

create or replace function couples.accept_invite(p_token text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_me  uuid := couples.me();
  v_req couples.requests;
begin
  select * into v_req from couples.requests
   where token = p_token and status = 'pending' and to_user is null for update;
  if v_req.id is null then
    raise exception 'invite_not_found' using errcode = 'P0002';
  end if;
  if v_req.from_user = v_me then
    raise exception 'own_invite' using errcode = 'P0001';
  end if;
  perform couples.make_pair(v_req.from_user, v_me);
  return jsonb_build_object('partner', couples.profile_json(v_req.from_user));
end $$;

create or replace function couples.respond_request(p_id bigint, p_accept boolean) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_me  uuid := couples.me();
  v_req couples.requests;
begin
  select * into v_req from couples.requests
   where id = p_id and to_user = v_me and status = 'pending' for update;
  if v_req.id is null then
    raise exception 'request_not_found' using errcode = 'P0002';
  end if;
  if not p_accept then
    update couples.requests set status = 'declined' where id = p_id;
    return jsonb_build_object('accepted', false);
  end if;
  perform couples.make_pair(v_req.from_user, v_me);
  return jsonb_build_object('accepted', true, 'partner', couples.profile_json(v_req.from_user));
end $$;

create or replace function couples.cancel_request(p_id bigint) returns void
language sql volatile security definer set search_path = '' as $$
  update couples.requests set status = 'cancelled'
   where id = p_id and from_user = couples.me() and status = 'pending'
$$;

-- end the pair. Memories stay unless this person deletes them (for themself);
-- when both sides deleted them, they are removed for good.
-- Cards that were waiting unopened go back to their sender's queue.
create or replace function couples.unlink(p_delete_memories boolean default false) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_me   uuid := couples.me();
  v_pair couples.pairs := couples.active_pair(v_me);
begin
  if v_pair.id is null then
    raise exception 'not_paired' using errcode = 'P0002';
  end if;
  delete from couples.reveals where pair_id = v_pair.id and opened_at is null;
  update couples.pairs
     set ended_at = now(),
         hidden_a = hidden_a or (p_delete_memories and user_a = v_me),
         hidden_b = hidden_b or (p_delete_memories and user_b = v_me)
   where id = v_pair.id;
  delete from couples.pairs where id = v_pair.id and hidden_a and hidden_b;
end $$;

-- delete the memories of an ended pair later on
create or replace function couples.delete_old_memories() returns void
language plpgsql volatile security definer set search_path = '' as $$
declare v_me uuid := couples.me();
begin
  update couples.pairs set hidden_a = hidden_a or user_a = v_me, hidden_b = hidden_b or user_b = v_me
   where ended_at is not null and (user_a = v_me or user_b = v_me);
  delete from couples.pairs where ended_at is not null and hidden_a and hidden_b;
end $$;

-- ---------------------------------------------------------------------
-- Default categories for a new account (same as the original app)
-- ---------------------------------------------------------------------
create or replace function couples.seed_categories(p_owner uuid) returns void
language sql volatile security definer set search_path = '' as $$
  insert into couples.categories (owner, name, emoji, delivery, sort_order, release_time, fallback_text)
  select p_owner, v.name, v.emoji, v.delivery::couples.delivery_kind, v.sort_order, v.release_time::time, v.fallback
  from (values
    ('رسالة',      '💌', 'scratch',      10, '12:00', null),
    ('أغنية',      '🎵', 'scratch',      20, '12:00', null),
    ('فيلم',       '🎬', 'scratch',      30, '12:00', null),
    ('صورة',       '📸', 'scratch',      40, '12:00', null),
    ('جملة الصبح', '🔔', 'notification', 50, '10:00', null),
    ('جملة ثابتة', '✨', 'banner',       60, '12:00', null)
  ) as v(name, emoji, delivery, sort_order, release_time, fallback)
  where not exists (select 1 from couples.categories c where c.owner = p_owner)
$$;

create or replace function couples.seed_categories_on_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform couples.seed_categories(new.id);
  return new;
end $$;
create trigger profiles_seed_categories after insert on couples.profiles
  for each row execute function couples.seed_categories_on_profile();

-- ---------------------------------------------------------------------
-- Card logic (ported from the original app, per sender → their partner)
-- ---------------------------------------------------------------------
create or replace function couples.comments_json(p_reveal_id bigint) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', c.id, 'author_id', c.author, 'author_name', p.display_name,
           -- the original UI's words: the card's receiver / its sender
           'author', case when c.author = r.recipient then 'receiver' else 'sender' end,
           'body', c.body, 'created_at', c.created_at
         ) order by c.created_at), '[]'::jsonb)
  from couples.comments c
  join couples.reveals r on r.id = c.reveal_id
  join couples.profiles p on p.id = c.author
  where c.reveal_id = p_reveal_id
$$;

create or replace function couples.reveal_json(p_reveal couples.reveals) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id',          p_reveal.id,
    'kind',        p_reveal.kind,
    'reveal_date', p_reveal.reveal_date,
    'opened_at',   p_reveal.opened_at,
    'favorite',    p_reveal.favorite,
    'from_me',     i.owner = auth.uid(),
    'from',        couples.profile_json(i.owner),
    'category',    jsonb_build_object('id', c.id, 'name', c.name, 'emoji', c.emoji,
                                      'delivery', c.delivery, 'card_title', c.card_title),
    'body',        case when p_reveal.opened_at is not null then i.body end,
    'url',         case when p_reveal.opened_at is not null then i.url end,
    'meta',        case when p_reveal.opened_at is not null then i.meta end,
    'image_path',  case when p_reveal.opened_at is not null then i.image_path end,
    'is_fallback', i.is_fallback,
    'comments',    case when p_reveal.opened_at is not null
                        then couples.comments_json(p_reveal.id) else '[]'::jsonb end
  )
  from couples.items i
  join couples.categories c on c.id = i.category_id
  where i.id = p_reveal.item_id
$$;

create or replace function couples.next_item_id(p_category_id bigint, p_include_dated boolean) returns bigint
language sql volatile security definer set search_path = '' as $$
  select i.id
  from couples.items i
  where i.category_id = p_category_id
    and not i.is_fallback
    and not exists (select 1 from couples.reveals r where r.item_id = i.id)
    and (i.scheduled_for is null or (p_include_dated and i.scheduled_for <= couples.cairo_today()))
  order by i.scheduled_for nulls last, i.position nulls last, i.created_at, i.id
  limit 1
  for update of i skip locked
$$;

create or replace function couples.create_fallback_item(p_category_id bigint) returns bigint
language sql volatile security definer set search_path = '' as $$
  insert into couples.items (category_id, owner, body, is_fallback)
  select c.id, c.owner, c.fallback_text, true
  from couples.categories c
  where c.id = p_category_id and c.fallback_text is not null
  returning id
$$;

-- today's card(s) of one sender category, given to the sender's partner
create or replace function couples.ensure_daily(p_category_id bigint, p_opened boolean default false) returns int
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_today   date := couples.cairo_today();
  v_now     time := couples.cairo_now_time();
  v_cat     couples.categories;
  v_pair    couples.pairs;
  v_to      uuid;
  v_item_id bigint;
  v_old     bigint;
  v_reveal  couples.reveals;
  v_new     int := 0;
  v_n       int;
begin
  perform pg_advisory_xact_lock(hashtext('daily'), p_category_id::int);
  select * into v_cat from couples.categories where id = p_category_id;
  v_pair := couples.active_pair(v_cat.owner);
  if v_pair.id is null then
    return 0;   -- not linked yet: cards wait in the queue
  end if;
  v_to := case when v_pair.user_a = v_cat.owner then v_pair.user_b else v_pair.user_a end;

  -- 1) carry over every unopened card from previous days
  update couples.reveals set reveal_date = v_today
   where category_id = p_category_id and pair_id = v_pair.id and kind = 'daily'
     and opened_at is null and reveal_date < v_today;

  -- 2) dated items whose day and time have come
  insert into couples.reveals (item_id, category_id, pair_id, recipient, kind, reveal_date, opened_at)
  select i.id, p_category_id, v_pair.id, v_to, 'daily', v_today, case when p_opened then now() end
  from couples.items i
  where i.category_id = p_category_id and not i.is_fallback and i.scheduled_for is not null
    and (i.scheduled_for < v_today or (i.scheduled_for = v_today and v_cat.release_time <= v_now))
    and not exists (select 1 from couples.reveals r where r.item_id = i.id)
  order by i.scheduled_for, i.position nulls last, i.id;
  get diagnostics v_n = row_count;
  v_new := v_new + v_n;

  -- 3) nothing today yet and no dated item still waiting for later today
  if not exists (
       select 1 from couples.reveals
       where category_id = p_category_id and pair_id = v_pair.id and kind = 'daily' and reveal_date = v_today)
     and not exists (
       select 1 from couples.items i
       where i.category_id = p_category_id and not i.is_fallback and i.scheduled_for = v_today
         and not exists (select 1 from couples.reveals r where r.item_id = i.id))
  then
    if v_cat.release_time > v_now then
      return v_new;
    end if;
    v_item_id := couples.next_item_id(p_category_id, false);
    if v_item_id is null then
      v_item_id := couples.create_fallback_item(p_category_id);
    end if;
    if v_item_id is not null then
      insert into couples.reveals (item_id, category_id, pair_id, recipient, kind, reveal_date, opened_at)
      values (v_item_id, p_category_id, v_pair.id, v_to, 'daily', v_today, case when p_opened then now() end);
      v_new := v_new + 1;
    end if;
    return v_new;
  end if;

  -- 4) an unopened fallback gives way to real content
  select r.* into v_reveal
  from couples.reveals r join couples.items i on i.id = r.item_id
  where r.category_id = p_category_id and r.pair_id = v_pair.id and r.kind = 'daily'
    and r.reveal_date = v_today and r.opened_at is null and i.is_fallback
  limit 1;
  if v_reveal.id is not null then
    if exists (
      select 1 from couples.reveals r join couples.items i on i.id = r.item_id
      where r.category_id = p_category_id and r.pair_id = v_pair.id and r.kind = 'daily'
        and r.reveal_date = v_today and not i.is_fallback
    ) then
      delete from couples.items where id = v_reveal.item_id;
    else
      v_item_id := couples.next_item_id(p_category_id, false);
      if v_item_id is not null then
        v_old := v_reveal.item_id;
        update couples.reveals set item_id = v_item_id where id = v_reveal.id;
        delete from couples.items where id = v_old;
      end if;
    end if;
  end if;
  return v_new;
end $$;

-- the fixed sentence the partner shows me today
create or replace function couples.today_banner(p_sender uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  with pool as (
    select i.*, c.emoji, row_number() over (order by i.id) - 1 as rn, count(*) over () as n
    from couples.items i join couples.categories c on c.id = i.category_id
    where c.owner = p_sender and c.delivery = 'banner' and c.is_active and i.scheduled_for is null
  )
  select coalesce(
    (select jsonb_build_object('body', i.body, 'emoji', c.emoji, 'image_path', i.image_path)
       from couples.items i join couples.categories c on c.id = i.category_id
      where c.owner = p_sender and c.delivery = 'banner' and c.is_active
        and i.scheduled_for = couples.cairo_today()
      order by i.id limit 1),
    (select jsonb_build_object('body', p.body, 'emoji', p.emoji, 'image_path', p.image_path)
       from pool p where p.rn = ((couples.cairo_today() - date '2026-01-01') % greatest(p.n, 1)))
  )
$$;

create or replace function couples.upcoming_events(p_pair_id bigint, p_all boolean default false) returns jsonb
language sql stable security definer set search_path = '' as $$
  with t as (select couples.cairo_today() as today),
  occ as (
    select e.*,
      case
        when not e.yearly then e.event_date
        when (e.event_date + make_interval(years => extract(year from t.today)::int - extract(year from e.event_date)::int))::date >= t.today
          then (e.event_date + make_interval(years => extract(year from t.today)::int - extract(year from e.event_date)::int))::date
        else (e.event_date + make_interval(years => extract(year from t.today)::int + 1 - extract(year from e.event_date)::int))::date
      end as next_date,
      t.today
    from couples.events e, t
    where e.pair_id = p_pair_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', o.id, 'title', o.title, 'emoji', o.emoji,
           'event_date', o.event_date, 'yearly', o.yearly, 'remind_days', o.remind_days,
           'next_date', o.next_date, 'days_left', o.next_date - o.today,
           'years', case when o.yearly then extract(year from o.next_date)::int - extract(year from o.event_date)::int end
         ) order by o.next_date, o.id), '[]'::jsonb)
  from occ o
  where o.next_date >= o.today and (p_all or o.next_date - o.today <= o.remind_days)
$$;

-- ---------------------------------------------------------------------
-- What I received
-- ---------------------------------------------------------------------
create or replace function couples.get_today() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_me      uuid := couples.me();
  v_pair    couples.pairs := couples.active_pair(v_me);
  v_partner uuid;
  v_cat     record;
  v_banner  jsonb;
  v_today   date := couples.cairo_today();
  v_prev    date;
begin
  if v_pair.id is null then
    return jsonb_build_object('morning', '[]'::jsonb, 'cards', '[]'::jsonb, 'previous', '[]'::jsonb,
                              'bonus_pending', '[]'::jsonb, 'bonus_available', '[]'::jsonb,
                              'banner', null, 'events', '[]'::jsonb);
  end if;
  v_partner := case when v_pair.user_a = v_me then v_pair.user_b else v_pair.user_a end;

  for v_cat in
    select id from couples.categories
    where owner = v_partner and is_active and delivery = 'scratch' order by sort_order, id
  loop
    perform couples.ensure_daily(v_cat.id);
  end loop;

  v_banner := couples.today_banner(v_partner);
  if v_banner is not null then
    insert into couples.banner_log (recipient, pair_id, day, body, emoji, image_path)
    values (v_me, v_pair.id, v_today, v_banner ->> 'body', v_banner ->> 'emoji', v_banner ->> 'image_path')
    on conflict (recipient, day) do nothing;
  end if;

  if not exists (
    select 1 from couples.reveals r join couples.categories c on c.id = r.category_id
    where r.recipient = v_me and r.pair_id = v_pair.id and r.kind = 'daily'
      and r.reveal_date = v_today and c.delivery = 'scratch'
  ) then
    select max(r.reveal_date) into v_prev
    from couples.reveals r join couples.categories c on c.id = r.category_id
    where r.recipient = v_me and r.pair_id = v_pair.id and r.kind = 'daily'
      and r.reveal_date < v_today and c.delivery = 'scratch';
  end if;

  return jsonb_build_object(
    'morning', (
      select coalesce(jsonb_agg(couples.reveal_json(r) order by c.sort_order, c.id, r.id), '[]'::jsonb)
      from couples.reveals r join couples.categories c on c.id = r.category_id
      where r.recipient = v_me and r.pair_id = v_pair.id and r.kind = 'daily'
        and r.reveal_date = v_today and r.opened_at is not null and c.delivery = 'notification'),
    'cards', (
      select coalesce(jsonb_agg(couples.reveal_json(r) order by c.sort_order, c.id, r.id), '[]'::jsonb)
      from couples.reveals r join couples.categories c on c.id = r.category_id
      where r.recipient = v_me and r.pair_id = v_pair.id and r.kind = 'daily'
        and r.reveal_date = v_today and c.is_active and c.delivery = 'scratch'),
    'previous', (
      select coalesce(jsonb_agg(couples.reveal_json(r) order by c.sort_order, c.id, r.id), '[]'::jsonb)
      from couples.reveals r join couples.categories c on c.id = r.category_id
      where v_prev is not null and r.recipient = v_me and r.pair_id = v_pair.id and r.kind = 'daily'
        and r.reveal_date = v_prev and c.delivery = 'scratch' and r.opened_at is not null),
    'bonus_pending', (
      select coalesce(jsonb_agg(couples.reveal_json(r) order by r.id), '[]'::jsonb)
      from couples.reveals r
      where r.recipient = v_me and r.pair_id = v_pair.id and r.kind = 'bonus' and r.opened_at is null),
    'bonus_available', (
      select coalesce(jsonb_agg(jsonb_build_object('category_id', c.id, 'name', c.name, 'emoji', c.emoji, 'count', g.n)
                                order by c.sort_order), '[]'::jsonb)
      from (select category_id, count(*) as n from couples.bonus_grants where used_at is null group by category_id) g
      join couples.categories c on c.id = g.category_id
      where c.owner = v_partner),
    'banner', v_banner,
    'events', couples.upcoming_events(v_pair.id)
  );
end $$;

create or replace function couples.open_reveal(p_reveal_id bigint) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_reveal couples.reveals;
  v_first  boolean;
begin
  select * into v_reveal from couples.reveals
   where id = p_reveal_id and recipient = couples.me() for update;
  if v_reveal.id is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v_reveal.reveal_date > couples.cairo_today() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  v_first := v_reveal.opened_at is null;
  if v_first then
    update couples.reveals set opened_at = now() where id = p_reveal_id returning * into v_reveal;
  end if;
  return couples.reveal_json(v_reveal) || jsonb_build_object('first_open', v_first);
end $$;

create or replace function couples.claim_bonus(p_category_id bigint) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_me     uuid := couples.me();
  v_pair   couples.pairs := couples.active_pair(v_me);
  v_reveal couples.reveals;
  v_grant  couples.bonus_grants;
  v_item_id bigint;
begin
  if v_pair.id is null or not exists (
    select 1 from couples.categories where id = p_category_id and owner = couples.partner_of(v_me)) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  select * into v_reveal from couples.reveals
   where kind = 'bonus' and category_id = p_category_id and recipient = v_me and opened_at is null
   order by id limit 1;
  if v_reveal.id is not null then
    return couples.reveal_json(v_reveal);
  end if;
  select * into v_grant from couples.bonus_grants
   where used_at is null and category_id = p_category_id order by id limit 1 for update skip locked;
  if v_grant.id is null then
    raise exception 'no_bonus' using errcode = 'P0001';
  end if;
  v_item_id := couples.next_item_id(p_category_id, false);
  if v_item_id is null then
    raise exception 'no_messages' using errcode = 'P0001';
  end if;
  insert into couples.reveals (item_id, category_id, pair_id, recipient, kind, reveal_date)
  values (v_item_id, p_category_id, v_pair.id, v_me, 'bonus', couples.cairo_today())
  returning * into v_reveal;
  update couples.bonus_grants set used_at = now(), reveal_id = v_reveal.id where id = v_grant.id;
  return couples.reveal_json(v_reveal);
end $$;

-- both the sender and the receiver of a card can comment on it
create or replace function couples.add_comment(p_reveal_id bigint, p_body text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_me      uuid := couples.me();
  v_comment couples.comments;
begin
  if not exists (
    select 1 from couples.reveals r join couples.items i on i.id = r.item_id
    where r.id = p_reveal_id and r.opened_at is not null and v_me in (r.recipient, i.owner)
  ) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  insert into couples.comments (reveal_id, author, body)
  values (p_reveal_id, v_me, btrim(p_body)) returning * into v_comment;
  return (select c from jsonb_array_elements(couples.comments_json(p_reveal_id)) c
          where (c ->> 'id')::bigint = v_comment.id);
end $$;

create or replace function couples.set_favorite(p_reveal_id bigint, p_on boolean) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare v_on boolean;
begin
  update couples.reveals set favorite = coalesce(p_on, false)
   where id = p_reveal_id and opened_at is not null and recipient = couples.me()
  returning favorite into v_on;
  if v_on is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  return v_on;
end $$;

-- ذكرياتنا: what both of us sent each other (minus pairs I deleted)
create or replace function couples.get_archive() returns jsonb
language sql stable security definer set search_path = '' as $$
  with mine as (
    select r.*
    from couples.reveals r
    join couples.items i on i.id = r.item_id
    join couples.pairs p on p.id = r.pair_id
    where r.opened_at is not null
      and (r.recipient = auth.uid() or i.owner = auth.uid())
      and not ((p.user_a = auth.uid() and p.hidden_a) or (p.user_b = auth.uid() and p.hidden_b))
  ),
  banners as (
    select b.* from couples.banner_log b
    join couples.pairs p on p.id = b.pair_id
    where b.recipient = auth.uid()
      and not ((p.user_a = auth.uid() and p.hidden_a) or (p.user_b = auth.uid() and p.hidden_b))
  ),
  days as (select reveal_date as day from mine union select day from banners)
  select coalesce(jsonb_agg(jsonb_build_object(
    'date', d.day,
    'banner', (select jsonb_build_object('body', b.body, 'emoji', b.emoji, 'image_path', b.image_path)
                 from banners b where b.day = d.day),
    'items', coalesce((
      select jsonb_agg(couples.reveal_json(m) order by (c.delivery = 'notification') desc, c.sort_order, m.id)
      from mine m join couples.categories c on c.id = m.category_id
      where m.reveal_date = d.day), '[]'::jsonb)
  ) order by d.day desc), '[]'::jsonb)
  from days d
$$;

-- ---------------------------------------------------------------------
-- What I send (my categories and queue)
-- ---------------------------------------------------------------------
create or replace function couples.owns_category(p_category_id bigint) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from couples.categories where id = p_category_id and owner = couples.me())
$$;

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
  where c.owner = couples.me()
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
     where id = p_id and owner = v_me
    returning id into v_id;
  end if;
  if v_id is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  return v_id;
end $$;

create or replace function couples.list_items() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', i.id, 'category_id', i.category_id, 'body', i.body, 'url', i.url, 'meta', i.meta,
    'image_path', i.image_path, 'position', i.position,
    'scheduled_for', i.scheduled_for, 'is_fallback', i.is_fallback, 'created_at', i.created_at,
    'reveal', case when r.id is null then null else jsonb_build_object(
      'id', r.id, 'kind', r.kind, 'reveal_date', r.reveal_date, 'opened_at', r.opened_at,
      'comments', couples.comments_json(r.id)) end
  ) order by i.position nulls last, i.created_at, i.id), '[]'::jsonb)
  from couples.items i
  left join couples.reveals r on r.item_id = i.id
  where i.owner = couples.me()
$$;

create or replace function couples.add_items(p_category_id bigint, p_items jsonb) returns int
language plpgsql volatile security definer set search_path = '' as $$
declare v_n int;
begin
  if not couples.owns_category(p_category_id) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  with base as (select coalesce(max(position), 0) as p from couples.items where category_id = p_category_id),
  ins as (
    insert into couples.items (category_id, owner, body, url, meta, image_path, scheduled_for, position)
    select p_category_id, couples.me(),
           nullif(btrim(e.val ->> 'body'), ''), nullif(btrim(e.val ->> 'url'), ''),
           coalesce(e.val -> 'meta', '{}'::jsonb), nullif(btrim(e.val ->> 'image_path'), ''),
           (e.val ->> 'scheduled_for')::date, base.p + e.ord
    from jsonb_array_elements(p_items) with ordinality as e(val, ord), base
    returning 1)
  select count(*)::int into v_n from ins;
  return v_n;
end $$;

create or replace function couples.save_item(
  p_id bigint, p_body text, p_url text, p_meta jsonb, p_scheduled_for date, p_image_path text
) returns bigint
language plpgsql volatile security definer set search_path = '' as $$
declare v_id bigint;
begin
  if exists (select 1 from couples.reveals r where r.item_id = p_id and r.opened_at is not null) then
    raise exception 'locked' using errcode = 'P0001';
  end if;
  update couples.items
     set body = nullif(btrim(p_body), ''), url = nullif(btrim(p_url), ''), meta = coalesce(p_meta, meta),
         image_path = nullif(btrim(p_image_path), ''), scheduled_for = p_scheduled_for
   where id = p_id and not is_fallback and owner = couples.me()
  returning id into v_id;
  if v_id is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  return v_id;
end $$;

create or replace function couples.delete_item(p_id bigint) returns void
language sql volatile security definer set search_path = '' as $$
  delete from couples.items where id = p_id and owner = couples.me()
$$;

create or replace function couples.reorder_items(p_category_id bigint, p_ids bigint[]) returns void
language sql volatile security definer set search_path = '' as $$
  update couples.items i set position = o.ord
    from unnest(p_ids) with ordinality as o(id, ord)
   where i.id = o.id and i.category_id = p_category_id and i.owner = couples.me()
$$;

create or replace function couples.relock_item(p_item_id bigint) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare v_reveal couples.reveals;
begin
  select r.* into v_reveal
  from couples.reveals r
  join couples.categories c on c.id = r.category_id
  where r.item_id = p_item_id and r.opened_at is not null and c.delivery = 'scratch' and c.owner = couples.me()
  for update of r;
  if v_reveal.id is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  update couples.reveals set opened_at = null, reveal_date = couples.cairo_today() where id = v_reveal.id;
end $$;

create or replace function couples.show_now(p_item_id bigint) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_me     uuid := couples.me();
  v_pair   couples.pairs := couples.active_pair(v_me);
  v_item   couples.items;
  v_cat    couples.categories;
  v_reveal couples.reveals;
begin
  select * into v_item from couples.items where id = p_item_id and owner = v_me for update;
  if v_item.id is null or v_item.is_fallback then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v_pair.id is null then
    raise exception 'not_paired' using errcode = 'P0001';
  end if;
  select * into v_cat from couples.categories where id = v_item.category_id;
  if v_cat.delivery = 'banner' then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into v_reveal from couples.reveals where item_id = p_item_id;
  if v_reveal.opened_at is not null then
    raise exception 'locked' using errcode = 'P0001';
  end if;
  if v_reveal.id is not null then
    update couples.reveals set reveal_date = couples.cairo_today() where id = v_reveal.id returning * into v_reveal;
  else
    insert into couples.reveals (item_id, category_id, pair_id, recipient, kind, reveal_date, opened_at)
    values (p_item_id, v_cat.id, v_pair.id, couples.partner_of(v_me), 'daily', couples.cairo_today(),
            case when v_cat.delivery = 'notification' then now() end)
    returning * into v_reveal;
  end if;
  return jsonb_build_object('reveal_id', v_reveal.id, 'delivery', v_cat.delivery, 'category', v_cat.name);
end $$;

create or replace function couples.grant_bonus(p_category_id bigint) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_undated int;
  v_unused  int;
begin
  if not couples.owns_category(p_category_id) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  select count(*) into v_undated from couples.items i
   where i.category_id = p_category_id and not i.is_fallback and i.scheduled_for is null
     and not exists (select 1 from couples.reveals r where r.item_id = i.id);
  select count(*) into v_unused from couples.bonus_grants where used_at is null and category_id = p_category_id;
  if v_undated <= v_unused then
    raise exception 'no_messages' using errcode = 'P0001';
  end if;
  insert into couples.bonus_grants (category_id) values (p_category_id);
  return jsonb_build_object('unused_bonus', v_unused + 1);
end $$;

-- ---------------------------------------------------------------------
-- مواعيدنا (shared by the pair)
-- ---------------------------------------------------------------------
create or replace function couples.my_pair_id() returns bigint
language sql stable security definer set search_path = '' as $$ select (couples.active_pair(couples.me())).id $$;

create or replace function couples.list_events() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'upcoming', couples.upcoming_events(couples.my_pair_id(), true),
    'all', coalesce((select jsonb_agg(jsonb_build_object(
              'id', e.id, 'title', e.title, 'emoji', e.emoji, 'remind_days', e.remind_days,
              'event_date', e.event_date, 'yearly', e.yearly) order by e.event_date)
            from couples.events e where e.pair_id = couples.my_pair_id()), '[]'::jsonb))
$$;

create or replace function couples.save_event(
  p_id bigint, p_title text, p_emoji text, p_event_date date, p_yearly boolean, p_remind_days int default null
) returns bigint
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_pair bigint := couples.my_pair_id();
  v_id   bigint;
begin
  if v_pair is null then
    raise exception 'not_paired' using errcode = 'P0001';
  end if;
  if p_id is null then
    insert into couples.events (pair_id, created_by, title, emoji, event_date, yearly, remind_days)
    values (v_pair, couples.me(), btrim(p_title), coalesce(nullif(btrim(p_emoji), ''), '📅'), p_event_date,
            coalesce(p_yearly, true), coalesce(p_remind_days, 10))
    returning id into v_id;
  else
    update couples.events
       set title = btrim(p_title), emoji = coalesce(nullif(btrim(p_emoji), ''), emoji),
           event_date = p_event_date, yearly = coalesce(p_yearly, yearly),
           remind_days = coalesce(p_remind_days, remind_days)
     where id = p_id and pair_id = v_pair
    returning id into v_id;
  end if;
  return v_id;
end $$;

create or replace function couples.delete_event(p_id bigint) returns void
language sql volatile security definer set search_path = '' as $$
  delete from couples.events where id = p_id and pair_id = couples.my_pair_id()
$$;

-- ---------------------------------------------------------------------
-- Push subscriptions + jobs for the couples-push edge function
-- ---------------------------------------------------------------------
create or replace function couples.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text) returns void
language sql volatile security definer set search_path = '' as $$
  insert into couples.push_subscriptions (user_id, endpoint, p256dh, auth)
  values (couples.me(), p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth
$$;

-- morning sentences due now, for every linked person (each sent once)
create or replace function couples.take_morning_notifications() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_cat record;
  v_out jsonb := '[]'::jsonb;
begin
  for v_cat in
    select c.id, c.name, c.emoji from couples.categories c
    where c.is_active and c.delivery = 'notification' and (couples.active_pair(c.owner)).id is not null
    order by c.owner, c.sort_order, c.id
  loop
    perform couples.ensure_daily(v_cat.id, true);
    v_out := v_out || coalesce((
      select jsonb_agg(jsonb_build_object(
               'recipient', r.recipient, 'from_name', p.display_name, 'emoji', v_cat.emoji, 'name', v_cat.name,
               'body', coalesce(i.body, i.url, ''), 'image_path', i.image_path, 'reveal_id', r.id) order by r.id)
      from couples.reveals r
      join couples.items i on i.id = r.item_id
      join couples.profiles p on p.id = i.owner
      where r.category_id = v_cat.id and r.kind = 'daily'
        and r.reveal_date = couples.cairo_today() and r.created_at >= now()
    ), '[]'::jsonb);
  end loop;
  return v_out;
end $$;

-- scratch cards whose time came → [{recipient, from_name, count}]
create or replace function couples.release_due_cards() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_cat record;
  v_n   int;
  v_out jsonb := '{}'::jsonb;
begin
  for v_cat in
    select c.id, c.owner from couples.categories c
    where c.is_active and c.delivery = 'scratch' and (couples.active_pair(c.owner)).id is not null
  loop
    v_n := couples.ensure_daily(v_cat.id);
    if v_n > 0 then
      v_out := jsonb_set(v_out, array[v_cat.owner::text], to_jsonb(coalesce((v_out ->> v_cat.owner::text)::int, 0) + v_n));
    end if;
  end loop;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
             'recipient', couples.partner_of(k::uuid), 'from_name', p.display_name, 'count', v::int)), '[]'::jsonb)
    from jsonb_each_text(v_out) as e(k, v)
    join couples.profiles p on p.id = k::uuid
  );
end $$;

create or replace function couples.due_event_reminders() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(e || jsonb_build_object('users', jsonb_build_array(p.user_a, p.user_b))), '[]'::jsonb)
  from couples.pairs p,
       jsonb_array_elements(couples.upcoming_events(p.id, true)) e
  where p.ended_at is null
    and (e ->> 'days_left')::int in ((e ->> 'remind_days')::int, 0)
$$;

-- for each linked sender: categories with nothing ready for tomorrow
create or replace function couples.empty_categories_tomorrow() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('user_id', x.owner, 'partner_name', x.partner_name, 'categories', x.cats)), '[]'::jsonb)
  from (
    select c.owner, pp.display_name as partner_name,
           jsonb_agg(c.emoji || ' ' || c.name order by c.sort_order) as cats
    from couples.categories c
    join couples.profiles pp on pp.id = couples.partner_of(c.owner)
    where c.is_active and c.delivery in ('scratch', 'notification')
      and not exists (
        select 1 from couples.items i
        where i.category_id = c.id and not i.is_fallback
          and not exists (select 1 from couples.reveals r where r.item_id = i.id)
          and (i.scheduled_for is null or i.scheduled_for <= couples.cairo_today() + 1))
    group by c.owner, pp.display_name
  ) x
$$;

-- the two people of a card (for the push function, after checking the caller)
create or replace function couples.reveal_parties(p_reveal_id bigint) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('sender', i.owner, 'recipient', r.recipient, 'category', c.name,
                            'delivery', c.delivery, 'opened', r.opened_at is not null,
                            'body', coalesce(i.body, i.url, ''), 'image_path', i.image_path,
                            'sender_name', ps.display_name, 'recipient_name', pr.display_name)
  from couples.reveals r
  join couples.items i on i.id = r.item_id
  join couples.categories c on c.id = r.category_id
  join couples.profiles ps on ps.id = i.owner
  join couples.profiles pr on pr.id = r.recipient
  where r.id = p_reveal_id
$$;

-- ---------------------------------------------------------------------
-- Grants: the app's API is these functions; internals stay private
-- ---------------------------------------------------------------------
revoke execute on all functions in schema couples from public, anon, authenticated;
grant execute on all functions in schema couples to service_role;

grant execute on function
  couples.whoami(), couples.update_profile(text), couples.request_by_code(text), couples.invite_link_token(),
  couples.accept_invite(text), couples.respond_request(bigint, boolean), couples.cancel_request(bigint),
  couples.unlink(boolean), couples.delete_old_memories(),
  couples.get_today(), couples.open_reveal(bigint), couples.claim_bonus(bigint), couples.add_comment(bigint, text),
  couples.set_favorite(bigint, boolean), couples.get_archive(),
  couples.list_categories(), couples.save_category(bigint, text, text, couples.delivery_kind, text, boolean, text, time),
  couples.list_items(), couples.add_items(bigint, jsonb), couples.save_item(bigint, text, text, jsonb, date, text),
  couples.delete_item(bigint), couples.reorder_items(bigint, bigint[]), couples.relock_item(bigint),
  couples.show_now(bigint), couples.grant_bonus(bigint),
  couples.list_events(), couples.save_event(bigint, text, text, date, boolean, int), couples.delete_event(bigint),
  couples.save_push_subscription(text, text, text)
to authenticated;

-- the /join page can show who invited you before you sign in
grant execute on function couples.invite_info(text) to anon, authenticated;

-- used inside the functions above, run as their definer; callers never need these
grant execute on function couples.me(), couples.cairo_today(), couples.cairo_now_time() to authenticated;
