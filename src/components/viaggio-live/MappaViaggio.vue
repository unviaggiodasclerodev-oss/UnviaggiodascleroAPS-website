<script setup lang="ts">
import { ref, watch, onMounted, onUnmounted } from 'vue'
import maplibregl, { type Map as MLMap, type Marker, type GeoJSONSource } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import type { Percorso, Posizione, ViaggioMedia } from '../../composables/useViaggioLive'
import { coordMedia, youtubeId } from '../../composables/useViaggioLive'
import { MONUMENTI } from './monumenti'

const props = defineProps<{
  percorso: Percorso | null
  posizione: Posizione | null
  /** indice sul percorso fino a cui la linea è "fatta" */
  indiceFatto: number
  media: ViaggioMedia[]
  dark: boolean
  /** traccia GPS reale recente [lng, lat] */
  traccia?: [number, number][]
  /** testo sotto "Michele" nel segnaposto, es. "aggiornata 5 min fa" */
  etichetta?: string
  /** true mentre Michele sta camminando: l'omino sulla mappa muove le gambe */
  inMovimento?: boolean
}>()
const emit = defineEmits<{ apriMedia: [gruppo: ViaggioMedia[], indice: number]; tappa: [id: number]; monumento: [id: string]; vista: [] }>()

const ACCENT = '#F05022'
const el = ref<HTMLDivElement | null>(null)
const pronta = ref(false)
const seguendo = ref(false)
// Gesti "cooperativi": la pagina scorre sempre.
// Computer: si trascina col mouse, zoom con Cmd/Ctrl + rotellina (la rotellina da sola scorre la pagina).
// Telefono: un dito scorre la pagina, due dita spostano e zoomano la mappa.
const desktop = window.matchMedia('(min-width: 768px) and (hover: hover) and (pointer: fine)').matches
// true quando l'utente ha scelto una vista (tappa, Segui Michele, esplorazione):
// in quel caso un ridimensionamento non deve rimettere tutta l'Italia.
let vistaScelta = false
// L'area consentita: l'Italia con un po' di margine (non si "perde" la mappa in Europa)
const LIMITI_ITALIA: [[number, number], [number, number]] = [[-1, 30], [27, 51.5]]
let map: MLMap | null = null
let markerMichele: Marker | null = null
let markerMedia: Marker[] = []
let markerMonumenti: Marker[] = []
let ro: ResizeObserver | null = null

// Fornitori della mappa in ordine di preferenza. Lo stile viene scaricato e scelto PRIMA di
// creare la mappa: se un servizio è irraggiungibile (ad-blocker, rete, servizio giù) si usa il
// successivo; in ultima istanza uno sfondo neutro, su cui percorso, tappe e Michele si vedono comunque.
const URL_STILI = {
  chiaro: ['https://tiles.openfreemap.org/styles/positron', 'https://basemaps.cartocdn.com/gl/positron-gl-style/style.json'],
  scuro: ['https://tiles.openfreemap.org/styles/dark', 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json'],
}
let fontTappe: string[] = ['Noto Sans Bold']

function sfondoNeutro(dark: boolean): maplibregl.StyleSpecification {
  return {
    version: 8,
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: {},
    layers: [{ id: 'sfondo', type: 'background', paint: { 'background-color': dark ? '#1C1917' : '#EEF0F2' } }],
  }
}

// Vista satellitare: foto Esri World Imagery, con sopra solo nomi e confini dello stile vettoriale.
const satellite = ref(localStorage.getItem('viaggio-live-vista') === 'satellite')
const SAT_ATTRIB = 'Immagini © Esri, Maxar, Earthstar Geographics'
function stileSatellite(base: maplibregl.StyleSpecification): maplibregl.StyleSpecification {
  const st = JSON.parse(JSON.stringify(base)) as maplibregl.StyleSpecification
  const tenuti = st.layers.filter(l => l.type === 'symbol' || (l.type === 'line' && /boundary|admin/i.test(l.id)))
  for (const l of tenuti) {
    if (l.type === 'symbol') {
      l.paint = { ...(l.paint ?? {}), 'text-color': '#ffffff', 'text-halo-color': 'rgba(0,0,0,0.75)', 'text-halo-width': 1.4 }
      // niente icone di strade/negozi sulle foto
      if (l.layout && 'icon-image' in l.layout) delete (l.layout as Record<string, unknown>)['icon-image']
    } else {
      l.paint = { ...(l.paint ?? {}), 'line-color': 'rgba(255,255,255,0.55)' }
    }
  }
  st.sources = {
    ...st.sources,
    satellite: {
      type: 'raster', tileSize: 256, maxzoom: 19, attribution: SAT_ATTRIB,
      tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
    },
  }
  st.layers = [
    { id: 'sfondo-sat', type: 'background', paint: { 'background-color': '#0B1A2A' } },
    { id: 'satellite', type: 'raster', source: 'satellite' },
    ...tenuti,
  ]
  return st
}
async function stileDaMostrare() {
  const base = await scegliStile(props.dark)
  return satellite.value ? stileSatellite(base) : base
}
/** Colori dei nostri layer: chiari su fondo scuro (tema scuro o foto satellitari) */
const suScuro = () => props.dark || satellite.value

async function scegliStile(dark: boolean): Promise<maplibregl.StyleSpecification> {
  for (const url of URL_STILI[dark ? 'scuro' : 'chiaro']) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(6000) })
      if (!r.ok) continue
      const st = (await r.json()) as maplibregl.StyleSpecification
      if (!st?.layers?.length) continue
      // Per i nomi delle tappe: un grassetto che lo stile mette davvero a disposizione
      const fonts = new Set<string>()
      for (const l of st.layers) {
        const tf = (l as { layout?: { 'text-font'?: unknown } }).layout?.['text-font']
        if (Array.isArray(tf)) tf.forEach(x => { if (typeof x === 'string') fonts.add(x) })
      }
      const lista = [...fonts].filter(x => !/italic/i.test(x))
      const scelto = lista.find(x => /bold/i.test(x)) ?? lista.find(x => /semibold|medium/i.test(x)) ?? lista[0]
      fontTappe = [scelto ?? 'Noto Sans Bold']
      return st
    } catch { /* irraggiungibile: si prova il successivo */ }
  }
  fontTappe = ['Noto Sans Bold']
  return sfondoNeutro(dark)
}

