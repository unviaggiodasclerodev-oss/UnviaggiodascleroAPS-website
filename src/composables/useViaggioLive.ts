import { ref, computed, onMounted, onUnmounted, type Ref } from 'vue'
import { supabase } from '../lib/supabase'

// ── Tipi ──────────────────────────────────────────────────────────────────────
export interface Tappa {
  id: number
  nome: string
  data: string // YYYY-MM-DD (arrivo)
  desc: string
  lat: number
  lng: number
  km: number
  /** comuni attraversati dal percorso previsto per arrivare a questa tappa (confini ISTAT) */
  comuni?: string[]
  regioni?: string[]
}

/** Una giornata di cammino del GPX ufficiale (da `da` a `nome`) */
export interface GiornataPercorso {
  n: number
  nome: string
  da: string
  /** id della tappa a cui appartiene */
  tappa: number
  km: number
  /** km progressivi a inizio e fine giornata */
  km_inizio: number
  km_fine: number
  su: number
  giu: number
  quota_min: number
  quota_max: number
  lat: number
  lng: number
  comuni: string[]
  regioni: string[]
}

export interface Percorso {
  km_totali: number
  tappe: Tappa[]
  giornate: GiornataPercorso[]
  coordinate: [number, number][] // [lng, lat]
  /** km progressivi per ogni coordinata (calcolati al caricamento) */
  cumKm: number[]
}

export type MediaTipo = 'foto' | 'video' | 'youtube'
export interface ViaggioMedia {
  id: number
  tipo: MediaTipo
  url: string
  thumb_url: string | null
  didascalia: string | null
  tappa_id: number | null
  giorno: string | null
  lat: number | null
  lng: number | null
  pubblicato: boolean
  created_at: string
}

export interface Posizione {
  lat: number
  lng: number
  registrata_at: string
  /** true quando non arriva dal GPS ma è stimata dal calendario delle tappe */
  stimata: boolean
  // Dettagli compilati dal server (assenti nelle posizioni stimate o prima della migrazione)
  altitudine?: number | null
  velocita?: number | null
  batteria?: number | null
  comune?: string | null
  provincia?: string | null
  regione?: string | null
  meteo?: { temperatura?: number; codice?: number; vento?: number; giorno?: boolean } | null
}

/** Una giornata del diario (calcolata dal database: funzione viaggio_diario) */
export interface Giornata {
  giorno: string // YYYY-MM-DD, ora italiana
  tipo: 'allenamento' | 'cammino' | 'dopo'
  km: number
  minuti_movimento: number
  inizio: string | null
  fine: string | null
  dislivello_su: number
  dislivello_giu: number
  quota_min: number | null
  quota_max: number | null
  comuni: string[]
  regioni: string[]
  temp_min: number | null
  temp_max: number | null
  pioggia_mm: number | null
  meteo_codice: number | null
}

/** Punti GPS di un giorno (rispetta ritardo e zona privata per il pubblico) */
export async function tracciaGiorno(giorno: string): Promise<[number, number][]> {
  const { data, error } = await supabase.rpc('viaggio_traccia_giorno', { p_giorno: giorno })
  if (error || !data) return []
  return (data as { lat: number; lng: number }[]).map(r => [r.lng, r.lat])
}

export const PARTENZA = new Date('2027-02-15T08:00:00+01:00')
export const ARRIVO = new Date('2027-05-30T18:00:00+02:00')
const POLL_MS = 60_000

// ── Geometria ─────────────────────────────────────────────────────────────────
function haversineKm(a: [number, number], b: [number, number]) {
  const R = 6371.0088
  const toRad = (d: number) => (d * Math.PI) / 180
  const dLat = toRad(b[1] - a[1])
  const dLng = toRad(b[0] - a[0])
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a[1])) * Math.cos(toRad(b[1])) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

