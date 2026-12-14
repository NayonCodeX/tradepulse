/* TradePulse service worker — PWA offline support.
   Caches the app shell (page, manifest, icons) so the tool opens without
   internet. Live market data (TradingView, Binance, exchangerate-api,
   gold-api, OTCharts, ForexFactory) is NEVER cached — it always comes
   from the network, and the page shows its offline fallbacks when it can't. */
const CACHE = 'tradepulse-v12';
const SHELL = ['index.html', 'app.js', 'features.js', 'orderflow.js', 'manifest.json', 'icon.svg', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))
  );
  self.clients.claim();
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  // Live data hosts must never be cached or served stale.
  if (url.hostname.indexOf('tradingview.com') !== -1 ||
      url.hostname.indexOf('binance') !== -1 ||
      url.hostname.indexOf('exchangerate-api.com') !== -1 ||
      url.hostname.indexOf('gold-api.com') !== -1 ||
      url.hostname.indexOf('otcharts.com') !== -1 ||
      url.hostname.indexOf('faireconomy.media') !== -1 ||
      url.hostname.indexOf('s3.tradingview.com') !== -1) return;
  e.respondWith(
    caches.match(e.request).then(hit => {
      const net = fetch(e.request).then(res => {
        if (res && (res.ok || res.type === 'opaque')) {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put(e.request, copy)).catch(() => {});
        }
        return res;
      }).catch(() => hit);
      return hit || net;
    })
  );
});