function lineaGeo(coords: [number, number][]) {
  return { type: 'Feature' as const, properties: {}, geometry: { type: 'LineString' as const, coordinates: coords } }
}

/** Etichette della mappa in italiano, senza ripetere i nomi delle tappe (li scriviamo già noi). */
function localizzaMappa() {
  if (!map) return
  const nomiTappe = props.percorso?.tappe.map(t => t.nome) ?? []
  for (const layer of map.getStyle().layers ?? []) {
    if (layer.type !== 'symbol' || !layer.layout || !('text-field' in layer.layout)) continue
    if (layer.id.startsWith('tappe') || layer.id.startsWith('percorso')) continue // i nostri layer
    map.setLayoutProperty(layer.id, 'text-field', ['coalesce', ['get', 'name:it'], ['get', 'name']])
    if (layer.id.startsWith('place') || layer.id.includes('city') || layer.id.includes('town') || layer.id.includes('village')) {
      const esclusi = ['!', ['in', ['coalesce', ['get', 'name:it'], ['get', 'name']], ['literal', nomiTappe]]]
      const f = map.getFilter(layer.id)
      map.setFilter(layer.id, (f ? ['all', f, esclusi] : esclusi) as maplibregl.FilterSpecification)
    }
  }
}

function aggiungiLayer() {
  if (!map || !props.percorso || map.getLayer('percorso-fatto')) return
  const p = props.percorso
  if (!map.getSource('percorso')) {
    map.addSource('percorso', { type: 'geojson', data: lineaGeo(p.coordinate) })
    map.addSource('fatto', { type: 'geojson', data: lineaGeo(p.coordinate.slice(0, Math.max(2, props.indiceFatto + 1))) })
    map.addSource('traccia', { type: 'geojson', data: lineaGeo(props.traccia ?? []) })
    map.addSource('tratto', { type: 'geojson', data: lineaGeo(trattoEvidenziato) })
    // Fine di ogni giornata di cammino (tranne quelle che coincidono con una tappa)
    const fineTappe = new Set(p.giornate.filter((g, i, a) => a[i + 1]?.tappa !== g.tappa).map(g => g.n))
    map.addSource('soste', {
      type: 'geojson',
      data: {
        type: 'FeatureCollection',
        features: p.giornate.filter(g => !fineTappe.has(g.n)).map(g => ({
          type: 'Feature', properties: { nome: g.nome, n: g.n },
          geometry: { type: 'Point', coordinates: [g.lng, g.lat] },
        })),
      },
    })
    map.addSource('tappe', {
      type: 'geojson',
      data: {
        type: 'FeatureCollection',
        features: p.tappe.map(t => ({
          type: 'Feature', properties: { nome: t.nome, id: t.id },
          geometry: { type: 'Point', coordinates: [t.lng, t.lat] },
        })),
      },
    })
  }
  // Alone bianco sotto la linea per staccarla dalla mappa
  map.addLayer({ id: 'percorso-alone', type: 'line', source: 'percorso',
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: { 'line-color': props.dark && !satellite.value ? '#000' : '#fff', 'line-width': ['interpolate', ['linear'], ['zoom'], 4, 4, 10, 8], 'line-opacity': satellite.value ? 0.85 : 0.7 } })
  // Tratto della tappa scelta: fascia arancione larga e tenue sotto la linea
  map.addLayer({ id: 'percorso-tratto', type: 'line', source: 'tratto',
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: { 'line-color': ACCENT, 'line-opacity': 0.28, 'line-blur': 2, 'line-width': ['interpolate', ['linear'], ['zoom'], 4, 8, 10, 13] } })
  // Percorso ancora da fare: tratteggiato
  map.addLayer({ id: 'percorso-da-fare', type: 'line', source: 'percorso',
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: { 'line-color': ACCENT, 'line-opacity': 0.45, 'line-width': ['interpolate', ['linear'], ['zoom'], 4, 2, 10, 4], 'line-dasharray': [1.5, 1.5] } })
  // Percorso già fatto: pieno
  map.addLayer({ id: 'percorso-fatto', type: 'line', source: 'fatto',
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: { 'line-color': ACCENT, 'line-width': ['interpolate', ['linear'], ['zoom'], 4, 3, 10, 6] } })
  // Traccia GPS reale (ultime 24 ore): scura e piena, sopra il percorso previsto
  map.addLayer({ id: 'percorso-traccia-alone', type: 'line', source: 'traccia',
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: { 'line-color': '#fff', 'line-width': ['interpolate', ['linear'], ['zoom'], 4, 5, 12, 9] } })
  map.addLayer({ id: 'percorso-traccia', type: 'line', source: 'traccia',
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: { 'line-color': '#A8300C', 'line-width': ['interpolate', ['linear'], ['zoom'], 4, 3, 12, 5] } })
  // Soste giornaliere: pallini piccoli da zoom 6,5, nome da zoom 8,5
  map.addLayer({ id: 'percorso-soste', type: 'circle', source: 'soste', minzoom: 6.5,
    paint: {
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 6.5, 2.5, 10, 4.5],
      'circle-color': suScuro() ? '#1C1917' : '#fff',
      'circle-stroke-color': ACCENT, 'circle-stroke-width': 1.5,
    } })
  map.addLayer({ id: 'percorso-soste-nomi', type: 'symbol', source: 'soste', minzoom: 8.5,
    layout: {
      'text-field': ['get', 'nome'], 'text-size': 11.5, 'text-offset': [0, 0.9], 'text-anchor': 'top',
      'text-font': fontTappe, 'text-optional': true,
    },
    paint: { 'text-color': suScuro() ? '#E7E5E4' : '#44403C', 'text-halo-color': suScuro() ? '#0A0A0A' : '#fff', 'text-halo-width': 1.5 } })
  map.addLayer({ id: 'tappe-punti', type: 'circle', source: 'tappe',
    paint: {
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 4, 4, 10, 7],
      'circle-color': suScuro() ? '#1C1917' : '#fff',
      'circle-stroke-color': ACCENT, 'circle-stroke-width': 2.5,
    } })
  map.addLayer({ id: 'tappe-nomi', type: 'symbol', source: 'tappe',
    layout: {
      'text-field': ['get', 'nome'], 'text-size': ['interpolate', ['linear'], ['zoom'], 4, 10, 10, 13],
      'text-offset': [0, 1.1], 'text-anchor': 'top', 'text-font': fontTappe,
      'text-optional': true,
    },
    paint: { 'text-color': suScuro() ? '#F5F5F4' : '#1C1917', 'text-halo-color': suScuro() ? '#0A0A0A' : '#fff', 'text-halo-width': 1.5 } })
}

