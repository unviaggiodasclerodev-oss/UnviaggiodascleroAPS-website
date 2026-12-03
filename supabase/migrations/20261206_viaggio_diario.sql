-- ─────────────────────────────────────────────────────────────────────────────
-- Viaggio Live 2027 — diario giornaliero (allenamenti e cammino) + zona privata
-- Si incolla ed esegue così com'è; si può rieseguire senza danni.
-- Prerequisiti: 20261203_viaggio_live.sql, 20261204_locatoweb_sync.sql, 20261205_viaggio_dettagli.sql
-- ─────────────────────────────────────────────────────────────────────────────

-- 1. ZONA PRIVATA ─────────────────────────────────────────────────────────────
-- Un cerchio (di solito intorno a casa) dentro il quale le posizioni NON sono visibili
-- al pubblico. Il centro sta nella tabella privata dei segreti: dal browser nessuno lo legge.
-- Si imposta da /admin → Viaggio Live. Le statistiche del diario contano comunque quei punti.
alter table public.viaggio_live_segreti add column if not exists privata_lat      double precision;
alter table public.viaggio_live_segreti add column if not exists privata_lng      double precision;
alter table public.viaggio_live_segreti add column if not exists privata_raggio_m int not null default 500;

create or replace function public.viaggio_fuori_zona_privata(p_lat double precision, p_lng double precision)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((
    select s.privata_lat is null
        or sqrt(power((p_lat - s.privata_lat) * 111320, 2)
              + power((p_lng - s.privata_lng) * 111320 * cos(radians(s.privata_lat)), 2)) > s.privata_raggio_m
    from public.viaggio_live_segreti s where s.id = 1
  ), true)
$$;

-- Solo l'admin (utente autenticato) può impostarla o leggerla
create or replace function public.viaggio_imposta_zona_privata(p_lat double precision, p_lng double precision, p_raggio_m int)
returns void language sql security definer set search_path = public as $$
  update public.viaggio_live_segreti
     set privata_lat = p_lat, privata_lng = p_lng, privata_raggio_m = greatest(100, least(coalesce(p_raggio_m, 500), 5000))
   where id = 1
$$;
create or replace function public.viaggio_zona_privata()
returns table (lat double precision, lng double precision, raggio_m int)
language sql stable security definer set search_path = public as $$
  select privata_lat, privata_lng, privata_raggio_m from public.viaggio_live_segreti where id = 1
$$;
revoke all on function public.viaggio_imposta_zona_privata(double precision, double precision, int) from public, anon;
revoke all on function public.viaggio_zona_privata() from public, anon;
grant execute on function public.viaggio_imposta_zona_privata(double precision, double precision, int) to authenticated;
grant execute on function public.viaggio_zona_privata() to authenticated;

-- Il pubblico vede le posizioni con ritardo, a live attivo, e fuori dalla zona privata
drop policy if exists "posizioni pubbliche con ritardo" on public.viaggio_posizioni;
create policy "posizioni pubbliche con ritardo" on public.viaggio_posizioni
  for select to anon
  using (
    exists (
      select 1 from public.viaggio_live_config c
      where c.id = 1
        and c.live_attivo
        and viaggio_posizioni.registrata_at <= now() - make_interval(mins => c.ritardo_minuti)
    )
    and public.viaggio_fuori_zona_privata(viaggio_posizioni.lat, viaggio_posizioni.lng)
  );

