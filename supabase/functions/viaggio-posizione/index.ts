// Edge Function: riceve la posizione di Michele e la salva in viaggio_posizioni.
//
// Deploy:   dashboard Supabase → Edge Functions → Deploy a new function → Via Editor,
//           nome "viaggio-posizione", Verify JWT disattivato
//           (oppure: supabase functions deploy viaggio-posizione --no-verify-jwt)
// Token:    generato in automatico dallo SQL in public.viaggio_live_segreti
//           (in alternativa/aggiunta: segreto VIAGGIO_LIVE_TOKEN della funzione).
//
// Accetta formati diversi, così va bene per LocaToWeb o qualunque app/tracker
// che sappia fare una richiesta HTTP:
//   GET  .../viaggio-posizione?token=XXX&sync=locatoweb   ← legge da LocaToWeb (pg_cron, ogni minuto)
//   GET  .../viaggio-posizione?token=XXX&lat=45.1&lon=11.2[&timestamp=...][&accuracy=8]
//   POST .../viaggio-posizione  (header "x-api-key: XXX" oppure ?token=XXX)
//        body JSON: { "lat": 45.1, "lng": 11.2, "timestamp": "...", "accuracy": 8 }
//        oppure un array di punti, oppure { "locations": [ ... ] }
//        (accetta anche "lon"/"longitude"/"latitude", e il formato GeoJSON
//         { "geometry": { "coordinates": [lng, lat] }, "properties": { "timestamp": ... } })
//   OwnTracks (app gratuita iOS/Android, modalità HTTP): URL .../bright-api?token=XXX
//        il suo JSON { "_type": "location", "lat", "lon", "tst", "alt", "vel", "batt" } è riconosciuto.
// timestamp: ISO 8601, oppure secondi/millisecondi Unix. Se manca: adesso.
// Campi facoltativi: alt/altitude (m), vel/speed (km/h), batt/battery (%).
//
// A ogni nuova posizione la funzione aggiunge da sola comune, provincia, regione (dai confini
// comunali ISTAT pubblicati sul sito: /viaggio-live/comuni.topo.json, nessun servizio esterno),
// meteo e altitudine del terreno se il telefono non la manda (Open-Meteo).
// Compila anche, poco alla volta, i punti già salvati senza comune.

import { createClient } from 'npm:@supabase/supabase-js@2'

const TOKEN_ENV = Deno.env.get('VIAGGIO_LIVE_TOKEN') ?? ''
const supabase = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
)

type Raw = Record<string, unknown>

function num(v: unknown): number | null {
  const n = typeof v === 'string' ? parseFloat(v) : typeof v === 'number' ? v : NaN
  return Number.isFinite(n) ? n : null
}

function toDate(v: unknown): string {
  if (v == null || v === '') return new Date().toISOString()
  const n = num(v)
  if (n !== null && String(v).trim() === String(n)) {
    // Unix: secondi o millisecondi
    return new Date(n < 1e12 ? n * 1000 : n).toISOString()
  }
  const d = new Date(String(v))
  return isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString()
}

function parsePoint(p: Raw) {
  const geom = p.geometry as Raw | undefined
  const props = (p.properties as Raw | undefined) ?? {}
  const coords = geom?.coordinates as unknown[] | undefined
  const lat = num(coords?.[1] ?? p.lat ?? p.latitude ?? props.lat)
  const lng = num(coords?.[0] ?? p.lng ?? p.lon ?? p.longitude ?? props.lng ?? props.lon)
  if (lat === null || lng === null || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null
  const batt = num(p.batt ?? p.battery ?? props.battery_level ?? props.battery)
  return {
    lat, lng,
    accuratezza: num(p.accuracy ?? p.acc ?? props.accuracy ?? props.horizontal_accuracy),
    registrata_at: toDate(p.timestamp ?? p.time ?? p.ts ?? p.tst ?? props.timestamp ?? props.time),
    fonte: String(p.fonte ?? p.source ?? (p._type ? 'owntracks' : 'app')).slice(0, 40),
    altitudine: num(p.alt ?? p.altitude ?? props.altitude),
    velocita: num(p.vel ?? p.speed ?? props.speed),
    // alcune app mandano 0–1, altre 0–100
    batteria: batt === null ? null : Math.round(batt <= 1 ? batt * 100 : batt),
  }
}

// ── Dettagli del luogo ───────────────────────────────────────────────────────
type Dettagli = { comune?: string | null; provincia?: string | null; regione?: string | null; altitudine?: number | null; meteo?: unknown }
type Precedente = { lat: number; lng: number; registrata_at: string; comune?: string | null; provincia?: string | null; regione?: string | null; meteo?: unknown } | undefined

function distKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const k = Math.cos((a.lat * Math.PI) / 180)
  return Math.hypot((a.lng - b.lng) * k, a.lat - b.lat) * 111.2
}