function aggiornaFatto() {
  const src = map?.getSource('fatto') as GeoJSONSource | undefined
  if (!src || !props.percorso) return
  const coords = props.percorso.coordinate.slice(0, Math.max(2, props.indiceFatto + 1))
  // Prolunga fino a Michele solo se è davvero sul percorso (~5 km): se è altrove
  // (es. un tracciamento di prova) non si disegna una retta attraverso l'Italia.
  const p = props.posizione, ultimo = coords[coords.length - 1]
  if (p && Math.hypot(p.lng - ultimo[0], p.lat - ultimo[1]) < 0.05) coords.push([p.lng, p.lat])
  src.setData(lineaGeo(coords))
}

function aggiornaTraccia() {
  const src = map?.getSource('traccia') as GeoJSONSource | undefined
  src?.setData(lineaGeo(props.traccia ?? []))
}

// Segnaposto di Michele: un escursionista stilizzato (cappello, zaino, bastoncino) che cammina
// quando Michele si sta muovendo e guarda nella direzione di marcia.
const OMINO_SVG = `<svg class="corpo" viewBox="0 -7 40 63" aria-hidden="true">
  <g class="gamba gamba-b"><rect x="17.6" y="34" width="4.8" height="18" rx="2.2" fill="#D9A77F"/><rect x="16.8" y="32" width="6.4" height="8" rx="2" fill="#B9A77A"/><rect x="17" y="50.5" width="8.5" height="4.5" rx="1.8" fill="#2F2F2F"/></g>
  <g class="braccio braccio-b"><rect x="19" y="20" width="4" height="13" rx="2" fill="#C9956D"/></g>
  <rect x="5.5" y="15" width="10.5" height="19" rx="3.2" fill="#B3262E"/><rect x="6.5" y="12.5" width="8.5" height="5" rx="2.2" fill="#8F1D24"/><rect x="4.6" y="25" width="3" height="7" rx="1.2" fill="#8F1D24"/>
  <rect x="14" y="17.5" width="13" height="17.5" rx="4" fill="#2F6FD1"/><path d="M15.5 19.5 L21.5 29" stroke="#8F1D24" stroke-width="2" stroke-linecap="round"/>
  <g class="gamba gamba-a"><rect x="17.6" y="34" width="4.8" height="18" rx="2.2" fill="#E3B48C"/><rect x="16.8" y="32" width="6.4" height="8" rx="2" fill="#C8B88A"/><rect x="17" y="50.5" width="8.5" height="4.5" rx="1.8" fill="#3B3B3B"/></g>
  <rect x="18.2" y="13" width="5" height="6" rx="2" fill="#E3B48C"/>
  <g class="braccio braccio-a"><line x1="23" y1="32" x2="29" y2="55" stroke="#5A5A5A" stroke-width="1.3" stroke-linecap="round"/><rect x="19" y="20" width="4" height="13" rx="2" fill="#E3B48C"/><rect x="18.4" y="18.5" width="5.2" height="5.5" rx="2" fill="#2F6FD1"/></g>
  <circle cx="21" cy="6" r="8" fill="#E3B48C"/><circle cx="25.6" cy="5.2" r="1" fill="#3B3B3B"/>
  <path d="M23.5 9.6 Q25.5 10.8 27.2 9.4" stroke="#8A5A3C" stroke-width="0.9" fill="none" stroke-linecap="round"/>
  <path d="M12.6 3 Q13 -5.5 21 -5.5 Q29 -5.5 29.4 3 Z" fill="#6B7A3A"/><rect x="10" y="1.6" width="22" height="2.6" rx="1.3" fill="#56632E"/>
</svg>`
let ultimaLng: number | null = null
function aggiornaMichele() {
  if (!map || !props.posizione) return
  const ll: [number, number] = [props.posizione.lng, props.posizione.lat]
  if (!markerMichele) {
    const d = document.createElement('div')
    d.className = 'michele-marker'
    d.innerHTML =
      '<span class="pulse"></span><span class="ombra"></span>' + OMINO_SVG +
      '<span class="tag"><strong>Michele</strong><small></small></span>'
    markerMichele = new maplibregl.Marker({ element: d, anchor: 'bottom' }).setLngLat(ll).addTo(map)
  } else {
    muoviMichele(ll)
  }
  const d = markerMichele.getElement()
  // Direzione: dallo spostamento rispetto alla posizione precedente, o dalla traccia recente
  let verso = 0
  if (ultimaLng != null && Math.abs(ll[0] - ultimaLng) > 1e-5) verso = ll[0] - ultimaLng
  else if ((props.traccia?.length ?? 0) > 1) {
    const t = props.traccia!, a = t[Math.max(0, t.length - 6)], b = t[t.length - 1]
    if (Math.abs(b[0] - a[0]) > 1e-5) verso = b[0] - a[0]
  }
  if (verso) d.classList.toggle('indietro', verso < 0)
  ultimaLng = ll[0]
  d.classList.toggle('stimata', props.posizione.stimata)
  d.classList.toggle('cammina', !!props.inMovimento || animMichele !== 0)
  // "aggiornata" si nasconde da telefono: resta "Valdobbiadene · 3 dic, 16:28"
  const sm = d.querySelector('small')!
  const [prima, dopo] = (props.etichetta ?? '').split('aggiornata ')
  sm.replaceChildren(prima ?? '')
  if (dopo != null) { const a = document.createElement('span'); a.className = 'agg'; a.textContent = 'aggiornata '; sm.append(a, dopo) }
  evitaChipsPresto()
  d.setAttribute('aria-label', `Posizione di Michele${props.etichetta ? ', ' + props.etichetta : ''}`)
  // Non interrompere un'animazione in corso (es. lo zoom di "Segui Michele")
  if (seguendo.value && !map.isMoving() && !animMichele) map.jumpTo({ center: ll })
}

