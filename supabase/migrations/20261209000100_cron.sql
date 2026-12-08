-- =====================================================================
--  Hourly tick → edge function "push".
--  The function itself decides (by Cairo local hour) whether to send
--  the sender reminder or the receiver "your message arrived" push,
--  so daylight-saving changes in Egypt don't break the schedule.
--
--  Before running this migration, store two secrets in Vault
--  (SQL editor):
--    select vault.create_secret('https://<project-ref>.supabase.co', 'project_url');
--    select vault.create_secret('<same value as CRON_SECRET>',       'cron_secret');
-- =====================================================================
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

select cron.schedule(
  'daily-messages-push-tick',
  '0 * * * *',
  $$
  select net.http_post(
    url     := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url')
               || '/functions/v1/push',
    headers := jsonb_build_object(
      'Content-Type',  'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')
    ),
    body    := jsonb_build_object('event', 'tick')
  );
  $$
);
