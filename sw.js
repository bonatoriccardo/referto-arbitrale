// Offline: tutti i file dell'app in cache alla prima visita. Cambia VERSION a ogni rilascio.
const VERSION = 'referto-v5';
const FILES = ['./', 'index.html', 'src/style.css', 'src/app.js', 'src/cells.js', 'src/data.js', 'src/pdf.js', 'src/store.js', 'src/allegati.js', 'src/drive.js',
  'src/fields.json', 'template/referto-vuoto.pdf', 'vendor/pdf-lib.esm.min.js', 'vendor/fontkit.umd.min.js', 'fonts/tahoma.ttf', 'fonts/tahomabd.ttf', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', e => e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  // solo i file dell'app: Google (accesso e Drive) va sempre in rete, mai dalla cache
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(hit => hit || fetch(e.request).then(res => {
    if (res.ok || res.type === 'opaque') { const copy = res.clone(); caches.open(VERSION).then(c => c.put(e.request, copy)); }
    return res;
  })));
});