/** Se l'etichetta di Michele finisce sotto una chip della mappa (es. "Si parte il…"), passa sotto l'omino */
function evitaChips() {
  const d = markerMichele?.getElement()
  const tag = d?.querySelector('.tag') as HTMLElement | null
  const chips = (el.value?.closest('section') ?? document).querySelectorAll<HTMLElement>('[data-evita-etichetta]')
  if (!d || !tag || !chips?.length) return
  d.classList.remove('tag-sotto')
  const r = tag.getBoundingClientRect()
  const tocca = [...chips].some(c => {
    const q = c.getBoundingClientRect()
    return r.left < q.right + 4 && r.right > q.left - 4 && r.top < q.bottom + 4 && r.bottom > q.top - 4
  })
  d.classList.toggle('tag-sotto', tocca)
}
let rafChips = 0
const evitaChipsPresto = () => { if (!rafChips) rafChips = requestAnimationFrame(() => { rafChips = 0; evitaChips() }) }

/** L'omino non salta da un punto all'altro: cammina fino alla nuova posizione (con le gambe che si muovono).
 *  Un solo requestAnimationFrame che sposta il marker; se arriva un'altra posizione riparte da dove si trova. */
let animMichele = 0
let ultimoAggiornamento = 0
const riduciMovimento = window.matchMedia('(prefers-reduced-motion: reduce)')
function muoviMichele(a: [number, number]) {
  if (!map || !markerMichele) return
  cancelAnimationFrame(animMichele)
  animMichele = 0
  // aggiornamenti fitti (la demo li manda a ogni fotogramma): sono già fluidi, si segue la posizione e basta
  const ora = performance.now(), fitti = ora - ultimoAggiornamento < 500
  ultimoAggiornamento = ora
  if (fitti) { markerMichele.setLngLat(a); return }
  const da = markerMichele.getLngLat()
  const p0 = map.project(da), p1 = map.project(a)
  const px = Math.hypot(p1.x - p0.x, p1.y - p0.y)
  const km = Math.hypot((a[0] - da.lng) * 111 * Math.cos(a[1] * Math.PI / 180), (a[1] - da.lat) * 111)
  // salti grandi (o movimento ridotto) senza animazione; altrimenti 0,6–2,4 s secondo la distanza a schermo
  if (riduciMovimento.matches || km > 40 || px < 0.5) { markerMichele.setLngLat(a); return }
  const durata = Math.min(2400, Math.max(600, px * 12))
  const t0 = performance.now()
  const d = markerMichele.getElement()
  d.classList.add('cammina')
  const passo = (t: number) => {
    if (!map || !markerMichele) return
    const k = Math.min(1, (t - t0) / durata)
    const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2
    const ll: [number, number] = [da.lng + (a[0] - da.lng) * e, da.lat + (a[1] - da.lat) * e]
    markerMichele.setLngLat(ll)
    if (seguendo.value && !map.isMoving()) map.jumpTo({ center: ll })
    if (k < 1) animMichele = requestAnimationFrame(passo)
    else { animMichele = 0; d.classList.toggle('cammina', !!props.inMovimento) }
  }
  animMichele = requestAnimationFrame(passo)
}

