<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useRoute } from 'vue-router'
import { useDarkMode } from '../composables/useDarkMode.js'
import { useViaggioLive, PARTENZA, youtubeId, tracciaGiorno, type ViaggioMedia, type Giornata } from '../composables/useViaggioLive'
import MappaViaggio from '../components/viaggio-live/MappaViaggio.vue'
import MediaLightbox from '../components/viaggio-live/MediaLightbox.vue'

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
    { k: 'Coordinate', v: `${p.lat.toFixed(4)}, ${p.lng.toFixed(4)}` },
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
// ── Diario giornaliero (allenamenti e cammino) ──────────────────────────────
const giornoScelto = ref<{ g: Giornata; coords: [number, number][] } | null>(null)
/** Sulla mappa: la traccia del giorno scelto nel diario, altrimenti quella live delle ultime 24 h */
const tracciaMappa = computed(() => giornoScelto.value?.coords ?? traccia.value)
const caricandoGiorno = ref<string | null>(null)
async function mostraGiorno(g: Giornata) {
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

const tappaScelta = ref<number | null>(null)
const tappaDettaglio = computed(() => {
  const p = percorso.value
  if (!p || tappaScelta.value == null) return null
  const i = p.tappe.findIndex(t => t.id === tappaScelta.value)
  if (i < 0) return null
  const t = p.tappe[i], prima = i > 0 ? p.tappe[i - 1] : null
  return { t, prima, km: prima ? t.km - prima.km : 0 }
})
function scegliTappa(t: { id: number; lng: number; lat: number }) {
  tappaScelta.value = tappaScelta.value === t.id ? null : t.id
  vaiATappa(t.lng, t.lat)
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
        :traccia="tracciaMappa" :etichetta="etichettaMichele"
        :indice-fatto="fase === 'prima' ? 0 : (avanzamento?.index ?? 0)"
        @apri-media="(items, start) => (lightbox = { items, start })" />

      <div v-if="giornoScelto" class="giorno-mappa">
        <span>
          <strong>{{ titoloGiornata(giornoScelto.g) }}</strong> · {{ formatData(giornoScelto.g.giorno) }} · {{ fmtKm(giornoScelto.g.km) }} km
        </span>
        <button type="button" @click="tornaAlLive">✕ Torna al live</button>
      </div>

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
        <h2 class="text-3xl md:text-4xl font-bold tx mb-5">Le tappe</h2>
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
      <div v-if="tappaDettaglio" class="section-pad">
        <div class="tappa-dettaglio">
          <p class="eyebrow">Tappa {{ tappaDettaglio.t.id }} · {{ formatData(tappaDettaglio.t.data) }}</p>
          <p class="text-xl md:text-2xl font-bold tx">
            <template v-if="tappaDettaglio.prima">{{ tappaDettaglio.prima.nome }} → </template>{{ tappaDettaglio.t.nome }}
            <span v-if="tappaDettaglio.km" class="tx3 text-base font-normal"> · {{ fmtKm(tappaDettaglio.km) }} km</span>
          </p>
          <p v-if="tappaDettaglio.t.regioni?.length" class="tx3 text-sm mt-1">{{ tappaDettaglio.t.regioni.join(' → ') }}</p>
          <p v-if="tappaDettaglio.t.comuni?.length" class="comuni-tappa">
            <span class="tx3">{{ tappaDettaglio.prima ? `Comuni attraversati (${tappaDettaglio.t.comuni.length})` : 'Comune' }}:</span>
            {{ tappaDettaglio.t.comuni.join(' · ') }}
          </p>
          <p class="tx3 text-xs mt-2">Dal percorso previsto: durante il cammino il diario mostrerà i comuni toccati davvero.</p>
          <button type="button" class="azione-giornata secondaria mt-3" @click="tappaScelta = null">Chiudi</button>
        </div>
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
.live-dot {
  width: 0.55rem; height: 0.55rem; border-radius: 999px; background: #F05022; align-self: center;
  box-shadow: 0 0 0 0 rgba(240,80,34,.6); animation: live-pulse 1.6s infinite;
}
@keyframes live-pulse { 70% { box-shadow: 0 0 0 0.5rem rgba(240,80,34,0); } 100% { box-shadow: 0 0 0 0 rgba(240,80,34,0); } }

.giorno-mappa {
  /* mobile: in basso, sopra i pulsanti della mappa (in alto ci sono stato e segnaposto) */
  position: absolute; z-index: 3; bottom: 5.25rem; left: 0.75rem;
  display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem 0.75rem;
  padding: 0.55rem 0.6rem 0.55rem 0.9rem; border-radius: 1rem; width: fit-content; max-width: calc(100% - 1.5rem);
  background: #1C1917; color: #fff; font-size: 0.8rem; box-shadow: 0 6px 18px rgba(0,0,0,.25);
}
.giorno-mappa button {
  font-weight: 700; font-size: 0.75rem; padding: 0.35rem 0.7rem; border-radius: 999px;
  background: #F05022; color: #fff; cursor: pointer;
}
@media (min-width: 768px) { .giorno-mappa { bottom: auto; top: 0.75rem; left: 50%; transform: translateX(-50%); } }

.tabs-diario { display: inline-flex; padding: 3px; border-radius: 999px; border: 1px solid var(--c-line); margin-bottom: 1rem; }
.tabs-diario button { font-size: 0.85rem; font-weight: 600; padding: 0.5rem 1rem; border-radius: 999px; color: var(--c-tx); cursor: pointer; }
.tabs-diario button.attiva { background: #F05022; color: #fff; }

.totali { display: flex; flex-wrap: wrap; gap: 0.35rem 1.25rem; margin-bottom: 1.25rem; color: var(--c-tx3); font-size: 0.95rem; }
.totali strong { color: var(--c-tx); font-size: 1.35rem; font-weight: 800; margin-right: 0.2rem; }

.riepilogo { border: 1px solid var(--c-line); border-radius: 1.1rem; padding: 1rem 1.1rem 0.75rem; margin-bottom: 1rem; }
.riepilogo-testa { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 0.5rem; margin-bottom: 0.75rem; }
.seg-periodo { display: inline-flex; padding: 2px; border-radius: 999px; border: 1px solid var(--c-line); }
.seg-periodo button { font-size: 0.75rem; font-weight: 600; padding: 0.35rem 0.75rem; border-radius: 999px; color: var(--c-tx); cursor: pointer; }
.seg-periodo button.attiva { background: #1C1917; color: #fff; }
:global(html.dark) .seg-periodo button.attiva { background: #F5F5F4; color: #1C1917; }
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
.giornata .tipo { font-size: 0.7rem; font-weight: 800; letter-spacing: .1em; text-transform: uppercase; color: #F05022; }
.giornata time { font-size: 0.85rem; color: var(--c-tx3); text-transform: capitalize; }
.giornata .km { font-size: 0.9rem; }
.giornata .km strong { font-size: 1.9rem; font-weight: 800; line-height: 1; margin-right: 0.15rem; }
.giornata .numeri { display: flex; flex-wrap: wrap; gap: 0.4rem 1rem; font-size: 0.88rem; font-weight: 600; }
.giornata .numeri small { font-weight: 400; color: var(--c-tx3); margin-left: 0.15rem; }
.giornata .comuni { font-size: 0.85rem; line-height: 1.45; }
.giornata footer { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-top: auto; padding-top: 0.25rem; }
.azione-giornata {
  font-size: 0.8rem; font-weight: 700; padding: 0.5rem 0.9rem; border-radius: 999px; cursor: pointer;
  background: #F05022; color: #fff;
}
.azione-giornata.secondaria { background: transparent; color: var(--c-tx); border: 1px solid var(--c-line); }
.azione-giornata:disabled { opacity: .6; cursor: default; }

.tappa-dettaglio {
  margin-top: 0.75rem; border: 1px solid var(--c-line); border-radius: 1.1rem; padding: 1rem 1.1rem;
}
.comuni-tappa { margin-top: 0.6rem; font-size: 0.9rem; line-height: 1.6; color: var(--c-tx); }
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
