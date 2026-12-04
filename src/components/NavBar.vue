<script setup>
import { ref, onMounted, onUnmounted, computed } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { useDarkMode } from '../composables/useDarkMode.js'
import { useAuth } from '../composables/useAuth'
import { patrocini } from '../data/patrocini'

const { isDark, toggle } = useDarkMode()
const { currentUser } = useAuth()
const router = useRouter()
const route = useRoute()
const isScrolled = ref(false)
const mobileOpen = ref(false)
const scrollProgress = ref(0)
const showBanner = ref(localStorage.getItem('gofundme-banner-dismissed') !== '1')

function dismissBanner() {
  showBanner.value = false
  localStorage.setItem('gofundme-banner-dismissed', '1')
}
const isInternalPage = computed(() => route.path !== '/')
const hasSolidHeader = computed(() => isScrolled.value || isInternalPage.value)
const logoSrc = computed(() => (!hasSolidHeader.value || isDark.value) ? '/logo-nav.png' : '/logo-nav-light.png')

const navLinks = [
  { label: 'Home', to: '/' },
  { label: 'Sostieni il Viaggio', to: '/sostieni' },
  { label: 'Chi siamo', to: '/chi-siamo' },
  { label: 'Il Viaggio 2027', to: '/il-viaggio-2027' },
  { label: 'Segui il viaggio', to: '/viaggio-live', live: true },
  { label: 'Associazione', to: '/associazione' },
  { label: 'sclHEROES', to: '/sclheroes' },
  { label: 'Media', to: '/media' },
  { label: 'Contatti', to: '/contatti' },
]

function onScroll() {
  isScrolled.value = window.scrollY > 60
  const docH = document.documentElement.scrollHeight - window.innerHeight
  scrollProgress.value = docH > 0 ? (window.scrollY / docH) * 100 : 0
}
onMounted(() => window.addEventListener('scroll', onScroll))
onUnmounted(() => window.removeEventListener('scroll', onScroll))

function navigateTo(path) {
  mobileOpen.value = false
  router.push(path)
}
</script>

<template>
  <header :class="[
    // sfondo pieno (non semitrasparente): su iPhone la sfocatura non funziona sopra mappe e video,
    // che si vedrebbero scorrere sotto il menu; translateZ tiene l'header su un livello suo (niente tremolii)
    'fixed top-0 left-0 right-0 z-50 transition-all duration-500 [transform:translateZ(0)]',
    hasSolidHeader
      ? (isDark ? 'bg-stone-900 border-b border-white/10' : 'bg-white border-b border-stone-200')
      : 'bg-transparent'
  ]">
    <!-- Patrocini: riga bianca sempre visibile, in tutti i temi -->
    <div class="patrocini-strip">
      <div class="patrocini-strip-inner">
        <span class="patrocini-strip-label">Con il patrocinio di</span>
        <a v-for="p in patrocini" :key="p.label" :href="p.href" target="_blank" rel="noopener"
          :title="p.label" :aria-label="p.label">
          <img :src="p.logo" :alt="p.label" />
        </a>
      </div>
    </div>
    <!-- Scroll progress bar -->
    <div class="absolute top-[var(--patrocini-h)] left-0 h-[2px] bg-accent transition-all duration-100"
      :style="{ width: scrollProgress + '%' }" />
    <div :class="['section-pad flex items-center justify-between', hasSolidHeader ? 'py-2' : 'py-3']">
      <router-link to="/" @click.prevent="navigateTo('/')">
        <img :src="logoSrc" alt="Un Viaggio da Sclero APS" class="h-12 md:h-16 w-auto object-contain" />
      </router-link>

      <nav class="hidden xl:flex items-center gap-7 whitespace-nowrap">
        <router-link v-for="link in navLinks" :key="link.to"
          :to="link.to"
          :class="['text-sm font-medium tracking-wide transition-colors hover:text-accent',
            hasSolidHeader ? (isDark ? 'text-white/70' : 'text-stone-700') : 'text-white/80', link.live && 'inline-flex items-center gap-1.5']">
          <span v-if="link.live" class="w-2 h-2 rounded-full bg-[#F05022] animate-pulse" aria-hidden="true"></span>
          {{ link.label }}
        </router-link>

        <!-- Admin shortcut — only visible when authenticated -->
        <router-link
          v-if="currentUser"
          to="/admin"
          :class="['w-9 h-9 rounded-full flex items-center justify-center border transition-all hover:border-accent hover:text-accent',
            hasSolidHeader ? (isDark ? 'border-white/20 text-white/40' : 'border-stone-300 text-stone-400') : 'border-white/30 text-white/50']"
          title="Pannello admin"
        >
          <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"/><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"/>
          </svg>
        </router-link>

        <button @click="toggle"
          :class="['w-9 h-9 rounded-full flex items-center justify-center border transition-all hover:border-accent cursor-pointer',
            hasSolidHeader ? (isDark ? 'border-white/20 text-white/60' : 'border-stone-300 text-stone-600') : 'border-white/30 text-white/70']"
          :aria-label="isDark ? 'Passa a light mode' : 'Passa a dark mode'">
          <svg v-if="isDark" class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
              d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364-6.364l-.707.707M6.343 17.657l-.707.707M17.657 17.657l-.707-.707M6.343 6.343l-.707-.707M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/>
          </svg>
          <svg v-else class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
              d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z"/>
          </svg>
        </button>
      </nav>

      <div class="xl:hidden flex items-center gap-3">
        <button @click="toggle" :class="['p-1.5', hasSolidHeader && !isDark ? 'text-stone-800' : 'text-white']">
          <svg v-if="isDark" class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
              d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364-6.364l-.707.707M6.343 17.657l-.707.707M17.657 17.657l-.707-.707M6.343 6.343l-.707-.707M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/>
          </svg>
          <svg v-else class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
              d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z"/>
          </svg>
        </button>
        <button :class="['p-2', hasSolidHeader && !isDark ? 'text-stone-800' : 'text-white']"
          @click="mobileOpen = !mobileOpen" aria-label="Menu">
          <svg v-if="!mobileOpen" class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6h16M4 12h16M4 18h16"/>
          </svg>
          <svg v-else class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"/>
          </svg>
        </button>
      </div>
    </div>

    <!-- GoFundMe ribbon -->
    <Transition name="ribbon">
      <div v-if="showBanner && hasSolidHeader"
        class="bg-accent">
        <div class="section-pad py-2 flex items-center justify-between gap-4">
          <div class="flex items-center gap-2 min-w-0 flex-wrap">
            <span :class="['text-xs font-semibold text-white shrink-0']">Sostieni il Viaggio 2027 —</span>
            <router-link
              to="/sostieni"
              class="text-xs font-bold text-white underline underline-offset-2 hover:no-underline truncate">
              Sostienici →
            </router-link>
          </div>
          <button @click="dismissBanner"
            class="shrink-0 text-white/80 hover:text-white transition-colors p-0.5"
            aria-label="Chiudi">
            <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5" d="M6 18L18 6M6 6l12 12"/>
            </svg>
          </button>
        </div>
      </div>
    </Transition>

    <Transition name="slide">
      <div v-if="mobileOpen"
        :class="['xl:hidden border-t section-pad py-6 flex flex-col gap-5', isDark ? 'bg-stone-900 border-white/10' : 'bg-white border-stone-200']">
        <router-link v-for="link in navLinks" :key="link.to"
          :to="link.to" @click="mobileOpen = false"
          :class="['text-base font-medium hover:text-accent transition-colors', isDark ? 'text-white/80' : 'text-stone-800', link.live && 'inline-flex items-center gap-2']">
          <span v-if="link.live" class="w-2 h-2 rounded-full bg-[#F05022] animate-pulse" aria-hidden="true"></span>
          {{ link.label }}
        </router-link>
      </div>
    </Transition>
  </header>