/** Monumenti lungo il percorso: miniature illustrate, sotto l'omino (che ci passa davanti) */
function aggiungiMonumenti() {
  if (!map || markerMonumenti.length) return
  for (const m of MONUMENTI) {
    const b = document.createElement('button')
    b.type = 'button'
    b.className = 'monumento-marker'
    b.setAttribute('aria-label', `${m.nome}, ${m.citta}: apri i dettagli`)
    b.title = m.nome
    b.innerHTML = m.svg
    b.addEventListener('click', e => { e.stopPropagation(); emit('monumento', m.id) })
    markerMonumenti.push(new maplibregl.Marker({ element: b, anchor: 'bottom', offset: [0, -4] }).setLngLat([m.lng, m.lat]).addTo(map))
  }
  mostraMonumenti()
}
/** i siti minori compaiono solo avvicinando la mappa: sull'Italia intera restano i più famosi */
function mostraMonumenti() {
  if (!map) return
  const z = map.getZoom()
  markerMonumenti.forEach((mk, i) => {
    const via = z < (MONUMENTI[i].zoomMin ?? 0)
    const e = mk.getElement()
    if (e.classList.contains('nascosto') === via) return
    e.classList.toggle('nascosto', via)
    e.tabIndex = via ? -1 : 0
    e.setAttribute('aria-hidden', String(via))
  })
}
/** posizione a schermo di un monumento (per la scheda): la punta della miniatura */
function proiettaMonumento(id: string) {
  const i = MONUMENTI.findIndex(x => x.id === id)
  const pr = i >= 0 ? proietta(MONUMENTI[i].lng, MONUMENTI[i].lat) : null
  const alto = markerMonumenti[i]?.getElement().offsetHeight ?? 0
  return pr && { ...pr, y: pr.y - 4 - alto * 0.85 }
}

function aggiornaMedia() {
  markerMedia.forEach(m => m.remove())
  markerMedia = []
  if (!map || !props.percorso) return
  // Raggruppa i media nello stesso punto (stessa tappa / coordinate vicine)
  const gruppi = new Map<string, { ll: [number, number]; items: ViaggioMedia[] }>()
  for (const m of props.media) {
    const ll = coordMedia(m, props.percorso.tappe)
    if (!ll) continue
    const key = `${ll[0].toFixed(3)},${ll[1].toFixed(3)}`
    if (!gruppi.has(key)) gruppi.set(key, { ll, items: [] })
    gruppi.get(key)!.items.push(m)
  }
  for (const { ll, items } of gruppi.values()) {
    const first = items[0]
    const thumb = first.thumb_url
      ?? (first.tipo === 'foto' ? first.url : first.tipo === 'youtube' && youtubeId(first.url) ? `https://i.ytimg.com/vi/${youtubeId(first.url)}/mqdefault.jpg` : null)
    const b = document.createElement('button')
    b.type = 'button'
    b.className = 'media-marker'
    b.setAttribute('aria-label', `Apri ${items.length} contenut${items.length === 1 ? 'o' : 'i'}`)
    const add = (tag: string, cls: string, text = '') => {
      const e = document.createElement(tag); e.className = cls; if (text) e.textContent = text; b.appendChild(e); return e
    }
    if (thumb) { const img = add('img', '') as HTMLImageElement; img.src = thumb; img.alt = ''; img.loading = 'lazy' }
    else add('span', 'ph')
    if (first.tipo !== 'foto') add('span', 'play', '▶')
    if (items.length > 1) add('span', 'count', String(items.length))
    b.addEventListener('click', e => { e.stopPropagation(); emit('apriMedia', items, 0) })
    markerMedia.push(new maplibregl.Marker({ element: b, anchor: 'bottom' }).setLngLat(ll).addTo(map))
  }
}

function inquadraTutto(animato = true) {
  if (!map || !props.percorso) return
  seguendo.value = false
  vistaScelta = false
  const b = new maplibregl.LngLatBounds()
  props.percorso.coordinate.forEach(c => b.extend(c))
  const stretto = (el.value?.clientWidth ?? 1000) < 640
  map.fitBounds(b, {
    padding: stretto ? { top: 56, bottom: 64, left: 34, right: 58 } : { top: 64, bottom: 80, left: 36, right: 36 },
    duration: animato ? 800 : 0,
  })
}

function seguiMichele() {
  if (!map || !props.posizione) return
  seguendo.value = true
  vistaScelta = true
  map.flyTo({ center: [props.posizione.lng, props.posizione.lat], zoom: 11, duration: 1200 })
}

function vaiA(lng: number, lat: number, zoom = 11) {
  seguendo.value = false
  vistaScelta = true
  map?.flyTo({ center: [lng, lat], zoom, duration: 1200 })
}
/** Inquadra un insieme di punti (es. la traccia di un giorno del diario).
 *  extra: spazio in più da lasciare libero (es. una scheda sopra la mappa) */
