/* KimKim: the shell opens offline. Private data is never cached here; the app keeps its own copy and clears it on sign-out. */
const CACHE = 'kim-shell-9'
const KIM = ['ear-l', 'ear-r', 'body', 'iris-l', 'iris-r', 'lid-l', 'lid-r', 'jaw'].map((n) => `/kim/smile-${n}.webp`)
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['/', ...KIM])).then(() => self.skipWaiting())))
self.addEventListener('activate', (e) =>
  e.waitUntil(caches.keys().then((all) => Promise.all(all.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())),
)
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return
  if (e.request.mode === 'navigate') {
    e.respondWith(
      fetch(e.request)
        .then((r) => {
          if (r.ok && !r.redirected && url.pathname === '/' && !url.search) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put('/', copy))) }
          return r
        })
        .catch(async () => (await caches.match('/')) || Response.error()),
    )
    return
  }
  if (/^\/(_next\/static|kim|icons)\//.test(url.pathname))
    e.respondWith(
      caches.match(e.request).then(
        (hit) => hit || fetch(e.request).then((r) => {
          if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put(e.request, copy))) }
          return r
        }),
      ),
    )
})
