-- Run AFTER creating the two users from Supabase Dashboard → Authentication → Users.
-- Replace the emails and names.
insert into public.profiles (id, display_name, role)
select id, 'ياسر', 'sender'::public.user_role
from auth.users where email = 'sender@example.com'
on conflict (id) do update set display_name = excluded.display_name, role = excluded.role;

insert into public.profiles (id, display_name, role)
select id, 'المستقبل', 'receiver'::public.user_role
from auth.users where email = 'receiver@example.com'
on conflict (id) do update set display_name = excluded.display_name, role = excluded.role;
