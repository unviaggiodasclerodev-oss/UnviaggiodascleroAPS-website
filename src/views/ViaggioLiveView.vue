<script setup lang="ts">
import { ref, computed, watch, nextTick, onMounted, onUnmounted } from 'vue'
import { useRoute } from 'vue-router'
import { useDarkMode } from '../composables/useDarkMode.js'
import { useViaggioLive, PARTENZA, youtubeId, tracciaGiorno, type ViaggioMedia, type Giornata } from '../composables/useViaggioLive'
import MappaViaggio from '../components/viaggio-live/MappaViaggio.vue'
import MediaLightbox from '../components/viaggio-live/MediaLightbox.vue'
import { MONUMENTI } from '../components/viaggio-live/monumenti'

const route = useRoute()
const { isDark } = useDarkMode()
// ?demo → il viaggio intero scorre in ~45 s, per vedere la pagina prima della partenza
const demo = computed(() => 'demo' in route.query)
const { percorso, posizione, posizioneGps, traccia, media, diario, fase, avanzamento, dataRiferimento } = useViaggioLive(demo)

const mappa = ref<InstanceType<typeof MappaViaggio> | null>(null)
const lightbox = ref<{ items: ViaggioMedia[]; start: number } | null>(null)

// L'header del sito è fisso e cambia altezza (fascia "Sostieni" chiudibile):
// la mappa parte sempre subito sotto.
const offsetHeader = ref(0)
let ro: ResizeObserver | null = null
onMounted(() => {
  const h = document.querySelector('header')
  if (!h) return
  const misura = () => {
    const strip = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--patrocini-h')) * 16 || 0
    offsetHeader.value = Math.max(0, h.getBoundingClientRect().height - strip)
  }
  ro = new ResizeObserver(misura)
  ro.observe(h)
  misura()
})
onUnmounted(() => ro?.disconnect())

const giorniAllaPartenza = computed(() =>
  Math.max(0, Math.ceil((PARTENZA.getTime() - dataRiferimento.value.getTime()) / 86_400_000)))

const giornoDiViaggio = computed(() =>
  Math.floor((dataRiferimento.value.getTime() - PARTENZA.getTime()) / 86_400_000) + 1)

// Codici meteo WMO (Open-Meteo) → descrizione e icona
function meteoTesto(c?: number) {
  if (c == null) return null
  if (c === 0) return ['Sereno', '☀️']
  if (c <= 2) return ['Poco nuvoloso', '🌤️']
  if (c === 3) return ['Nuvoloso', '☁️']
  if (c <= 48) return ['Nebbia', '🌫️']
  if (c <= 57) return ['Pioviggine', '🌦️']
  if (c <= 67) return ['Pioggia', '🌧️']
  if (c <= 77) return ['Neve', '🌨️']
  if (c <= 82) return ['Rovesci', '🌧️']
  if (c <= 86) return ['Neve', '🌨️']
  return ['Temporale', '⛈️']
}
/** Dettagli della posizione reale di Michele (solo con GPS, non in demo) */
const dettagli = computed(() => {
  const p = posizioneGps.value
  if (!p || demo.value) return null
  const luogo = p.comune ? `${p.comune}${p.provincia && p.provincia !== p.comune ? ` (${p.provincia})` : ''}` : null
  const m = meteoTesto(p.meteo?.codice)
  const righe = [
    luogo && { k: 'Si trova a', v: luogo },
    p.regione && { k: 'Regione', v: p.regione },
    { k: 'Ultimo rilevamento', v: new Date(p.registrata_at).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }) + ' · ' + tempoFa(p.registrata_at) },
    p.altitudine != null && { k: 'Altitudine', v: `${Math.round(p.altitudine).toLocaleString('it-IT')} m` },
    m && p.meteo?.temperatura != null && { k: 'Meteo', v: `${m[1]} ${m[0]}, ${Math.round(p.meteo.temperatura)}°C${p.meteo.vento != null ? ` · vento ${Math.round(p.meteo.vento)} km/h` : ''}` },
    p.velocita != null && p.velocita >= 1 && { k: 'Velocità', v: `${p.velocita.toLocaleString('it-IT', { maximumFractionDigits: 1 })} km/h` },
    p.batteria != null && { k: 'Batteria telefono', v: `${p.batteria}%` },
  ]
  return righe.filter((r): r is { k: string; v: string } => !!r)
})

function tempoFa(iso: string) {
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60_000)
  if (min < 1) return 'adesso'
  if (min < 60) return `${min} min fa`
  const h = Math.round(min / 60)
  if (h < 24) return `${h} ${h === 1 ? 'ora' : 'ore'} fa`
  return new Date(iso).toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}
// Testo nel segnaposto di Michele. Dipende da dataRiferimento, che avanza ogni minuto.
const etichettaMichele = computed(() => {
  void dataRiferimento.value
  if (demo.value) return ''
  if (!posizione.value) return ''
  if (posizione.value.stimata) return fase.value === 'prima' ? 'punto di partenza' : 'posizione stimata'
  const dove = posizione.value.comune ? posizione.value.comune + ' · ' : ''
  return dove + 'aggiornata ' + tempoFa(posizione.value.registrata_at)
})
// L'omino sulla mappa cammina: in demo, oppure con un GPS recente (≤ 20 min) che segna movimento a piedi
const micheleInMovimento = computed(() => {
  void dataRiferimento.value
  if (demo.value) return fase.value === 'in_cammino'
  const p = posizioneGps.value
  if (!p) return false
  const fresca = Date.now() - new Date(p.registrata_at).getTime() < 20 * 60_000
  return fresca && (p.velocita ?? 0) >= 1 && (p.velocita ?? 0) <= 12
})
function formatData(d: string) {
  return new Date(d + 'T12:00:00').toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', month: 'short' })
}
function stato(t: { km: number }) {
  const km = avanzamento.value?.km ?? -1
  if (fase.value === 'prima') return 'futura'
  if (t.km <= km + 0.5) return 'fatta'
  if (avanzamento.value?.prossima?.km === t.km) return 'prossima'
  return 'futura'
}
function thumb(m: ViaggioMedia) {
  if (m.thumb_url) return m.thumb_url
  if (m.tipo === 'foto') return m.url
  const id = m.tipo === 'youtube' ? youtubeId(m.url) : null
  return id ? `https://i.ytimg.com/vi/${id}/mqdefault.jpg` : null
}
function nomeTappa(id: number | null) {
  return percorso.value?.tappe.find(t => t.id === id)?.nome ?? ''
}
// ── Diario giornaliero (allenamenti e cammino) ──────────────────────────────
const giornoScelto = ref<{ g: Giornata; coords: [number, number][] } | null>(null)
/** Sulla mappa: la traccia del giorno scelto nel diario, altrimenti quella live delle ultime 24 h */
const tracciaMappa = computed(() => giornoScelto.value?.coords ?? traccia.value)
const caricandoGiorno = ref<string | null>(null)
async function mostraGiorno(g: Giornata) {
  if (tappaScelta.value != null) chiudiTappa()
  caricandoGiorno.value = g.giorno
  const coords = await tracciaGiorno(g.giorno)
  caricandoGiorno.value = null
  if (!coords.length) return
  giornoScelto.value = { g, coords }
  document.getElementById('mappa-live')?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  mappa.value?.inquadraPunti(coords)
}
function tornaAlLive() {
  giornoScelto.value = null
  mappa.value?.inquadraTutto()
}

const giornateCammino = computed(() => diario.value.filter(g => g.tipo !== 'allenamento'))
const giornateAllenamento = computed(() => diario.value.filter(g => g.tipo === 'allenamento'))
const tabScelta = ref<'cammino' | 'allenamento' | null>(null)
const tabDiario = computed(() => tabScelta.value ?? (giornateCammino.value.length ? 'cammino' : 'allenamento'))
const giornateVisibili = computed(() => (tabDiario.value === 'cammino' ? giornateCammino.value : giornateAllenamento.value))
function totali(lista: Giornata[]) {
  const comuni = new Set(lista.flatMap(g => g.comuni))
  return {
    giorni: lista.length,
    km: lista.reduce((a, g) => a + g.km, 0),
    su: lista.reduce((a, g) => a + g.dislivello_su, 0),
    comuni: comuni.size,
  }
}
const totaliVisibili = computed(() => totali(giornateVisibili.value))
const totaliAllenamento = computed(() => totali(giornateAllenamento.value))
/** Prima della partenza, se il GPS è fresco Michele si sta allenando */
const allenamentoInCorso = computed(() => {
  void dataRiferimento.value
  const p = posizioneGps.value
  return fase.value === 'prima' && !demo.value && !!p && Date.now() - new Date(p.registrata_at).getTime() < 20 * 60_000
})

