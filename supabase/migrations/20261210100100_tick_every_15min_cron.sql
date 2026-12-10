-- Run the push tick every 15 minutes so cards/sentences are pushed close to
-- their category's release time. (cron.schedule with an existing name updates it.)
select cron.schedule(
  'daily-messages-push-tick',
  '*/15 * * * *',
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
