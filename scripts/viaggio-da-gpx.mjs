// Ricostruisce i dati del Viaggio Live dal GPX ufficiale (gpx/COMPLETO.gpx, una traccia per giornata):
//   public/viaggio-live/percorso.json   tracciato (semplificato ~8 m), 16 tappe, giornate, comuni attraversati
//   public/viaggio-live/tappe-info.json profilo altimetrico e dislivelli (quote del GPX), clima tipico all'arrivo
// Il viaggio finisce a Verona: le tracce dopo Verona (verso Valdobbiadene) non si usano.
// Uso: node scripts/viaggio-da-gpx.mjs
import { readFile, writeFile } from 'node:fs/promises'

const R = p => new URL('../' + p, import.meta.url)
const GPX = await readFile(R('gpx/COMPLETO.gpx'), 'utf8')
const vecchio = JSON.parse(await readFile(R('public/viaggio-live/percorso.json'), 'utf8'))
const topo = JSON.parse(await readFile(R('public/viaggio-live/comuni.topo.json'), 'utf8'))
const CACHE = R('scripts/.tappe-info-cache.json')
const cache = await readFile(CACHE, 'utf8').then(JSON.parse).catch(() => ({ clima: {} }))

// ── GPX ──────────────────────────────────────────────────────────────────────
const rad = x => (x * Math.PI) / 180
const dist = (a, b) => {
  const h = Math.sin(rad(b[1] - a[1]) / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(rad(b[0] - a[0]) / 2) ** 2
  return 2 * 6371.0088 * Math.asin(Math.sqrt(h))
}
const tracce = [...GPX.matchAll(/<trk>([\s\S]*?)<\/trk>/g)].map(m => {
  const nome = (m[1].match(/<name>(.*?)<\/name>/) ?? [])[1] ?? ''
  const punti = [...m[1].matchAll(/<trkpt lat="([-\d.]+)" lon="([-\d.]+)">\s*(?:<ele>([-\d.]+)<\/ele>)?/g)]
    .map(p => [+p[2], +p[1], p[3] != null ? +p[3] : null]) // [lng, lat, quota]
  return { nome, punti }
})
const pulisci = n => {
  let s = n.replace(/^\d+\s+/, '').replace(/^da .* a /i, '').trim()
  if (s === s.toUpperCase()) s = s.toLowerCase().replace(/(^|[\s'’-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase())
  return s
}
const norm = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

// Le 16 tappe restano quelle del sito (nomi, date, descrizioni): si aggancia ciascuna alla giornata che vi arriva
const fineTappa = {}
let cerca = 0
for (const t of vecchio.tappe.slice(1)) {
  const i = tracce.findIndex((g, k) => k >= cerca && norm(pulisci(g.nome)) === norm(t.nome))
  if (i < 0) throw new Error('Tappa non trovata nel GPX: ' + t.nome)
  fineTappa[t.id] = i
  cerca = i + 1
}
const ultima = fineTappa[vecchio.tappe.at(-1).id]
const giornateGpx = tracce.slice(0, ultima + 1)

// ── Punti a piena risoluzione, km progressivi ────────────────────────────────
const pieni = [] // [lng, lat, quota, km, giornata]
let km = 0
giornateGpx.forEach((g, gi) => {
  for (const p of g.punti) {
    const prec = pieni.at(-1)
    if (prec) { const d = dist(prec, p); if (d < 0.001) continue; km += d }
    pieni.push([p[0], p[1], p[2], km, gi])
  }
})
const KM_TOTALI = km

// ── Tracciato semplificato (Douglas-Peucker, ~8 m) per la mappa ──────────────
function semplifica(pts, tol) {
  const tieni = new Uint8Array(pts.length); tieni[0] = tieni[pts.length - 1] = 1
  const pila = [[0, pts.length - 1]]
  const kx = Math.cos(rad(42))
  while (pila.length) {
    const [a, b] = pila.pop()
    let max = 0, idx = -1
    const [ax, ay] = [pts[a][0] * kx, pts[a][1]], [bx, by] = [pts[b][0] * kx, pts[b][1]]
    const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy
    for (let i = a + 1; i < b; i++) {
      const px = pts[i][0] * kx, py = pts[i][1]
      const t = L ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L)) : 0
      const d = Math.hypot(px - (ax + t * dx), py - (ay + t * dy))
      if (d > max) { max = d; idx = i }
    }
    if (max > tol) { tieni[idx] = 1; pila.push([a, idx], [idx, b]) }
  }
  return pts.filter((_, i) => tieni[i])
}
// le fine-giornata restano sempre nel tracciato
const fineGiornata = new Set()
giornateGpx.forEach((_, gi) => { let j = -1; pieni.forEach((p, k) => { if (p[4] === gi) j = k }); fineGiornata.add(j) })
const pezzi = []
let inizio = 0
for (const f of [...fineGiornata].sort((a, b) => a - b)) { pezzi.push(semplifica(pieni.slice(inizio, f + 1), 0.00008)); inizio = f }
const semplice = pezzi.flatMap((p, i) => (i ? p.slice(1) : p))
const coordinate = semplice.map(p => [+p[0].toFixed(6), +p[1].toFixed(6)])
const cumS = [0]
for (let i = 1; i < coordinate.length; i++) cumS.push(cumS[i - 1] + dist(coordinate[i - 1], coordinate[i]))
// km sul tracciato semplificato corrispondenti a un km reale (il sito riporta tutto ai km reali)
const kmSemplice = kmReale => {
  const i = semplice.findIndex(p => p[3] >= kmReale - 1e-9)
  return +(i < 0 ? cumS.at(-1) : cumS[i]).toFixed(2)
}

// ── Comuni (confini ISTAT) ───────────────────────────────────────────────────
const arcoCache = new Map()
function arco(i) {
  const k = i < 0 ? ~i : i
  let a = arcoCache.get(k)
  if (!a) {
    let x = 0, y = 0
    const [sx, sy] = topo.transform.scale, [tx, ty] = topo.transform.translate
    a = topo.arcs[k].map(([dx, dy]) => { x += dx; y += dy; return [x * sx + tx, y * sy + ty] })
    arcoCache.set(k, a)
  }
  return i < 0 ? [...a].reverse() : a
}
const anello = archi => archi.flatMap((i, n) => (n ? arco(i).slice(1) : arco(i)))
function dentro(x, y, r) {
  let c = false
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i], [xj, yj] = r[j]
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c
  }
  return c
}
function luogo(lng, lat) {
  let vicino = null
  for (const g of topo.objects.comuni.geometries) {
    const [, , , o, s, e, n] = g.properties
    if (lng < o || lng > e || lat < s || lat > n) {
      const d = Math.hypot(Math.max(o - lng, 0, lng - e), Math.max(s - lat, 0, lat - n))
      if (!vicino || d < vicino.d) vicino = { d, p: g.properties }
      continue
    }
    for (const pl of g.type === 'Polygon' ? [g.arcs] : g.arcs) {
      if (dentro(lng, lat, anello(pl[0])) && !pl.slice(1).some(h => dentro(lng, lat, anello(h)))) return { comune: g.properties[0], regione: topo.regioni[g.properties[2]] }
    }
  }
  return vicino && vicino.d < 0.02 ? { comune: vicino.p[0], regione: topo.regioni[vicino.p[2]] } : null
}
const aggiungi = (arr, v) => { if (v && arr.at(-1) !== v && !arr.includes(v)) arr.push(v) }

