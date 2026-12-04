<script setup>
import { ref, onMounted } from 'vue'

const props = defineProps({
  showNumeri: { type: Boolean, default: true },
  showChiave: { type: Boolean, default: true },
})

const stats = [
  { value: '60',   unit: 'Media TV',             desc: 'Oltre 60 tv in tutta Italia hanno trasmesso il Viaggio con oltre 6 milioni di Share certificato Auditel.' },
  { value: '130',  unit: 'Testate',              desc: 'Oltre 130 testate stampa e online con più di 8 milioni di letture certificate Audipress/Nielsen.' },
  { value: '750+', unit: 'Impatto territoriale', desc: 'Oltre 750 persone presenti fisicamente alle tappe del Viaggio 2022.' },
  { value: '2',    unit: 'Panchine',             desc: 'A Formia, in Lazio, e a Pietramelara, in Campania, 2 panchine dedicate al Viaggio da Sclero 2022.' },
]

const chiavi = [
  { icon: 'M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z M15 11a3 3 0 11-6 0 3 3 0 016 0z',
    title: 'Attraversamento reale dell\'Italia',
    desc: 'Oltre 2.000 km a piedi, per quattro mesi consecutivi.' },
  { icon: 'M9 12l2 2 4-4M7.835 4.697a3.42 3.42 0 001.946-.806 3.42 3.42 0 014.438 0 3.42 3.42 0 001.946.806 3.42 3.42 0 013.138 3.138 3.42 3.42 0 00.806 1.946 3.42 3.42 0 010 4.438 3.42 3.42 0 00-.806 1.946 3.42 3.42 0 01-3.138 3.138 3.42 3.42 0 00-1.946.806 3.42 3.42 0 01-4.438 0 3.42 3.42 0 00-1.946-.806 3.42 3.42 0 01-3.138-3.138 3.42 3.42 0 00-.806-1.946 3.42 3.42 0 010-4.438 3.42 3.42 0 00.806-1.946 3.42 3.42 0 013.138-3.138z',
    title: 'Progetto già validato',
    desc: "Il 2027 nasce da un'esperienza concreta e dimostrata nel 2022." },
  { icon: 'M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z',
    title: 'Continuità quotidiana',
    desc: "La forza del viaggio è nella costanza, non nell'eccezione." },
  { icon: 'M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z',
    title: 'Valore che resta',
    desc: "Contenuti, relazioni e memoria che continuano oltre l'arrivo." },
]

const section = ref(null)
const visible = ref(false)
onMounted(() => {
  const obs = new IntersectionObserver(([e]) => { if (e.isIntersecting) visible.value = true }, { threshold: 0.1 })
  if (section.value) obs.observe(section.value)
})
</script>

<template>
  <!-- I numeri raccolti -->
  <section v-if="props.showNumeri" ref="section" class="section-muted py-10 md:py-20">
    <div class="section-pad">
      <!-- Header box — no photo, clean text on bg -->
      <div class="relative rounded-2xl overflow-hidden mb-6 reveal border edge"
        style="background: linear-gradient(135deg, rgba(240,80,34,0.06) 0%, transparent 60%)">
        <div class="relative z-10 p-10 md:p-16">
          <span class="accent-bar"></span>
          <p class="text-xs font-semibold tracking-widest uppercase mb-4" style="color:var(--accent-tx)">I numeri raccolti</p>
          <h2 class="text-4xl md:text-5xl font-bold tx mb-5 max-w-2xl">
            Dal 2021 al 2026<br>siamo apparsi ovunque.
          </h2>
          <p class="tx2 max-w-2xl leading-relaxed">
            Il Viaggio da Sclero è stato su Rai, Sky, Tv locali, Testate giornalistiche Nazionali.
            Siamo stati ospiti a Talk e presentazioni, in scuole e università.
          </p>
        </div>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <div v-for="(stat, i) in stats" :key="i"
          class="card-solid card-accent-top p-7 transition-all duration-[800ms] ease-[cubic-bezier(.4,0,.2,1)]"
          :class="visible ? 'opacity-100 translate-y-0 scale-100' : 'opacity-0 translate-y-6 scale-[0.96]'"
          :style="{ transitionDelay: i * 110 + 'ms' }">
          <p class="text-5xl font-bold mb-2 font-display" style="color:var(--accent-tx)">{{ stat.value }}</p>
          <p class="tx font-semibold text-sm mb-3 uppercase tracking-wide">{{ stat.unit }}</p>
          <p class="tx3 text-sm leading-relaxed">{{ stat.desc }}</p>
        </div>
      </div>
    </div>
  </section>

  <!-- La chiave del nuovo Viaggio -->
  <section v-if="props.showChiave" class="section-light py-10 md:py-20">
    <div class="section-pad">
      <div class="text-center mb-6 reveal">
        <span class="accent-bar accent-bar-center"></span>
        <p class="text-xs font-semibold tracking-widest uppercase mb-4" style="color:var(--accent-tx)">La chiave del nuovo viaggio</p>
        <h2 class="text-4xl md:text-5xl font-bold tx max-w-3xl mx-auto">
          Il Viaggio è solo la partenza,<br>l&#39;obiettivo è la condivisione
        </h2>
      </div>

      <div class="grid sm:grid-cols-2 lg:grid-cols-4 gap-5 mb-12">
        <div v-for="(item, i) in chiavi" :key="i"
          class="card-warm p-7 reveal-scale group"
          :style="{ transitionDelay: i * 90 + 'ms' }">
          <div class="w-11 h-11 rounded-xl flex items-center justify-center mb-5 group-hover:scale-110 transition-all duration-300"
            style="background:rgba(240,80,34,0.12); border:1px solid rgba(240,80,34,0.25);">
            <svg class="w-5 h-5" style="color:var(--accent-tx)" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" :d="item.icon"/>
            </svg>
          </div>
          <h3 class="tx font-bold text-sm mb-2 uppercase tracking-wide">{{ item.title }}</h3>
          <p class="tx2 text-sm leading-relaxed">{{ item.desc }}</p>
        </div>
      </div>

      <!-- Guinness banner hidden -->

    </div>
  </section>
</template>
