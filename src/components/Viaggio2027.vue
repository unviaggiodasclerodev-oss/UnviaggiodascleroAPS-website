<script setup>
import { ref, onMounted } from 'vue'

const videoRef = ref(null)
const isPlaying = ref(false)
const isMuted = ref(true)

onMounted(() => {
  if (videoRef.value) {
    videoRef.value.muted = true
    videoRef.value.play().then(() => { isPlaying.value = true }).catch(() => {})
  }
})

function togglePlay() {
  if (!videoRef.value) return
  isPlaying.value ? videoRef.value.pause() : videoRef.value.play()
}

function toggleMute() {
  if (!videoRef.value) return
  videoRef.value.muted = !videoRef.value.muted
  isMuted.value = videoRef.value.muted
}

const props = defineProps({
  showTappe: {
    type: Boolean,
    default: true,
  },
})

const perche = [
  { title: 'Cosa è il Viaggio 2027',
    desc: "Oltre 2.000 chilometri a piedi, per mesi consecutivi, da Sud a Nord. Un percorso continuo, misurabile e documentato giorno dopo giorno, senza eventi spot e senza scorciatoie. Non è simbolico. Succede davvero." },
  { title: 'Perché nasce il Viaggio del 2027',
    desc: "Nel 2022 un cammino a piedi ha attraversato l'Italia trasformando un'esperienza personale in un racconto collettivo. Il 2027 nasce da lì: non come replica, ma come evoluzione naturale di ciò che è già accaduto. Questo non è un'idea nuova. È una continuità." },
  { title: 'Un racconto che accompagna il cammino',
    desc: "Il viaggio viene condiviso lungo il percorso: immagini, video e incontri reali nei territori attraversati. Non per spettacolarizzare, ma per rendere visibile il tempo, la fatica e la presenza. Il racconto segue i passi, non li precede." },
  { title: 'Perché conta',
    desc: "Il Viaggio 2027 non si esaurisce all'arrivo. Lascia relazioni, memoria, contenuti e una traccia concreta nei territori e nelle persone che lo attraversano. Un viaggio che continua anche dopo." },
]

const tappe = [
  { data: 'Dom 21 feb', luogo: 'Taranto',            desc: 'La prima "fermata" dopo i primi 100km',
    img: '/images/Taranto.jpg' },
  { data: 'Ven 26 feb', luogo: 'Matera',             desc: 'La tappa della Basilicata',
    img: '/images/Matera.jpg' },
  { data: 'Dom 7 mar',  luogo: 'San Gregorio Magno', desc: 'La prima città della Campania',
    img: 'https://images.unsplash.com/photo-1519904981063-b0cf448d479e?w=600&q=75&fit=crop' },
  { data: 'Dom 14 mar', luogo: 'Napoli',             desc: 'La città più incredibile del Viaggio',
    img: '/images/Napoli.jpg' },
  { data: 'Ven 19 mar', luogo: 'Formia',             desc: 'Per me è come ritornare a casa',
    img: '/images/formia.jpg' },
  { data: 'Lun 29 mar', luogo: 'Roma',               desc: 'La capitale del mondo',
    img: '/images/Roma.jpg' },
  { data: 'Mar 6 apr',  luogo: 'Orvieto',            desc: 'In Umbria',
    img: '/images/Orvieto.jpg' },
  { data: 'Dom 11 apr', luogo: 'Torrenieri',         desc: 'Un ultimo saluto al centro Italia',
    img: '/images/Sentiero-Torrenieri.jpg' },
  { data: 'Dom 18 apr', luogo: 'Pontedera',          desc: 'Inizia la magia della Toscana',
    img: '/images/pontedera.jpg' },
  { data: 'Sab 24 apr', luogo: 'La Spezia',          desc: 'Verso il Nord',
    img: '/images/Laspeiza.jpg' },
  { data: 'Sab 1 mag',  luogo: 'Genova',             desc: 'La fine del mare',
    img: '/images/Genova.jpg' },
  { data: 'Ven 7 mag',  luogo: 'Nizza Monferrato',   desc: 'Nelle Langhe piemontesi',
    img: 'https://images.unsplash.com/photo-1504279577054-acfeccf8fc52?w=600&q=75&fit=crop' },
  { data: 'Ven 14 mag', luogo: 'Torino',             desc: 'Inizia il rientro verso casa',
    img: '/images/torino1.jpg' },
  { data: 'Sab 22 mag', luogo: 'Milano',             desc: 'La capitale economica italiana',
    img: '/images/Milano.jpg' },
  { data: 'Dom 30 mag', luogo: 'Verona',             desc: 'La giornata mondiale della Sclerosi Multipla',
    img: '/images/Verona.jpg' },
]
</script>

