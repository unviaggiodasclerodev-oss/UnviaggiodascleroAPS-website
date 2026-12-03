<script setup>
// Same one-at-a-time crossfade used on /patrocini.html — every logo shares
// the identical keyframes but a staggered animation-delay, so exactly one
// is ever visible. Timing matches that page: 3s per logo, 0.6s fade edges.
const patrocini = [
  { label: 'Regione del Veneto', logo: '/patrocini/regione-veneto-colore.png', href: 'https://www.regione.veneto.it' },
  { label: 'Comune di Valdobbiadene', logo: '/patrocini/Stemma-di-Valdobbiadene.webp', href: 'https://comune.valdobbiadene.tv.it', showLabel: true },
  { label: 'Colline del Prosecco di Conegliano e Valdobbiadene', logo: '/patrocini/Associazione_color-positivo%20(7)%20(4).png', href: 'https://collineconeglianovaldobbiadene.it/' },
  { label: 'AISM — Associazione Italiana Sclerosi Multipla', logo: '/patrocini/aism.png', href: 'https://www.aism.it', scale: 1.45 },
  { label: 'Ministero del Turismo', logo: '/patrocini/ministero-turismo.png', href: 'https://www.ministeroturismo.gov.it' },
]

const PER_ITEM = 3 // seconds per logo
const TOTAL = patrocini.length * PER_ITEM
</script>

<template>
  <section class="section-light py-14 md:py-20">
    <div class="section-pad text-center">
      <span class="accent-bar accent-bar-center reveal"></span>
      <p class="text-accent text-xs font-semibold tracking-widest uppercase mb-10 reveal">Con il patrocinio di</p>

      <div class="showcase reveal">
        <a v-for="(p, i) in patrocini" :key="p.label"
          :href="p.href" target="_blank" rel="noopener" :aria-label="p.label"
          :style="{ animationDelay: (i * PER_ITEM) + 's', '--scale': p.scale || 1 }">
          <img :src="p.logo" :alt="p.label" />
          <span v-if="p.showLabel">{{ p.label }}</span>
        </a>
      </div>

      <a href="/patrocini.html" class="group inline-flex items-center gap-1.5 text-sm font-semibold text-accent hover:underline">
        Scopri tutti i patrocini e i partner
        <span class="group-hover:translate-x-1 transition-transform">&rarr;</span>
      </a>
    </div>
  </section>
</template>

<style scoped>
.showcase {
  position: relative;
  width: 100%;
  height: 11rem;
  max-width: 28rem;
  margin: 0 auto 2.5rem;
}
.showcase a {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.6rem;
  text-decoration: none;
  opacity: 0;
  pointer-events: none;
  animation-name: patrocini-fade;
  animation-duration: v-bind(TOTAL + 's');
  animation-timing-function: ease-in-out;
  animation-iteration-count: infinite;
  animation-fill-mode: both;
}
/* opacity interpolates smoothly; pointer-events is a discrete property so
   it flips once at the midpoint of the interval it's defined over — fine
   for click-through hygiene, but doing the same trick with opacity or
   visibility would make the fade itself pop instead of blend. */
@keyframes patrocini-fade {
  0%, 20%, 100% { opacity: 0; pointer-events: none; }
  4%, 16% { opacity: 1; pointer-events: auto; }
}
.showcase img {
  height: calc(6.5rem * var(--scale, 1));
  max-width: 100%;
  width: auto;
  object-fit: contain;
}
.showcase span {
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--c-tx3);
}

@media (max-width: 640px) {
  .showcase { height: 8rem; max-width: 20rem; margin-bottom: 1.75rem; }
  .showcase img { height: calc(4.5rem * var(--scale, 1)); }
}
</style>