-- 2. DIARIO GIORNALIERO ───────────────────────────────────────────────────────
-- Una riga per giorno (ora italiana) con almeno 300 m percorsi a piedi.
-- Prima del 15/02/2027 = allenamento, dal 15/02 al 30/05/2027 = cammino.
-- Contano solo i tratti "a piedi": velocità tra 1 e 12 km/h (sotto = fermo / GPS che oscilla,
-- sopra = auto/treno), pause ≤ 3 h,
-- spostamenti > 30 m (esclude il rumore del GPS da fermo).
create or replace function public.viaggio_diario()
returns table (
  giorno date, tipo text, km numeric, minuti_movimento int,
  inizio timestamptz, fine timestamptz,
  dislivello_su int, dislivello_giu int, quota_min int, quota_max int,
  comuni text[], regioni text[],
  temp_min numeric, temp_max numeric, pioggia_mm numeric, meteo_codice int
)
language sql stable security definer set search_path = public as $$
  with cfg as (select ritardo_minuti, live_attivo from public.viaggio_live_config where id = 1),
  p as (
    select v.lat, v.lng, v.registrata_at, v.altitudine, v.comune, v.regione, v.meteo,
           (v.registrata_at at time zone 'Europe/Rome')::date as g
    from public.viaggio_posizioni v, cfg
    where auth.role() = 'authenticated'
       or (cfg.live_attivo and v.registrata_at <= now() - make_interval(mins => cfg.ritardo_minuti))
  ),
  s as (
    select p.*,
           lag(lat) over w as plat, lag(lng) over w as plng,
           lag(registrata_at) over w as pt, lag(altitudine) over w as palt
    from p window w as (partition by g order by registrata_at)
  ),
  seg as (
    select s.*,
      case when plat is null then 0 else
        2 * 6371.0088 * asin(sqrt(power(sin(radians(lat - plat) / 2), 2)
          + cos(radians(plat)) * cos(radians(lat)) * power(sin(radians(lng - plng) / 2), 2))) end as d_km,
      extract(epoch from registrata_at - pt) / 3600.0 as d_h
    from s
  ),
  ok0 as (
    select seg.*, (plat is not null and d_km > 0.03 and d_h > 0 and d_h <= 3 and d_km / d_h between 1 and 12) as a_piedi
    from seg
  ),
  -- un punto "fa parte del cammino" se ci arriva o ne riparte a piedi (comuni, regioni, quote)
  ok as (
    select ok0.*, (a_piedi or coalesce(lead(a_piedi) over (partition by g order by registrata_at), false)) as sul_cammino
    from ok0
  )
  select
    g,
    case when g < date '2027-02-15' then 'allenamento'
         when g <= date '2027-05-30' then 'cammino'
         else 'dopo' end,
    round(coalesce(sum(d_km) filter (where a_piedi), 0)::numeric, 2),
    round(coalesce(sum(d_h) filter (where a_piedi), 0) * 60)::int,
    min(registrata_at) filter (where a_piedi), max(registrata_at) filter (where a_piedi),
    round(coalesce(sum(greatest(altitudine - palt, 0)) filter (where a_piedi), 0))::int,
    round(coalesce(sum(greatest(palt - altitudine, 0)) filter (where a_piedi), 0))::int,
    round(min(altitudine) filter (where sul_cammino))::int, round(max(altitudine) filter (where sul_cammino))::int,
    array_remove(array_agg(distinct nullif(comune, '')) filter (where sul_cammino), null),
    array_remove(array_agg(distinct nullif(regione, '')) filter (where sul_cammino), null),
    coalesce(min((meteo ->> 'min')::numeric), min((meteo ->> 'temperatura')::numeric)),
    coalesce(max((meteo ->> 'max')::numeric), max((meteo ->> 'temperatura')::numeric)),
    max((meteo ->> 'pioggia')::numeric),
    mode() within group (order by (meteo ->> 'codice')::int)
  from ok
  group by g
  having coalesce(sum(d_km) filter (where a_piedi), 0) >= 0.3
  order by g desc
$$;
grant execute on function public.viaggio_diario() to anon, authenticated;

-- 3. TRACCIA DI UN GIORNO ─────────────────────────────────────────────────────
-- Rispetta le regole di visibilità della tabella (ritardo e zona privata per il pubblico).
create or replace function public.viaggio_traccia_giorno(p_giorno date)
returns table (lat double precision, lng double precision, registrata_at timestamptz)
language sql stable security invoker set search_path = public as $$
  select v.lat, v.lng, v.registrata_at from public.viaggio_posizioni v
  where (v.registrata_at at time zone 'Europe/Rome')::date = p_giorno
  order by v.registrata_at
  limit 5000
$$;
grant execute on function public.viaggio_traccia_giorno(date) to anon, authenticated;
