<script setup>
// Compact trust-bar teaser — the full listing (plus Partner e Ringraziamenti)
// lives on the dedicated external pages linked at the bottom.
const patrocini = [
  { label: 'Regione del Veneto', logo: '/patrocini/regione-veneto-colore.png', href: 'https://www.regione.veneto.it' },
  { label: 'Comune di Valdobbiadene', logo: '/patrocini/Stemma-di-Valdobbiadene.webp', href: 'https://comune.valdobbiadene.tv.it' },
  { label: 'Colline del Prosecco di Conegliano e Valdobbiadene', logo: '/patrocini/Associazione_color-positivo%20(7)%20(4).png', href: 'https://collineconeglianovaldobbiadene.it/' },
  { label: 'AISM — Associazione Italiana Sclerosi Multipla', logo: '/patrocini/aism.png', href: 'https://www.aism.it' },
  { label: 'Ministero del Turismo', logo: '/patrocini/ministero-turismo.png', href: 'https://www.ministeroturismo.gov.it' },
]
</script>

<template>
  <section class="section-light py-8 md:py-10 border-b edge">
    <div class="section-pad text-center">
      <p class="text-xs font-semibold tracking-widest uppercase tx3 mb-6">Con il patrocinio di</p>
      <div class="flex flex-wrap items-center justify-center gap-x-10 gap-y-6 mb-7">
        <a v-for="p in patrocini" :key="p.label"
          :href="p.href" target="_blank" rel="noopener" :aria-label="p.label"
          class="opacity-70 hover:opacity-100 transition-opacity duration-300">
          <img :src="p.logo" :alt="p.label" class="h-9 md:h-11 w-auto max-w-[8.5rem] object-contain" />
        </a>
      </div>
      <a href="/patrocini.html" class="group inline-flex items-center gap-1.5 text-sm font-semibold text-accent hover:underline">
        Scopri tutti i patrocini e i partner
        <span class="group-hover:translate-x-1 transition-transform">&rarr;</span>
      </a>
    </div>
  </section>
</template>