</template>

<style scoped>
.patrocini-strip {
  height: var(--patrocini-h);
  background: #fff;
  border-bottom: 1px solid #E7E5E4;
}
/* Una riga sola: con tanti patrocini scorre in orizzontale invece di andare a capo.
   "safe center" la tiene centrata finché c'è spazio, senza tagliare il primo logo dopo. */
.patrocini-strip-inner {
  height: 100%;
  max-width: 90rem;
  margin: 0 auto;
  padding: 0 clamp(1.25rem, 5vw, 5rem);
  display: flex;
  align-items: center;
  justify-content: safe center;
  gap: 1.75rem;
  overflow-x: auto;
  scrollbar-width: none;
}
.patrocini-strip-inner::-webkit-scrollbar { display: none; }
.patrocini-strip-label {
  flex-shrink: 0;
  font-size: 0.65rem;
  font-weight: 700;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: #78716C;
  white-space: nowrap;
}
.patrocini-strip a { flex-shrink: 0; display: flex; align-items: center; height: 100%; }
.patrocini-strip img {
  height: calc(var(--patrocini-h) - 0.7rem);
  width: auto;
  object-fit: contain;
}
@media (max-width: 640px) {
  /* Mobile: la dicitura diventa una riga minuscola centrata sopra i loghi */
  .patrocini-strip { position: relative; }
  .patrocini-strip-label {
    position: absolute; top: 0.22rem; left: 0; right: 0; text-align: center;
    font-size: 0.625rem; letter-spacing: 0.16em; line-height: 1; color: #57534E;
  }
  .patrocini-strip img { height: min(calc(var(--patrocini-h) - 1.45rem), 9.4vw); }
  .patrocini-strip-inner {
    gap: clamp(0.4rem, 2.5vw, 0.75rem); padding: 0.8rem clamp(0.4rem, 2.5vw, 0.75rem) 0.2rem;
  }
}
.slide-enter-active, .slide-leave-active { transition: all 0.3s ease; }
.slide-enter-from, .slide-leave-to { opacity: 0; transform: translateY(-10px); }
.ribbon-enter-active, .ribbon-leave-active { transition: all 0.25s ease; }
.ribbon-enter-from, .ribbon-leave-to { opacity: 0; max-height: 0; }
</style>