<template>
  <!-- Viaggio 2027 -->
  <section id="viaggio-2027" class="section-muted py-10 md:py-20 journey-line-wrap">
    <div class="relative z-10 section-pad">
      <div class="text-center mb-6 reveal">
        <span class="accent-bar accent-bar-center"></span>
        <p class="text-accent text-xs font-semibold tracking-widest uppercase mb-4">Affinare ciò che è già successo nel 2022</p>
        <h2 class="text-4xl md:text-5xl font-bold tx mb-4">Un Viaggio da Sclero 2027</h2>
      </div>

      <!-- Side-by-side: photo left, cards right -->
      <div class="grid md:grid-cols-2 gap-12 items-stretch mb-16">
        <div class="reveal flex">
          <div class="relative rounded-2xl overflow-hidden shadow-2xl w-full self-stretch">
            <img src="/images/cammin.jpg" alt="Il cammino" class="w-full h-full object-cover" />
            <div class="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent"></div>
            <div class="absolute bottom-0 left-0 right-0 p-8">
              <p class="text-white font-bold text-2xl font-display uppercase leading-tight">
                2.000 km<br><span style="color:#fef700">a piedi</span>
              </p>
              <p class="text-white/70 text-sm mt-2">Da Santa Maria di Leuca a Verona, primavera 2027</p>
            </div>
          </div>
        </div>
        <div class="grid grid-cols-1 gap-5">
          <div v-for="(item, i) in perche" :key="i"
            class="card-solid p-7 reveal group"
            :style="{ transitionDelay: i * 80 + 'ms' }">
            <div class="flex items-center gap-3 mb-3">
              <span class="w-8 h-8 rounded-full flex items-center justify-center shrink-0 text-xs font-bold text-white"
                style="background:var(--accent-bg)">{{ String(i + 1).padStart(2, '0') }}</span>
              <h3 class="tx font-bold uppercase tracking-wide text-sm">{{ item.title }}</h3>
            </div>
            <p class="tx2 text-sm leading-relaxed pl-11">{{ item.desc }}</p>
          </div>
        </div>
      </div>

      <!-- Verso la pagina live: mappa, tappe, posizione di Michele -->
      <div class="text-center reveal">
        <router-link to="/viaggio-live"
          class="group inline-flex items-center gap-2.5 bg-accent text-white font-semibold px-9 py-4 rounded-full transition-all text-sm tracking-wide shadow-lg shadow-accent/25 hover:shadow-accent/40">
          <span class="w-2 h-2 rounded-full bg-white animate-pulse" aria-hidden="true"></span>
          Segui il viaggio
          <span class="inline-block group-hover:translate-x-1 transition-transform" aria-hidden="true">&rarr;</span>
        </router-link>
        <p class="tx2 text-sm mt-3">Mappa, tappe e posizione di Michele in tempo reale</p>
      </div>
    </div>
  </section>

  <!-- Percorso video — standalone section between cards and tappe -->
  <section v-if="props.showTappe" class="section-muted pt-4 md:pt-20 pb-10 md:pb-20">
    <div class="section-pad">
      <div class="relative rounded-2xl overflow-hidden min-h-[40vh] md:min-h-[52vh] reveal" style="background:#0A0A0A">
        <video
          ref="videoRef"
          src="/percorso.mp4"
          class="absolute inset-0 w-full h-full object-cover"
          muted
          loop
          playsinline
          preload="metadata"
          @play="isPlaying = true"
          @pause="isPlaying = false"
        ></video>
        <div class="absolute inset-0 bg-gradient-to-t from-black/60 via-black/10 to-transparent pointer-events-none"></div>
        <div class="absolute bottom-4 right-4 z-10 flex gap-2">
          <button
            @click="toggleMute"
            class="w-9 h-9 rounded-full bg-white/10 hover:bg-white/25 backdrop-blur-sm flex items-center justify-center transition-colors text-white"
            :aria-label="isMuted ? 'Attiva audio' : 'Disattiva audio'"
          >
            <svg v-if="isMuted" class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
                d="M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z"/>
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2"/>
            </svg>
            <svg v-else class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
                d="M15.536 8.464a5 5 0 010 7.072M12 6v12M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z"/>
            </svg>
          </button>
          <button
            @click="togglePlay"
            class="w-9 h-9 rounded-full bg-white/10 hover:bg-white/25 backdrop-blur-sm flex items-center justify-center transition-colors text-white"
            :aria-label="isPlaying ? 'Pausa' : 'Riproduci'"
          >
            <svg v-if="isPlaying" class="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
              <path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/>
            </svg>
            <svg v-else class="w-4 h-4 ml-0.5" fill="currentColor" viewBox="0 0 24 24">
              <path d="M8 5v14l11-7z"/>
            </svg>
          </button>
        </div>
      </div>
    </div>
  </section>

  <!-- Le Tappe -->
  <section v-if="props.showTappe" class="section-light py-10 md:py-20">
    <div class="section-pad">
      <div class="text-center mb-6 reveal">
        <span class="accent-bar accent-bar-center"></span>
        <p class="text-accent text-xs font-semibold tracking-widest uppercase mb-4">Le Tappe</p>
        <h2 class="text-4xl md:text-5xl font-bold tx mb-3">
          Qui è dove potremo incontrarci
        </h2>
        <p class="tx3 text-lg">durante il 2027</p>
      </div>

      <div class="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
        <div v-for="(tappa, i) in tappe" :key="i"
          class="card-solid overflow-hidden group reveal"
          :style="{ transitionDelay: (i % 6) * 60 + 'ms' }">
          <!-- City photo -->
          <div class="relative aspect-[16/10] overflow-hidden bg-muted">
            <img :src="tappa.img" :alt="tappa.luogo" loading="lazy"
              class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700 ease-out" />
            <div class="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent"></div>
            <span class="absolute bottom-3 left-4 text-white font-bold text-base tracking-wide font-display uppercase drop-shadow-md">{{ tappa.luogo }}</span>
            <span class="absolute top-3 right-3 text-white text-[10px] font-bold px-2.5 py-1 rounded-full shadow-sm"
              style="background:var(--accent-bg)">
              {{ String(i + 1).padStart(2, '0') }}
            </span>
          </div>
          <!-- Content -->
          <div class="p-5">
            <p class="font-medium text-xs mb-1.5 tracking-wide" style="color:var(--accent-tx)">{{ tappa.data }}</p>
            <p class="tx2 text-sm leading-snug">{{ tappa.desc }}</p>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>
