/* TradePulse service worker — PWA offline support + self-update.
   App shell (page + scripts) is NETWORK-FIRST: when online the phone always
   gets the newest version; the cache is only an offline fallback. Live
   market data (TradingView, Binance, exchangerate-api, gold-api, OTCharts,
   ForexFactory) is NEVER cached. On install the new worker takes over
   immediately (skipWaiting + clients.claim) and the page reloads once, so
   Master never has to clear cache by hand. */
const CACHE = 'tradepulse-v23-login';
const SHELL = ['index.html', 'style.css', 'auth.js', 'app.js', 'app2.js', 'features.js', 'orderflow.js', 'upgrade.js', 'pro.js', 'bot.js', 'float.js', 'manifest.json', 'icon.svg', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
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
  // Same-origin app shell: network-first so updates arrive by themselves,
  // cache only when offline. Navigations fall back to cached index.html.
  if (url.origin === self.location.origin) {
    e.respondWith(
      fetch(e.request).then(res => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put(e.request, copy)).catch(() => {});
        }
        return res;
      }).catch(() =>
        caches.match(e.request).then(hit => hit || (e.request.mode === 'navigate'
          ? caches.match('index.html')
          : Promise.reject(new Error('offline'))))
      )
    );
    return;
  }
  // Other cross-origin GETs: cache-first with background refresh.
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