// ── Comune dalle coordinate (confini ISTAT, calcolo esatto "punto dentro il confine") ──
const URL_COMUNI = 'https://unviaggiodascleroaps.org/viaggio-live/comuni.topo.json'
type Topo = {
  arcs: number[][][]
  transform: { scale: [number, number]; translate: [number, number] }
  objects: { comuni: { geometries: { type: string; arcs: number[][] | number[][][]; properties: (string | number)[] }[] } }
  province: string[]; regioni: string[]
}
let comuniTopo: Promise<Topo | null> | null = null
function caricaComuni() {
  comuniTopo ??= fetch(URL_COMUNI, { signal: AbortSignal.timeout(15000) })
    .then(r => (r.ok ? r.json() as Promise<Topo> : null))
    .catch(() => { comuniTopo = null; return null })
  return comuniTopo
}
const arcoCache = new Map<number, [number, number][]>()
function arco(t: Topo, i: number): [number, number][] {
  const k = i < 0 ? ~i : i
  let a = arcoCache.get(k)
  if (!a) {
    let x = 0, y = 0
    const [sx, sy] = t.transform.scale, [tx, ty] = t.transform.translate
    a = t.arcs[k].map(([dx, dy]) => { x += dx; y += dy; return [x * sx + tx, y * sy + ty] as [number, number] })
    arcoCache.set(k, a)
  }
  return i < 0 ? [...a].reverse() : a
}
function anello(t: Topo, archi: number[]) {
  const out: [number, number][] = []
  archi.forEach((i, n) => { const a = arco(t, i); out.push(...(n ? a.slice(1) : a)) })
  return out
}
function dentro(x: number, y: number, r: [number, number][]) {
  let c = false
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i], [xj, yj] = r[j]
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c
  }
  return c
}
async function luogoDaCoordinate(lat: number, lng: number) {
  const t = await caricaComuni()
  if (!t) return null
  let vicino: { d: number; p: (string | number)[] } | null = null
  for (const g of t.objects.comuni.geometries) {
    const [, , , o, s, e, n] = g.properties as number[]
    // fuori dal riquadro: si scarta subito, ricordando il più vicino (per i punti in mare/sulla costa)
    if (lng < o || lng > e || lat < s || lat > n) {
      const d = Math.hypot(Math.max(o - lng, 0, lng - e), Math.max(s - lat, 0, lat - n))
      if (!vicino || d < vicino.d) vicino = { d, p: g.properties }
      continue
    }
    const poligoni = (g.type === 'Polygon' ? [g.arcs] : g.arcs) as number[][][]
    for (const pl of poligoni) {
      if (dentro(lng, lat, anello(t, pl[0])) && !pl.slice(1).some(h => dentro(lng, lat, anello(t, h)))) {
        return { comune: String(g.properties[0]), provincia: t.province[g.properties[1] as number], regione: t.regioni[g.properties[2] as number] }
      }
    }
    vicino = { d: 0, p: g.properties }
  }
  // non dentro nessun confine (es. pochi metri in mare): il comune più vicino, se entro ~2 km
  if (vicino && vicino.d < 0.02) return { comune: String(vicino.p[0]), provincia: t.province[vicino.p[1] as number], regione: t.regioni[vicino.p[2] as number] }
  return null
}