function inquadraPunti(coords: [number, number][], extra: { top?: number; bottom?: number; left?: number } = {}) {
  if (!map || !coords.length) return
  vistaScelta = true
  seguendo.value = false
  const b = new maplibregl.LngLatBounds(coords[0], coords[0])
  for (const c of coords) b.extend(c)
  const mobile = el.value!.clientWidth < 640
  const base = mobile ? { top: 90, bottom: 80, left: 30, right: 60 } : { top: 80, bottom: 80, left: 80, right: 80 }
  map.fitBounds(b, {
    padding: { ...base, top: base.top + (extra.top ?? 0), bottom: base.bottom + (extra.bottom ?? 0), left: base.left + (extra.left ?? 0) },
    maxZoom: 15, duration: 900,
  })
}
/** Evidenzia il tratto di una tappa (null = nessuno) e lo inquadra */
let trattoEvidenziato: [number, number][] = []
function evidenziaTratto(coords: [number, number][] | null, inquadra = true) {
  trattoEvidenziato = coords ?? []
  ;(map?.getSource('tratto') as GeoJSONSource | undefined)?.setData(lineaGeo(trattoEvidenziato))
  if (inquadra && coords && coords.length > 1) inquadraPunti(coords)
}
/** Posizione sullo schermo (px dentro la mappa) di un punto */
function proietta(lng: number, lat: number) {
  if (!map) return null
  const p = map.project([lng, lat])
  return { x: p.x, y: p.y, w: el.value?.clientWidth ?? 0, h: el.value?.clientHeight ?? 0 }
}
/** Sposta la mappa di qualche pixel (per far stare una scheda accanto a un punto) */
function spostaDi(dx: number, dy: number) {
  if (!map || (!dx && !dy)) return
  vistaScelta = true
  seguendo.value = false
  map.panBy([dx, dy], { duration: 450 })
}
defineExpose({ vaiA, inquadraTutto, seguiMichele, inquadraPunti, evidenziaTratto, proietta, proiettaMonumento, spostaDi })

let smontato = false
onMounted(async () => {
  const stileIniziale = await stileDaMostrare()
  if (smontato || !el.value) return
  map = new maplibregl.Map({
    container: el.value,
    style: stileIniziale,
    center: [12.5, 42.5],
    zoom: 4.6,
    attributionControl: { compact: true },
    cooperativeGestures: true,
    locale: {
      'CooperativeGesturesHandler.WindowsHelpText': 'Tieni premuto Ctrl e usa la rotellina per zoomare',
      'CooperativeGesturesHandler.MacHelpText': 'Tieni premuto ⌘ e usa la rotellina per zoomare',
      'CooperativeGesturesHandler.MobileHelpText': 'Usa due dita per spostare la mappa',
    },
    dragRotate: false,
    pitchWithRotate: false,
    maxBounds: LIMITI_ITALIA,
    touchPitch: false,
    keyboard: desktop,
  })
  map.touchZoomRotate.disableRotation()
  if (import.meta.env.DEV) (window as unknown as { __mappa: MLMap }).__mappa = map // per i test locali
  // Omino proporzionato alla mappa: piccolo sull'Italia intera, a grandezza piena da vicino
  const scalaOmino = () => {
    const z = map!.getZoom()
    el.value?.style.setProperty('--omino-s', String(Math.min(1, Math.max(0.45, 0.45 + (z - 5) * 0.11)).toFixed(3)))
  }
  map.on('zoom', scalaOmino)
  map.on('zoom', mostraMonumenti)
  scalaOmino()
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right')
  map.on('dragstart', () => { seguendo.value = false; vistaScelta = true })
  map.on('move', () => { emit('vista'); evitaChipsPresto() })
  window.addEventListener('resize', evitaChipsPresto)
  map.on('zoomstart', e => { if ((e as { originalEvent?: unknown }).originalEvent) vistaScelta = true })
  // La mappa si ridimensiona da sola solo col resize della finestra: qui seguiamo il contenitore
  // (cambia quando si chiude la fascia "Sostieni" o ruota il telefono).
  ro = new ResizeObserver(() => {
    map?.resize()
    if (pronta.value && !vistaScelta) inquadraTutto(false)
  })
  ro.observe(el.value!)
  map.on('style.load', () => {
    localizzaMappa()
    aggiungiLayer()
    aggiornaFatto()
    aggiornaTraccia()
    aggiornaMichele()
    aggiornaMedia()
    aggiungiMonumenti()
    if (!pronta.value) { pronta.value = true; inquadraTutto(false) }
  })
  map.on('click', 'tappe-punti', e => {
    const f = e.features?.[0]
    const c = (f?.geometry as { coordinates?: number[] } | undefined)?.coordinates
    const id = Number((f?.properties as { id?: number } | undefined)?.id)
    if (id) emit('tappa', id)
    else if (c) vaiA(c[0], c[1], 10)
  })
  map.on('mouseenter', 'tappe-punti', () => { map!.getCanvas().style.cursor = 'pointer' })
  map.on('mouseleave', 'tappe-punti', () => { map!.getCanvas().style.cursor = '' })
})
onUnmounted(() => { window.removeEventListener('resize', evitaChipsPresto); cancelAnimationFrame(rafChips); smontato = true; cancelAnimationFrame(animMichele); ro?.disconnect(); map?.remove(); map = null; markerMichele = null; markerMonumenti = [] })

// Il percorso può arrivare prima o dopo lo stile della mappa: in entrambi i casi va disegnato.
watch(() => props.percorso, () => {
  if (!map) return
  const disegna = () => { localizzaMappa(); aggiungiLayer(); aggiornaFatto(); inquadraTutto(false); aggiornaMedia() }
  if (map.isStyleLoaded()) disegna()
  else map.once('idle', disegna)
})
watch(() => props.indiceFatto, aggiornaFatto)
watch(() => props.traccia, aggiornaTraccia)
watch(() => [props.etichetta, props.inMovimento], aggiornaMichele)
watch(() => props.posizione, () => { aggiornaMichele(); aggiornaFatto() })
watch(() => [props.media, props.percorso] as const, aggiornaMedia)
let richiestaStile = 0
watch([() => props.dark, satellite], async () => {
  localStorage.setItem('viaggio-live-vista', satellite.value ? 'satellite' : 'mappa')
  const n = ++richiestaStile
  const st = await stileDaMostrare()
  if (map && n === richiestaStile) map.setStyle(st, { diff: false })
})
watch(pronta, ok => { if (ok) { aggiornaMichele(); aggiornaMedia() } })
</script>