let percorsoCache: Promise<Percorso> | null = null
export function caricaPercorso(): Promise<Percorso> {
  percorsoCache ??= fetch('/viaggio-live/percorso.json')
    .then(r => r.json())
    .then((p: Omit<Percorso, 'cumKm'> & { km_ufficiali?: number }) => {
      const cumKm = [0]
      for (let i = 1; i < p.coordinate.length; i++) cumKm.push(cumKm[i - 1] + haversineKm(p.coordinate[i - 1], p.coordinate[i]))
      // La linea è il GPX ufficiale semplificato (qualche curva in meno, quindi un po' più corta):
      // tutti i km (tappe, giornate, avanzamento) vengono riportati sui km reali del GPX.
      const grezzi = cumKm[cumKm.length - 1]
      const f = p.km_ufficiali && grezzi ? p.km_ufficiali / grezzi : 1
      return {
        ...p,
        km_totali: p.km_ufficiali ?? p.km_totali,
        tappe: p.tappe.map(t => ({ ...t, km: Math.round(t.km * f * 10) / 10 })),
        giornate: (p.giornate ?? []).map(g => ({ ...g, km_inizio: Math.round(g.km_inizio * f * 10) / 10, km_fine: Math.round(g.km_fine * f * 10) / 10 })),
        cumKm: cumKm.map(k => k * f),
      }
    })
  return percorsoCache
}

/** Punto del percorso più vicino a una posizione: indice, km progressivo e distanza dalla linea. */
export function agganciaAlPercorso(p: Percorso, lng: number, lat: number) {
  const k = Math.cos((lat * Math.PI) / 180)
  let best = Infinity
  let bi = 0
  for (let i = 0; i < p.coordinate.length; i++) {
    const [x, y] = p.coordinate[i]
    const d = ((x - lng) * k) ** 2 + (y - lat) ** 2
    if (d < best) { best = d; bi = i }
  }
  return { index: bi, km: p.cumKm[bi], distanzaKm: haversineKm(p.coordinate[bi], [lng, lat]) }
}

/** Coordinata sul percorso a un certo km. */
export function puntoAlKm(p: Percorso, km: number): { coord: [number, number]; index: number } {
  const c = p.cumKm
  if (km <= 0) return { coord: p.coordinate[0], index: 0 }
  if (km >= c[c.length - 1]) return { coord: p.coordinate[c.length - 1], index: c.length - 1 }
  let lo = 0, hi = c.length - 1
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (c[m] < km) lo = m; else hi = m }
  const t = (km - c[lo]) / (c[hi] - c[lo] || 1)
  const a = p.coordinate[lo], b = p.coordinate[hi]
  return { coord: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], index: lo }
}

/** km previsti dal calendario per una certa data (interpolazione lineare tra tappe). */
export function kmPrevistiAl(p: Percorso, data: Date) {
  const t = p.tappe
  const ts = (s: string) => new Date(s + 'T12:00:00').getTime()
  const now = data.getTime()
  if (now <= ts(t[0].data)) return 0
  for (let i = 1; i < t.length; i++) {
    if (now <= ts(t[i].data)) {
      const f = (now - ts(t[i - 1].data)) / (ts(t[i].data) - ts(t[i - 1].data))
      return t[i - 1].km + (t[i].km - t[i - 1].km) * f
    }
  }
  return t[t.length - 1].km
}

export function youtubeId(url: string) {
  const m = url.match(/(?:youtu\.be\/|v=|\/shorts\/|\/embed\/|\/live\/)([\w-]{11})/)
  return m ? m[1] : null
}

/** Dove va messo un media sulla mappa: coordinate proprie, altrimenti la sua tappa. */
export function coordMedia(m: ViaggioMedia, tappe: Tappa[]): [number, number] | null {
  if (m.lat != null && m.lng != null) return [m.lng, m.lat]
  const t = tappe.find(t => t.id === m.tappa_id)
  return t ? [t.lng, t.lat] : null
}

