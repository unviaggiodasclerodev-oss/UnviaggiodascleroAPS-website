-- ─────────────────────────────────────────────────────────────────────────────
-- Viaggio Live 2027 — posizione di Michele + foto/video lungo il percorso
-- Da incollare una volta nel SQL Editor di Supabase (è idempotente: si può
-- rilanciare senza danni).
-- ─────────────────────────────────────────────────────────────────────────────

-- 1. Impostazioni (una sola riga) ─────────────────────────────────────────────
create table if not exists public.viaggio_live_config (
  id               int primary key default 1 check (id = 1),
  -- Per sicurezza il pubblico vede la posizione con questo ritardo.
  -- L'admin (utente autenticato) la vede sempre in tempo reale.
  ritardo_minuti   int not null default 30 check (ritardo_minuti between 0 and 1440),
  -- Interruttore generale: se false il pubblico non vede nessuna posizione.
  live_attivo      boolean not null default true,
  updated_at       timestamptz not null default now()
);
insert into public.viaggio_live_config (id) values (1) on conflict (id) do nothing;

alter table public.viaggio_live_config enable row level security;
drop policy if exists "config leggibile da tutti" on public.viaggio_live_config;
create policy "config leggibile da tutti" on public.viaggio_live_config
  for select using (true);
drop policy if exists "config modificabile da admin" on public.viaggio_live_config;
create policy "config modificabile da admin" on public.viaggio_live_config
  for update to authenticated using (true) with check (true);

-- 2. Posizioni GPS ────────────────────────────────────────────────────────────
-- Scritte SOLO dalla Edge Function `viaggio-posizione` (service role), mai dal browser.
create table if not exists public.viaggio_posizioni (
  id           bigint generated always as identity primary key,
  lat          double precision not null check (lat between -90 and 90),
  lng          double precision not null check (lng between -180 and 180),
  accuratezza  real,                       -- metri, se il dispositivo la fornisce
  registrata_at timestamptz not null default now(),  -- quando il GPS l'ha rilevata
  fonte        text not null default 'locatoweb',
  created_at   timestamptz not null default now()
);
create index if not exists viaggio_posizioni_registrata_idx
  on public.viaggio_posizioni (registrata_at desc);

alter table public.viaggio_posizioni enable row level security;

-- Pubblico: solo posizioni più vecchie del ritardo configurato, e solo se il live è attivo.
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
  );

-- Admin: tutto, in tempo reale (anche per collocare le foto "dove era Michele quel giorno").
drop policy if exists "posizioni admin" on public.viaggio_posizioni;
create policy "posizioni admin" on public.viaggio_posizioni
  for select to authenticated using (true);

-- 3. Foto e video lungo il percorso ───────────────────────────────────────────
create table if not exists public.viaggio_media (
  id           bigint generated always as identity primary key,
  tipo         text not null check (tipo in ('foto', 'video', 'youtube')),
  url          text not null,              -- file su Storage, oppure link YouTube
  thumb_url    text,                       -- miniatura (foto ridotta) se disponibile
  didascalia   text,
  tappa_id     int,                        -- id tappa (vedi public/viaggio-live/percorso.json)
  giorno       date,                       -- giorno a cui si riferisce
  lat          double precision,           -- punto sulla mappa
  lng          double precision,
  pubblicato   boolean not null default true,
  created_at   timestamptz not null default now()
);
create index if not exists viaggio_media_giorno_idx on public.viaggio_media (giorno desc, created_at desc);

alter table public.viaggio_media enable row level security;
drop policy if exists "media pubblicati visibili" on public.viaggio_media;
create policy "media pubblicati visibili" on public.viaggio_media
  for select to anon using (pubblicato);
drop policy if exists "media admin" on public.viaggio_media;
create policy "media admin" on public.viaggio_media
  for all to authenticated using (true) with check (true);

-- 4. Storage per i file ───────────────────────────────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit)
values ('viaggio-media', 'viaggio-media', true, 52428800)  -- 50 MB (limite piano free)
on conflict (id) do nothing;

drop policy if exists "viaggio-media lettura pubblica" on storage.objects;
create policy "viaggio-media lettura pubblica" on storage.objects
  for select using (bucket_id = 'viaggio-media');
drop policy if exists "viaggio-media upload admin" on storage.objects;
create policy "viaggio-media upload admin" on storage.objects
  for insert to authenticated with check (bucket_id = 'viaggio-media');
drop policy if exists "viaggio-media delete admin" on storage.objects;
create policy "viaggio-media delete admin" on storage.objects
  for delete to authenticated using (bucket_id = 'viaggio-media');
