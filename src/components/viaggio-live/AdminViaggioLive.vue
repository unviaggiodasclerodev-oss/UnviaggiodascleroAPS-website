<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { supabase } from '../../lib/supabase'
import {
  caricaPercorso, kmPrevistiAl, puntoAlKm, youtubeId,
  type Percorso, type ViaggioMedia,
} from '../../composables/useViaggioLive'

const BUCKET = 'viaggio-media'
const MAX_VIDEO_MB = 50
const ENDPOINT = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/bright-api` // nome dato da Supabase alla funzione (codice in supabase/functions/viaggio-posizione)

const percorso = ref<Percorso | null>(null)
const lista = ref<ViaggioMedia[]>([])
const erroreSetup = ref('')

// ── Impostazioni live ────────────────────────────────────────────────────────
const ritardo = ref(30)
const liveAttivo = ref(true)
const locatoweb = ref('')
// Accetta sia il numero sia il link intero (locatoweb.com/map/single/1200371939)
const locatowebId = computed(() => locatoweb.value.match(/(\d{6,})/)?.[1] ?? '')
const salvandoConfig = ref(false)
const ultimaPosizione = ref<{ lat: number; lng: number; registrata_at: string } | null>(null)

async function caricaConfig() {
  const { data, error } = await supabase.from('viaggio_live_config').select('*').eq('id', 1).maybeSingle()
  if (error) { erroreSetup.value = 'Tabelle non ancora create su Supabase: esegui supabase/migrations/20261203_viaggio_live.sql nel SQL Editor.'; return }
  if (data) { ritardo.value = data.ritardo_minuti; liveAttivo.value = data.live_attivo; locatoweb.value = data.locatoweb_track_id ?? '' }
  const pos = await supabase.from('viaggio_posizioni').select('lat, lng, registrata_at')
    .order('registrata_at', { ascending: false }).limit(1)
  ultimaPosizione.value = pos.data?.[0] ?? null
}
async function salvaConfig() {
  salvandoConfig.value = true
  const { error } = await supabase.from('viaggio_live_config')
    .update({
      ritardo_minuti: ritardo.value, live_attivo: liveAttivo.value,
      locatoweb_track_id: locatowebId.value || null, updated_at: new Date().toISOString(),
    }).eq('id', 1)
  salvandoConfig.value = false
  if (error) alert('Errore nel salvataggio: ' + error.message)
}

// ── Zona privata (es. casa): lì le posizioni non sono visibili al pubblico ────
const zona = ref<{ lat: number | null; lng: number | null; raggio_m: number } | null>(null)
const raggioZona = ref(500)
const zonaDisponibile = ref(true)
const salvandoZona = ref(false)
async function caricaZona() {
  const { data, error } = await supabase.rpc('viaggio_zona_privata')
  if (error) { zonaDisponibile.value = false; return }
  const z = (data as { lat: number | null; lng: number | null; raggio_m: number }[] | null)?.[0] ?? null
  zona.value = z
  if (z?.raggio_m) raggioZona.value = z.raggio_m
}
async function impostaZona(lat: number | null, lng: number | null) {
  salvandoZona.value = true
  const { error } = await supabase.rpc('viaggio_imposta_zona_privata', { p_lat: lat, p_lng: lng, p_raggio_m: raggioZona.value })
  salvandoZona.value = false
  if (error) { alert('Errore: ' + error.message); return }
  await caricaZona()
}
function zonaDaPosizioneAttuale() {
  if (!ultimaPosizione.value) return
  if (!confirm(`Nascondere al pubblico le posizioni entro ${raggioZona.value} m dall'ultima posizione di Michele (${tempoFa(ultimaPosizione.value.registrata_at)})?`)) return
  impostaZona(ultimaPosizione.value.lat, ultimaPosizione.value.lng)
}
function rimuoviZona() {
  if (confirm('Togliere la zona privata? Tutte le posizioni torneranno visibili al pubblico.')) impostaZona(null, null)
}
function zonaDaQuestoDispositivo() {
  navigator.geolocation.getCurrentPosition(
    p => { if (confirm(`Nascondere al pubblico le posizioni entro ${raggioZona.value} m da dove sei adesso?`)) impostaZona(p.coords.latitude, p.coords.longitude) },
    () => alert('Posizione del dispositivo non disponibile.'),
    { enableHighAccuracy: true, timeout: 15000 },
  )
}