// ── Composable della pagina ───────────────────────────────────────────────────
export function useViaggioLive(demo: Ref<boolean>) {
  const percorso = ref<Percorso | null>(null)
  const posizioneGps = ref<Posizione | null>(null)
  /** Traccia GPS reale delle ultime 24 ore (già con il ritardo pubblico applicato dal database) */
  const traccia = ref<[number, number][]>([])
  const media = ref<ViaggioMedia[]>([])
  const diario = ref<Giornata[]>([])
  const adesso = ref(new Date())
  const demoData = ref(new Date(PARTENZA))
  const erroreRete = ref(false)

  const dataRiferimento = computed(() => (demo.value ? demoData.value : adesso.value))

  const fase = computed<'prima' | 'in_cammino' | 'arrivato'>(() => {
    const d = dataRiferimento.value
    if (d < PARTENZA) return 'prima'
    if (d > ARRIVO) return 'arrivato'
    return 'in_cammino'
  })

  /** Posizione mostrata: GPS se c'è, altrimenti stima dal calendario (o partenza/arrivo). */
  const posizione = computed<Posizione | null>(() => {
    const p = percorso.value
    if (!p) return null
    if (!demo.value && posizioneGps.value) return posizioneGps.value
    const km = kmPrevistiAl(p, dataRiferimento.value)
    const { coord } = puntoAlKm(p, km)
    return { lng: coord[0], lat: coord[1], registrata_at: dataRiferimento.value.toISOString(), stimata: !demo.value }
  })

  const avanzamento = computed(() => {
    const p = percorso.value
    const pos = posizione.value
    if (!p || !pos) return null
    const { index, km } = agganciaAlPercorso(p, pos.lng, pos.lat)
    const prossima = p.tappe.find(t => t.km > km + 0.5) ?? null
    const precedente = [...p.tappe].reverse().find(t => t.km <= km + 0.5) ?? p.tappe[0]
    return {
      index,
      km,
      percentuale: Math.min(100, (km / p.km_totali) * 100),
      prossima,
      precedente,
      kmAllaProssima: prossima ? prossima.km - km : 0,
    }
  })

  async function aggiornaPosizione() {
    if (demo.value) return
    const { data, error } = await supabase
      .from('viaggio_posizioni')
      .select('*') // con i dettagli (comune, regione, meteo…) se le colonne esistono
      .order('registrata_at', { ascending: false })
      .limit(1)
    // Tabella non ancora creata o rete assente: si resta sulla stima, senza rompere la pagina.
    if (error) { erroreRete.value = true; return }
    erroreRete.value = false
    posizioneGps.value = data?.[0] ? { ...(data[0] as Omit<Posizione, 'stimata'>), stimata: false } : null
    if (posizioneGps.value) {
      const da = new Date(Date.now() - 24 * 3600_000).toISOString()
      const t = await supabase.from('viaggio_posizioni').select('lat, lng')
        .gte('registrata_at', da).order('registrata_at', { ascending: true }).limit(1000)
      traccia.value = (t.data ?? []).map(r => [r.lng, r.lat] as [number, number])
    } else {
      traccia.value = []
    }
  }

  async function caricaDiario() {
    if (demo.value) return
    // Se la funzione non esiste ancora (SQL non eseguito) il diario resta semplicemente vuoto
    const { data, error } = await supabase.rpc('viaggio_diario')
    if (!error && data) diario.value = (data as Giornata[]).map(g => ({ ...g, km: Number(g.km), comuni: g.comuni ?? [], regioni: g.regioni ?? [] }))
  }

  async function caricaMedia() {
    const { data, error } = await supabase
      .from('viaggio_media')
      .select('*')
      .eq('pubblicato', true)
      .order('giorno', { ascending: false, nullsFirst: false })
      .order('created_at', { ascending: false })
    if (!error && data) media.value = data as ViaggioMedia[]
  }

  let timer: ReturnType<typeof setInterval> | undefined
  let demoRaf = 0
  function onVisibility() {
    if (document.visibilityState === 'visible') { adesso.value = new Date(); aggiornaPosizione() }
  }

  // Demo: l'intero viaggio (15 feb → 30 mag) scorre in ~45 secondi, poi ricomincia.
  function avviaDemo() {
    const durata = 45_000
    const span = ARRIVO.getTime() - PARTENZA.getTime()
    const t0 = performance.now()
    const step = (t: number) => {
      const f = ((t - t0) % durata) / durata
      demoData.value = new Date(PARTENZA.getTime() + span * f)
      demoRaf = requestAnimationFrame(step)
    }
    demoRaf = requestAnimationFrame(step)
  }

  onMounted(async () => {
    percorso.value = await caricaPercorso()
    await Promise.all([aggiornaPosizione(), caricaMedia(), caricaDiario()])
    if (demo.value) avviaDemo()
    let giri = 0
    timer = setInterval(() => {
      if (document.visibilityState !== 'visible') return
      adesso.value = new Date()
      aggiornaPosizione()
      if (++giri % 5 === 0) caricaDiario() // il diario cambia lentamente: ogni 5 minuti
    }, POLL_MS)
    document.addEventListener('visibilitychange', onVisibility)
  })
  onUnmounted(() => {
    clearInterval(timer)
    cancelAnimationFrame(demoRaf)
    document.removeEventListener('visibilitychange', onVisibility)
  })

  /** In demo la traccia reale non c'è: si usa solo la linea del percorso */
  const tracciaVisibile = computed(() => (demo.value ? [] : traccia.value))

  return { percorso, posizione, posizioneGps, traccia: tracciaVisibile, media, diario, fase, avanzamento, dataRiferimento, erroreRete }
}
