<script setup>
import { onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { useScrollReveal } from './composables/useScrollReveal.js'
import { useCookieConsent } from './composables/useCookieConsent'
import { useAuth } from './composables/useAuth'
import NavBar from './components/NavBar.vue'
import FooterSection from './components/FooterSection.vue'
import BackToTop from './components/BackToTop.vue'
import CookieBanner from './components/CookieBanner.vue'
import { Analytics } from '@vercel/analytics/vue'
import { SpeedInsights } from '@vercel/speed-insights/vue'

useScrollReveal()

const route = useRoute()
const { caricaPreferenze } = useCookieConsent()
const { init: initAuth } = useAuth()

onMounted(() => {
  caricaPreferenze()
  initAuth()
})
</script>

<template>
  <a href="#main-content"
    class="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-[100] focus:bg-accent focus:text-white focus:px-4 focus:py-2 focus:rounded-lg focus:text-sm focus:font-semibold">
    Vai al contenuto principale
  </a>

  <!-- Admin pages skip the public layout -->
  <template v-if="route.path.startsWith('/admin')">
    <router-view />
  </template>

  <!-- padding = altezza della riga patrocini fissa, così nessuna pagina ci finisce sotto -->
  <div v-else class="pt-[var(--patrocini-h)]">
    <NavBar />
    <router-view />
    <FooterSection />
    <BackToTop />
    <CookieBanner />
    <Analytics />
    <SpeedInsights />
  </div>
</template>
