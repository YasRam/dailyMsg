-- =====================================================================
--  v11: each important date says how many days before it the countdown
--  shows on Sara's page and the reminder push is sent (default 10).
-- =====================================================================
alter table public.events
  add column remind_days int not null default 10 check (remind_days between 1 and 365);

drop function if exists public.upcoming_events() cascade;

-- p_all = false (Sara's page): only dates inside their countdown window.
create or replace function public.upcoming_events(p_all boolean default false)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  with t as (select public.cairo_today() as today),
  occ as (
    select e.*,
      case
        when not e.yearly then e.event_date
        when (e.event_date + make_interval(years => extract(year from t.today)::int - extract(year from e.event_date)::int))::date >= t.today
          then (e.event_date + make_interval(years => extract(year from t.today)::int - extract(year from e.event_date)::int))::date
        else (e.event_date + make_interval(years => extract(year from t.today)::int + 1 - extract(year from e.event_date)::int))::date
      end as next_date,
      t.today
    from public.events e, t
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', o.id, 'title', o.title, 'emoji', o.emoji,
           'event_date', o.event_date, 'yearly', o.yearly, 'remind_days', o.remind_days,
           'next_date', o.next_date, 'days_left', o.next_date - o.today,
           'years', case when o.yearly then extract(year from o.next_date)::int - extract(year from o.event_date)::int end
         ) order by o.next_date, o.id), '[]'::jsonb)
  from occ o
  where o.next_date >= o.today
    and (p_all or o.next_date - o.today <= o.remind_days)
$$;
grant execute on function public.upcoming_events(boolean) to anon, authenticated, service_role;

create or replace function public.list_events()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'upcoming', public.upcoming_events(true),
    'all', coalesce((select jsonb_agg(jsonb_build_object(
              'id', e.id, 'title', e.title, 'emoji', e.emoji, 'remind_days', e.remind_days,
              'event_date', e.event_date, 'yearly', e.yearly) order by e.event_date)
            from public.events e), '[]'::jsonb)
  )
$$;

-- reminder on the first day of the window and on the day itself
create or replace function public.due_event_reminders()
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(e), '[]'::jsonb)
  from jsonb_array_elements(public.upcoming_events(true)) e
  where (e ->> 'days_left')::int in ((e ->> 'remind_days')::int, 0)
$$;
revoke execute on function public.due_event_reminders() from public, anon, authenticated;
grant execute on function public.due_event_reminders() to service_role;

drop function if exists public.save_event(bigint, text, text, date, boolean);
create or replace function public.save_event(
  p_id bigint, p_title text, p_emoji text, p_event_date date, p_yearly boolean,
  p_remind_days int default null
)
returns bigint
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_id bigint;
begin
  if p_id is null then
    insert into public.events (title, emoji, event_date, yearly, remind_days)
    values (btrim(p_title), coalesce(nullif(btrim(p_emoji), ''), '📅'), p_event_date,
            coalesce(p_yearly, true), coalesce(p_remind_days, 10))
    returning id into v_id;
  else
    update public.events
       set title = btrim(p_title), emoji = coalesce(nullif(btrim(p_emoji), ''), emoji),
           event_date = p_event_date, yearly = coalesce(p_yearly, yearly),
           remind_days = coalesce(p_remind_days, remind_days)
     where id = p_id
    returning id into v_id;
  end if;
  return v_id;
end
$$;
revoke execute on function public.save_event(bigint, text, text, date, boolean, int) from public;
grant execute on function public.save_event(bigint, text, text, date, boolean, int)
  to anon, authenticated, service_role;
