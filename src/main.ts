import { createApp } from 'vue'
import './style.css'
import App from './App.vue'
import router from './router'

const app = createApp(App)

// Sulla pagina Viaggio Live un errore non deve lasciare la pagina vuota senza spiegazioni:
// lo si mostra in un riquadro (serve per capire cosa succede su browser che non riproduciamo).
function mostraErrore(e: unknown) {
  if (!location.pathname.startsWith('/viaggiolive')) return
  const msg = e instanceof Error ? `${e.name}: ${e.message}` : String(e)
  // avviso innocuo dei browser, non un errore della pagina
  if (/ResizeObserver loop/i.test(msg)) return
  let box = document.getElementById('errore-viaggio-live')
  if (!box) {
    box = document.createElement('pre')
    box.id = 'errore-viaggio-live'
    box.style.cssText = 'position:fixed;left:8px;right:8px;bottom:8px;z-index:99999;margin:0;padding:12px;' +
      'background:#7f1d1d;color:#fff;font:12px/1.4 monospace;white-space:pre-wrap;border-radius:8px;max-height:40vh;overflow:auto'
    document.body.appendChild(box)
  }
  box.textContent += (box.textContent ? '\n' : 'Errore pagina (manda uno screenshot):\n') + msg
}
app.config.errorHandler = (err, _vm, info) => { console.error(err); mostraErrore(err instanceof Error ? Object.assign(err, { message: `${err.message} [${info}]` }) : err) }
window.addEventListener('error', ev => mostraErrore(ev.error ?? ev.message))
window.addEventListener('unhandledrejection', ev => mostraErrore(ev.reason))

app.use(router)
app.mount('#app')