/** Comune/provincia/regione, meteo e quota del terreno. Mai bloccante: se un servizio non risponde, resta vuoto. */
async function dettagli(lat: number, lng: number, prev: Precedente): Promise<Dettagli> {
  const out: Dettagli = {}
  const vicino = prev && distKm(prev, { lat, lng }) < 0.3 && Date.now() - new Date(prev.registrata_at).getTime() < 15 * 60_000
  const luogo = await luogoDaCoordinate(lat, lng).catch(() => null)
  if (luogo) Object.assign(out, luogo)
  else {
    // riserva (solo se i confini non si caricano): servizi esterni basati su OpenStreetMap
    try {
      const r = await fetch(`https://photon.komoot.io/reverse?lat=${lat}&lon=${lng}&limit=1`, { signal: AbortSignal.timeout(6000) })
      if (r.ok) {
        const p = ((await r.json()) as { features?: { properties?: Record<string, string> }[] }).features?.[0]?.properties ?? {}
        out.comune = p.city ?? p.town ?? p.village ?? p.district ?? null
        out.provincia = p.county ?? null
        out.regione = p.state ?? null
      }
    } catch { /* riprova alla prossima posizione */ }
  }
  try {
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current=temperature_2m,weather_code,wind_speed_10m,is_day&daily=temperature_2m_min,temperature_2m_max,precipitation_sum&forecast_days=1&timezone=auto`, {
      signal: AbortSignal.timeout(6000),
    })
    if (r.ok) {
      const m = (await r.json()) as {
        elevation?: number
        current?: { temperature_2m?: number; weather_code?: number; wind_speed_10m?: number; is_day?: number }
        daily?: { temperature_2m_min?: number[]; temperature_2m_max?: number[]; precipitation_sum?: number[] }
      }
      if (typeof m.elevation === 'number') out.altitudine = m.elevation
      // min/max/pioggia della giornata: servono al diario (escursione termica)
      if (m.current) out.meteo = {
        temperatura: m.current.temperature_2m, codice: m.current.weather_code, vento: m.current.wind_speed_10m, giorno: m.current.is_day === 1,
        min: m.daily?.temperature_2m_min?.[0], max: m.daily?.temperature_2m_max?.[0], pioggia: m.daily?.precipitation_sum?.[0],
      }
    }
  } catch { if (vicino) out.meteo = prev?.meteo }
  return out
}

async function ultimaPosizione(): Promise<Precedente> {
  const ricca = await supabase.from('viaggio_posizioni').select('lat, lng, registrata_at, comune, provincia, regione, meteo')
    .order('registrata_at', { ascending: false }).limit(1)
  if (!ricca.error) return ricca.data?.[0] as Precedente
  // colonne dei dettagli non ancora create: si va avanti senza
  const base = await supabase.from('viaggio_posizioni').select('lat, lng, registrata_at').order('registrata_at', { ascending: false }).limit(1)
  return base.data?.[0] as Precedente
}

/** Salva le posizioni; all'ultima aggiunge i dettagli del luogo. Se le colonne non ci sono ancora, salva le sole coordinate. */
async function salva(rows: Record<string, unknown>[], prev: Precedente) {
  const ultima = rows[rows.length - 1]
  const extra = await dettagli(ultima.lat as number, ultima.lng as number, prev)
  // L'altitudine del GPS del telefono, se c'è, vale più di quella del terreno
  rows[rows.length - 1] = { ...extra, ...Object.fromEntries(Object.entries(ultima).filter(([, v]) => v !== null && v !== undefined)) }
  let { error } = await supabase.from('viaggio_posizioni').insert(rows)
  if (error && /column/i.test(error.message)) {
    const base = rows.map(({ lat, lng, registrata_at, accuratezza, fonte }) => ({ lat, lng, registrata_at, accuratezza, fonte }))
    ;({ error } = await supabase.from('viaggio_posizioni').insert(base))
  }
  return error
}

/** Compila comune/provincia/regione dei punti già salvati che non li hanno (al massimo 50 per volta). */
async function completaVecchiPunti() {
  try {
    const { data, error } = await supabase.from('viaggio_posizioni').select('id, lat, lng')
      .is('comune', null).order('registrata_at', { ascending: false }).limit(50)
    if (error || !data?.length) return
    for (const r of data) {
      const l = await luogoDaCoordinate(r.lat, r.lng)
      // anche se non trovato si scrive una stringa vuota, per non riprovarlo all'infinito
      await supabase.from('viaggio_posizioni').update(l ?? { comune: '' }).eq('id', r.id)
    }
  } catch { /* si riprova alla prossima chiamata */ }
}

/** Il token può stare nel segreto della funzione o (default) nella tabella privata viaggio_live_segreti. */
async function tokenValido(given: string) {
  if (given.length < 16) return false
  if (TOKEN_ENV && given === TOKEN_ENV) return true
  const { data } = await supabase.from('viaggio_live_segreti').select('token').eq('id', 1).maybeSingle()
  return !!data?.token && given === data.token
}

// ── LocaToWeb ────────────────────────────────────────────────────────────────
// LocaToWeb non ha un'API pubblica documentata: usiamo lo stesso endpoint JSON che
// usa la sua pagina di follow (locatoweb.com/map/single/<id>). L'id del tracciamento
// sta in viaggio_live_config.locatoweb_track_id ed è modificabile dall'admin.
// Gli orari di LocaToWeb non hanno anno/fuso orario, quindi registriamo l'ora di lettura.
async function syncLocatoweb() {
  try {
    return await syncLocatowebInner()
  } catch (e) {
    // LocaToWeb lento/irraggiungibile o risposta cambiata: si riprova al prossimo minuto,
    // il sito intanto mostra l'ultima posizione salvata.
    return Response.json({ ok: false, motivo: String(e) }, { status: 502 })
  }
}

async function syncLocatowebInner() {
  const { data: cfg } = await supabase.from('viaggio_live_config').select('locatoweb_track_id').eq('id', 1).maybeSingle()
  // accetta sia il numero sia il link intero
  const trackId = String(cfg?.locatoweb_track_id ?? '').match(/(\d{6,})/)?.[1]
  if (!trackId) return Response.json({ ok: true, salvate: 0, motivo: 'nessun tracciamento LocaToWeb impostato' })

  const res = await fetch(`https://locatoweb.com/api/data/GetMapDataSingle2?id=${trackId}&showall=-1`, {
    headers: { Accept: 'application/json', 'User-Agent': 'viaggio-live-sync' },
    signal: AbortSignal.timeout(15000),
  })
  if (!res.ok) return Response.json({ ok: false, motivo: `LocaToWeb HTTP ${res.status}` }, { status: 502 })
  const d = await res.json() as {
    IsActive?: boolean; Status?: string
    Pins?: { Pos?: { Lat: string; Lon: string } }[]
    StartPos?: { Lat: string; Lon: string }
  }
  const pos = d.Pins?.at(-1)?.Pos ?? d.StartPos
  const lat = num(pos?.Lat), lng = num(pos?.Lon)
  if (lat === null || lng === null) return Response.json({ ok: false, motivo: 'nessuna posizione nel tracciamento' })

  // Salva solo se la posizione è cambiata; da fermo, con il tracciamento davvero attivo,
  // un punto ogni 10 minuti per dire "è vivo". Se il telefono non manda più nulla a LocaToWeb
  // (stato "Broken"), in pausa o chiuso, NON si ripete l'ultimo punto: sembrerebbe una posizione fresca.
  const prev = await ultimaPosizione()
  const uguale = prev && Math.abs(prev.lat - lat) < 1e-6 && Math.abs(prev.lng - lng) < 1e-6
  const recente = prev && Date.now() - new Date(prev.registrata_at).getTime() < 10 * 60_000
  const trasmette = d.IsActive !== false && !/broken|pause|finish|stop|end|clos/i.test(d.Status ?? '')
  if (uguale && (recente || !trasmette)) return Response.json({ ok: true, salvate: 0, stato: d.Status })

  const error = await salva([{ lat, lng, fonte: 'locatoweb' }], prev)
  if (error) return new Response(error.message, { status: 500 })
  return Response.json({ ok: true, salvate: 1, stato: d.Status })
}