// ── Caricamento ──────────────────────────────────────────────────────────────
type Modo = 'file' | 'youtube'
type Dove = 'tappa' | 'giorno'
const modo = ref<Modo>('file')
const dove = ref<Dove>('tappa')
const files = ref<File[]>([])
const ytUrl = ref('')
const tappaId = ref<number>(1)
const giorno = ref(new Date().toISOString().slice(0, 10))
const didascalia = ref('')
const pubblica = ref(true)
const caricando = ref(false)
const progresso = ref('')
const inputFile = ref<HTMLInputElement | null>(null)

const tappaScelta = computed(() => percorso.value?.tappe.find(t => t.id === tappaId.value) ?? null)
const ytValido = computed(() => !!youtubeId(ytUrl.value))
const puoCaricare = computed(() => !caricando.value && (modo.value === 'file' ? files.value.length > 0 : ytValido.value))

function onFiles(e: Event) {
  const list = Array.from((e.target as HTMLInputElement).files ?? [])
  const troppoGrandi = list.filter(f => f.type.startsWith('video/') && f.size > MAX_VIDEO_MB * 1024 * 1024)
  if (troppoGrandi.length) {
    alert(`Questi video superano ${MAX_VIDEO_MB} MB e non verranno caricati:\n${troppoGrandi.map(f => f.name).join('\n')}\n\nPer i video lunghi carica su YouTube e usa "Link YouTube".`)
  }
  files.value = list.filter(f => !troppoGrandi.includes(f))
}

/** Ridimensiona un'immagine (lato lungo max `max` px) e la restituisce come JPEG. */
async function ridimensiona(file: Blob, max: number, quality: number): Promise<Blob> {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height))
  const c = document.createElement('canvas')
  c.width = Math.round(bmp.width * scale)
  c.height = Math.round(bmp.height * scale)
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
  bmp.close()
  return new Promise((res, rej) => c.toBlob(b => (b ? res(b) : rej(new Error('conversione fallita'))), 'image/jpeg', quality))
}

/** Fotogramma di anteprima di un video (best effort: se il browser non ci riesce, niente miniatura). */
function anteprimaVideo(file: File): Promise<Blob | null> {
  return new Promise(resolve => {
    const v = document.createElement('video')
    v.muted = true; v.playsInline = true; v.preload = 'metadata'
    v.src = URL.createObjectURL(file)
    const fine = (b: Blob | null) => { URL.revokeObjectURL(v.src); resolve(b) }
    v.onloadedmetadata = () => { v.currentTime = Math.min(1, (v.duration || 2) / 2) }
    v.onseeked = () => {
      const c = document.createElement('canvas')
      const scale = Math.min(1, 640 / Math.max(v.videoWidth, v.videoHeight))
      c.width = Math.round(v.videoWidth * scale); c.height = Math.round(v.videoHeight * scale)
      c.getContext('2d')!.drawImage(v, 0, 0, c.width, c.height)
      c.toBlob(b => fine(b), 'image/jpeg', 0.8)
    }
    v.onerror = () => fine(null)
    setTimeout(() => fine(null), 8000)
  })
}

async function carica(path: string, blob: Blob, contentType: string) {
  const { error } = await supabase.storage.from(BUCKET).upload(path, blob, { contentType, upsert: false })
  if (error) throw error
  return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl
}

/** Coordinate per "dove era Michele quel giorno": ultima posizione GPS del giorno, altrimenti il programma. */
async function coordinateDelGiorno(g: string): Promise<{ lat: number; lng: number; fonte: string }> {
  const da = new Date(g + 'T00:00:00').toISOString()
  const a = new Date(g + 'T23:59:59').toISOString()
  const { data } = await supabase.from('viaggio_posizioni').select('lat, lng')
    .gte('registrata_at', da).lte('registrata_at', a)
    .order('registrata_at', { ascending: false }).limit(1)
  if (data?.[0]) return { ...data[0], fonte: 'GPS' }
  const p = percorso.value!
  const { coord } = puntoAlKm(p, kmPrevistiAl(p, new Date(g + 'T12:00:00')))
  return { lng: coord[0], lat: coord[1], fonte: 'programma' }
}

