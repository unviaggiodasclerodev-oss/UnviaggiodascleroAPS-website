// Edge Function: riceve la posizione di Michele e la salva in viaggio_posizioni.
//
// Deploy:   supabase functions deploy viaggio-posizione --no-verify-jwt
// Segreto:  supabase secrets set VIAGGIO_LIVE_TOKEN=<stringa lunga e casuale>
//
// Accetta formati diversi, così va bene per LocaToWeb o qualunque app/tracker
// che sappia fare una richiesta HTTP:
//   GET  .../viaggio-posizione?token=XXX&lat=45.1&lon=11.2[&timestamp=...][&accuracy=8]
//   POST .../viaggio-posizione  (header "x-api-key: XXX" oppure ?token=XXX)
//        body JSON: { "lat": 45.1, "lng": 11.2, "timestamp": "...", "accuracy": 8 }
//        oppure un array di punti, oppure { "locations": [ ... ] }
//        (accetta anche "lon"/"longitude"/"latitude", e il formato GeoJSON
//         { "geometry": { "coordinates": [lng, lat] }, "properties": { "timestamp": ... } })
// timestamp: ISO 8601, oppure secondi/millisecondi Unix. Se manca: adesso.

import { createClient } from 'npm:@supabase/supabase-js@2'

const TOKEN = Deno.env.get('VIAGGIO_LIVE_TOKEN') ?? ''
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

Deno.serve(async (req) => {
  const url = new URL(req.url)
  const given = req.headers.get('x-api-key') ?? url.searchParams.get('token') ?? ''
  if (!TOKEN || given !== TOKEN) return new Response('unauthorized', { status: 401 })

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
