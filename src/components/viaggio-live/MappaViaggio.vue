<script setup lang="ts">
import { ref, watch, onMounted, onUnmounted, computed } from 'vue'
import maplibregl, { type Map as MLMap, type Marker, type GeoJSONSource } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import type { Percorso, Posizione, ViaggioMedia } from '../../composables/useViaggioLive'
import { coordMedia, youtubeId } from '../../composables/useViaggioLive'

const props = defineProps<{
  percorso: Percorso | null
  posizione: Posizione | null
  /** indice sul percorso fino a cui la linea è "fatta" */
  indiceFatto: number
  media: ViaggioMedia[]
  dark: boolean
}>()
const emit = defineEmits<{ apriMedia: [gruppo: ViaggioMedia[], indice: number] }>()

const ACCENT = '#F05022'
const el = ref<HTMLDivElement | null>(null)
const pronta = ref(false)
const seguendo = ref(false)
// Bloccata di default: trascinare con il dito (o la rotella) fa scorrere la pagina, non la mappa.
// Zoom +/−, "Segui Michele", tocchi su tappe e foto funzionano comunque.
const esplora = ref(false)
// true quando l'utente ha scelto una vista (tappa, Segui Michele, esplorazione):
// in quel caso un ridimensionamento non deve rimettere tutta l'Italia.
let vistaScelta = false
// L'area consentita: l'Italia con un po' di margine (non si "perde" la mappa in Europa)
const LIMITI_ITALIA: [[number, number], [number, number]] = [[-1, 30], [27, 51.5]]
let map: MLMap | null = null
let markerMichele: Marker | null = null
let markerMedia: Marker[] = []
let ro: ResizeObserver | null = null

const stile = computed(() => `https://tiles.openfreemap.org/styles/${props.dark ? 'dark' : 'positron'}`)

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
    paint: { 'line-color': props.dark ? '#000' : '#fff', 'line-width': ['interpolate', ['linear'], ['zoom'], 4, 4, 10, 8], 'line-opacity': 0.7 } })
  // Percorso ancora da fare: tratteggiato
  map.addLayer({ id: 'percorso-da-fare', type: 'line', source: 'percorso',
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: { 'line-color': ACCENT, 'line-opacity': 0.45, 'line-width': ['interpolate', ['linear'], ['zoom'], 4, 2, 10, 4], 'line-dasharray': [1.5, 1.5] } })
  // Percorso già fatto: pieno
  map.addLayer({ id: 'percorso-fatto', type: 'line', source: 'fatto',
    layout: { 'line-join': 'round', 'line-cap': 'round' },
    paint: { 'line-color': ACCENT, 'line-width': ['interpolate', ['linear'], ['zoom'], 4, 3, 10, 6] } })
  map.addLayer({ id: 'tappe-punti', type: 'circle', source: 'tappe',
    paint: {
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 4, 4, 10, 7],
      'circle-color': props.dark ? '#1C1917' : '#fff',
      'circle-stroke-color': ACCENT, 'circle-stroke-width': 2.5,
    } })
  map.addLayer({ id: 'tappe-nomi', type: 'symbol', source: 'tappe',
    layout: {
      'text-field': ['get', 'nome'], 'text-size': ['interpolate', ['linear'], ['zoom'], 4, 10, 10, 13],
      'text-offset': [0, 1.1], 'text-anchor': 'top', 'text-font': ['Noto Sans Bold'],
      'text-optional': true,
    },
    paint: { 'text-color': props.dark ? '#F5F5F4' : '#1C1917', 'text-halo-color': props.dark ? '#0A0A0A' : '#fff', 'text-halo-width': 1.5 } })
}

function aggiornaFatto() {
  const src = map?.getSource('fatto') as GeoJSONSource | undefined
  if (!src || !props.percorso) return
  const coords = props.percorso.coordinate.slice(0, Math.max(2, props.indiceFatto + 1))
  if (props.posizione) coords.push([props.posizione.lng, props.posizione.lat])
  src.setData(lineaGeo(coords))
}

function aggiornaMichele() {
  if (!map || !props.posizione) return
  const ll: [number, number] = [props.posizione.lng, props.posizione.lat]
  if (!markerMichele) {
    const d = document.createElement('div')
    d.className = 'michele-marker'
    d.innerHTML = '<span class="pulse"></span><span class="dot"><span class="core"></span></span>'
    d.setAttribute('aria-label', 'Posizione di Michele')
    markerMichele = new maplibregl.Marker({ element: d }).setLngLat(ll).addTo(map)
  } else {
    markerMichele.setLngLat(ll)
  }
  // Non interrompere un'animazione in corso (es. lo zoom di "Segui Michele")
  if (seguendo.value && !map.isMoving()) map.jumpTo({ center: ll })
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
defineExpose({ vaiA, inquadraTutto, seguiMichele })

onMounted(() => {
  map = new maplibregl.Map({
    container: el.value!,
    style: stile.value,
    center: [12.5, 42.5],
    zoom: 4.6,
    attributionControl: { compact: true },
    cooperativeGestures: false,
    dragRotate: false,
    pitchWithRotate: false,
    maxBounds: LIMITI_ITALIA,
    dragPan: false,
    scrollZoom: false,
    touchZoomRotate: false,
    doubleClickZoom: false,
    keyboard: false,
  })
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right')
  map.on('dragstart', () => { seguendo.value = false; vistaScelta = true })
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
    if (!pronta.value) { pronta.value = true; inquadraTutto(false) }
  })
  map.on('click', 'tappe-punti', e => {
    const f = e.features?.[0]
    const c = (f?.geometry as { coordinates?: number[] } | undefined)?.coordinates
    if (c) vaiA(c[0], c[1], 10)
  })
  map.on('mouseenter', 'tappe-punti', () => { map!.getCanvas().style.cursor = 'pointer' })
  map.on('mouseleave', 'tappe-punti', () => { map!.getCanvas().style.cursor = '' })
})
onUnmounted(() => { ro?.disconnect(); map?.remove(); map = null; markerMichele = null })

