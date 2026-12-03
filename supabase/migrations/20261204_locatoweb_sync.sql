-- ─────────────────────────────────────────────────────────────────────────────
-- Viaggio Live 2027 — lettura automatica della posizione da LocaToWeb
-- Prerequisiti: 20261203_viaggio_live.sql eseguito, Edge Function
-- `viaggio-posizione` pubblicata con il segreto VIAGGIO_LIVE_TOKEN.
-- ─────────────────────────────────────────────────────────────────────────────

-- 1. Numero del tracciamento LocaToWeb (quello in fondo al link
--    locatoweb.com/map/single/<numero>), modificabile da /admin → Viaggio Live.
alter table public.viaggio_live_config add column if not exists locatoweb_track_id text;

-- 2. Ogni minuto Supabase chiama la Edge Function in modalità "sync".
--    Sostituisci IL-TUO-TOKEN con il valore di VIAGGIO_LIVE_TOKEN prima di eseguire.
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.unschedule('viaggio-locatoweb-sync')
where exists (select 1 from cron.job where jobname = 'viaggio-locatoweb-sync');

select cron.schedule(
  'viaggio-locatoweb-sync',
  '* * * * *',
  $$
  select net.http_get(
    url := 'https://xgpzdobdalqkboupjhvj.supabase.co/functions/v1/viaggio-posizione?sync=locatoweb',
    headers := jsonb_build_object('x-api-key', 'IL-TUO-TOKEN')
  );
  $$
);

-- Per fermarla (es. a viaggio finito):
--   select cron.unschedule('viaggio-locatoweb-sync');
