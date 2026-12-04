<script setup>
import { useCookieConsent } from '../composables/useCookieConsent'
import { patrocini } from '../data/patrocini'
const { riapriBanner } = useCookieConsent()
</script>

<template>
  <footer class="relative bg-stone-900 py-16">
    <!-- Gradient top border -->
    <div class="absolute top-0 left-0 right-0 h-px bg-gradient-to-r from-transparent via-accent/40 to-transparent"></div>
    <div class="section-pad">
      <div class="grid md:grid-cols-3 gap-12 mb-14">
        <!-- Brand -->
        <div>
          <img src="/logo.png" alt="Un Viaggio da Sclero APS" class="h-12 w-auto object-contain mb-6" />
          <p class="text-stone-400 text-sm leading-relaxed max-w-xs">
            Un Viaggio da Sclero è un progetto di cammino a piedi lungo l&#39;Italia.
            Un&#39;iniziativa dell&#39;Associazione APS che unisce esperienza diretta, narrazione continua e impatto sociale.
          </p>
        </div>

        <!-- Links -->
        <div>
          <p class="text-white font-semibold text-sm mb-5">Sito Web</p>
          <ul class="space-y-2.5">
            <li v-for="link in [
              { label: 'Chi siamo', to: '/chi-siamo' },
              { label: 'Il Viaggio 2027', to: '/il-viaggio-2027' },
              { label: 'Segui il viaggio', to: '/viaggio-live' },
              { label: 'Associazione', to: '/associazione' },
              { label: 'Media', to: '/media' },
              { label: 'Contatti', to: '/contatti' },
            ]" :key="link.label">
              <router-link :to="link.to" class="text-stone-400 hover:text-[#F05022] text-sm transition-colors duration-200">{{ link.label }}</router-link>
            </li>
            <!-- Pagine statiche, fuori dalla SPA -->
            <li><a href="/patrocini.html" class="text-stone-400 hover:text-[#F05022] text-sm transition-colors duration-200">Patrocini</a></li>
            <li><a href="/partner.html" class="text-stone-400 hover:text-[#F05022] text-sm transition-colors duration-200">Partner</a></li>
            <li><a href="/ringraziamenti.html" class="text-stone-400 hover:text-[#F05022] text-sm transition-colors duration-200">Ringraziamenti</a></li>
          </ul>
        </div>

        <!-- Contatti -->
        <div>
          <p class="text-white font-semibold text-sm mb-5">Assistenza</p>
          <ul class="space-y-2.5 text-stone-400 text-sm mb-6">
            <li><a href="mailto:info@unviaggiodascleroaps.org" class="hover:text-[#F05022] transition-colors duration-200">info@unviaggiodascleroaps.org</a></li>
            <li><a href="https://wa.me/393793668397" target="_blank" rel="noopener" class="hover:text-[#F05022] transition-colors duration-200">+39 379 366 8397</a></li>
            <li class="pt-3 border-t border-stone-700">
              <span class="text-stone-400 text-xs">CF/PI</span>
              <p class="text-stone-300 font-semibold">05613580264</p>
            </li>
          </ul>
          <div class="flex gap-3">
            <a href="https://www.instagram.com/unviaggiodascleroaps/" target="_blank" rel="noopener"
              class="w-9 h-9 rounded-lg bg-white/5 hover:bg-accent text-stone-400 hover:text-white flex items-center justify-center transition-all duration-200 hover:scale-110">
              <svg class="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zM12 0C8.741 0 8.333.014 7.053.072 2.695.272.273 2.69.073 7.052.014 8.333 0 8.741 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98C8.333 23.986 8.741 24 12 24c3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 5.838a6.162 6.162 0 100 12.324 6.162 6.162 0 000-12.324zM12 16a4 4 0 110-8 4 4 0 010 8zm6.406-11.845a1.44 1.44 0 100 2.881 1.44 1.44 0 000-2.881z"/>
              </svg>
            </a>
            <a href="https://www.facebook.com/profile.php?id=61587496840130" target="_blank" rel="noopener"
              class="w-9 h-9 rounded-lg bg-white/5 hover:bg-accent text-stone-400 hover:text-white flex items-center justify-center transition-all duration-200 hover:scale-110">
              <svg class="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/>
              </svg>
            </a>
            <a href="https://www.linkedin.com/company/un-viaggio-da-sclero-aps/?viewAsMember=true" target="_blank" rel="noopener"
              class="w-9 h-9 rounded-lg bg-white/5 hover:bg-accent text-stone-400 hover:text-white flex items-center justify-center transition-all duration-200 hover:scale-110">
              <svg class="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 01-2.063-2.065 2.064 2.064 0 112.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z"/>
              </svg>
            </a>
          </div>
        </div>
      </div>

      <!-- Patrocini: solo loghi, piccoli, su fondo bianco per restare leggibili -->
      <div class="mb-10 flex justify-center">
        <a href="/patrocini.html" aria-label="Patrocini"
          class="inline-flex flex-wrap items-center justify-center gap-x-6 gap-y-3 bg-white rounded-xl px-5 py-3 max-w-full">
          <img v-for="p in patrocini" :key="p.label" :src="p.logo" :alt="p.label" :title="p.label"
            class="h-8 w-auto object-contain" loading="lazy" />
        </a>
      </div>

      <div class="border-t border-stone-800 pt-8 flex flex-col md:flex-row items-center justify-between gap-4">
        <p class="text-stone-400 text-sm">© 2026 Un Viaggio da Sclero APS. All rights reserved.</p>
        <div class="flex flex-wrap gap-6 items-center justify-center">
          <a href="https://onecdn.io/media/termini-di-utilizzo-aps-un-viaggio-da-sclero-19c08123-ad77-425c-8c64-a08cc1d09989.pdf"
            target="_blank" class="text-stone-400 hover:text-[#F05022] text-xs transition-colors duration-200">Termini di utilizzo</a>
          <a href="https://onecdn.io/media/privacy-policy-aps-un-viaggio-da-sclero-fe32abfa-d624-4e79-b1c6-53e7164f50f4.pdf"
            target="_blank" class="text-stone-400 hover:text-[#F05022] text-xs transition-colors duration-200">Privacy Policy</a>
          <router-link to="/cookie-policy" class="text-stone-400 hover:text-[#F05022] text-xs transition-colors duration-200">Cookie Policy</router-link>
          <button @click="riapriBanner" class="text-stone-400 hover:text-[#F05022] text-xs transition-colors duration-200">Gestisci cookie</button>
        </div>
      </div>
    </div>
  </footer>
</template>
