// Cache an exact list of public, impersonal assets. All pages, private media,
// service requests and signed URLs always use the network.
const shell = '2222-shell-v2'
const assets = new Map([
  ['/favicon.svg', 'image/svg+xml'],
  ['/icon-192.png', 'image/png'],
  ['/icon-512.png', 'image/png'],
  ['/apple-touch-icon.png', 'image/png'],
  ['/clock.woff2', 'font/woff2'],
  ['/manifest.webmanifest', 'application/manifest+json'],
])

async function warmShell() {
  const store = await caches.open(shell)
  await Promise.allSettled(Array.from(assets, async ([path, type]) => {
    const url = new URL(path, self.location.origin)
    const response = await fetch(url, {redirect:'error', credentials:'omit', cache:'no-cache'})
    if (!response.ok || response.redirected || response.url !== url.href) return
    if (response.headers.get('content-type')?.split(';')[0] !== type) return
    if (/private|no-store/i.test(response.headers.get('cache-control') || '')) return
    await store.put(url.href, response)
  }))
}
self.addEventListener('install', event => {
  event.waitUntil(warmShell().catch(() => {}))
})
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const old = (await caches.keys()).filter(name => name.startsWith('2222-shell-') && name !== shell)
    await Promise.all(old.map(name => caches.delete(name)))
    await self.clients.claim()
  })())
})
self.addEventListener('fetch', event => {
  const request = event.request
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin || url.search || request.headers.has('authorization')) return
  if (request.mode === 'navigate' && url.pathname === '/') {
    event.respondWith(fetch(request).catch(() => new Response(
      '<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1">' +
      '<title>Studio 22 · Offline</title><body style="margin:0;color:#fff;background:#050507;font:18px system-ui;text-align:center">' +
      '<main style="padding:22vh 8vw 0"><h1 style="font-weight:200;font-size:min(16vw,64px)">Studio 22</h1>' +
      '<p>Reconnect to open your studio.</p><a href="/" style="color:#ffbd81">Try again</a></main></body></html>',
      { status:503, headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'} }
    )))
    return
  }
  if (assets.has(url.pathname)) {
    event.respondWith(caches.open(shell).then(store => store.match(url.href)).catch(() => undefined)
      .then(hit => hit || fetch(request)))
  }
})
