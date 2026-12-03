<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useRoute } from 'vue-router'
import { useDarkMode } from '../composables/useDarkMode.js'
import { useViaggioLive, PARTENZA, youtubeId, type ViaggioMedia } from '../composables/useViaggioLive'
import MappaViaggio from '../components/viaggio-live/MappaViaggio.vue'
import MediaLightbox from '../components/viaggio-live/MediaLightbox.vue'

const route = useRoute()
const { isDark } = useDarkMode()
// ?demo → il viaggio intero scorre in ~45 s, per vedere la pagina prima della partenza
const demo = computed(() => 'demo' in route.query)
const { percorso, posizione, posizioneGps, traccia, media, fase, avanzamento, dataRiferimento } = useViaggioLive(demo)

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
function vaiATappa(lng: number, lat: number) {
  mappa.value?.vaiA(lng, lat, 10)
  document.getElementById('mappa-live')?.scrollIntoView({ behavior: 'smooth', block: 'end' })
}
</script>

<template>
  <main id="main-content" :style="{ paddingTop: offsetHeader + 'px' }">
    <!-- ── Mappa ─────────────────────────────────────────────────────── -->
    <section id="mappa-live" class="mappa-section">
      <MappaViaggio ref="mappa"
        :percorso="percorso" :posizione="posizione" :media="media" :dark="isDark"
        :traccia="traccia" :etichetta="etichettaMichele"
        :indice-fatto="fase === 'prima' ? 0 : (avanzamento?.index ?? 0)"
        @apri-media="(items, start) => (lightbox = { items, start })" />

      <div class="badge-live" :class="fase">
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
            <div v-if="posizioneGps && !demo" class="stato-righe mt-3">
              <p>
                <span class="tx3">Segnale GPS attivo</span>
                <strong>aggiornato {{ tempoFa(posizioneGps.registrata_at) }}</strong>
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

    <!-- ── Tappe ─────────────────────────────────────────────────────── -->
    <section v-if="percorso" class="section-light pb-10 md:pb-16">
      <div class="section-pad">
        <span class="accent-bar"></span>
        <h2 class="text-3xl md:text-4xl font-bold tx mb-5">Le tappe</h2>
      </div>
      <ol class="tappe">
        <li v-for="t in percorso.tappe" :key="t.id">
          <button type="button" :class="['tappa', stato(t)]" @click="vaiATappa(t.lng, t.lat)">
            <span class="n">{{ t.id }}</span>
            <span class="data">{{ formatData(t.data) }}</span>
            <span class="nome">{{ t.nome }}</span>
            <span class="km">km {{ Math.round(t.km) }}</span>
          </button>
        </li>
      </ol>
    </section>

    <!-- ── Diario (foto e video) ─────────────────────────────────────── -->
    <section v-if="media.length" class="section-light pb-16 md:pb-24">
      <div class="section-pad">
        <span class="accent-bar"></span>
        <h2 class="text-3xl md:text-4xl font-bold tx mb-6">Diario di viaggio</h2>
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
  position: absolute; top: 0.75rem; left: 0.75rem; z-index: 2;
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
.eyebrow { color: #F05022; font-size: 0.72rem; font-weight: 700; letter-spacing: 0.14em; text-transform: uppercase; margin-bottom: 0.35rem; }
.titolo {
  font-family: "Barlow Condensed", sans-serif; font-weight: 800; text-transform: uppercase;
  font-size: clamp(2.2rem, 9vw, 3.75rem); line-height: 1; margin-bottom: 0.75rem; color: var(--c-tx);
}
.barra { height: 8px; border-radius: 999px; background: var(--c-line); overflow: hidden; margin-bottom: 1rem; }
.barra span { display: block; height: 100%; background: linear-gradient(90deg, #F05022, #fef700); border-radius: 999px; transition: width .4s ease; }
.stato-righe { display: grid; gap: 0.5rem; font-size: 0.92rem; }
.stato-righe p { display: flex; flex-wrap: wrap; gap: 0.35rem; align-items: baseline; color: var(--c-tx); }
.stato-righe .tx3 { color: var(--c-tx3); }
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
  font-size: 0.75rem; font-weight: 700; border: 2px solid #F05022; color: #F05022;
}
.tappa .data { font-size: 0.68rem; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; color: var(--c-tx3); }
.tappa .nome { font-weight: 700; font-size: 0.92rem; line-height: 1.2; }
.tappa .km { grid-column: 2; font-size: 0.72rem; color: var(--c-tx3); }
.tappa.fatta .n { background: #F05022; color: #fff; }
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
</style>