// Il percorso può arrivare prima o dopo lo stile della mappa: in entrambi i casi va disegnato.
watch(() => props.percorso, () => {
  if (!map) return
  const disegna = () => { localizzaMappa(); aggiungiLayer(); aggiornaFatto(); inquadraTutto(false); aggiornaMedia() }
  if (map.isStyleLoaded()) disegna()
  else map.once('idle', disegna)
})
watch(() => props.indiceFatto, aggiornaFatto)
watch(() => props.posizione, () => { aggiornaMichele(); aggiornaFatto() })
watch(() => [props.media, props.percorso] as const, aggiornaMedia)
watch(stile, s => map?.setStyle(s))
watch(esplora, on => {
  if (!map) return
  for (const h of [map.dragPan, map.scrollZoom, map.doubleClickZoom, map.keyboard]) (on ? h.enable() : h.disable())
  if (on) { map.touchZoomRotate.enable(); map.touchZoomRotate.disableRotation() } else map.touchZoomRotate.disable()
})
watch(pronta, ok => { if (ok) { aggiornaMichele(); aggiornaMedia() } })
</script>

<template>
  <div class="mappa-wrap">
    <div ref="el" class="mappa" />
    <div class="mappa-azioni">
      <button type="button" :class="['azione', seguendo && 'attiva']" @click="seguiMichele" :disabled="!posizione">
        <span class="w-2 h-2 rounded-full bg-accent inline-block"></span> Segui Michele
      </button>
      <button type="button" class="azione" @click="inquadraTutto()">Tutto il percorso</button>
      <button type="button" :class="['azione', esplora && 'attiva']" @click="esplora = !esplora"
        :aria-pressed="esplora" :title="esplora ? 'Blocca la mappa per scorrere la pagina' : 'Sblocca per spostare e zoomare con le dita'">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <rect x="4" y="11" width="16" height="10" rx="2"/>
          <path v-if="esplora" d="M8 11V7a4 4 0 0 1 7.5-2"/>
          <path v-else d="M8 11V7a4 4 0 0 1 8 0v4"/>
        </svg>
        {{ esplora ? 'Blocca' : 'Esplora' }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.mappa-wrap { position: relative; width: 100%; height: 100%; }
.mappa { position: absolute; inset: 0; }
.mappa-azioni {
  /* sopra la riga dei crediti della mappa, che su mobile occupa tutta la base */
  position: absolute; left: 0.75rem; bottom: 2.25rem; z-index: 2;
  display: flex; gap: 0.5rem; flex-wrap: wrap;
}
.azione {
  display: inline-flex; align-items: center; gap: 0.4rem;
  font-size: 0.78rem; font-weight: 600; line-height: 1;
  padding: 0.6rem 0.9rem; border-radius: 999px;
  background: #fff; color: #1C1917; border: 1px solid #E7E5E4;
  box-shadow: 0 4px 14px rgba(0,0,0,.12); cursor: pointer;
  transition: background .2s ease, color .2s ease;
}
.azione:disabled { opacity: .5; cursor: default; }
.azione.attiva { background: #F05022; color: #fff; border-color: #F05022; }
.azione.attiva span { background: #fff; }

:deep(.michele-marker) { position: relative; width: 34px; height: 34px; }
:deep(.michele-marker .dot) {
  position: absolute; inset: 0; display: flex; align-items: center; justify-content: center;
  border-radius: 999px; background: #F05022; color: #fff; font-weight: 800; font-size: 14px;
  border: 3px solid #fff; box-shadow: 0 4px 12px rgba(240,80,34,.5);
  font-family: "Barlow Condensed", Barlow, sans-serif;
}
:deep(.michele-marker .core) { width: 10px; height: 10px; border-radius: 999px; background: #fff; }
:deep(.michele-marker .pulse) {
  position: absolute; inset: -10px; border-radius: 999px; background: rgba(240,80,34,.35);
  animation: michele-pulse 2s ease-out infinite;
}
@keyframes michele-pulse {
  0% { transform: scale(.4); opacity: 1; }
  100% { transform: scale(1.3); opacity: 0; }
}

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
  border-radius: 999px; background: #F05022; color: #fff; font-size: 11px; font-weight: 700;
  display: flex; align-items: center; justify-content: center; border: 2px solid #fff;
}
:deep(.maplibregl-ctrl-attrib) { font-size: 10px; }
</style>