<template>
  <div class="mappa-wrap">
    <div ref="el" class="mappa" />
    <!-- Comandi compatti, in colonna sotto lo zoom -->
    <div class="mappa-comandi">
      <button type="button" :class="['icona', seguendo && 'attiva']" @click="seguiMichele" :disabled="!posizione"
        title="Segui Michele" aria-label="Segui Michele" :aria-pressed="seguendo">
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.6" class="pieno"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/></svg>
      </button>
      <button type="button" class="icona" @click="inquadraTutto()" title="Tutto il percorso" aria-label="Mostra tutto il percorso">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>
      </button>
      <button type="button" :class="['icona', satellite && 'attiva']" @click="satellite = !satellite"
        :title="satellite ? 'Vista mappa' : 'Vista satellite'" :aria-label="satellite ? 'Passa alla vista mappa' : 'Passa alla vista satellite'" :aria-pressed="satellite">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 2.5 8 12 13l9.5-5L12 3Z"/><path d="m2.5 12.5 9.5 5 9.5-5"/><path d="m2.5 17 9.5 5 9.5-5"/></svg>
      </button>
    </div>
  </div>
</template>

<style scoped>
.mappa-wrap { position: relative; width: 100%; height: 100%; }
/* Desktop: niente riquadro scuro "usa ⌘ + rotellina" mentre si scorre la pagina sopra la mappa
   (lo zoom con ⌘/Ctrl + rotellina continua a funzionare) */
