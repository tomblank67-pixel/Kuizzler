/* Kuizzler Service Worker – Offline-Support (Network-first, Cache als Fallback) */
const CACHE = 'kuizzler-v5';
const ASSETS = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'assets/icon.svg', 'assets/icon-180.png', 'assets/icon-192.png', 'assets/icon-512.png',
  'js/app.js', 'js/core/dom.js', 'js/core/router.js', 'js/core/viewModel.js',
  'js/models/models.js', 'js/data/questions.js', 'js/data/players.js',
  'js/data/questions/_helpers.js', 'js/data/questions/geo.js', 'js/data/questions/hist.js', 'js/data/questions/sci.js',
  'js/data/questions/nature.js', 'js/data/questions/culture.js', 'js/data/questions/sport.js', 'js/data/questions/food.js',
  'js/data/questions/space.js', 'js/data/questions/body.js', 'js/data/questions/lit.js', 'js/services/questionHistory.js',
  'js/services/accounts.js', 'js/services/progression.js', 'js/services/daily.js', 'js/services/online/presence.js',
  'js/views/login.js', 'js/views/profile.js', 'js/views/friends.js', 'js/views/daily.js', 'js/ui/notifications.js',
  'js/services/backend.js', 'js/services/mockBackend.js', 'js/services/storage.js', 'js/services/scoring.js',
  'js/services/bot.js', 'js/services/stats.js', 'js/services/haptics.js',
  'js/ui/mascot.js', 'js/ui/background.js', 'js/ui/components.js',
  'js/viewmodels/duelPlayViewModel.js', 'js/viewmodels/revealViewModel.js', 'js/viewmodels/homeViewModel.js', 'js/viewmodels/statsViewModel.js', 'js/viewmodels/multiRevealModel.js',
  'js/views/home.js', 'js/views/setup.js', 'js/views/play.js', 'js/views/wait.js', 'js/views/reveal.js',
  'js/views/stats.js', 'js/views/leaderboard.js', 'js/views/settings.js', 'js/views/party.js', 'js/views/multiReveal.js', 'js/views/online.js',
  'js/services/online/transport.js', 'js/services/online/onlineHost.js', 'js/services/online/onlineClient.js', 'js/services/online/session.js',
  'vendor/peerjs.min.js', 'vendor/qrcode.mjs',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy));
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true })),
  );
});
