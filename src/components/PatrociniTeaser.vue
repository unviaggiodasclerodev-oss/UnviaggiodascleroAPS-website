<script setup>
// Tutti i patrocini in fila e sempre visibili (niente più dissolvenza a rotazione).
// La riga va a capo da sola quando ne arrivano altri: basta aggiungerli in src/data/patrocini.ts.
import { patrocini } from '../data/patrocini'
</script>

<template>
  <section class="section-light py-14 md:py-20">
    <div class="section-pad text-center">
      <span class="accent-bar accent-bar-center reveal"></span>
      <p class="text-accent text-xs font-semibold tracking-widest uppercase mb-10 reveal">Con il patrocinio di</p>

      <div class="patrocini-row reveal">
        <a v-for="p in patrocini" :key="p.label"
          :href="p.href" target="_blank" rel="noopener" :aria-label="p.label" :title="p.label"
          :style="{ '--scale': p.scale || 1 }">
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
.patrocini-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 2rem 3.5rem;
  max-width: 72rem;
  margin: 0 auto 3rem;
}
.patrocini-row a {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.4rem;
  text-decoration: none;
  transition: transform 0.2s ease;
}
.patrocini-row a:hover { transform: translateY(-2px); }
.patrocini-row img {
  height: calc(4.5rem * var(--scale, 1));
  max-width: 14rem;
  width: auto;
  object-fit: contain;
}
.patrocini-row span {
  font-size: 0.75rem;
  font-weight: 600;
  color: var(--c-tx3);
}

@media (max-width: 640px) {
  .patrocini-row { gap: 1.5rem 2rem; margin-bottom: 2rem; }
  .patrocini-row img { height: calc(3.25rem * var(--scale, 1)); max-width: 9.5rem; }
}
</style>
