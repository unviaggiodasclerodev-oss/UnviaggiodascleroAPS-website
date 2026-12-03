# Viaggio Live 2027

Pagina nascosta: **/viaggiolive2027** (noindex, non linkata).
Anteprima animata dell'intero viaggio: **/viaggiolive2027?demo**.
Gestione contenuti: **/admin → Viaggio Live**.

## Attivazione (una volta sola)

1. **Database e storage** — Supabase → SQL Editor → incolla ed esegui
   `supabase/migrations/20261203_viaggio_live.sql`.
   Crea le tabelle `viaggio_live_config`, `viaggio_posizioni`, `viaggio_media`
   e il bucket pubblico `viaggio-media` (50 MB per file).
2. **Ricezione posizione** — la funzione è pubblicata su Supabase con il nome
   **`bright-api`** (codice: `supabase/functions/viaggio-posizione/index.ts`,
   Verify JWT disattivato). Per ripubblicarla con la CLI:
   ```sh
   supabase secrets set VIAGGIO_LIVE_TOKEN=<stringa lunga e casuale>
   supabase functions deploy viaggio-posizione --no-verify-jwt
   ```
3. **LocaToWeb** — la posizione viene *letta* da LocaToWeb ogni minuto:
   - esegui `supabase/migrations/20261204_locatoweb_sync.sql` (sostituendo
     `IL-TUO-TOKEN` con il valore di `VIAGGIO_LIVE_TOKEN`);
   - in /admin → Viaggio Live → "Tracciamento LocaToWeb" incolla il link
     `https://locatoweb.com/map/single/<numero>` e salva. Se Michele avvia un
     nuovo tracciamento, aggiorna il link.
   - Nota: LocaToWeb non ha un'API pubblica documentata; usiamo l'endpoint JSON
     della sua pagina di follow (`/api/data/GetMapDataSingle2?id=<numero>`).
     Se un giorno cambia, va aggiornata solo `syncLocatoweb()` nella funzione.
   - In alternativa, qualsiasi app può inviare la posizione direttamente a
     `.../functions/v1/bright-api?token=<TOKEN>&lat=..&lon=..`.
4. **Dettagli della posizione** — esegui `supabase/migrations/20261205_viaggio_dettagli.sql`
   e ripubblica la funzione `bright-api` con il codice aggiornato. Da lì ogni posizione
   ha comune, provincia, regione, altitudine, meteo (e velocità/batteria se l'app le manda).
5. **OwnTracks (consigliato, più affidabile di LocaToWeb)** — app gratuita iOS/Android
   che *invia* la posizione al sito, senza dipendere da LocaToWeb:
   - Impostazioni → Connessione → Modalità **HTTP**
   - URL: `https://xgpzdobdalqkboupjhvj.supabase.co/functions/v1/bright-api?token=<TOKEN>`
     (TOKEN: `select token from public.viaggio_live_segreti;`)
   - Identificazione: utente e dispositivo qualsiasi (es. `michele` / `iphone`)
   - Monitoraggio: modalità **Move** durante il cammino (un punto ogni pochi minuti).
6. **Diario e zona privata** — esegui `supabase/migrations/20261206_viaggio_diario.sql`
   e ripubblica `bright-api` (salva anche minima/massima/pioggia del giorno).
   - Diario: una scheda per giorno (ora italiana) con km a piedi, tempo in movimento,
     salita/discesa, quota massima, comuni attraversati, meteo ed escursione termica.
     Prima del 15/02/2027 i giorni sono **allenamenti**, poi **cammino**. Tratti oltre
     12 km/h (auto, treno) e il rumore del GPS da fermo non vengono contati.
   - Zona privata: in /admin → Viaggio Live → "Zona privata (casa)". Entro il raggio
     le posizioni non sono visibili al pubblico; il centro non è leggibile dal browser.
7. **Sicurezza account admin** — chiunque sia autenticato è admin: in
   Supabase → Authentication → Providers verificare che le nuove registrazioni
   (sign-up) siano disattivate.

## Come funziona

- **Percorso**: `public/viaggio-live/percorso.json` — linea a piedi Santa Maria
  di Leuca → Verona calcolata con OSRM (profilo pedonale OpenStreetMap) passando
  per le 15 tappe, + tappe con data e km. Con il tracciato GPX reale si
  rigenera questo file.
- **Posizione pubblica**: mostrata con il ritardo impostato in admin (default
  30 min, regola applicata dal database, non dal browser). Senza segnale GPS
  la pagina mostra la posizione *stimata* dal calendario delle tappe.
- **Foto/video**: collocati su una tappa oppure "dove era Michele quel giorno"
  (ultima posizione GPS del giorno, altrimenti il punto previsto dal programma).
  Le foto vengono ridotte nel browser prima del caricamento (2000 px + miniatura).