const fmtKm = (n: number) => n.toLocaleString('it-IT', { maximumFractionDigits: n < 100 ? 1 : 0 })
const fmtN = (n: number) => Math.round(n).toLocaleString('it-IT')
function durata(min: number) {
  if (!min) return ''
  const h = Math.floor(min / 60), m = min % 60
  return h ? `${h} h ${String(m).padStart(2, '0')} min` : `${m} min`
}
function dataLunga(d: string) {
  return new Date(d + 'T12:00:00').toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' })
}
function titoloGiornata(g: Giornata) {
  if (g.tipo === 'allenamento') return 'Allenamento'
  const n = Math.round((new Date(g.giorno + 'T12:00:00').getTime() - new Date('2027-02-15T12:00:00').getTime()) / 86_400_000) + 1
  return g.tipo === 'cammino' ? `Giorno ${n}` : 'Dopo l\'arrivo'
}
// ── Riepilogo per settimana / mese ──────────────────────────────────────────
const periodo = ref<'settimana' | 'mese'>('settimana')
const giornoMs = 86_400_000
const dataLocale = (d: string) => new Date(d + 'T12:00:00')
const chiaveIso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
function lunedi(d: Date) { const x = new Date(d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x }
const fmtGiornoMese = (d: Date) => d.toLocaleDateString('it-IT', { day: 'numeric', month: 'short' })
interface Periodo { chiave: string; etichetta: string; titolo: string; km: number; uscite: number; su: number; corrente: boolean }
const riepilogo = computed<Periodo[]>(() => {
  const lista = giornateVisibili.value
  if (!lista.length) return []
  const oggi = new Date()
  const settimana = periodo.value === 'settimana'
  const inizio = (d: Date) => settimana ? lunedi(d) : new Date(d.getFullYear(), d.getMonth(), 1, 12)
  const avanti = (d: Date) => settimana ? new Date(d.getTime() + 7 * giornoMs) : new Date(d.getFullYear(), d.getMonth() + 1, 1, 12)
  const date = lista.map(g => dataLocale(g.giorno)).sort((a, b) => a.getTime() - b.getTime())
  // Anche i periodi senza uscite (km 0), così la serie nel tempo non inganna
  const fine = inizio(new Date(Math.max(date[date.length - 1].getTime(), Math.min(oggi.getTime(), date[date.length - 1].getTime() + 120 * giornoMs))))
  const out: Periodo[] = []
  for (let d = inizio(date[0]); d.getTime() <= fine.getTime(); d = avanti(d)) {
    const fino = avanti(d)
    const dentro = lista.filter(g => { const t = dataLocale(g.giorno).getTime(); return t >= d.getTime() && t < fino.getTime() })
    const ultimo = new Date(fino.getTime() - giornoMs)
    out.push({
      chiave: chiaveIso(d),
      etichetta: settimana ? fmtGiornoMese(d) : d.toLocaleDateString('it-IT', { month: 'short' }),
      titolo: settimana ? `${fmtGiornoMese(d)} – ${fmtGiornoMese(ultimo)}` : d.toLocaleDateString('it-IT', { month: 'long', year: 'numeric' }),
      km: dentro.reduce((a, g) => a + g.km, 0),
      uscite: dentro.length,
      su: dentro.reduce((a, g) => a + g.dislivello_su, 0),
      corrente: oggi.getTime() >= d.getTime() && oggi.getTime() < fino.getTime(),
    })
  }
  return out.slice(-16) // al massimo 16 colonne: restano leggibili anche su telefono
})
const kmMax = computed(() => Math.max(1, ...riepilogo.value.map(p => p.km)))
/** Etichette dirette solo sul periodo in corso (o l'ultimo) e sul massimo */
const indiciEtichettati = computed(() => {
  const r = riepilogo.value
  if (!r.length) return new Set<number>()
  const iCorr = r.findIndex(p => p.corrente)
  const iMax = r.reduce((b, p, i) => (p.km > r[b].km ? i : b), 0)
  return new Set([iCorr >= 0 ? iCorr : r.length - 1, iMax])
})
const mediaPeriodo = computed(() => {
  const r = riepilogo.value.filter(p => !p.corrente)
  return r.length ? r.reduce((a, p) => a + p.km, 0) / r.length : 0
})
const periodoAttivo = ref<number | null>(null)

function mediaDelGiorno(g: Giornata) {
  return media.value.filter(m => m.giorno === g.giorno)
}

// ── Tappe: dettaglio con profilo altimetrico, clima tipico, stato e foto ──────
interface InfoTappa {
  id: number
  clima?: { min: number; max: number; giorni_pioggia_pct: number; anni: string }
  su?: number; giu?: number; quota_min?: number; quota_max?: number; quota_arrivo?: number
  profilo?: [number, number][]
}
const infoTappe = ref<Record<number, InfoTappa>>({})
/** Foto della destinazione (Wikimedia Commons, licenze libere: autore e licenza vanno citati) */
interface FotoTappa { src: string; autore: string; licenza: string; licenza_url?: string; pagina: string }
const fotoTappe = ref<Record<string, FotoTappa>>({})
let infoCaricate = false
function caricaInfoTappe() {
  if (infoCaricate) return
  infoCaricate = true
  fetch('/viaggio-live/tappe-info.json')
    .then(r => (r.ok ? r.json() : null))
    .then(j => { if (j) infoTappe.value = Object.fromEntries(j.tappe.map((t: InfoTappa) => [t.id, t])) })
    .catch(() => { infoCaricate = false })
  fetch('/viaggio-live/tappe-foto.json')
    .then(r => (r.ok ? r.json() : null))
    .then(j => { if (j) fotoTappe.value = j })
    .catch(() => {})
}

const tappaScelta = ref<number | null>(null)
const tappaDettaglio = computed(() => {
  const p = percorso.value
  if (!p || tappaScelta.value == null) return null
  const i = p.tappe.findIndex(t => t.id === tappaScelta.value)
  if (i < 0) return null
  const t = p.tappe[i], prima = i > 0 ? p.tappe[i - 1] : null, dopo = p.tappe[i + 1] ?? null
  const km = prima ? t.km - prima.km : 0
  const giorniCalendario = prima ? Math.max(1, Math.round((new Date(t.data).getTime() - new Date(prima.data).getTime()) / 86_400_000)) : 0
  // giornate di cammino dal GPX ufficiale; i giorni in più fino alla data d'arrivo sono di riposo
  const giornate = p.giornate.filter(g => g.tappa === t.id)
  const giorni = giornate.length || giorniCalendario
  const riposo = Math.max(0, giorniCalendario - giorni)
  const info = infoTappe.value[t.id]
  // Profilo: le distanze del file sono sulla misura del tracciato, qui riportate ai km ufficiali
  const prof = info?.profilo
  const fine = prof?.length ? prof[prof.length - 1][0] : 0
  const profilo = prof && fine ? prof.map(([k, q]) => [(k / fine) * km, q] as [number, number]) : null
  // Giornate reali del diario dentro la tappa (dal giorno dopo l'arrivo precedente all'arrivo)
  const reali = prima ? diario.value.filter(g => g.tipo === 'cammino' && g.giorno > prima.data && g.giorno <= t.data) : []
  return {
    t, prima, dopo, km, giorni, riposo, giornate, info, profilo,
    kmGiorno: giorni ? km / giorni : 0,
    stato: stato(t),
    reali: reali.length ? { giorni: reali.length, km: reali.reduce((x, g) => x + g.km, 0), su: reali.reduce((x, g) => x + (g.dislivello_su ?? 0), 0) } : null,
    foto: media.value.filter(m => m.tappa_id === t.id),
    immagine: fotoTappe.value[t.id] ?? null,
  }
})
/** Testo di stato della tappa scelta */
const statoTappa = computed(() => {
  const d = tappaDettaglio.value
  if (!d) return ''
  const oggi = dataRiferimento.value
  const gg = Math.ceil((new Date(d.t.data + 'T12:00:00').getTime() - oggi.getTime()) / 86_400_000)
  if (d.stato === 'fatta') return d.t.id === 1 ? 'Partenza' : 'Tappa raggiunta'
  if (d.stato === 'prossima' && avanzamento.value) return `In cammino verso qui · mancano ${fmtKm(Math.max(0, avanzamento.value.kmAllaProssima))} km`
  if (gg <= 0) return 'Arrivo previsto oggi'
  return gg === 1 ? 'Arrivo previsto domani' : `Arrivo previsto tra ${gg.toLocaleString('it-IT')} giorni`
})

// Previsioni per il giorno d'arrivo (solo se mancano al massimo 15 giorni)
const previsione = ref<{ id: number; min: number; max: number; pioggia: number; codice: number } | null>(null)
watch(tappaScelta, async id => {
  previsione.value = null
  const t = percorso.value?.tappe.find(x => x.id === id)
  if (!t || demo.value) return
  const gg = (new Date(t.data + 'T12:00:00').getTime() - Date.now()) / 86_400_000
  if (gg < -0.5 || gg > 15) return
  try {
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${t.lat}&longitude=${t.lng}&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code&timezone=Europe%2FRome&start_date=${t.data}&end_date=${t.data}`)
    const j = await r.json()
    if (tappaScelta.value !== id || !j.daily) return
    previsione.value = { id: t.id, max: j.daily.temperature_2m_max[0], min: j.daily.temperature_2m_min[0], pioggia: j.daily.precipitation_probability_max[0], codice: j.daily.weather_code[0] }
  } catch { /* senza previsioni si mostra solo il clima tipico */ }
})

// Grafico del profilo altimetrico (area a serie singola)
const PW = 640, PH = 150, PAD = { l: 6, r: 6, t: 12, b: 4 }
const profiloSvg = computed(() => {
  const d = tappaDettaglio.value
  const pr = d?.profilo
  if (!pr || pr.length < 2) return null
  const qs = pr.map(x => x[1])
  const lo = Math.max(0, Math.floor(Math.min(...qs) / 50) * 50 - 50)
  const hi = Math.max(lo + 200, Math.ceil(Math.max(...qs) / 50) * 50 + 50)
  const X = (k: number) => PAD.l + (k / d!.km) * (PW - PAD.l - PAD.r)
  const Y = (q: number) => PAD.t + (1 - (q - lo) / (hi - lo)) * (PH - PAD.t - PAD.b)
  const linea = pr.map(([k, q], i) => `${i ? 'L' : 'M'}${X(k).toFixed(1)} ${Y(q).toFixed(1)}`).join(' ')
  const iMax = qs.indexOf(Math.max(...qs))
  return { linea, area: `${linea} L${X(d!.km).toFixed(1)} ${PH - PAD.b} L${X(0).toFixed(1)} ${PH - PAD.b} Z`, lo, hi, X, Y, pr, iMax }
})
const puntoProfilo = ref<number | null>(null)
function suProfilo(e: PointerEvent) {
  const g = profiloSvg.value
  if (!g) return
  const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
  const x = ((e.clientX - r.left) / r.width) * PW
  let best = 0
  g.pr.forEach(([k], i) => { if (Math.abs(g.X(k) - x) < Math.abs(g.X(g.pr[best][0]) - x)) best = i })
  puntoProfilo.value = best
}

function trattoTappa(id: number): [number, number][] | null {
  const p = percorso.value
  if (!p) return null
  const i = p.tappe.findIndex(t => t.id === id)
  if (i <= 0) return null
  const da = p.tappe[i - 1].km, a = p.tappe[i].km
  return p.coordinate.filter((_, j) => p.cumKm[j] >= da - 0.01 && p.cumKm[j] <= a + 0.01)
}
// Da dove è stata aperta la tappa: dalla mappa (scheda accanto al pallino) o dall'elenco (pannello lì sotto)
const origineTappa = ref<'mappa' | 'lista' | null>(null)
const schedaEl = ref<HTMLElement | null>(null)
const schedaPos = ref<{ left: number; top: number; freccia: number; sotto: boolean; coperto: boolean } | null>(null)
/** Mette la scheda accanto al pallino della tappa, sempre dentro la mappa.
 *  La mappa e la pagina non si muovono mai: la scheda va sopra o sotto il pallino, dove c'è più spazio. */
function posizionaScheda(centraSeFuori = false) {
  const t = tappaDettaglio.value?.t
  const card = schedaEl.value
  if (!card) return
  let pr: { x: number; y: number; w: number; h: number } | null | undefined = null
  if (monumentoScelto.value) pr = mappa.value?.proiettaMonumento(monumentoScelto.value)
  else if (t && origineTappa.value === 'mappa') pr = mappa.value?.proietta(t.lng, t.lat)
  if (!pr || !pr.w) return
  // con ← → si può passare a una tappa fuori dalla vista: solo allora la mappa la porta al centro
  if (centraSeFuori && (pr.x < 0 || pr.x > pr.w || pr.y < 0 || pr.y > pr.h)) {
    mappa.value?.spostaDi(pr.x - pr.w / 2, pr.y - pr.h / 2)
  }
  const M = 8, GAP = 14
  const cw = card.offsetWidth, ch = card.offsetHeight
  const spazioSopra = pr.y - GAP - M, spazioSotto = pr.h - pr.y - GAP - M
  const sotto = spazioSopra < ch && spazioSotto > spazioSopra
  let top = sotto ? pr.y + GAP : pr.y - GAP - ch
  top = Math.min(Math.max(top, M), Math.max(M, pr.h - ch - M))
  const left = Math.min(Math.max(pr.x - cw / 2, M), Math.max(M, pr.w - cw - M))
  // la freccetta indica il pallino solo se la scheda non lo copre
  const coperto = pr.y > top - 4 && pr.y < top + ch + 4
  schedaPos.value = { left, top, sotto, coperto, freccia: Math.min(Math.max(pr.x - left, 18), cw - 18) }
}
let rafScheda = 0
function seguiScheda() {
  if (!rafScheda) rafScheda = requestAnimationFrame(() => { rafScheda = 0; posizionaScheda() })
}
onMounted(() => window.addEventListener('resize', seguiScheda))
onUnmounted(() => { window.removeEventListener('resize', seguiScheda); cancelAnimationFrame(rafScheda) })

// ── Monumenti sulla mappa: scheda accanto alla miniatura ──
const monumentoScelto = ref<string | null>(null)
/** per ogni giornata, l'indice sul percorso del suo arrivo (per sapere quando Michele passa da un monumento) */
const indiciGiornate = computed(() => {
  const p = percorso.value
  if (!p?.giornate?.length) return []
  const vicino = (lng: number, lat: number, da = 0) => {
    let best = da, bd = Infinity
    for (let i = da; i < p.coordinate.length; i++) {
      const c = p.coordinate[i], d = (c[0] - lng) ** 2 + (c[1] - lat) ** 2
      if (d < bd) { bd = d; best = i }
    }
    return best
  }
  let da = 0
  return p.giornate.map(g => (da = vicino(g.lng, g.lat, da)))
})
const monumentoDettaglio = computed(() => {
  const m = MONUMENTI.find(x => x.id === monumentoScelto.value)
  const p = percorso.value
  if (!m || !p) return null
  let idx = 0, bd = Infinity
  p.coordinate.forEach((c, i) => { const d = (c[0] - m.lng) ** 2 + (c[1] - m.lat) ** 2; if (d < bd) { bd = d; idx = i } })
  const c = p.coordinate[idx]
  const distanza = Math.hypot((c[0] - m.lng) * 111 * Math.cos(m.lat * Math.PI / 180), (c[1] - m.lat) * 111)
  const ig = indiciGiornate.value.findIndex(i => i >= idx)
  const giornata = ig >= 0 ? p.giornate[ig] : null
  const tappa = giornata ? p.tappe.find(t => t.id === giornata.tappa) ?? null : null
  return { m, giornata, tappa, distanza }
})
function scegliMonumento(id: string) {
  const riapri = monumentoScelto.value !== id
  chiudiTappa()
  monumentoScelto.value = riapri ? id : null
  if (riapri) nextTick(() => posizionaScheda())
}
function chiudiMonumento() {
  monumentoScelto.value = null
  schedaPos.value = null
}

function scegliTappa(t: { id: number; lng: number; lat: number }, daMappa = false, freccia = false) {
  monumentoScelto.value = null
  const chiudi = tappaScelta.value === t.id && !daMappa && origineTappa.value === 'lista'
  if (chiudi) { chiudiTappa(); return }
  tappaScelta.value = t.id
  origineTappa.value = daMappa ? 'mappa' : 'lista'
  puntoProfilo.value = null
  giornoScelto.value = null
  caricaInfoTappe()
  // Dalla mappa la vista non salta: si evidenzia il tratto e la scheda si apre accanto al pallino.
  // Dall'elenco la pagina resta ferma e la mappa (più su) inquadra il tratto. In entrambi i casi
  // si apre anche il pannello completo sotto l'elenco (senza scorrere la pagina).
  mappa.value?.evidenziaTratto(trattoTappa(t.id), !daMappa)
  if (daMappa) {
    schedaPos.value = null
    nextTick(() => posizionaScheda(freccia))
  }
}
function apriDettagliTappa() {
  origineTappa.value = 'lista'
  nextTick(() => document.getElementById('dettaglio-tappa')?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
}
function scegliTappaId(id: number, daMappa = false) {
  const t = percorso.value?.tappe.find(x => x.id === id)
  if (t) scegliTappa(t, daMappa)
}
function chiudiTappa() {
  tappaScelta.value = null
  origineTappa.value = null
  schedaPos.value = null
  mappa.value?.evidenziaTratto(null)
}

</script>

<template>
  <main id="main-content" :style="{ paddingTop: offsetHeader + 'px' }">
    <!-- ── Mappa ─────────────────────────────────────────────────────── -->
    <section id="mappa-live" class="mappa-section">
      <MappaViaggio ref="mappa"
        :percorso="percorso" :posizione="posizione" :media="media" :dark="isDark"
        :traccia="tracciaMappa" :etichetta="etichettaMichele" :in-movimento="micheleInMovimento"
        :indice-fatto="fase === 'prima' ? 0 : (avanzamento?.index ?? 0)"
        @apri-media="(items, start) => (lightbox = { items, start })"
        @tappa="id => scegliTappaId(id, true)" @monumento="scegliMonumento" @vista="seguiScheda" />

      <div v-if="giornoScelto" class="giorno-mappa">
        <span>
          <strong>{{ titoloGiornata(giornoScelto.g) }}</strong> · {{ formatData(giornoScelto.g.giorno) }} · {{ fmtKm(giornoScelto.g.km) }} km
        </span>
        <button type="button" @click="tornaAlLive">✕ Torna al live</button>
      </div>

      <!-- Scheda rapida della tappa scelta, sopra la mappa -->
      <Transition name="scheda">
        <article v-if="tappaDettaglio && origineTappa === 'mappa'" ref="schedaEl" :key="tappaDettaglio.t.id"
          :class="['scheda-tappa', schedaPos?.sotto ? 'sotto' : 'sopra', schedaPos?.coperto && 'senza-freccia', !schedaPos && 'in-attesa']" aria-live="polite"
          :style="schedaPos ? { left: schedaPos.left + 'px', top: schedaPos.top + 'px', '--freccia': schedaPos.freccia + 'px' } : {}">
          <!-- foto della destinazione, sfumata nel fondo della scheda (decorativa: il testo non ci sta sopra) -->
          <div v-if="tappaDettaglio.immagine" class="st-foto">
            <img :src="tappaDettaglio.immagine.src" alt="" @load="seguiScheda" />
            <a class="st-crediti" :href="tappaDettaglio.immagine.pagina" target="_blank" rel="noopener"
              :title="`Foto: ${tappaDettaglio.immagine.autore}, ${tappaDettaglio.immagine.licenza}`"
              :aria-label="`Crediti della foto: ${tappaDettaglio.immagine.autore}, ${tappaDettaglio.immagine.licenza}, su Wikimedia Commons`">©</a>
          </div>
          <header class="st-testa">
            <p class="eyebrow">Tappa {{ tappaDettaglio.t.id }} di {{ percorso?.tappe.length }} · {{ formatData(tappaDettaglio.t.data) }}</p>
            <button type="button" class="st-chiudi" aria-label="Chiudi la scheda della tappa" @click="chiudiTappa">✕</button>
          </header>
          <h3 class="st-titolo"><template v-if="tappaDettaglio.prima">{{ tappaDettaglio.prima.nome }} → </template>{{ tappaDettaglio.t.nome }}</h3>
          <span :class="['td-stato', tappaDettaglio.stato]">{{ statoTappa }}</span>
          <ul class="st-numeri">
            <li v-if="tappaDettaglio.prima"><strong>{{ fmtKm(tappaDettaglio.km) }}</strong> km</li>
            <li v-if="tappaDettaglio.prima"><strong>{{ tappaDettaglio.giorni }}</strong> {{ tappaDettaglio.giorni === 1 ? 'giornata' : 'giornate' }}</li>
            <li v-if="tappaDettaglio.info?.su != null">↗ <strong>{{ fmtN(tappaDettaglio.info.su) }}</strong> m</li>
            <li v-if="previsione">{{ meteoTesto(previsione.codice)?.[1] }} <strong>{{ Math.round(previsione.min) }}°/{{ Math.round(previsione.max) }}°</strong></li>
            <li v-else-if="tappaDettaglio.info?.clima" title="Clima tipico all'arrivo (media 2016–2025)">🌡️ <strong>{{ Math.round(tappaDettaglio.info.clima.min) }}°/{{ Math.round(tappaDettaglio.info.clima.max) }}°</strong></li>
            <li v-if="!tappaDettaglio.prima"><strong>Partenza</strong></li>
          </ul>
          <svg v-if="profiloSvg" class="st-profilo" :viewBox="`0 0 ${PW} ${PH}`" preserveAspectRatio="none" aria-hidden="true">
            <path :d="profiloSvg.area" class="area" />
            <path :d="profiloSvg.linea" class="linea" vector-effect="non-scaling-stroke" />
          </svg>
          <footer class="st-azioni">
            <button type="button" class="st-freccia" :disabled="!tappaDettaglio.prima" aria-label="Tappa precedente" @click="tappaDettaglio.prima && scegliTappa(tappaDettaglio.prima, true, true)">←</button>
            <button type="button" class="st-freccia" :disabled="!tappaDettaglio.dopo" aria-label="Tappa successiva" @click="tappaDettaglio.dopo && scegliTappa(tappaDettaglio.dopo, true, true)">→</button>
            <button type="button" class="st-dettagli" @click="apriDettagliTappa">Tutti i dettagli ↓</button>
          </footer>
        </article>
      </Transition>

      <!-- Scheda del monumento scelto sulla mappa -->
      <Transition name="scheda">
        <article v-if="monumentoDettaglio" ref="schedaEl" :key="monumentoDettaglio.m.id"
          :class="['scheda-tappa', 'scheda-monumento', schedaPos?.sotto ? 'sotto' : 'sopra', schedaPos?.coperto && 'senza-freccia', !schedaPos && 'in-attesa']" aria-live="polite"
          :style="schedaPos ? { left: schedaPos.left + 'px', top: schedaPos.top + 'px', '--freccia': schedaPos.freccia + 'px' } : {}">
          <header class="sm-testa">
            <span class="sm-icona" v-html="monumentoDettaglio.m.svg"></span>
            <div class="min-w-0">
              <p class="eyebrow">{{ monumentoDettaglio.m.citta }} · {{ monumentoDettaglio.m.epoca }}</p>
              <h3 class="st-titolo">{{ monumentoDettaglio.m.nome }}</h3>
            </div>
            <button type="button" class="st-chiudi" aria-label="Chiudi la scheda del monumento" @click="chiudiMonumento">✕</button>
          </header>
          <p v-if="monumentoDettaglio.m.unesco" class="sm-unesco"><span class="sm-unesco-sigla">UNESCO</span> Patrimonio dell'umanità · {{ monumentoDettaglio.m.unesco }}</p>
          <p class="sm-testo">{{ monumentoDettaglio.m.testo }}</p>
          <p v-if="monumentoDettaglio.giornata" class="sm-passaggio">
            <span class="sm-omino" aria-hidden="true">🥾</span>
            <span>
              Michele ci passa il <strong>giorno {{ monumentoDettaglio.giornata.n }}</strong> di cammino<template v-if="monumentoDettaglio.distanza > 2">,
              a circa {{ fmtN(Math.round(monumentoDettaglio.distanza)) }} km</template>
              <template v-if="monumentoDettaglio.tappa"> · tappa {{ monumentoDettaglio.tappa.id }}</template>
            </span>
          </p>
          <footer class="st-azioni">
            <a class="st-freccia sm-link" :href="monumentoDettaglio.m.wiki" target="_blank" rel="noopener">Wikipedia ↗</a>
            <button v-if="monumentoDettaglio.tappa" type="button" class="st-dettagli" @click="scegliTappa(monumentoDettaglio.tappa, true)">Vedi la tappa</button>
          </footer>
        </article>
      </Transition>

      <div class="badge-live" :class="fase" data-evita-etichetta>
        <span class="dot"></span>
        <template v-if="demo">Demo</template>
        <template v-else-if="fase === 'prima'">Si parte il 15 febbraio</template>
        <template v-else-if="fase === 'arrivato'">Arrivati a Verona</template>
        <template v-else>Live</template>
      </div>
    </section>

    <!-- ── Stato ─────────────────────────────────────────────────────── -->
    <section class="section-light">
      <div class="section-pad py-6 md:py-10">
        <div class="stato-card">
          <template v-if="fase === 'prima'">
            <p class="eyebrow">Viaggio Live 2027</p>
            <p class="titolo">Mancano <span class="text-accent">{{ giorniAllaPartenza }}</span> {{ giorniAllaPartenza === 1 ? 'giorno' : 'giorni' }}</p>
            <p class="tx2 text-sm md:text-base">
              Dal 15 febbraio al 30 maggio 2027 potrai seguire Michele in diretta, passo dopo passo,
              da Santa Maria di Leuca a Verona.
            </p>
            <div v-if="(posizioneGps || totaliAllenamento.giorni) && !demo" class="stato-righe mt-3">
              <p v-if="allenamentoInCorso">
                <span class="live-dot"></span>
                <strong>Michele si sta allenando</strong>
                <span class="tx3">· aggiornato {{ tempoFa(posizioneGps!.registrata_at) }}</span>
              </p>
              <p v-else-if="posizioneGps">
                <span class="tx3">Ultimo allenamento tracciato</span>
                <strong>{{ tempoFa(posizioneGps.registrata_at) }}</strong>
              </p>
              <p v-if="totaliAllenamento.giorni">
                <span class="tx3">In preparazione:</span>
                <strong>{{ totaliAllenamento.giorni }} {{ totaliAllenamento.giorni === 1 ? 'uscita' : 'uscite' }} · {{ fmtKm(totaliAllenamento.km) }} km · {{ fmtN(totaliAllenamento.su) }} m di salita</strong>
              </p>
            </div>
          </template>

          <template v-else-if="avanzamento && percorso">
            <p class="eyebrow">
              <template v-if="fase === 'arrivato'">Viaggio concluso</template>
              <template v-else>Giorno {{ giornoDiViaggio }} · {{ dataRiferimento.toLocaleDateString('it-IT', { day: 'numeric', month: 'long' }) }}</template>
            </p>
            <p class="titolo">
              <span class="text-accent">{{ Math.round(avanzamento.km).toLocaleString('it-IT') }}</span>
              <span class="tx3 text-lg md:text-2xl"> / {{ Math.round(percorso.km_totali).toLocaleString('it-IT') }} km</span>
            </p>
            <div class="barra" role="progressbar" :aria-valuenow="Math.round(avanzamento.percentuale)" aria-valuemin="0" aria-valuemax="100">
              <span :style="{ width: avanzamento.percentuale + '%' }"></span>
            </div>
            <div class="stato-righe">
              <p v-if="avanzamento.prossima">
                <span class="tx3">Prossima tappa</span>
                <strong>{{ avanzamento.prossima.nome }}</strong>
                <span class="tx3">tra {{ Math.round(avanzamento.kmAllaProssima) }} km · {{ formatData(avanzamento.prossima.data) }}</span>
              </p>
              <p v-if="posizione && !demo">
                <span class="tx3">Posizione</span>
                <strong v-if="posizione.stimata">stimata dal programma</strong>
                <strong v-else>aggiornata {{ tempoFa(posizione.registrata_at) }}</strong>
              </p>
            </div>
          </template>

          <dl v-if="dettagli && dettagli.length > 1" class="dettagli">
            <div v-for="d in dettagli" :key="d.k">
              <dt>{{ d.k }}</dt>
              <dd>{{ d.v }}</dd>
            </div>
          </dl>
        </div>
      </div>
    </section>

    <!-- ── Diario giornaliero ─────────────────────────────────────────── -->
    <section v-if="diario.length && !demo" id="diario" class="section-light pb-10 md:pb-16">
      <div class="section-pad">
        <span class="accent-bar"></span>
        <h2 class="text-3xl md:text-4xl font-bold tx mb-4">Diario</h2>

        <div v-if="giornateCammino.length && giornateAllenamento.length" class="tabs-diario" role="tablist">
          <button type="button" role="tab" :aria-selected="tabDiario === 'cammino'" :class="tabDiario === 'cammino' && 'attiva'" @click="tabScelta = 'cammino'">Il cammino</button>
          <button type="button" role="tab" :aria-selected="tabDiario === 'allenamento'" :class="tabDiario === 'allenamento' && 'attiva'" @click="tabScelta = 'allenamento'">Allenamenti</button>
        </div>
        <p v-else class="eyebrow mb-3">{{ tabDiario === 'cammino' ? 'Il cammino' : 'Gli allenamenti verso la partenza' }}</p>

        <p class="totali">
          <span><strong>{{ totaliVisibili.giorni }}</strong> {{ tabDiario === 'cammino' ? (totaliVisibili.giorni === 1 ? 'giorno' : 'giorni') : (totaliVisibili.giorni === 1 ? 'uscita' : 'uscite') }}</span>
          <span><strong>{{ fmtKm(totaliVisibili.km) }}</strong> km</span>
          <span><strong>{{ fmtN(totaliVisibili.su) }}</strong> m di salita</span>
          <span v-if="totaliVisibili.comuni"><strong>{{ totaliVisibili.comuni }}</strong> {{ totaliVisibili.comuni === 1 ? 'comune' : 'comuni' }}</span>
        </p>

        <div v-if="riepilogo.length > 1" class="riepilogo">
          <div class="riepilogo-testa">
            <p class="tx text-sm font-semibold">
              Km {{ periodo === 'settimana' ? 'per settimana' : 'per mese' }}
              <span v-if="mediaPeriodo" class="tx3 font-normal"> · media {{ fmtKm(mediaPeriodo) }} km</span>
            </p>
            <div class="seg-periodo" role="group" aria-label="Raggruppa per">
              <button type="button" :class="periodo === 'settimana' && 'attiva'" :aria-pressed="periodo === 'settimana'" @click="periodo = 'settimana'">Settimane</button>
              <button type="button" :class="periodo === 'mese' && 'attiva'" :aria-pressed="periodo === 'mese'" @click="periodo = 'mese'">Mesi</button>
            </div>
          </div>
          <div class="colonne" role="list" @mouseleave="periodoAttivo = null">
            <button v-for="(p, i) in riepilogo" :key="p.chiave" type="button" role="listitem" class="colonna"
              :class="[p.corrente && 'corrente', periodoAttivo === i && 'attiva']"
              :aria-label="`${p.titolo}: ${fmtKm(p.km)} km, ${p.uscite} ${p.uscite === 1 ? 'uscita' : 'uscite'}, ${fmtN(p.su)} metri di salita`"
              @mouseenter="periodoAttivo = i" @focus="periodoAttivo = i" @blur="periodoAttivo = null" @click="periodoAttivo = periodoAttivo === i ? null : i">
              <span class="valore" :class="(indiciEtichettati.has(i) || periodoAttivo === i) && p.km > 0 && 'visibile'">{{ fmtKm(p.km) }}</span>
              <span class="barra-col" :style="{ height: p.km > 0 ? Math.max(3, (p.km / kmMax) * 100) + '%' : '0' }"></span>
              <span class="asse">{{ p.etichetta }}</span>
              <span v-if="periodoAttivo === i" class="tip" role="tooltip">
                <strong>{{ p.titolo }}</strong>
                <span>{{ fmtKm(p.km) }} km · {{ p.uscite }} {{ p.uscite === 1 ? 'uscita' : 'uscite' }}</span>
                <span>{{ fmtN(p.su) }} m di salita</span>
              </span>
            </button>
          </div>
        </div>

        <div class="giornate">
          <article v-for="g in giornateVisibili" :key="g.giorno" :class="['giornata', giornoScelto?.g.giorno === g.giorno && 'scelta']">
            <header>
              <span class="tipo">{{ titoloGiornata(g) }}</span>
              <time :datetime="g.giorno">{{ dataLunga(g.giorno) }}</time>
            </header>
            <p class="km"><strong>{{ fmtKm(g.km) }}</strong> km<span v-if="g.minuti_movimento" class="tx3"> · {{ durata(g.minuti_movimento) }} in cammino</span></p>
            <ul class="numeri">
              <li><span aria-hidden="true">↗</span> {{ fmtN(g.dislivello_su) }} m <small>salita</small></li>
              <li><span aria-hidden="true">↘</span> {{ fmtN(g.dislivello_giu) }} m <small>discesa</small></li>
              <li v-if="g.quota_max != null"><span aria-hidden="true">⛰</span> {{ fmtN(g.quota_max) }} m <small>quota max</small></li>
              <li v-if="g.temp_min != null && g.temp_max != null">
                <span aria-hidden="true">{{ meteoTesto(g.meteo_codice ?? undefined)?.[1] ?? '🌡️' }}</span>
                {{ Math.round(g.temp_min) }}° / {{ Math.round(g.temp_max) }}°
                <small>escursione {{ Math.round(g.temp_max - g.temp_min) }}°</small>
              </li>
              <li v-if="g.pioggia_mm"><span aria-hidden="true">💧</span> {{ fmtKm(g.pioggia_mm) }} mm <small>pioggia</small></li>
            </ul>
            <p v-if="g.comuni.length" class="comuni">
              <span class="tx3">{{ g.comuni.length }} {{ g.comuni.length === 1 ? 'comune' : 'comuni' }}:</span>
              {{ g.comuni.join(', ') }}<template v-if="g.regioni.length > 1"> <span class="tx3">({{ g.regioni.join(' → ') }})</span></template>
            </p>
            <footer>
              <button type="button" class="azione-giornata" @click="mostraGiorno(g)" :disabled="caricandoGiorno === g.giorno">
                {{ caricandoGiorno === g.giorno ? 'Carico…' : 'Vedi sulla mappa' }}
              </button>
              <button v-if="mediaDelGiorno(g).length" type="button" class="azione-giornata secondaria"
                @click="lightbox = { items: mediaDelGiorno(g), start: 0 }">
                {{ mediaDelGiorno(g).length }} foto/video
              </button>
            </footer>
          </article>
        </div>
      </div>
    </section>

    <!-- ── Tappe ─────────────────────────────────────────────────────── -->
    <section v-if="percorso" class="section-light pb-10 md:pb-16">
      <div class="section-pad">
        <span class="accent-bar"></span>
        <h2 class="text-3xl md:text-4xl font-bold tx mb-1">Le tappe</h2>
        <p class="tx3 text-sm mb-5">Tocca una tappa, qui o sulla mappa, per vedere percorso, dislivello, meteo e comuni.</p>
      </div>
      <ol class="tappe">
        <li v-for="t in percorso.tappe" :key="t.id">
          <button type="button" :class="['tappa', stato(t), tappaScelta === t.id && 'scelta']" :aria-expanded="tappaScelta === t.id" @click="scegliTappa(t)">
            <span class="n">{{ t.id }}</span>
            <span class="data">{{ formatData(t.data) }}</span>
            <span class="nome">{{ t.nome }}</span>
            <span class="km">km {{ Math.round(t.km) }}<template v-if="t.comuni?.length && t.id > 1"> · {{ t.comuni.length }} comuni</template></span>
          </button>
        </li>
      </ol>
      <div v-if="tappaDettaglio" id="dettaglio-tappa" class="section-pad">
        <article class="tappa-dettaglio" :key="tappaDettaglio.t.id">
          <figure v-if="tappaDettaglio.immagine" class="td-foto-testa">
            <img :src="tappaDettaglio.immagine.src" :alt="`${tappaDettaglio.t.nome}`" loading="lazy" />
            <figcaption>
              Foto: <a :href="tappaDettaglio.immagine.pagina" target="_blank" rel="noopener">{{ tappaDettaglio.immagine.autore || 'Wikimedia Commons' }}</a>,
              <a v-if="tappaDettaglio.immagine.licenza_url" :href="tappaDettaglio.immagine.licenza_url" target="_blank" rel="noopener license">{{ tappaDettaglio.immagine.licenza }}</a>
              <template v-else>{{ tappaDettaglio.immagine.licenza }}</template>, via Wikimedia Commons
            </figcaption>
          </figure>
          <header class="td-testa">
            <div>
              <p class="eyebrow">Tappa {{ tappaDettaglio.t.id }} · arrivo {{ formatData(tappaDettaglio.t.data) }}</p>
              <h3 class="text-xl md:text-2xl font-bold tx leading-tight">
                <template v-if="tappaDettaglio.prima">{{ tappaDettaglio.prima.nome }} → </template>{{ tappaDettaglio.t.nome }}
              </h3>
              <p v-if="tappaDettaglio.t.desc" class="tx3 text-sm mt-1 italic">{{ tappaDettaglio.t.desc }}</p>
            </div>
            <span :class="['td-stato', tappaDettaglio.stato]">{{ statoTappa }}</span>
          </header>

          <div class="td-corpo">
          <dl class="td-numeri">
            <template v-if="tappaDettaglio.prima">
              <div><dt>Distanza</dt><dd>{{ fmtKm(tappaDettaglio.km) }} km</dd></div>
              <div><dt>Giornate di cammino</dt><dd>{{ tappaDettaglio.giorni }}<span v-if="tappaDettaglio.riposo" class="tx3"> + {{ tappaDettaglio.riposo }} di riposo</span></dd></div>
              <div><dt>Media al giorno</dt><dd>~{{ fmtKm(tappaDettaglio.kmGiorno) }} km</dd></div>
              <div v-if="tappaDettaglio.info?.su != null"><dt>Dislivello</dt><dd>↗ {{ fmtN(tappaDettaglio.info.su) }} m <span class="tx3">↘ {{ fmtN(tappaDettaglio.info.giu ?? 0) }} m</span></dd></div>
              <div v-if="tappaDettaglio.info?.quota_max != null"><dt>Punto più alto</dt><dd>{{ fmtN(tappaDettaglio.info.quota_max) }} m</dd></div>
            </template>
            <div v-else-if="tappaDettaglio.info?.quota_arrivo != null"><dt>Quota</dt><dd>{{ fmtN(tappaDettaglio.info.quota_arrivo) }} m</dd></div>
            <div><dt>Km progressivi</dt><dd>{{ fmtN(Math.round(tappaDettaglio.t.km)) }} <span class="tx3">/ {{ fmtN(Math.round(percorso.km_totali)) }}</span></dd></div>
          </dl>

          <!-- Profilo altimetrico del percorso previsto -->
          <figure v-if="profiloSvg" class="td-profilo">
            <figcaption class="tx3">Profilo altimetrico</figcaption>
            <div class="td-grafico" @pointermove="suProfilo" @pointerdown="suProfilo" @pointerleave="puntoProfilo = null">
              <svg :viewBox="`0 0 ${PW} ${PH}`" preserveAspectRatio="none" role="img"
                :aria-label="`Profilo altimetrico: da ${fmtN(profiloSvg.pr[0][1])} a ${fmtN(profiloSvg.pr[profiloSvg.pr.length - 1][1])} metri, massimo ${fmtN(profiloSvg.pr[profiloSvg.iMax][1])} metri`">
                <line :x1="PAD.l" :x2="PW - PAD.r" :y1="PH - PAD.b" :y2="PH - PAD.b" class="base" />
                <path :d="profiloSvg.area" class="area" />
                <path :d="profiloSvg.linea" class="linea" vector-effect="non-scaling-stroke" />
                <line v-if="puntoProfilo != null" class="mirino" vector-effect="non-scaling-stroke"
                  :x1="profiloSvg.X(profiloSvg.pr[puntoProfilo][0])" :x2="profiloSvg.X(profiloSvg.pr[puntoProfilo][0])" :y1="PAD.t - 8" :y2="PH - PAD.b" />
              </svg>
              <span v-if="puntoProfilo != null" class="td-punto"
                :style="{ left: (profiloSvg.X(profiloSvg.pr[puntoProfilo][0]) / PW * 100) + '%', top: (profiloSvg.Y(profiloSvg.pr[puntoProfilo][1]) / PH * 100) + '%' }"></span>
              <span v-if="puntoProfilo != null" class="td-tip"
                :style="{ left: Math.min(80, Math.max(20, profiloSvg.X(profiloSvg.pr[puntoProfilo][0]) / PW * 100)) + '%' }">
                <strong>{{ fmtN(profiloSvg.pr[puntoProfilo][1]) }} m</strong> · km {{ fmtKm(profiloSvg.pr[puntoProfilo][0]) }}
              </span>
              <span v-else class="td-max" :style="{ left: Math.min(88, Math.max(12, profiloSvg.X(profiloSvg.pr[profiloSvg.iMax][0]) / PW * 100)) + '%', top: (profiloSvg.Y(profiloSvg.pr[profiloSvg.iMax][1]) / PH * 100) + '%' }">
                {{ fmtN(profiloSvg.pr[profiloSvg.iMax][1]) }} m
              </span>
            </div>
            <div class="td-asse tx3">
              <span>{{ tappaDettaglio.prima?.nome }} · {{ fmtN(profiloSvg.pr[0][1]) }} m</span>
              <span>{{ fmtKm(tappaDettaglio.km) }} km</span>
              <span>{{ tappaDettaglio.t.nome }} · {{ fmtN(profiloSvg.pr[profiloSvg.pr.length - 1][1]) }} m</span>
            </div>
          </figure>

          <!-- Le giornate della tappa (dal GPX ufficiale) -->
          <section v-if="tappaDettaglio.giornate.length" class="td-giornate">
            <h4>Le giornate</h4>
            <ol>
              <li v-for="g in tappaDettaglio.giornate" :key="g.n">
                <span class="gg-n">Giorno {{ g.n }}</span>
                <span class="gg-tratto"><strong>{{ g.da }} → {{ g.nome }}</strong></span>
                <span class="gg-dati">{{ fmtKm(g.km) }} km · ↗ {{ fmtN(g.su) }} m · ↘ {{ fmtN(g.giu) }} m</span>
                <span v-if="g.comuni.length > 2" class="gg-comuni">{{ g.comuni.join(' · ') }}</span>
              </li>
            </ol>
          </section>

          <div class="td-blocchi">
            <section v-if="previsione || tappaDettaglio.info?.clima" class="td-blocco">
              <h4>Meteo all'arrivo</h4>
              <p v-if="previsione" class="tx">
                {{ meteoTesto(previsione.codice)?.[1] }} {{ meteoTesto(previsione.codice)?.[0] }} ·
                <strong>{{ Math.round(previsione.min) }}° / {{ Math.round(previsione.max) }}°</strong>
                <span v-if="previsione.pioggia != null" class="tx3"> · pioggia {{ previsione.pioggia }}%</span>
                <span class="tx3 block text-xs">Previsione per {{ formatData(tappaDettaglio.t.data) }}</span>
              </p>
              <p v-if="tappaDettaglio.info?.clima" :class="previsione ? 'tx3 text-sm mt-2' : 'tx'">
                Di solito in quei giorni: <strong>{{ Math.round(tappaDettaglio.info.clima.min) }}° / {{ Math.round(tappaDettaglio.info.clima.max) }}°</strong>,
                pioggia {{ tappaDettaglio.info.clima.giorni_pioggia_pct < 8 ? 'rara' : `circa 1 giorno su ${Math.max(2, Math.round(100 / tappaDettaglio.info.clima.giorni_pioggia_pct))}` }}
                <span class="tx3 block text-xs">Media {{ tappaDettaglio.info.clima.anni }}</span>
              </p>
            </section>

            <section v-if="tappaDettaglio.reali" class="td-blocco">
              <h4>Com'è andata</h4>
              <p class="tx"><strong>{{ fmtKm(tappaDettaglio.reali.km) }} km</strong> a piedi in {{ tappaDettaglio.reali.giorni }} {{ tappaDettaglio.reali.giorni === 1 ? 'giorno' : 'giorni' }}<template v-if="tappaDettaglio.reali.su"> · ↗ {{ fmtN(tappaDettaglio.reali.su) }} m</template></p>
              <span class="tx3 text-xs">Dal diario GPS</span>
            </section>

            <section v-if="tappaDettaglio.t.regioni?.length || tappaDettaglio.t.comuni?.length" class="td-blocco td-largo">
              <h4>{{ tappaDettaglio.prima ? `Comuni attraversati (${tappaDettaglio.t.comuni?.length ?? 0})` : 'Comune' }}</h4>
              <p v-if="tappaDettaglio.t.regioni?.length" class="tx3 text-sm mb-1">{{ tappaDettaglio.t.regioni.join(' → ') }}</p>
              <p class="comuni-tappa">{{ tappaDettaglio.t.comuni?.join(' · ') }}</p>
            </section>
          </div>
          </div>

          <div v-if="tappaDettaglio.foto.length" class="td-foto">
            <button v-for="(m, idx) in tappaDettaglio.foto.slice(0, 8)" :key="m.id" type="button" class="diario-item"
              @click="lightbox = { items: tappaDettaglio.foto, start: idx }">
              <img v-if="thumb(m)" :src="thumb(m)!" :alt="m.didascalia ?? ''" loading="lazy" />
              <span v-else class="ph"></span>
              <span v-if="m.tipo !== 'foto'" class="play">▶</span>
            </button>
          </div>

          <p class="tx3 text-xs mt-3">Distanze, quote e comuni dal tracciato GPX ufficiale: durante il cammino il diario mostra quelli reali.</p>
          <footer class="td-azioni">
            <button type="button" class="azione-giornata secondaria" :disabled="!tappaDettaglio.prima" @click="tappaDettaglio.prima && scegliTappa(tappaDettaglio.prima)" aria-label="Tappa precedente">←</button>
            <button type="button" class="azione-giornata secondaria" :disabled="!tappaDettaglio.dopo" @click="tappaDettaglio.dopo && scegliTappa(tappaDettaglio.dopo)" aria-label="Tappa successiva">→</button>
            <a class="azione-giornata secondaria" target="_blank" rel="noopener"
              :href="`https://www.google.com/maps/search/?api=1&query=${tappaDettaglio.t.lat},${tappaDettaglio.t.lng}`">Apri in Google Maps ↗</a>
            <button type="button" class="azione-giornata secondaria" @click="chiudiTappa">Chiudi</button>
          </footer>
        </article>
      </div>
    </section>

    <!-- ── Foto e video ───────────────────────────────────────────────── -->
    <section v-if="media.length" class="section-light pb-16 md:pb-24">
      <div class="section-pad">
        <span class="accent-bar"></span>
        <h2 class="text-3xl md:text-4xl font-bold tx mb-6">Foto e video</h2>
        <div class="diario">
          <button v-for="(m, idx) in media" :key="m.id" type="button" class="diario-item"
            @click="lightbox = { items: media, start: idx }">
            <img v-if="thumb(m)" :src="thumb(m)!" :alt="m.didascalia ?? ''" loading="lazy" />
            <span v-else class="ph"></span>
            <span v-if="m.tipo !== 'foto'" class="play">▶</span>
            <span class="cap">
              <span v-if="m.tappa_id">{{ nomeTappa(m.tappa_id) }}</span>
              <span v-if="m.giorno"> · {{ formatData(m.giorno) }}</span>
            </span>
          </button>
        </div>
      </div>
    </section>

    <MediaLightbox v-if="lightbox && percorso" :items="lightbox.items" :start="lightbox.start"
      :tappe="percorso.tappe" @chiudi="lightbox = null" />
  </main>
</template>

<style scoped>
/* Mobile first: la mappa occupa quasi tutto lo schermo ma lascia intravedere
   la scheda sotto, così si capisce che si può scorrere. */
.mappa-section {
  position: relative;
  /* Mobile: riquadro quasi quadrato, in cui l'Italia riempie lo spazio, e scheda subito sotto */
  height: min(calc(100svh - var(--patrocini-h) - v-bind(offsetHeader + 'px') - 5.5rem), 125vw);
  min-height: 22rem;
}
@media (min-width: 768px) {
  .mappa-section { height: calc(100svh - var(--patrocini-h) - v-bind(offsetHeader + 'px') - 3rem); min-height: 30rem; }
}

.badge-live {
  /* sopra i segnaposto della mappa (l'etichetta di Michele le passa sotto), sotto le schede */
  position: absolute; top: 0.75rem; left: 0.75rem; z-index: 20;
  display: inline-flex; align-items: center; gap: 0.45rem;
  padding: 0.45rem 0.8rem; border-radius: 999px;
  background: #fff; color: #1C1917; box-shadow: 0 4px 14px rgba(0,0,0,.12);
  font-size: 0.72rem; font-weight: 700; letter-spacing: 0.1em; text-transform: uppercase;
}
.badge-live .dot { width: 8px; height: 8px; border-radius: 999px; background: #F05022; }
.badge-live.in_cammino .dot { animation: blink 1.4s ease-in-out infinite; }
.badge-live.prima .dot { background: #A8A29E; }
@keyframes blink { 50% { opacity: .25; } }

.stato-card { max-width: 46rem; }
.eyebrow { color: var(--accent-tx); font-size: 0.72rem; font-weight: 700; letter-spacing: 0.14em; text-transform: uppercase; margin-bottom: 0.35rem; }
.titolo {
  font-family: "Barlow Condensed", sans-serif; font-weight: 800; text-transform: uppercase;
  font-size: clamp(2.2rem, 9vw, 3.75rem); line-height: 1; margin-bottom: 0.75rem; color: var(--c-tx);
}
.barra { height: 8px; border-radius: 999px; background: var(--c-line); overflow: hidden; margin-bottom: 1rem; }
.barra span { display: block; height: 100%; background: linear-gradient(90deg, #F05022, #fef700); border-radius: 999px; transition: width .4s ease; }
.stato-righe { display: grid; gap: 0.5rem; font-size: 0.92rem; }
.stato-righe p { display: flex; flex-wrap: wrap; gap: 0.35rem; align-items: baseline; color: var(--c-tx); }
.stato-righe .tx3 { color: var(--c-tx3); }
.live-dot {
  width: 0.55rem; height: 0.55rem; border-radius: 999px; background: #F05022; align-self: center;
  box-shadow: 0 0 0 0 rgba(240,80,34,.6); animation: live-pulse 1.6s infinite;
}
@keyframes live-pulse { 70% { box-shadow: 0 0 0 0.5rem rgba(240,80,34,0); } 100% { box-shadow: 0 0 0 0 rgba(240,80,34,0); } }

.giorno-mappa {
  /* mobile: in basso, sopra i crediti della mappa (in alto ci sono stato e segnaposto) */
  position: absolute; z-index: 3; bottom: 2.25rem; left: 0.75rem;
  display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem 0.75rem;
  padding: 0.55rem 0.6rem 0.55rem 0.9rem; border-radius: 1rem; width: fit-content; max-width: calc(100% - 1.5rem);
  background: #1C1917; color: #fff; font-size: 0.8rem; box-shadow: 0 6px 18px rgba(0,0,0,.25);
}
.giorno-mappa button {
  font-weight: 700; font-size: 0.75rem; padding: 0.35rem 0.7rem; border-radius: 999px;
  background: var(--accent-bg); color: #fff; cursor: pointer;
}
@media (min-width: 768px) { .giorno-mappa { bottom: auto; top: 0.75rem; left: 50%; transform: translateX(-50%); } }

.tabs-diario { display: inline-flex; padding: 3px; border-radius: 999px; border: 1px solid var(--c-line); margin-bottom: 1rem; }
.tabs-diario button { font-size: 0.85rem; font-weight: 600; padding: 0.5rem 1rem; border-radius: 999px; color: var(--c-tx); cursor: pointer; }
.tabs-diario button.attiva { background: var(--accent-bg); color: #fff; }

.totali { display: flex; flex-wrap: wrap; gap: 0.35rem 1.25rem; margin-bottom: 1.25rem; color: var(--c-tx3); font-size: 0.95rem; }
.totali strong { color: var(--c-tx); font-size: 1.35rem; font-weight: 800; margin-right: 0.2rem; }

.riepilogo { border: 1px solid var(--c-line); border-radius: 1.1rem; padding: 1rem 1.1rem 0.75rem; margin-bottom: 1rem; }
.riepilogo-testa { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 0.5rem; margin-bottom: 0.75rem; }
.seg-periodo { display: inline-flex; padding: 2px; border-radius: 999px; border: 1px solid var(--c-line); }
.seg-periodo button { font-size: 0.75rem; font-weight: 600; padding: 0.35rem 0.75rem; border-radius: 999px; color: var(--c-tx); cursor: pointer; }
.seg-periodo button.attiva { background: #1C1917; color: #fff; }
:global(html.dark .seg-periodo button.attiva) { background: #F5F5F4; color: #1C1917; }
.colonne {
  display: flex; align-items: stretch; gap: 2px; height: 9.5rem;
  border-bottom: 1px solid var(--c-line); /* linea di base recessiva */
  padding-top: 1.25rem; /* spazio per le etichette sopra le colonne */
}
.colonna {
  position: relative; flex: 1 1 0; min-width: 0; display: flex; flex-direction: column; justify-content: flex-end; align-items: center;
  cursor: pointer; background: transparent; padding: 0 1px;
}
.colonna .barra-col { width: 100%; max-width: 2.25rem; background: #F05022; border-radius: 4px 4px 0 0; opacity: 0.55; transition: opacity .15s ease; }
.colonna.corrente .barra-col, .colonna.attiva .barra-col, .colonna:hover .barra-col { opacity: 1; }
.colonna .valore { font-size: 0.68rem; font-weight: 700; color: var(--c-tx); margin-bottom: 2px; visibility: hidden; white-space: nowrap; }
.colonna .valore.visibile { visibility: visible; }
.colonna .asse {
  position: absolute; top: 100%; margin-top: 4px; font-size: 0.62rem; color: var(--c-tx3); white-space: nowrap;
}
.colonne { margin-bottom: 1.5rem; }
/* su schermi stretti con tante colonne: etichetta dell'asse una sì e una no */
@media (max-width: 640px) { .colonna:nth-child(even) .asse { visibility: hidden; } .colonna.corrente .asse { visibility: visible; } }
.colonna .tip {
  position: absolute; bottom: calc(100% + 4px); left: 50%; transform: translateX(-50%); z-index: 5;
  display: grid; gap: 2px; padding: 0.5rem 0.65rem; border-radius: 0.6rem; white-space: nowrap;
  background: #1C1917; color: #fff; font-size: 0.72rem; box-shadow: 0 6px 18px rgba(0,0,0,.25); pointer-events: none;
}
.colonna:first-child .tip, .colonna:nth-child(2) .tip { left: 0; transform: none; }
.colonna:last-child .tip, .colonna:nth-last-child(2) .tip { left: auto; right: 0; transform: none; }

.giornate { display: grid; gap: 0.85rem; grid-template-columns: 1fr; }
@media (min-width: 768px) { .giornate { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (min-width: 1200px) { .giornate { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
.giornata {
  border: 1px solid var(--c-line); border-radius: 1.1rem; padding: 1rem 1.1rem;
  display: flex; flex-direction: column; gap: 0.6rem; color: var(--c-tx);
  transition: border-color .2s ease, box-shadow .2s ease;
}
.giornata.scelta { border-color: #F05022; box-shadow: 0 0 0 1px #F05022; }
.giornata header { display: flex; justify-content: space-between; align-items: baseline; gap: 0.5rem; flex-wrap: wrap; }
.giornata .tipo { font-size: 0.7rem; font-weight: 800; letter-spacing: .1em; text-transform: uppercase; color: var(--accent-tx); }
.giornata time { font-size: 0.85rem; color: var(--c-tx3); text-transform: capitalize; }
.giornata .km { font-size: 0.9rem; }
.giornata .km strong { font-size: 1.9rem; font-weight: 800; line-height: 1; margin-right: 0.15rem; }
.giornata .numeri { display: flex; flex-wrap: wrap; gap: 0.4rem 1rem; font-size: 0.88rem; font-weight: 600; }
.giornata .numeri small { font-weight: 400; color: var(--c-tx3); margin-left: 0.15rem; }
.giornata .comuni { font-size: 0.85rem; line-height: 1.45; }
.giornata footer { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-top: auto; padding-top: 0.25rem; }
.azione-giornata {
  font-size: 0.8rem; font-weight: 700; padding: 0.5rem 0.9rem; border-radius: 999px; cursor: pointer;
  background: var(--accent-bg); color: #fff;
}
.azione-giornata.secondaria { background: transparent; color: var(--c-tx); border: 1px solid var(--c-line); }
.azione-giornata:disabled { opacity: .6; cursor: default; }

.tappa-dettaglio {
  margin-top: 0.75rem; border: 1px solid var(--c-line); border-radius: 1.1rem; padding: 1.1rem 1.2rem 1rem;
  scroll-margin-top: 7rem; --td-bg: #fff;
}
:global(html.dark .tappa-dettaglio) { --td-bg: #0D0D0D; }
.comuni-tappa { font-size: 0.9rem; line-height: 1.6; color: var(--c-tx); }
.scheda-tappa {
  /* accanto al pallino della tappa: posizione calcolata (left/top), sempre dentro la mappa */
  position: absolute; z-index: 30; left: 0; top: 0; width: min(19.5rem, calc(100% - 1rem));
  background: var(--td-bg); color: var(--c-tx); border-radius: 1rem; padding: 0.7rem 0.85rem 0.65rem;
  box-shadow: 0 10px 30px rgba(0,0,0,.22); border: 1px solid var(--c-line);
  --td-bg: #fff;
}
.scheda-tappa.in-attesa { visibility: hidden; }
/* Scheda del monumento: miniatura grande accanto al titolo */
.sm-testa { display: flex; align-items: flex-start; gap: 0.6rem; }
.sm-testa .min-w-0 { flex: 1; }
.sm-testa .eyebrow { margin-bottom: 0.15rem; font-size: 0.66rem; }
.sm-icona { flex: none; width: 3.4rem; height: 4rem; margin: -0.15rem 0 0 -0.15rem; }
.sm-icona :deep(svg) { width: 100%; height: 100%; display: block; }
.sm-unesco { font-size: 0.74rem; line-height: 1.35; color: var(--c-tx2); margin-top: 0.4rem; }
.sm-unesco-sigla { display: inline-block; font-weight: 800; letter-spacing: 0.06em; font-size: 0.62rem; color: #fff; background: #1D5FA8; border-radius: 4px; padding: 0.1rem 0.35rem; margin-right: 0.25rem; vertical-align: 1px; }
.sm-testo { font-size: 0.85rem; line-height: 1.45; color: var(--c-tx2); margin-top: 0.35rem; }
.sm-passaggio { display: flex; gap: 0.4rem; align-items: baseline; font-size: 0.82rem; color: var(--c-tx); margin-top: 0.5rem; padding-top: 0.5rem; border-top: 1px solid var(--c-line); }
.sm-link { text-decoration: none; width: auto; }
/* Foto in testa alla scheda: occupa la parte alta e sfuma nel fondo; il testo resta sul fondo pieno */
.st-foto {
  margin: -0.7rem -0.85rem 0; height: 5.5rem; border-radius: 1rem 1rem 0 0; overflow: hidden; position: relative;
}
.st-foto img { width: 100%; height: 100%; object-fit: cover; display: block; }
.st-foto::after {
  /* sfuma fino al fondo pieno un po' prima del bordo: niente filo scuro tra foto e testo */
  content: ''; position: absolute; inset: 0 0 -2px;
  background: linear-gradient(to bottom, transparent 25%, var(--td-bg) 88%);
}
.st-foto + .st-testa { margin-top: -0.6rem; position: relative; }
.st-crediti {
  position: absolute; z-index: 1; top: 0.4rem; left: 0.45rem; width: 1.5rem; height: 1.5rem; border-radius: 999px;
  display: flex; align-items: center; justify-content: center; font-size: 0.75rem; font-weight: 700;
  background: rgba(28,25,23,.78); color: #fff; text-decoration: none;
}
.td-foto-testa { margin: -1.1rem -1.2rem 1rem; position: relative; }
.td-foto-testa img {
  width: 100%; height: 11rem; object-fit: cover; display: block; border-radius: 1.1rem 1.1rem 0 0;
  -webkit-mask-image: linear-gradient(to bottom, #000 55%, transparent 100%); mask-image: linear-gradient(to bottom, #000 55%, transparent 100%);
}
@media (min-width: 768px) { .td-foto-testa img { height: 14rem; } }
.td-foto-testa figcaption { padding: 0.25rem 1.2rem 0; font-size: 0.72rem; color: var(--c-tx3); text-align: right; }
.td-foto-testa figcaption a { color: inherit; text-decoration: underline; }
.scheda-tappa.senza-freccia::after { display: none; }
/* freccetta verso il pallino */
.scheda-tappa::after {
  content: ''; position: absolute; left: var(--freccia, 50%); width: 14px; height: 14px; margin-left: -7px;
  background: var(--td-bg); transform: rotate(45deg);
}
.scheda-tappa.sopra::after { bottom: -7px; border-right: 1px solid var(--c-line); border-bottom: 1px solid var(--c-line); }
.scheda-tappa.sotto::after { top: -7px; border-left: 1px solid var(--c-line); border-top: 1px solid var(--c-line); }
:global(html.dark .scheda-tappa) { --td-bg: #161413; }
.st-testa { display: flex; justify-content: space-between; align-items: flex-start; gap: 0.5rem; }
.st-testa .eyebrow { margin-bottom: 0.15rem; font-size: 0.66rem; }
.st-chiudi {
  margin: -0.35rem -0.4rem 0 0; width: 2rem; height: 2rem; border-radius: 999px; flex: none;
  color: var(--c-tx3); cursor: pointer; font-size: 0.95rem;
}
.st-chiudi:hover { background: var(--c-bg2h); }
.st-titolo { font-weight: 800; font-size: 1.05rem; line-height: 1.2; margin-bottom: 0.4rem; }
.scheda-tappa .td-stato { display: inline-block; font-size: 0.66rem; padding: 0.2rem 0.55rem; }
.st-numeri { display: flex; flex-wrap: wrap; gap: 0.2rem 0.9rem; margin-top: 0.55rem; font-size: 0.85rem; color: var(--c-tx3); }
.st-numeri strong { color: var(--c-tx); font-variant-numeric: tabular-nums; }
.st-profilo { display: block; width: 100%; height: 2.2rem; margin-top: 0.45rem; }
.st-profilo .area { fill: rgba(240, 80, 34, 0.16); }
.st-profilo .linea { fill: none; stroke: #F05022; stroke-width: 1.75; stroke-linejoin: round; }
.st-azioni { display: flex; gap: 0.4rem; margin-top: 0.6rem; }
.st-freccia, .st-dettagli {
  font-size: 0.8rem; font-weight: 700; line-height: 1; padding: 0.5rem 0.8rem; border-radius: 999px; cursor: pointer;
  border: 1px solid var(--c-line); color: var(--c-tx);
}
.st-freccia:disabled { opacity: .35; cursor: default; }
.st-dettagli { margin-left: auto; background: var(--accent-bg); border-color: var(--accent-bg); color: #fff; }
.scheda-enter-active, .scheda-leave-active { transition: opacity .18s ease; }
.scheda-enter-from, .scheda-leave-to { opacity: 0; }
.td-testa { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: flex-start; gap: 0.5rem 1rem; }
.td-stato {
  font-size: 0.72rem; font-weight: 700; padding: 0.3rem 0.7rem; border-radius: 999px;
  border: 1px solid var(--c-line); color: var(--c-tx3); white-space: nowrap;
}
.td-stato.fatta { background: var(--accent-bg); border-color: var(--accent-bg); color: #fff; }
.td-stato.prossima { border-color: #F05022; color: var(--accent-tx); }
.td-numeri { display: grid; grid-template-columns: repeat(auto-fill, minmax(8.5rem, 1fr)); gap: 0.75rem 1rem; margin-top: 1rem; }
.td-numeri dt { font-size: 0.68rem; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; color: var(--c-tx3); }
.td-numeri dd { font-size: 1.1rem; font-weight: 700; color: var(--c-tx); font-variant-numeric: tabular-nums; }
.td-numeri dd .tx3 { font-size: 0.85rem; font-weight: 600; }
.td-profilo { margin-top: 1.1rem; }
.td-profilo figcaption { font-size: 0.68rem; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; margin-bottom: 0.4rem; }
.td-grafico { position: relative; height: 9rem; touch-action: pan-y; cursor: crosshair; }
.td-grafico svg { width: 100%; height: 100%; display: block; overflow: visible; }
.td-grafico .area { fill: rgba(240, 80, 34, 0.16); }
.td-grafico .linea { fill: none; stroke: #F05022; stroke-width: 2; stroke-linejoin: round; }
.td-grafico .base { stroke: var(--c-line); stroke-width: 1; }
.td-grafico .mirino { stroke: var(--c-tx3); stroke-width: 1; stroke-dasharray: 3 3; }
.td-punto {
  position: absolute; width: 10px; height: 10px; margin: -5px 0 0 -5px; border-radius: 999px;
  background: #F05022; box-shadow: 0 0 0 2px var(--td-bg); pointer-events: none;
}
.td-tip, .td-max {
  position: absolute; transform: translateX(-50%); white-space: nowrap; pointer-events: none;
  font-size: 0.75rem; color: var(--c-tx); font-variant-numeric: tabular-nums;
}
.td-tip { top: -0.6rem; background: var(--td-bg); border: 1px solid var(--c-line); border-radius: 0.5rem; padding: 0.15rem 0.5rem; box-shadow: 0 4px 12px rgba(0,0,0,.12); }
.td-max { margin-top: -1.35rem; font-weight: 700; }
.td-asse { display: flex; justify-content: space-between; gap: 0.5rem; font-size: 0.72rem; margin-top: 0.35rem; }
.td-asse span:nth-child(2) { display: none; }
@media (min-width: 640px) { .td-asse span:nth-child(2) { display: inline; } }
.td-giornate { margin-top: 1.1rem; }
.td-giornate h4, .td-blocco h4 { font-size: 0.68rem; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; color: var(--c-tx3); margin-bottom: 0.35rem; }
.td-giornate ol { list-style: none; margin: 0; padding: 0; border-top: 1px solid var(--c-line); }
.td-giornate li {
  display: grid; grid-template-columns: 5.2rem 1fr; column-gap: 0.75rem; row-gap: 0.1rem;
  padding: 0.55rem 0; border-bottom: 1px solid var(--c-line); font-size: 0.9rem;
}
.gg-n { grid-row: span 3; font-size: 0.72rem; font-weight: 700; letter-spacing: 0.05em; text-transform: uppercase; color: var(--accent-tx); padding-top: 0.15rem; }
.gg-tratto { color: var(--c-tx); }
.gg-dati { color: var(--c-tx2); font-variant-numeric: tabular-nums; font-size: 0.85rem; }
.gg-comuni { color: var(--c-tx3); font-size: 0.8rem; line-height: 1.45; }
.td-blocchi { display: grid; gap: 0.75rem; margin-top: 1rem; }
@media (min-width: 768px) { .td-blocchi { grid-template-columns: 1fr 1fr; } .td-largo { grid-column: 1 / -1; } }
.td-blocco { border-top: 1px solid var(--c-line); padding-top: 0.75rem; }
.td-blocco h4 { font-size: 0.68rem; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; color: var(--c-tx3); margin-bottom: 0.35rem; }
.td-foto { display: grid; grid-template-columns: repeat(auto-fill, minmax(5.5rem, 1fr)); gap: 0.5rem; margin-top: 1rem; }
.td-azioni { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-top: 0.9rem; }
.td-azioni a { text-decoration: none; }
.tappa.scelta { border-color: #F05022; box-shadow: 0 0 0 1px #F05022; }

.dettagli {
  margin-top: 1.25rem; padding-top: 1rem;
  border-top: 1px solid var(--c-line);
  display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.85rem 1.25rem;
}
@media (min-width: 768px) { .dettagli { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
.dettagli dt { font-size: 0.7rem; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: var(--c-tx3); }
.dettagli dd { margin: 0.15rem 0 0; font-size: 0.95rem; font-weight: 600; color: var(--c-tx); }

/* Tappe: scorrono in orizzontale su mobile, griglia su schermi larghi */
.tappe {
  list-style: none; margin: 0; display: flex; gap: 0.6rem; overflow-x: auto;
  scroll-snap-type: x mandatory; scrollbar-width: none;
  padding: 0.25rem clamp(1.25rem, 5vw, 5rem) 0.5rem;
  scroll-padding-left: clamp(1.25rem, 5vw, 5rem);
}
.tappe::-webkit-scrollbar { display: none; }
.tappe li { scroll-snap-align: start; flex: 0 0 auto; }
@media (min-width: 1024px) {
  .tappe {
    display: grid; grid-template-columns: repeat(auto-fill, minmax(10.5rem, 1fr)); overflow: visible;
    max-width: 90rem; margin: 0 auto;
  }
}
.tappa {
  width: 10.5rem; height: 100%; text-align: left; cursor: pointer;
  display: grid; grid-template-columns: auto 1fr; column-gap: 0.5rem; row-gap: 0.1rem; align-items: center;
  padding: 0.75rem 0.85rem; border-radius: 0.9rem;
  border: 1px solid var(--c-line); background: transparent; color: var(--c-tx);
  transition: border-color .2s ease, transform .2s ease;
}
@media (min-width: 1024px) { .tappa { width: 100%; } }
.tappa:hover { border-color: #F05022; transform: translateY(-2px); }
.tappa .n {
  grid-row: span 2; width: 1.75rem; height: 1.75rem; border-radius: 999px;
  display: flex; align-items: center; justify-content: center;
  font-size: 0.75rem; font-weight: 700; border: 2px solid #F05022; color: var(--accent-tx);
}
.tappa .data { font-size: 0.68rem; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; color: var(--c-tx3); }
.tappa .nome { font-weight: 700; font-size: 0.92rem; line-height: 1.2; }
.tappa .km { grid-column: 2; font-size: 0.72rem; color: var(--c-tx3); }
.tappa.fatta .n { background: var(--accent-bg); color: #fff; }
.tappa.prossima { border-color: #F05022; box-shadow: 0 0 0 3px rgba(240,80,34,.15); }

/* Diario: 2 colonne su mobile, di più dove c'è spazio */
.diario { display: grid; grid-template-columns: repeat(2, 1fr); gap: 0.5rem; }
@media (min-width: 640px) { .diario { grid-template-columns: repeat(3, 1fr); gap: 0.75rem; } }
@media (min-width: 1024px) { .diario { grid-template-columns: repeat(4, 1fr); } }
.diario-item {
  position: relative; aspect-ratio: 1; border-radius: 0.9rem; overflow: hidden; cursor: pointer;
  background: var(--c-line); padding: 0; border: 0;
}
.diario-item img, .diario-item .ph { width: 100%; height: 100%; object-fit: cover; display: block; transition: transform .4s ease; }
.diario-item:hover img { transform: scale(1.04); }
.diario-item .play {
  position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%);
  width: 2.75rem; height: 2.75rem; border-radius: 999px; background: rgba(0,0,0,.55); color: #fff;
  display: flex; align-items: center; justify-content: center; font-size: 0.9rem;
}
.diario-item .cap {
  position: absolute; left: 0; right: 0; bottom: 0; padding: 1.5rem 0.6rem 0.5rem; text-align: left;
  background: linear-gradient(transparent, rgba(0,0,0,.65)); color: #fff;
  font-size: 0.7rem; font-weight: 700; letter-spacing: 0.05em; text-transform: uppercase;
}
/* Telefono: scheda più compatta (lo stato completo è nei dettagli) */
@media (max-width: 640px) {
  .scheda-tappa { padding: 0.6rem 0.75rem 0.55rem; }
  .scheda-tappa .td-stato { display: none; }
  .st-titolo { font-size: 0.98rem; margin-bottom: 0; }
  .st-numeri { margin-top: 0.35rem; font-size: 0.82rem; }
  .st-profilo { height: 1.7rem; margin-top: 0.35rem; }
  .st-azioni { margin-top: 0.45rem; }
  .st-foto { margin: -0.6rem -0.75rem 0; height: 4rem; }
  .st-freccia, .st-dettagli { padding: 0.45rem 0.75rem; }
}

/* Desktop: pannello compatto su due colonne (numeri, profilo, meteo e comuni a sinistra; giornate a destra) */
@media (min-width: 860px) {
  .tappa-dettaglio { padding: 1rem 1.4rem 0.9rem; }
  .td-foto-testa { margin: -1rem -1.4rem 0.6rem; }
  .td-foto-testa img { height: 8.5rem; }
  .td-foto-testa figcaption { position: absolute; right: 0.6rem; top: 0.5rem; padding: 0.1rem 0.5rem; border-radius: 999px; background: rgba(28,25,23,.78); color: #fff; }
  .td-corpo {
    display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); grid-template-rows: auto auto 1fr;
    column-gap: 2.25rem; margin-top: 0.9rem;
  }
  .td-numeri { grid-column: 1; grid-row: 1; margin-top: 0; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0.6rem 1rem; }
  .td-numeri dd { font-size: 1rem; }
  .td-profilo { grid-column: 1; grid-row: 2; margin-top: 0.9rem; }
  .td-grafico { height: 7rem; }
  .td-blocchi { grid-column: 1; grid-row: 3; align-self: start; margin-top: 0.9rem; gap: 0.6rem 1.25rem; grid-template-columns: 1fr; }
  .td-blocco p { font-size: 0.92rem; line-height: 1.5; }
  .td-giornate { grid-column: 2; grid-row: 1 / span 3; margin-top: 0; align-self: start; }
  .td-giornate li { grid-template-columns: 4.4rem minmax(0, 1fr) auto; column-gap: 0.6rem; padding: 0.4rem 0; font-size: 0.86rem; row-gap: 0.05rem; }
  .gg-n { grid-row: span 2; }
  .gg-dati { font-size: 0.8rem; text-align: right; white-space: nowrap; }
  .gg-comuni { grid-column: 2 / -1; font-size: 0.78rem; }
  .td-azioni { margin-top: 0.7rem; }
}
</style>