// ── Giornate ─────────────────────────────────────────────────────────────────
function dislivelli(q) {
  let su = 0, giu = 0, rif = q[0]
  for (const z of q) { if (z - rif >= 3) { su += z - rif; rif = z } else if (rif - z >= 3) { giu += rif - z; rif = z } }
  return [Math.round(su), Math.round(giu)]
}
const giornate = giornateGpx.map((g, gi) => {
  const pts = pieni.filter(p => p[4] === gi)
  const kmInizio = gi ? pieni.filter(p => p[4] === gi - 1).at(-1)[3] : 0
  const kmFine = pts.at(-1)[3]
  const quote = pts.map(p => p[2]).filter(z => z != null)
  const [su, giu] = dislivelli(quote)
  const comuni = [], regioni = []
  let prossimo = kmInizio
  for (const p of [pieni.find(p => p[3] >= kmInizio), ...pts]) {
    if (p[3] < prossimo && p !== pts.at(-1)) continue
    prossimo = p[3] + 0.25
    const l = luogo(p[0], p[1])
    if (l) { aggiungi(comuni, l.comune); aggiungi(regioni, l.regione) }
  }
  const tappa = vecchio.tappe.slice(1).find(t => fineTappa[t.id] >= gi).id
  return {
    n: gi + 1, nome: pulisci(g.nome), tappa,
    km_inizio: kmSemplice(kmInizio), km_fine: kmSemplice(kmFine), km: +(kmFine - kmInizio).toFixed(1),
    su, giu, quota_max: Math.round(Math.max(...quote)), quota_min: Math.round(Math.min(...quote)),
    lng: +pts.at(-1)[0].toFixed(6), lat: +pts.at(-1)[1].toFixed(6), comuni, regioni,
  }
})
giornate.forEach((g, i) => { g.da = i ? giornate[i - 1].nome : vecchio.tappe[0].nome })

