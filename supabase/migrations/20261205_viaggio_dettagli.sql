-- ─────────────────────────────────────────────────────────────────────────────
-- Viaggio Live 2027 — dettagli sulla posizione di Michele
-- (comune, provincia, regione, altitudine, velocità, batteria, meteo)
-- Si incolla ed esegue così com'è; si può rieseguire senza danni.
-- I valori li compila la Edge Function `bright-api` a ogni nuova posizione.
-- ─────────────────────────────────────────────────────────────────────────────

alter table public.viaggio_posizioni add column if not exists altitudine double precision; -- metri s.l.m.
alter table public.viaggio_posizioni add column if not exists velocita   double precision; -- km/h
alter table public.viaggio_posizioni add column if not exists batteria   smallint;         -- % del telefono
alter table public.viaggio_posizioni add column if not exists comune     text;
alter table public.viaggio_posizioni add column if not exists provincia  text;
alter table public.viaggio_posizioni add column if not exists regione    text;
alter table public.viaggio_posizioni add column if not exists meteo      jsonb;            -- { temperatura, codice, vento }

-- Diagnostica della lettura automatica (ultime 5 risposte della funzione):
--   select status_code, content::text, created from net._http_response order by created desc limit 5;
