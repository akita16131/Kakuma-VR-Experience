import type { Plugin } from 'vite';

/**
 * Writes sw.js with the exact list of built files to precache, so the PWA works offline after
 * one visit. Not used by the ESP32 build (plain http is not a secure context, so service workers
 * are unavailable there anyway).
 */
export function swPlugin(mode: string): Plugin {
  return {
    name: 'kakuma-sw',
    apply: 'build',
    generateBundle(_opts, bundle) {
      if (mode === 'esp') return;
      const files = Object.keys(bundle).filter((f) => !f.endsWith('.map'));
      const version = files.join('|').length.toString(36) + '-' + Date.now().toString(36);
      const list = ['./', ...files.map((f) => './' + f), './manifest.webmanifest', './icon.svg', './icon-192.png', './icon-512.png'];
      const src = `/* Kakuma trainer service worker: cache-first, offline after the first visit. */
const CACHE = 'kakuma-${version}';
const FILES = ${JSON.stringify(list)};
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(
    caches.match(req, { ignoreSearch: true, ignoreVary: true }).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match('./')))
  );
});
`;
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: src });
    },
  };
}
