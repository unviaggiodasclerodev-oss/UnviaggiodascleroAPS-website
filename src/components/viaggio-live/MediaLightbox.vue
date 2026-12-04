<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import type { ViaggioMedia, Tappa } from '../../composables/useViaggioLive'
import { youtubeId } from '../../composables/useViaggioLive'

const props = defineProps<{ items: ViaggioMedia[]; start: number; tappe: Tappa[] }>()
const emit = defineEmits<{ chiudi: [] }>()

const i = ref(props.start)
watch(() => props.start, v => { i.value = v })
const m = computed(() => props.items[i.value])
const tappa = computed(() => props.tappe.find(t => t.id === m.value?.tappa_id) ?? null)
const ytId = computed(() => (m.value?.tipo === 'youtube' ? youtubeId(m.value.url) : null))

function prev() { if (props.items.length > 1) i.value = (i.value - 1 + props.items.length) % props.items.length }
function next() { if (props.items.length > 1) i.value = (i.value + 1) % props.items.length }

function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') emit('chiudi')
  else if (e.key === 'ArrowLeft') prev()
  else if (e.key === 'ArrowRight') next()
}

// Swipe orizzontale su mobile
let x0: number | null = null
function touchStart(e: TouchEvent) { x0 = e.touches[0].clientX }
function touchEnd(e: TouchEvent) {
  if (x0 === null) return
  const dx = e.changedTouches[0].clientX - x0
  if (Math.abs(dx) > 50) (dx > 0 ? prev : next)()
  x0 = null
}

function formatGiorno(d: string | null) {
  return d ? new Date(d + 'T12:00:00').toLocaleDateString('it-IT', { weekday: 'short', day: 'numeric', month: 'long' }) : ''
}

onMounted(() => { document.addEventListener('keydown', onKey); document.body.style.overflow = 'hidden' })
onUnmounted(() => { document.removeEventListener('keydown', onKey); document.body.style.overflow = '' })
</script>

<template>
  <div class="lb" role="dialog" aria-modal="true" @click.self="emit('chiudi')" @touchstart.passive="touchStart" @touchend="touchEnd">
    <button class="lb-x" type="button" aria-label="Chiudi" @click="emit('chiudi')">✕</button>

    <figure v-if="m" class="lb-fig">
      <div class="lb-media">
        <img v-if="m.tipo === 'foto'" :src="m.url" :alt="m.didascalia ?? ''" />
        <video v-else-if="m.tipo === 'video'" :src="m.url" controls playsinline preload="metadata" :poster="m.thumb_url ?? undefined" />
        <iframe v-else-if="ytId" :src="`https://www.youtube-nocookie.com/embed/${ytId}?rel=0&playsinline=1`"
          title="Video" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen />
        <a v-else :href="m.url" target="_blank" rel="noopener" class="text-white underline">Apri il video</a>
      </div>
      <figcaption class="lb-cap">
        <p class="lb-meta">
          <span v-if="tappa">{{ tappa.nome }}</span>
          <span v-if="tappa && m.giorno"> · </span>
          <span v-if="m.giorno">{{ formatGiorno(m.giorno) }}</span>
          <span v-if="items.length > 1" class="lb-n">{{ i + 1 }} / {{ items.length }}</span>
        </p>
        <p v-if="m.didascalia" class="lb-text">{{ m.didascalia }}</p>
      </figcaption>
    </figure>

    <template v-if="items.length > 1">
      <button class="lb-nav lb-prev" type="button" aria-label="Precedente" @click="prev">‹</button>
      <button class="lb-nav lb-next" type="button" aria-label="Successivo" @click="next">›</button>
    </template>
  </div>
</template>

<style scoped>
.lb {
  position: fixed; inset: 0; z-index: 100; background: rgba(10,10,10,.94);
  display: flex; align-items: center; justify-content: center;
  padding: 3.5rem 0.75rem 1rem;
}
.lb-fig { margin: 0; width: 100%; max-width: 64rem; display: flex; flex-direction: column; gap: 0.75rem; max-height: 100%; }
.lb-media { flex: 1 1 auto; min-height: 0; display: flex; align-items: center; justify-content: center; }
.lb-media img, .lb-media video { max-width: 100%; max-height: calc(100svh - 10rem); object-fit: contain; border-radius: 0.75rem; }
.lb-media iframe { width: 100%; aspect-ratio: 16 / 9; border: 0; border-radius: 0.75rem; max-height: calc(100svh - 10rem); }
.lb-cap { color: #fff; padding: 0 0.25rem; }
.lb-meta { font-size: 0.75rem; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: var(--accent-tx); display: flex; gap: 0.3rem; flex-wrap: wrap; }
.lb-n { margin-left: auto; color: rgba(255,255,255,.5); }
.lb-text { margin-top: 0.25rem; font-size: 0.95rem; line-height: 1.5; color: rgba(255,255,255,.85); }
.lb-x {
  position: absolute; top: 0.75rem; right: 0.75rem; width: 2.5rem; height: 2.5rem; border-radius: 999px;
  background: rgba(255,255,255,.12); color: #fff; font-size: 1rem; cursor: pointer;
}
.lb-nav {
  position: absolute; top: 50%; transform: translateY(-50%); width: 2.75rem; height: 2.75rem; border-radius: 999px;
  background: rgba(255,255,255,.12); color: #fff; font-size: 1.75rem; line-height: 1; cursor: pointer;
}
.lb-prev { left: 0.5rem; }
.lb-next { right: 0.5rem; }
@media (max-width: 640px) { .lb-nav { display: none; } }
</style>