async function invia() {
  if (!percorso.value) return
  caricando.value = true
  progresso.value = ''
  try {
    let collocazione: { tappa_id: number | null; giorno: string | null; lat: number | null; lng: number | null }
    if (dove.value === 'tappa') {
      collocazione = { tappa_id: tappaId.value, giorno: tappaScelta.value?.data ?? null, lat: null, lng: null }
    } else {
      const c = await coordinateDelGiorno(giorno.value)
      progresso.value = `Posizione del ${giorno.value} presa dal ${c.fonte}.`
      collocazione = { tappa_id: null, giorno: giorno.value, lat: c.lat, lng: c.lng }
    }
    const base = { didascalia: didascalia.value.trim() || null, pubblicato: pubblica.value, ...collocazione }
    const cartella = collocazione.giorno ?? 'senza-data'

    if (modo.value === 'youtube') {
      const id = youtubeId(ytUrl.value)!
      const { error } = await supabase.from('viaggio_media').insert({
        ...base, tipo: 'youtube', url: `https://www.youtube.com/watch?v=${id}`,
        thumb_url: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
      })
      if (error) throw error
    } else {
      for (const [n, f] of files.value.entries()) {
        progresso.value = `Carico ${n + 1} di ${files.value.length}: ${f.name}`
        const nome = `${cartella}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
        if (f.type.startsWith('image/')) {
          const [grande, thumb] = await Promise.all([ridimensiona(f, 2000, 0.85), ridimensiona(f, 480, 0.78)])
          const url = await carica(`${nome}.jpg`, grande, 'image/jpeg')
          const thumbUrl = await carica(`${nome}-thumb.jpg`, thumb, 'image/jpeg')
          const { error } = await supabase.from('viaggio_media').insert({ ...base, tipo: 'foto', url, thumb_url: thumbUrl })
          if (error) throw error
        } else if (f.type.startsWith('video/')) {
          const ext = (f.name.split('.').pop() || 'mp4').toLowerCase()
          const url = await carica(`${nome}.${ext}`, f, f.type)
          const poster = await anteprimaVideo(f)
          const thumbUrl = poster ? await carica(`${nome}-thumb.jpg`, poster, 'image/jpeg') : null
          const { error } = await supabase.from('viaggio_media').insert({ ...base, tipo: 'video', url, thumb_url: thumbUrl })
          if (error) throw error
        }
      }
    }
    files.value = []
    ytUrl.value = ''
    didascalia.value = ''
    if (inputFile.value) inputFile.value.value = ''
    progresso.value = 'Fatto ✓'
    await caricaLista()
  } catch (e) {
    // Gli errori di Supabase sono oggetti semplici ({ message, details, hint, code }), non Error
    console.error(e)
    const o = e as { message?: string; details?: string; hint?: string; code?: string }
    const msg = [o?.message ?? String(e), o?.details, o?.hint, o?.code && `(codice ${o.code})`].filter(Boolean).join(' — ')
    progresso.value = ''
    alert('Errore durante il caricamento: ' + msg +
      (/decode|createImageBitmap|source image/i.test(msg) ? '\n\nSe è una foto HEIC da iPhone, esportala come JPG oppure caricala da Safari.' : ''))
  } finally {
    caricando.value = false
  }
}

// ── Elenco ───────────────────────────────────────────────────────────────────
async function caricaLista() {
  const { data, error } = await supabase.from('viaggio_media').select('*')
    .order('giorno', { ascending: false, nullsFirst: false }).order('created_at', { ascending: false })
  if (!error && data) lista.value = data as ViaggioMedia[]
}

async function togglePubblicato(m: ViaggioMedia) {
  const { error } = await supabase.from('viaggio_media').update({ pubblicato: !m.pubblicato }).eq('id', m.id)
  if (error) return alert('Errore: ' + error.message)
  m.pubblicato = !m.pubblicato
}

async function salvaDidascalia(m: ViaggioMedia, testo: string) {
  if ((m.didascalia ?? '') === testo.trim()) return
  const { error } = await supabase.from('viaggio_media').update({ didascalia: testo.trim() || null }).eq('id', m.id)
  if (error) return alert('Errore: ' + error.message)
  m.didascalia = testo.trim() || null
}

function pathDaUrl(url: string | null) {
  return url?.split(`/${BUCKET}/`)[1] ?? null
}
async function elimina(m: ViaggioMedia) {
  if (!confirm('Eliminare definitivamente questo contenuto?')) return
  const paths = [pathDaUrl(m.url), pathDaUrl(m.thumb_url)].filter((p): p is string => !!p)
  if (paths.length) await supabase.storage.from(BUCKET).remove(paths)
  const { error } = await supabase.from('viaggio_media').delete().eq('id', m.id)
  if (error) return alert('Errore: ' + error.message)
  lista.value = lista.value.filter(x => x.id !== m.id)
}

function nomeTappa(id: number | null) { return percorso.value?.tappe.find(t => t.id === id)?.nome ?? '' }
function anteprima(m: ViaggioMedia) {
  return m.thumb_url ?? (m.tipo === 'foto' ? m.url : null)
}
function tempoFa(iso: string) {
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000)
  if (min < 60) return `${min} min fa`
  if (min < 1440) return `${Math.round(min / 60)} ore fa`
  return new Date(iso).toLocaleString('it-IT')
}
async function copia(t: string) { await navigator.clipboard.writeText(t) }

onMounted(async () => {
  percorso.value = await caricaPercorso()
  await Promise.all([caricaConfig(), caricaLista(), caricaZona()])
})
</script>

<template>
  <div class="space-y-8">
    <p v-if="erroreSetup" class="text-sm bg-amber-50 text-amber-800 border border-amber-200 rounded-xl p-4">{{ erroreSetup }}</p>

    <!-- Carica ------------------------------------------------------------ -->
    <section class="card">
      <h2 class="card-title">Aggiungi foto e video al percorso</h2>

      <div class="seg">
        <button type="button" :class="{ on: modo === 'file' }" @click="modo = 'file'">Foto / video</button>
        <button type="button" :class="{ on: modo === 'youtube' }" @click="modo = 'youtube'">Link YouTube</button>
      </div>

      <div v-if="modo === 'file'" class="field">
        <label class="lbl">File (puoi sceglierne più di uno)</label>
        <input ref="inputFile" type="file" accept="image/*,video/*" multiple @change="onFiles" class="inp" />
        <p class="hint">Le foto vengono ridotte automaticamente. Video fino a {{ MAX_VIDEO_MB }} MB: per quelli lunghi usa YouTube.</p>
        <p v-if="files.length" class="hint">{{ files.length }} file pronti.</p>
      </div>
      <div v-else class="field">
        <label class="lbl">Link YouTube</label>
        <input v-model="ytUrl" type="url" placeholder="https://youtu.be/…" class="inp" />
        <p v-if="ytUrl && !ytValido" class="hint text-red-500">Link non riconosciuto.</p>
      </div>

      <div class="field">
        <label class="lbl">Dove va sulla mappa</label>
        <div class="seg">
          <button type="button" :class="{ on: dove === 'tappa' }" @click="dove = 'tappa'">Su una tappa</button>
          <button type="button" :class="{ on: dove === 'giorno' }" @click="dove = 'giorno'">Dove era Michele quel giorno</button>
        </div>
        <select v-if="dove === 'tappa' && percorso" v-model.number="tappaId" class="inp">
          <option v-for="t in percorso.tappe" :key="t.id" :value="t.id">{{ t.id }}. {{ t.nome }} ({{ t.data.slice(8) }}/{{ t.data.slice(5, 7) }})</option>
        </select>
        <template v-else-if="dove === 'giorno'">
          <input v-model="giorno" type="date" min="2027-02-15" max="2027-05-31" class="inp" />
          <p class="hint">Usa l'ultima posizione GPS di quel giorno; se non c'è, il punto previsto dal programma.</p>
        </template>
      </div>

      <div class="field">
        <label class="lbl">Didascalia (facoltativa)</label>
        <textarea v-model="didascalia" rows="2" class="inp" placeholder="Es. Arrivo a Matera con gli amici di AISM"></textarea>
      </div>

      <label class="check"><input v-model="pubblica" type="checkbox" /> Pubblica subito</label>

      <div class="flex items-center gap-3 flex-wrap">
        <button type="button" class="btn" :disabled="!puoCaricare" @click="invia">
          {{ caricando ? 'Caricamento…' : 'Carica' }}
        </button>
        <span class="hint">{{ progresso }}</span>
      </div>
    </section>

    <!-- Elenco ------------------------------------------------------------- -->
    <section class="card">
      <h2 class="card-title">Contenuti caricati <span class="tx3 font-normal">({{ lista.length }})</span></h2>
      <p v-if="!lista.length" class="hint">Ancora nessun contenuto.</p>
      <ul class="grid gap-3 sm:grid-cols-2">
        <li v-for="m in lista" :key="m.id" :class="['item', !m.pubblicato && 'opacity-60']">
          <a :href="m.url" target="_blank" rel="noopener" class="thumb">
            <img v-if="anteprima(m)" :src="anteprima(m)!" alt="" loading="lazy" />
            <span v-else class="text-xs tx3">{{ m.tipo }}</span>
            <span v-if="m.tipo !== 'foto'" class="badge">{{ m.tipo === 'youtube' ? 'YT' : '▶' }}</span>
          </a>
          <div class="min-w-0 flex-1 space-y-1.5">
            <p class="text-xs font-semibold tx3 uppercase tracking-wide">
              {{ m.tappa_id ? nomeTappa(m.tappa_id) : 'Posizione del giorno' }}<template v-if="m.giorno"> · {{ m.giorno }}</template>
            </p>
            <input :value="m.didascalia ?? ''" placeholder="Didascalia…" class="inp !py-1.5 text-sm"
              @change="salvaDidascalia(m, ($event.target as HTMLInputElement).value)" />
            <div class="flex gap-2">
              <button type="button" class="mini" @click="togglePubblicato(m)">{{ m.pubblicato ? 'Nascondi' : 'Pubblica' }}</button>
              <button type="button" class="mini text-red-500" @click="elimina(m)">Elimina</button>
            </div>
          </div>
        </li>
      </ul>
    </section>

    <!-- Impostazioni live ----------------------------------------------------- -->
    <section class="card">
      <h2 class="card-title">Posizione in diretta</h2>
      <p class="text-sm tx2">
        Ultima posizione ricevuta:
        <strong v-if="ultimaPosizione">{{ tempoFa(ultimaPosizione.registrata_at) }}
          ({{ ultimaPosizione.lat.toFixed(4) }}, {{ ultimaPosizione.lng.toFixed(4) }})</strong>
        <strong v-else>nessuna</strong>
      </p>
      <div class="grid gap-4 sm:grid-cols-2">
        <div class="field">
          <label class="lbl">Ritardo per il pubblico (minuti)</label>
          <input v-model.number="ritardo" type="number" min="0" max="1440" step="5" class="inp" />
          <p class="hint">Per sicurezza di Michele. Tu qui la vedi sempre in tempo reale.</p>
        </div>
        <label class="check self-center"><input v-model="liveAttivo" type="checkbox" /> Mostra la posizione al pubblico</label>
      </div>
      <div class="field">
        <label class="lbl">Tracciamento LocaToWeb (link o numero)</label>
        <input v-model="locatoweb" type="text" placeholder="https://locatoweb.com/map/single/…" class="inp" />
        <p class="hint">
          La posizione viene letta da qui ogni minuto.
          <template v-if="locatowebId"> Numero: <strong>{{ locatowebId }}</strong> ·
            <a :href="`https://locatoweb.com/map/single/${locatowebId}`" target="_blank" rel="noopener" class="underline">apri su LocaToWeb</a></template>
          <template v-else-if="locatoweb"> <span class="text-red-500">Numero non riconosciuto.</span></template>
          Se Michele avvia un nuovo tracciamento, incolla qui il nuovo link e salva.
        </p>
      </div>
      <button type="button" class="btn" :disabled="salvandoConfig" @click="salvaConfig">{{ salvandoConfig ? 'Salvo…' : 'Salva' }}</button>

      <div class="zona">
        <h3 class="font-semibold tx text-sm">Zona privata (casa)</h3>
        <p v-if="!zonaDisponibile" class="hint">
          Non ancora attiva: esegui <code>supabase/migrations/20261206_viaggio_diario.sql</code> nel SQL Editor di Supabase.
        </p>
        <template v-else>
          <p class="hint">
            Gli allenamenti partono spesso da casa: entro questo raggio le posizioni non sono mai visibili al pubblico
            (né il puntino, né le tracce del diario). Le statistiche del giorno le contano comunque.
          </p>
          <p class="text-sm">
            Stato:
            <strong v-if="zona?.lat != null" class="text-green-700 dark:text-green-400">attiva · raggio {{ zona.raggio_m }} m</strong>
            <strong v-else class="text-amber-700 dark:text-amber-400">non impostata, ogni posizione è pubblica</strong>
          </p>
          <div class="flex flex-wrap items-end gap-3">
            <div class="field">
              <label class="lbl">Raggio (metri)</label>
              <input v-model.number="raggioZona" type="number" min="100" max="5000" step="100" class="inp w-32" />
            </div>
            <button type="button" class="btn" :disabled="salvandoZona || !ultimaPosizione" @click="zonaDaPosizioneAttuale">
              Usa l'ultima posizione di Michele
            </button>
            <button type="button" class="mini" :disabled="salvandoZona" @click="zonaDaQuestoDispositivo">Usa dove sono io adesso</button>
            <button v-if="zona?.lat != null" type="button" class="mini" :disabled="salvandoZona" @click="impostaZona(zona!.lat, zona!.lng)">Aggiorna solo il raggio</button>
            <button v-if="zona?.lat != null" type="button" class="mini" :disabled="salvandoZona"
              @click="rimuoviZona">Rimuovi</button>
          </div>
        </template>
      </div>

      <details class="mt-4 text-sm tx2">
        <summary class="cursor-pointer font-semibold">Indirizzo a cui l'app (LocaToWeb) deve inviare la posizione</summary>
        <div class="mt-2 space-y-2">
          <code class="block break-all bg-stone-100 dark:bg-stone-900 rounded-lg p-2 text-xs">{{ ENDPOINT }}?token=TOKEN&amp;lat=…&amp;lon=…&amp;timestamp=…</code>
          <button type="button" class="mini" @click="copia(ENDPOINT)">Copia indirizzo</button>
          <p class="hint">Il TOKEN è il segreto <code>VIAGGIO_LIVE_TOKEN</code> impostato su Supabase. Accetta anche POST JSON.</p>
        </div>
      </details>
    </section>
  </div>
</template>

<style scoped>
.card { background: #fff; border-radius: 1rem; padding: 1.25rem; display: grid; gap: 1rem; }
:global(html.dark) .card { background: #292524; }
.card-title { font-family: Barlow, sans-serif; text-transform: none; font-size: 1.05rem; font-weight: 700; color: var(--c-tx); letter-spacing: 0; }
.field { display: grid; gap: 0.4rem; }
.lbl { font-size: 0.78rem; font-weight: 600; color: var(--c-tx2); }
.inp {
  width: 100%; border: 1px solid var(--c-line); border-radius: 0.6rem; padding: 0.6rem 0.75rem;
  background: transparent; color: var(--c-tx); font-size: 0.9rem;
}
.hint { font-size: 0.75rem; color: var(--c-tx3); }
.zona { display: grid; gap: 0.6rem; padding-top: 1rem; border-top: 1px solid var(--c-line); }
.seg { display: flex; flex-wrap: wrap; gap: 0.4rem; }
.seg button {
  font-size: 0.8rem; font-weight: 600; padding: 0.45rem 0.9rem; border-radius: 999px;
  background: var(--c-bg2h); color: var(--c-tx2);
}
.seg button.on { background: var(--accent-bg); color: #fff; }
.check { display: flex; align-items: center; gap: 0.5rem; font-size: 0.88rem; color: var(--c-tx); }
.btn {
  justify-self: start; background: var(--accent-bg); color: #fff; font-weight: 700; font-size: 0.88rem;
  padding: 0.65rem 1.4rem; border-radius: 999px;
}
.btn:disabled { opacity: 0.45; }
.item { display: flex; gap: 0.75rem; align-items: flex-start; border: 1px solid var(--c-line); border-radius: 0.8rem; padding: 0.6rem; }
.thumb { position: relative; flex: 0 0 4.5rem; height: 4.5rem; border-radius: 0.6rem; overflow: hidden; background: var(--c-bg2h); display: flex; align-items: center; justify-content: center; }
.thumb img { width: 100%; height: 100%; object-fit: cover; }
.thumb .badge { position: absolute; bottom: 0.2rem; right: 0.2rem; background: rgba(0,0,0,.6); color: #fff; font-size: 0.6rem; font-weight: 700; padding: 0.1rem 0.3rem; border-radius: 0.3rem; }
.mini { font-size: 0.75rem; font-weight: 600; padding: 0.3rem 0.7rem; border-radius: 999px; border: 1px solid var(--c-line); color: var(--c-tx2); }
</style>