Deno.serve(async (req) => {
  const url = new URL(req.url)
  const given = req.headers.get('x-api-key') ?? url.searchParams.get('token') ?? ''
  if (!(await tokenValido(given))) return new Response('unauthorized', { status: 401 })

  // Modalità "sync": legge l'ultima posizione da LocaToWeb (chiamata ogni minuto da pg_cron)
  if (url.searchParams.get('sync') === 'locatoweb') {
    const res = await syncLocatoweb()
    await completaVecchiPunti()
    return res
  }

  let raws: Raw[] = []
  if (req.method === 'GET') {
    raws = [Object.fromEntries(url.searchParams)]
  } else if (req.method === 'POST') {
    const ct = req.headers.get('content-type') ?? ''
    if (ct.includes('application/json')) {
      const body = await req.json().catch(() => null)
      if (Array.isArray(body)) raws = body
      else if (body && Array.isArray((body as Raw).locations)) raws = (body as Raw).locations as Raw[]
      else if (body && typeof body === 'object') raws = [body as Raw]
    } else {
      const form = await req.formData().catch(() => null)
      raws = [form ? Object.fromEntries(form) as Raw : Object.fromEntries(url.searchParams)]
    }
  } else {
    return new Response('method not allowed', { status: 405 })
  }

  // OwnTracks manda anche messaggi che non sono posizioni (es. "transition", "waypoint"): si ignorano.
  // Si aspetta sempre in risposta un array JSON.
  const owntracks = raws.some(r => typeof r._type === 'string')
  if (owntracks) raws = raws.filter(r => r._type === 'location')
  const rows = raws.map(parsePoint).filter((r): r is NonNullable<typeof r> => r !== null).slice(0, 500)
    .sort((a, b) => a.registrata_at.localeCompare(b.registrata_at))
  if (rows.length === 0) return owntracks ? Response.json([]) : new Response('nessuna posizione valida', { status: 400 })

  const error = await salva(rows, await ultimaPosizione())
  if (error) return new Response(error.message, { status: 500 })
  await completaVecchiPunti()

  return owntracks ? Response.json([]) : Response.json({ ok: true, salvate: rows.length })
})
