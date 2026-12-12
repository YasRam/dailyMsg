-- delete_push_subscription(text) was never called by the app (expired
-- subscriptions are removed by the push edge function). Drop the open RPC.
drop function if exists public.delete_push_subscription(text);
