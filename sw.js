// Offline: tutti i file dell'app in cache alla prima visita. Cambia VERSION a ogni rilascio.
const VERSION = 'referto-v43';
const FILES = ['index.html', 'src/style.css', 'src/app.js', 'src/cells.js', 'src/data.js', 'src/pdf.js', 'src/store.js', 'src/allegati.js', 'src/drive.js', 'src/quarto.js', 'src/quarto-ui.js',
  'src/fields.json', 'template/referto-vuoto.pdf', 'vendor/pdf-lib.esm.min.js', 'vendor/fontkit.umd.min.js', 'vendor/qrcode.mjs', 'vendor/jsQR.js', 'src/passaggio.js', 'fonts/tahoma.ttf', 'fonts/tahomabd.ttf', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png',
  'brand/fir-logo-bianco.png', 'brand/fir-logo-colore.png', 'fonts/barlow-condensed-latin-600-normal.woff2', 'fonts/barlow-condensed-latin-700-normal.woff2', 'fonts/barlow-condensed-latin-ext-600-normal.woff2', 'fonts/barlow-condensed-latin-ext-700-normal.woff2', 'fonts/barlow-latin-400-normal.woff2', 'fonts/barlow-latin-500-normal.woff2', 'fonts/barlow-latin-600-normal.woff2', 'fonts/barlow-latin-ext-400-normal.woff2', 'fonts/barlow-latin-ext-500-normal.woff2', 'fonts/barlow-latin-ext-600-normal.woff2'];

// cache: 'reload' scavalca la cache HTTP del browser (GitHub Pages la tiene 10 minuti): altrimenti la nuova versione salverebbe i file vecchi
self.addEventListener('install', e => e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  // solo i file dell'app: Google (accesso e Drive) va sempre in rete, mai dalla cache
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  // navigazioni: prima la rete (così il controllo di accesso su Vercel vale sempre); offline si apre la copia di index.html.
  // La risposta si restituisce com'è (redirect compreso: il browser lo segue) e in cache entra solo una risposta pulita.
  if (e.request.mode === 'navigate') return e.respondWith(fetch(e.request).then(res => {
    if (res.ok && !res.redirected && res.type === 'basic') { const copy = res.clone(); caches.open(VERSION).then(c => c.put('index.html', copy)); }
    return res;
  }, () => caches.match('index.html')));
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(hit => hit || fetch(e.request).then(res => {
    if (res.ok || res.type === 'opaque') { const copy = res.clone(); caches.open(VERSION).then(c => c.put(e.request, copy)); }
    return res;
  })));
});
