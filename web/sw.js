// Guarda la app para abrirla sin cobertura. Primero la red; si no hay, la copia.
const CAJA = 'app-v3';
const BASE = ['./', 'app.css', 'lugares.json', 'perfil.json', 'calibracion.json', 'vendor/leaflet.js', 'vendor/leaflet.css', 'img/relieve-tf.webp', 'img/relieve-can.webp', 'img/costa.svg',
  ...['app', 'astro', 'datos', 'escena', 'meteo', 'montana', 'ui', 'vista-estaciones', 'vista-isla', 'vista-mapa', 'vista-montana', 'vista-nieve'].map(n => `js/${n}.js`)];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(CAJA).then(c => c.addAll(BASE))); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== CAJA && x.startsWith('app-')).map(x => caches.delete(x)))).then(() => clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.includes('/data/')) return;
  const fija = /\/(img|vendor)\//.test(u.pathname);
  e.respondWith((async () => {
    const copia = await caches.match(e.request, { ignoreSearch: true });
    if (fija && copia) return copia;
    try {
      const corte = new AbortController(), reloj = setTimeout(() => corte.abort(), copia ? 3500 : 30000);
      const r = await fetch(e.request, { signal: corte.signal });
      clearTimeout(reloj);
      if (r.ok) { const c = r.clone(); e.waitUntil(caches.open(CAJA).then(x => x.put(e.request, c))); }
      return r;
    } catch (error) { if (copia) return copia; throw error; }
  })());
});