// ── Tappe ────────────────────────────────────────────────────────────────────
const tappe = vecchio.tappe.map((t, i) => {
  if (!i) {
    const p = pieni[0], l = luogo(p[0], p[1])
    return { ...t, lng: +p[0].toFixed(6), lat: +p[1].toFixed(6), km: 0, comuni: l ? [l.comune] : [], regioni: l ? [l.regione] : [] }
  }
  const gg = giornate.filter(g => g.tappa === t.id)
  const comuni = [], regioni = []
  for (const g of gg) { g.comuni.forEach(c => aggiungi(comuni, c)); g.regioni.forEach(r => aggiungi(regioni, r)) }
  const f = gg.at(-1)
  return { ...t, lng: f.lng, lat: f.lat, km: f.km_fine, comuni, regioni }
})

// ── Info tappe: profilo (quote GPX ogni ~250 m), dislivelli, clima ───────────
async function clima(t) {
  if (cache.clima[t.id]) return cache.clima[t.id]
  const r = await fetch(`https://archive-api.open-meteo.com/v1/archive?latitude=${t.lat}&longitude=${t.lng}&start_date=2016-01-01&end_date=2025-12-31&daily=temperature_2m_max,temperature_2m_min,precipitation_sum&timezone=Europe%2FRome`)
  const j = await r.json()
  const [, mm, gg] = t.data.split('-').map(Number)
  const ga = (m, g) => Date.UTC(2001, m - 1, g) / 86400000
  let mx = 0, mn = 0, pioggia = 0, n = 0
  j.daily.time.forEach((d, i) => {
    const [, m, g] = d.split('-').map(Number)
    if ((m === 2 && g === 29) || Math.abs(ga(m, g) - ga(mm, gg)) > 3 || j.daily.temperature_2m_max[i] == null) return
    mx += j.daily.temperature_2m_max[i]; mn += j.daily.temperature_2m_min[i]; if ((j.daily.precipitation_sum[i] ?? 0) >= 1) pioggia++; n++
  })
  return (cache.clima[t.id] = { max: +(mx / n).toFixed(1), min: +(mn / n).toFixed(1), giorni_pioggia_pct: Math.round((pioggia / n) * 100), anni: '2016–2025' })
}
const info = []
for (const [i, t] of tappe.entries()) {
  const out = { id: t.id, clima: await clima(t) }
  if (!i) out.quota_arrivo = Math.round(pieni[0][2] ?? 0)
  else {
    const gg = giornate.filter(g => g.tappa === t.id)
    const a = gi => pieni.filter(p => p[4] === gi)
    const pts = gg.flatMap(g => a(g.n - 1))
    const k0 = gg[0].n > 1 ? a(gg[0].n - 2).at(-1)[3] : 0
    const profilo = []
    let prossimo = -1
    for (const p of pts) if (p[2] != null && p[3] - k0 >= prossimo) { profilo.push([+(p[3] - k0).toFixed(2), Math.round(p[2])]); prossimo = p[3] - k0 + 0.25 }
    Object.assign(out, {
      su: gg.reduce((s, g) => s + g.su, 0), giu: gg.reduce((s, g) => s + g.giu, 0),
      quota_min: Math.min(...gg.map(g => g.quota_min)), quota_max: Math.max(...gg.map(g => g.quota_max)), profilo,
    })
  }
  info.push(out)
}
await writeFile(CACHE, JSON.stringify(cache))

await writeFile(R('public/viaggio-live/percorso.json'), JSON.stringify({
  generato: 'GPX ufficiale (gpx/COMPLETO.gpx), giornate 1–' + giornate.length + ', semplificato ~8 m',
  km_totali: +cumS.at(-1).toFixed(1), km_ufficiali: +KM_TOTALI.toFixed(1),
  tappe, giornate, coordinate,
}))
await writeFile(R('public/viaggio-live/tappe-info.json'), JSON.stringify({
  fonte: 'Quote e dislivelli: GPX ufficiale del percorso. Clima: Open-Meteo Historical Weather API (ERA5), media 2016–2025 ±3 giorni.',
  tappe: info,
}))
console.log(`giornate ${giornate.length}, km ${KM_TOTALI.toFixed(1)}, punti ${coordinate.length} (da ${pieni.length})`)
for (const t of tappe) console.log(t.id, t.nome, t.data, t.km, (info.find(x => x.id === t.id).su ?? '') + ' m', t.comuni.length + ' comuni')
