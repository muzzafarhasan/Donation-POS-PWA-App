const VERSION = '1.1.45';
const CACHE_NAME = 'donation-pos-' + VERSION;
const SHELL_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './assets/css/styles.css',
  './assets/icons/icon.svg',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './js/app.js',
  './js/data.js',
  './js/format.js',
  './js/receiptPrint.js',
  './js/image.js',
  './js/screens/home.js',
  './js/screens/donate.js',
  './js/screens/receipts.js',
  './js/screens/members.js',
  './js/screens/till.js',
  './js/screens/reports.js',
  './js/screens/settings.js',
  './js/screens/verify.js',
  './js/screens/campaigns.js',
  './js/screens/pledges.js',
  './js/screens/branches.js',
  './js/screens/expenses.js',
  './js/i18n.js',
  './js/cloudBackup.js',
  './js/fileAccess.js',
  './js/lockRecovery.js',
  './js/sync.js',
  'https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css',
  'https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/js/bootstrap.bundle.min.js',
  'https://cdn.jsdelivr.net/npm/localforage@1.10.0/dist/localforage.min.js',
  'https://cdn.jsdelivr.net/npm/qrcodejs@1.0.0/qrcode.min.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await Promise.all(SHELL_ASSETS.map(async (url) => {
      try {
        const res = await fetch(new Request(url, { cache: 'reload' }));
        if (res && res.status === 200) await cache.put(url, res);
      } catch (e) { /* ignore individual failures */ }
    }));
  })());
  // Do not skip waiting here. A new worker waits until the page asks for it,
  // so an open page is not served a mix of old and new files.
});

// The update banner in the app sends this message when the user taps Reload.
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith((async () => {
    // Network-first for navigations so updated screens are not masked by stale cache.
    if (event.request.mode === 'navigate') {
      try {
        const res = await fetch(event.request);
        if (res && res.status === 200) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(event.request, copy)).catch(() => {});
        }
        return res;
      } catch (e) {
        const cached = await caches.match(event.request);
        if (cached) return cached;
        return new Response('Offline', { status: 503, statusText: 'Service Unavailable', headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
      }
    }
    const cached = await caches.match(event.request);
    if (cached) return cached;
    try {
      const res = await fetch(event.request);
      if (res && res.status === 200 && (res.type === 'basic' || res.type === 'cors')) {
        const copy = res.clone();
        caches.open(CACHE_NAME).then((c) => c.put(event.request, copy)).catch(() => {});
      }
      return res;
    } catch (e) {
      return new Response('Offline', {
        status: 503,
        statusText: 'Service Unavailable',
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      });
    }
  })());
});