:deep(.maplibregl-cooperative-gesture-screen) { display: none !important; }
.mappa { position: absolute; inset: 0; }
/* Comandi: stessa colonna e stesso aspetto dei pulsanti dello zoom */
.mappa-comandi {
  position: absolute; top: 78px; right: 10px; z-index: 2;
  display: flex; flex-direction: column; border-radius: 4px; overflow: hidden;
  background: #fff; box-shadow: 0 0 0 2px rgba(0,0,0,.1);
}
.icona {
  width: 29px; height: 29px; display: flex; align-items: center; justify-content: center;
  color: #1C1917; cursor: pointer; transition: background .2s ease, color .2s ease;
}
.icona + .icona { border-top: 1px solid #ddd; }
.icona:hover { background: #f2f2f2; }
.icona svg { width: 17px; height: 17px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.icona svg .pieno { fill: currentColor; stroke: none; }
.icona.attiva, .icona.attiva:hover { background: var(--accent-bg); color: #fff; }
.icona:disabled { opacity: .45; cursor: default; }
/* Telefono: un dito sulla mappa fa scorrere la pagina. Invece del riquadro scuro di MapLibre,
   un piccolo avviso in basso "Usa due dita per spostare la mappa". */
@media (hover: none), (pointer: coarse) {
  :deep(.maplibregl-cooperative-gesture-screen) {
    display: flex !important; align-items: flex-end; justify-content: center;
    background: transparent; padding: 0 0 2.6rem; pointer-events: none;
  }
  :deep(.maplibregl-cooperative-gesture-screen .maplibregl-mobile-message) {
    background: rgba(28,25,23,.85); color: #fff; font-size: 0.8rem; font-weight: 600;
    padding: 0.45rem 0.9rem; border-radius: 999px; box-shadow: 0 4px 14px rgba(0,0,0,.2);
  }
}

/* L'omino è in proporzione con la mappa: --omino-s (0,45–1) cresce con lo zoom */
:deep(.michele-marker) {
  position: relative; width: calc(34px * var(--omino-s, 1)); height: calc(54px * var(--omino-s, 1));
  z-index: 10; pointer-events: none;
}
:deep(.michele-marker .corpo) {
  position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible;
  filter: drop-shadow(0 0 1.5px #fff) drop-shadow(0 0 1px #fff) drop-shadow(0 3px 4px rgba(0,0,0,.35));
}
:deep(.michele-marker.indietro .corpo) { transform: scaleX(-1); }
:deep(.michele-marker .gamba) { transform-box: view-box; transform-origin: 20px 35px; }
:deep(.michele-marker .braccio) { transform-box: view-box; transform-origin: 21px 21px; }
:deep(.michele-marker.cammina .corpo) { animation: omino-bob .6s ease-in-out infinite; }
:deep(.michele-marker.cammina.indietro .corpo) { animation-name: omino-bob-indietro; }
:deep(.michele-marker.cammina .gamba-a), :deep(.michele-marker.cammina .braccio-b) { animation: omino-passo .6s ease-in-out infinite alternate; }
:deep(.michele-marker.cammina .gamba-b), :deep(.michele-marker.cammina .braccio-a) { animation: omino-passo .6s ease-in-out infinite alternate-reverse; }
/* ai piedi: ombra e alone pulsante arancione (il "live") */
:deep(.michele-marker .ombra) {
  position: absolute; left: 50%; bottom: calc(-3px * var(--omino-s, 1)); width: calc(26px * var(--omino-s, 1)); height: calc(8px * var(--omino-s, 1)); transform: translateX(-50%);
  border-radius: 50%; background: rgba(240,80,34,.55); box-shadow: 0 0 0 2px #fff;
}
:deep(.michele-marker .pulse) {
  position: absolute; left: 50%; bottom: calc(-15px * var(--omino-s, 1)); width: calc(60px * var(--omino-s, 1)); height: calc(32px * var(--omino-s, 1)); margin-left: calc(-30px * var(--omino-s, 1));
  border-radius: 50%; background: rgba(240,80,34,.4);
  animation: michele-pulse 1.8s ease-out infinite;
}
/* Etichetta sopra l'omino: "Michele · aggiornata 5 min fa" */
:deep(.michele-marker .tag) {
  position: absolute; bottom: calc(100% + 10px); left: 50%; transform: translateX(-50%);
  display: flex; flex-direction: column; align-items: center; white-space: nowrap;
  background: #1C1917; color: #fff; border-radius: 10px; padding: 5px 10px 6px;
  box-shadow: 0 6px 16px rgba(0,0,0,.3); line-height: 1.15;
}
:deep(.michele-marker .tag::after) {
  content: ''; position: absolute; top: 100%; left: 50%; transform: translateX(-50%);
  border: 6px solid transparent; border-top-color: #1C1917;
}
:deep(.michele-marker .tag strong) { font-size: 13px; font-weight: 800; letter-spacing: .02em; }
:deep(.michele-marker .tag small) { font-size: 10.5px; color: rgba(255,255,255,.7); font-weight: 600; }
:deep(.michele-marker .tag small:empty) { display: none; }
:deep(.michele-marker.tag-sotto .tag) { bottom: auto; top: calc(100% + 18px); }
:deep(.michele-marker.tag-sotto .tag::after) { top: auto; bottom: 100%; border-top-color: transparent; border-bottom-color: #1C1917; }
/* Da telefono l'etichetta è compatta: non copre le altre chips della mappa */
@media (max-width: 640px) {
  :deep(.michele-marker .tag) { bottom: calc(100% + 7px); padding: 3px 8px 4px; border-radius: 8px; line-height: 1.1; }
  :deep(.michele-marker .tag::after) { border-width: 5px; }
  :deep(.michele-marker .tag strong) { font-size: 11px; }
  :deep(.michele-marker .tag .agg) { display: none; }
  :deep(.michele-marker .tag small) { font-size: 9.5px; max-width: 10rem; overflow: hidden; text-overflow: ellipsis; color: rgba(255,255,255,.82); }
}
/* Posizione solo stimata (nessun GPS): niente "live" */
:deep(.michele-marker.stimata .pulse) { animation: none; opacity: 0; }
:deep(.michele-marker.stimata .ombra) { background: rgba(0,0,0,.18); }
@keyframes michele-pulse {
  0% { transform: scale(.4); opacity: 1; }
  100% { transform: scale(1.3); opacity: 0; }
}
@keyframes omino-passo { from { transform: rotate(24deg); } to { transform: rotate(-24deg); } }
@keyframes omino-bob { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-1.5px); } }
@keyframes omino-bob-indietro { 0%, 100% { transform: scaleX(-1) translateY(0); } 50% { transform: scaleX(-1) translateY(-1.5px); } }
@media (prefers-reduced-motion: reduce) {
  :deep(.michele-marker .corpo), :deep(.michele-marker .gamba), :deep(.michele-marker .braccio) { animation: none !important; }
}

:deep(.monumento-marker) {
  /* proporzionato alla mappa come l'omino, ma mai troppo piccolo da toccare */
  z-index: 1; display: block; padding: 0; border: 0; background: none; cursor: pointer;
  width: calc(46px * (0.3 + var(--omino-s, 1) * 0.7)); height: calc(54px * (0.3 + var(--omino-s, 1) * 0.7));
}
:deep(.monumento-marker.nascosto) { visibility: hidden; pointer-events: none; }
:deep(.monumento-marker svg) {
  width: 100%; height: 100%; display: block; overflow: visible;
  transform-origin: 50% 100%; transition: transform .18s ease;
  /* bordino chiaro tutto intorno: la miniatura si stacca dalla mappa (chiara, scura o satellite) */
  filter: drop-shadow(1px 0 0 rgba(255,255,255,.85)) drop-shadow(-1px 0 0 rgba(255,255,255,.85)) drop-shadow(0 -1px 0 rgba(255,255,255,.85)) drop-shadow(0 1px 0 rgba(255,255,255,.85));
}
:deep(.monumento-marker:hover svg), :deep(.monumento-marker.scelto svg) { transform: translateY(-3px) scale(1.12); }
:deep(.monumento-marker:focus-visible) { outline: 3px solid #F05022; outline-offset: 2px; border-radius: 8px; }
@media (prefers-reduced-motion: reduce) { :deep(.monumento-marker svg) { transition: none; } }
:deep(.media-marker) {
  position: relative; width: 44px; height: 44px; padding: 0; cursor: pointer;
  border-radius: 12px; border: 3px solid #fff; background: #E7E5E4; overflow: visible;
  box-shadow: 0 4px 14px rgba(0,0,0,.25); transition: transform .15s ease;
}
:deep(.media-marker:hover) { transform: scale(1.08); }
:deep(.media-marker img), :deep(.media-marker .ph) { width: 100%; height: 100%; object-fit: cover; border-radius: 9px; display: block; }
:deep(.media-marker .play) {
  position: absolute; inset: 0; display: flex; align-items: center; justify-content: center;
  color: #fff; font-size: 14px; text-shadow: 0 1px 4px rgba(0,0,0,.6);
}
:deep(.media-marker .count) {
  position: absolute; top: -8px; right: -8px; min-width: 20px; height: 20px; padding: 0 5px;
  border-radius: 999px; background: var(--accent-bg); color: #fff; font-size: 11px; font-weight: 700;
  display: flex; align-items: center; justify-content: center; border: 2px solid #fff;
}
:deep(.maplibregl-ctrl-attrib) { font-size: 10px; }
</style>
