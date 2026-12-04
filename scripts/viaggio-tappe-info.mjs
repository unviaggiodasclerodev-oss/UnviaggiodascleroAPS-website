// Genera public/viaggio-live/tappe-info.json: per ogni tappa il profilo altimetrico del percorso
// previsto (quote OpenTopoData EU-DEM 25 m, un punto ogni ~300 m), dislivelli e
// il clima tipico del giorno d'arrivo (media 2016–2025, ±3 giorni, Open-Meteo archivio ERA5).
// Uso: node scripts/viaggio-tappe-info.mjs
import { readFile, writeFile } from 'node:fs/promises'

const FILE = new URL('../public/viaggio-live/percorso.json', import.meta.url)
const OUT = new URL('../public/viaggio-live/tappe-info.json', import.meta.url)
const PASSO_KM = 0.3

const p = JSON.parse(await readFile(FILE, 'utf8'))
const C = p.coordinate
const rad = x => (x * Math.PI) / 180
const dist = (a, b) => {
  const h = Math.sin(rad(b[1] - a[1]) / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(rad(b[0] - a[0]) / 2) ** 2
  return 2 * 6371.0088 * Math.asin(Math.sqrt(h))
}
const cum = [0]
for (let i = 1; i < C.length; i++) cum.push(cum[i - 1] + dist(C[i - 1], C[i]))
const scala = cum[cum.length - 1] / p.km_totali // i km delle tappe sono già su questa misura

function puntoAlKm(km) {
  let lo = 0, hi = cum.length - 1
  while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] < km) lo = m + 1; else hi = m }
  if (lo === 0) return C[0]
  const f = (km - cum[lo - 1]) / (cum[lo] - cum[lo - 1] || 1)
  return [C[lo - 1][0] + (C[lo][0] - C[lo - 1][0]) * f, C[lo - 1][1] + (C[lo][1] - C[lo - 1][1]) * f]
}
const pausa = ms => new Promise(r => setTimeout(r, ms))
async function getJson(url) {
  for (let t = 0; t < 8; t++) {
    const r = await fetch(url)
    if (r.ok) return r.json()
    await pausa(15000 * (t + 1))
  }
  throw new Error('fallita: ' + url)
}
// Quote da OpenTopoData (EU-DEM 25 m): 100 punti per richiesta, al massimo 1 richiesta al secondo
async function quote(punti) {
  const out = []
  for (let i = 0; i < punti.length; i += 100) {
    const b = punti.slice(i, i + 100)
    const j = await getJson(`https://api.opentopodata.org/v1/eudem25m?locations=${b.map(x => `${x[1].toFixed(5)},${x[0].toFixed(5)}`).join('|')}`)
    out.push(...j.results.map(r => r.elevation ?? 0))
    await pausa(1100)
  }
  return out
}
// Dislivello con isteresi di 5 m: le piccole oscillazioni del modello del terreno non si sommano
function dislivelli(q) {
  let su = 0, giu = 0, rif = q[0]
  for (const z of q) {
    if (z - rif >= 5) { su += z - rif; rif = z } else if (rif - z >= 5) { giu += rif - z; rif = z }
  }
  return [Math.round(su), Math.round(giu)]
}
// I risultati del clima restano in cache (l'archivio Open-Meteo ha un limite orario di richieste)
const CACHE = new URL('./.tappe-info-cache.json', import.meta.url)
const cache = await readFile(CACHE, 'utf8').then(JSON.parse).catch(() => ({ clima: {} }))
async function clima(t) {
  if (cache.clima[t.id]) return cache.clima[t.id]
  const c = await climaDaArchivio(t)
  cache.clima[t.id] = c
  await writeFile(CACHE, JSON.stringify(cache))
  return c
}
async function climaDaArchivio(t) {
  const j = await getJson(`https://archive-api.open-meteo.com/v1/archive?latitude=${t.lat}&longitude=${t.lng}&start_date=2016-01-01&end_date=2025-12-31&daily=temperature_2m_max,temperature_2m_min,precipitation_sum&timezone=Europe%2FRome`)
  const [, mm, gg] = t.data.split('-').map(Number)
  const giornoAnno = (m, g) => new Date(Date.UTC(2001, m - 1, g)).getTime() / 86400000
  const g0 = giornoAnno(mm, gg)
  let mx = 0, mn = 0, pioggia = 0, n = 0
  j.daily.time.forEach((d, i) => {
    const [, m, g] = d.split('-').map(Number)
    if (m === 2 && g === 29) return
    if (Math.abs(giornoAnno(m, g) - g0) > 3) return
    if (j.daily.temperature_2m_max[i] == null) return
    mx += j.daily.temperature_2m_max[i]; mn += j.daily.temperature_2m_min[i]
    if ((j.daily.precipitation_sum[i] ?? 0) >= 1) pioggia++
    n++
  })
  return { max: +(mx / n).toFixed(1), min: +(mn / n).toFixed(1), giorni_pioggia_pct: Math.round((pioggia / n) * 100), anni: '2016–2025' }
}

const tappe = []
for (let i = 0; i < p.tappe.length; i++) {
  const t = p.tappe[i]
  const info = { id: t.id, clima: await clima(t) }
  await pausa(300)
  if (i > 0) {
    const da = p.tappe[i - 1].km * scala, a = t.km * scala
    const n = Math.max(2, Math.round((a - da) / PASSO_KM))
    const kms = Array.from({ length: n + 1 }, (_, k) => da + ((a - da) * k) / n)
    const q = await quote(kms.map(puntoAlKm))
    const [su, giu] = dislivelli(q)
    Object.assign(info, {
      su, giu, quota_min: Math.round(Math.min(...q)), quota_max: Math.round(Math.max(...q)),
      // profilo: [km dall'inizio della tappa (misura del percorso.json), quota]
      profilo: kms.map((k, j) => [+((k - da) / scala).toFixed(2), Math.round(q[j])]),
    })
  } else {
    const [z] = await quote([[t.lng, t.lat]])
    info.quota_arrivo = Math.round(z)
  }
  tappe.push(info)
  console.log(t.nome, info.su ?? '', info.giu ?? '', info.clima)
}
await writeFile(OUT, JSON.stringify({ fonte: 'Quote: OpenTopoData, EU-DEM 25 m (Copernicus). Clima: Open-Meteo Historical Weather API (ERA5), media 2016–2025 ±3 giorni.', tappe }))
console.log('scritto', OUT.pathname)
