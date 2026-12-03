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
// timestamp: ISO 8601, oppure secondi/millisecondi Unix. Se manca: adesso.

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
  return {
    lat, lng,
    accuratezza: num(p.accuracy ?? p.acc ?? props.accuracy ?? props.horizontal_accuracy),
    registrata_at: toDate(p.timestamp ?? p.time ?? p.ts ?? props.timestamp ?? props.time),
    fonte: String(p.fonte ?? p.source ?? 'locatoweb').slice(0, 40),
  }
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

  // Salva solo se la posizione è cambiata; da fermo, con il tracciamento ancora attivo,
  // un punto ogni 10 minuti per dire "è vivo". A tracciamento chiuso non si salva nulla.
  const { data: last } = await supabase.from('viaggio_posizioni').select('lat, lng, registrata_at')
    .order('registrata_at', { ascending: false }).limit(1)
  const prev = last?.[0]
  const uguale = prev && Math.abs(prev.lat - lat) < 1e-6 && Math.abs(prev.lng - lng) < 1e-6
  const recente = prev && Date.now() - new Date(prev.registrata_at).getTime() < 10 * 60_000
  if (uguale && (recente || d.IsActive === false)) return Response.json({ ok: true, salvate: 0, stato: d.Status })

  const { error } = await supabase.from('viaggio_posizioni').insert({ lat, lng, fonte: 'locatoweb' })
  if (error) return new Response(error.message, { status: 500 })
  return Response.json({ ok: true, salvate: 1, stato: d.Status })
}

Deno.serve(async (req) => {
  const url = new URL(req.url)
  const given = req.headers.get('x-api-key') ?? url.searchParams.get('token') ?? ''
  if (!(await tokenValido(given))) return new Response('unauthorized', { status: 401 })

  // Modalità "sync": legge l'ultima posizione da LocaToWeb (chiamata ogni minuto da pg_cron)
  if (url.searchParams.get('sync') === 'locatoweb') return syncLocatoweb()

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

  const rows = raws.map(parsePoint).filter((r): r is NonNullable<typeof r> => r !== null).slice(0, 500)
  if (rows.length === 0) return new Response('nessuna posizione valida', { status: 400 })

  const { error } = await supabase.from('viaggio_posizioni').insert(rows)
  if (error) return new Response(error.message, { status: 500 })

  return Response.json({ ok: true, salvate: rows.length })
})
