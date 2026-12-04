<script setup>
// Indicatore di lettura: un escursionista stilizzato (cappello, zaino e bastoncino)
// cammina lungo un sentiero tratteggiato sotto l'header, da sinistra (inizio pagina)
// a destra (fine pagina). Muove le gambe solo mentre si scorre; scorrendo verso l'alto si gira.
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'

// uscita = true (es. menu mobile aperto): Michele cammina fino al bordo destro e poi si dissolve
const props = defineProps({ uscita: { type: Boolean, default: false } })
const fase = ref('') // '' | 'esce' (cammina verso il bordo) | 'uscito' (dissolto)
let timerUscita = 0
watch(() => props.uscita, on => {
  clearTimeout(timerUscita)
  if (on) {
    indietro.value = false
    fase.value = 'esce'
    // durata proporzionale alla strada che manca, così il passo resta lo stesso
    const ms = Math.max(1600, (1 - progresso.value) * 6000)
    durataUscita.value = ms
    timerUscita = window.setTimeout(() => { fase.value = 'uscito' }, ms)
  } else {
    fase.value = ''
    aggiorna()
  }
})
const durataUscita = ref(6000)

const progresso = ref(0)      // 0–1
const cammina = ref(false)
const indietro = ref(false)
const visibile = ref(false)   // solo se la pagina scorre davvero

// Fermo all'inizio o alla fine della pagina: l'omino sparisce (ricompare appena si scorre)
const aiBordi = computed(() => !fase.value && !cammina.value && (progresso.value <= 0.002 || progresso.value >= 0.998))

let ultimoY = 0
let timer = 0
let raf = 0

function aggiorna() {
  raf = 0
  const y = window.scrollY
  const max = document.documentElement.scrollHeight - window.innerHeight
  visibile.value = max > 200
  progresso.value = max > 0 ? Math.min(1, Math.max(0, y / max)) : 0
  if (Math.abs(y - ultimoY) > 1 && !fase.value) {
    indietro.value = y < ultimoY
    cammina.value = true
    clearTimeout(timer)
    timer = window.setTimeout(() => { cammina.value = false }, 220)
  }
  ultimoY = y
}
function onScroll() { if (!raf) raf = requestAnimationFrame(aggiorna) }

let ro
onMounted(() => {
  ultimoY = window.scrollY
  aggiorna()
  window.addEventListener('scroll', onScroll, { passive: true })
  // la lunghezza della pagina cambia (immagini, sezioni caricate dopo): si ricalcola
  ro = new ResizeObserver(onScroll)
  ro.observe(document.body)
})
onUnmounted(() => {
  window.removeEventListener('scroll', onScroll)
  ro?.disconnect()
  cancelAnimationFrame(raf)
  clearTimeout(timer)
  clearTimeout(timerUscita)
})
</script>

