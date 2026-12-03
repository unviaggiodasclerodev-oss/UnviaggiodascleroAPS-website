-- ─────────────────────────────────────────────────────────────────────────────
-- Viaggio Live 2027 — lettura automatica della posizione da LocaToWeb
-- Tutto in uno, nessun dato da sostituire: si incolla ed esegue così com'è.
-- Si può rieseguire senza danni.
-- Prerequisito: 20261203_viaggio_live.sql già eseguito.
-- Poi: pubblicare la Edge Function (su Supabase si chiama `bright-api`, Verify JWT disattivato).
-- Finché in /admin non c'è un link LocaToWeb, la lettura non fa nulla.
-- ─────────────────────────────────────────────────────────────────────────────

-- 1. Numero/link del tracciamento LocaToWeb, modificabile da /admin → Viaggio Live
alter table public.viaggio_live_config add column if not exists locatoweb_track_id text;

-- 2. Chiave segreta generata qui, leggibile solo dal server (nessuna policy = nessun
--    accesso da browser, né pubblico né admin).
create table if not exists public.viaggio_live_segreti (
  id     int primary key default 1 check (id = 1),
  token  text not null default replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')
);
insert into public.viaggio_live_segreti (id) values (1) on conflict (id) do nothing;
alter table public.viaggio_live_segreti enable row level security;

-- 3. Ogni minuto Supabase chiede alla funzione di leggere LocaToWeb
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.unschedule('viaggio-locatoweb-sync')
where exists (select 1 from cron.job where jobname = 'viaggio-locatoweb-sync');

select cron.schedule(
  'viaggio-locatoweb-sync',
  '* * * * *',
  $$
  select net.http_get(
    url := 'https://xgpzdobdalqkboupjhvj.supabase.co/functions/v1/bright-api?sync=locatoweb',
    headers := jsonb_build_object('x-api-key', (select token from public.viaggio_live_segreti where id = 1))
  );
  $$
);

-- Utili:
--   ultime letture:  select status_code, content::text, created from net._http_response order by created desc limit 5;
--   fermare:         select cron.unschedule('viaggio-locatoweb-sync');
--   vedere il token (per altre app che vogliono inviare posizioni):
--                    select token from public.viaggio_live_segreti;