<template>
  <div v-show="visibile" class="sentiero" aria-hidden="true">
    <div class="fatto" :style="{ width: `calc(${progresso} * (100% - var(--omino-w)) + var(--omino-w) / 2)` }" />
    <div :class="['omino', (cammina || fase === 'esce') && 'cammina', indietro && 'indietro', (aiBordi || fase === 'uscito') && 'nascosto', fase && 'in-uscita']"
      :style="fase
        ? { left: 'calc(100% - var(--omino-w))', transitionDuration: `${durataUscita}ms, 350ms` }
        : { left: `calc(${progresso} * (100% - var(--omino-w)))` }">
      <svg viewBox="0 -17 40 75" class="corpo">
        <!-- gamba dietro -->
        <g class="gamba gamba-b">
          <rect x="17.6" y="34" width="4.8" height="18" rx="2.2" fill="#D9A77F" />
          <rect x="16.8" y="32" width="6.4" height="8" rx="2" fill="#B9A77A" />
          <rect x="17" y="50.5" width="8.5" height="4.5" rx="1.8" fill="#2F2F2F" />
        </g>
        <!-- braccio dietro -->
        <g class="braccio braccio-b">
          <rect x="19" y="20" width="4" height="13" rx="2" fill="#C9956D" />
        </g>
        <!-- zaino -->
        <rect x="5.5" y="15" width="10.5" height="19" rx="3.2" fill="#B3262E" />
        <rect x="6.5" y="12.5" width="8.5" height="5" rx="2.2" fill="#8F1D24" />
        <rect x="4.6" y="25" width="3" height="7" rx="1.2" fill="#8F1D24" />
        <!-- busto (maglietta blu da cammino) -->
        <rect x="14" y="17.5" width="13" height="17.5" rx="4" fill="#2F6FD1" />
        <path d="M15.5 19.5 L21.5 29" stroke="#8F1D24" stroke-width="2" stroke-linecap="round" />
        <!-- gamba davanti -->
        <g class="gamba gamba-a">
          <rect x="17.6" y="34" width="4.8" height="18" rx="2.2" fill="#E3B48C" />
          <rect x="16.8" y="32" width="6.4" height="8" rx="2" fill="#C8B88A" />
          <rect x="17" y="50.5" width="8.5" height="4.5" rx="1.8" fill="#3B3B3B" />
        </g>
        <!-- collo -->
        <rect x="18.2" y="13" width="5" height="6" rx="2" fill="#E3B48C" />
        <!-- braccio davanti con bastoncino -->
        <g class="braccio braccio-a">
          <line x1="23" y1="32" x2="29" y2="55" stroke="#5A5A5A" stroke-width="1.3" stroke-linecap="round" />
          <rect x="19" y="20" width="4" height="13" rx="2" fill="#E3B48C" />
          <rect x="18.4" y="18.5" width="5.2" height="5.5" rx="2" fill="#2F6FD1" />
        </g>
        <!-- testa stilizzata con cappello da trekking (guarda nella direzione di marcia) -->
        <circle cx="21" cy="6" r="8" fill="#E3B48C" />
        <circle cx="25.6" cy="5.2" r="1" fill="#3B3B3B" />
        <path d="M23.5 9.6 Q25.5 10.8 27.2 9.4" stroke="#8A5A3C" stroke-width="0.9" fill="none" stroke-linecap="round" />
        <path d="M12.6 3 Q13 -5.5 21 -5.5 Q29 -5.5 29.4 3 Z" fill="#6B7A3A" />
        <rect x="10" y="1.6" width="22" height="2.6" rx="1.3" fill="#56632E" />
      </svg>
    </div>
  </div>
</template>

<style scoped>
.sentiero {
  --omino-w: 1.6rem;
  /* l'omino cammina SUL bordo inferiore dell'header: il tratteggio coincide con il bordo */
  position: absolute; left: 0; right: 0; bottom: 0;
  height: 2.05rem; pointer-events: none; z-index: 5;
}
/* sentiero tratteggiato: tutto il percorso (tenue) e il tratto già fatto (arancione) */
.sentiero::before, .fatto {
  content: ''; position: absolute; left: 0; bottom: -2px; height: 0;
  border-top: 2px dashed rgba(240, 80, 34, 0.3);
}
.sentiero::before { right: 0; }
.fatto { border-top-color: #F05022; }

.omino {
  position: absolute; bottom: -1px; width: var(--omino-w); height: 100%;
  transition: left 120ms linear, opacity 350ms ease;
  filter: drop-shadow(0 2px 3px rgba(0, 0, 0, 0.25));
}
.omino.nascosto { opacity: 0; }
.omino.in-uscita { transition-property: left, opacity; transition-timing-function: linear, ease; }
/* passo più lento e tranquillo mentre esce di scena */
.in-uscita.cammina .corpo, .in-uscita.cammina .gamba, .in-uscita.cammina .braccio { animation-duration: 0.95s; }
.omino.indietro .corpo { transform: scaleX(-1); }
.corpo { width: 100%; height: 100%; overflow: visible; transform-origin: 50% 50%; }

.gamba { transform-box: view-box; transform-origin: 20px 35px; }
.braccio { transform-box: view-box; transform-origin: 21px 21px; }

.cammina .corpo { animation: bob 0.5s ease-in-out infinite; }
.cammina .gamba-a, .cammina .braccio-b { animation: passo 0.5s ease-in-out infinite alternate; }
.cammina .gamba-b, .cammina .braccio-a { animation: passo 0.5s ease-in-out infinite alternate-reverse; }
.cammina.indietro .corpo { animation-name: bob-indietro; }

@keyframes passo { from { transform: rotate(24deg); } to { transform: rotate(-24deg); } }
@keyframes bob { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-1.5px); } }
@keyframes bob-indietro { 0%, 100% { transform: scaleX(-1) translateY(0); } 50% { transform: scaleX(-1) translateY(-1.5px); } }

@media (min-width: 768px) {
  .sentiero { --omino-w: 1.7rem; height: 2.15rem; }
}
@media (prefers-reduced-motion: reduce) {
  .cammina .corpo, .cammina .gamba, .cammina .braccio { animation: none; }
  .omino { transition: none; }
}
</style>
