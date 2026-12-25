// Makes the app open and work with no connection. Registered only in production
// (see components/ServiceWorker.tsx). The ?v= in its address changes with every
// build, which replaces the old saved files.

const VERSION = new URL(self.location.href).searchParams.get('v') || 'dev'
const APP_CACHE = `app-${VERSION}`
// The receipt-reading files are large, so they are kept across builds (saved on first use).
const OCR_CACHE = 'ocr'

const PAGES = ['/', '/add', '/history', '/insights', '/settings', '/account', '/auth/sign-in', '/auth/sign-up', '/auth/forgot-password']
const EXTRAS = ['/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png']

self.addEventListener('install', (event) => {
  event.waitUntil(saveApp().then(() => self.skipWaiting()))
})

/** Saves every page and the scripts and styles it names. */
async function saveApp() {
  const cache = await caches.open(APP_CACHE)
  const files = new Set(EXTRAS)
  for (const page of PAGES) {
    const response = await fetch(page, { cache: 'reload' })
    if (!response.ok) throw new Error(`Could not save ${page}`)
    const html = await response.clone().text()
    await cache.put(page, response)
    for (const match of html.matchAll(/\/_next\/static\/[^"'\s)\\]+/g)) files.add(match[0])
  }
  await cache.addAll([...files])
}

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(names.filter((n) => n.startsWith('app-') && n !== APP_CACHE).map((n) => caches.delete(n))),
      )
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)
  // Never touch uploads, the AI routes or other websites (sync must always be live).
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return

  if (request.mode === 'navigate') {
    event.respondWith(openPage(request, url))
  } else if (url.pathname.startsWith('/_next/static/') || url.pathname.startsWith('/icons/')) {
    event.respondWith(savedFirst(APP_CACHE, request))
  } else if (url.pathname.startsWith('/ocr/')) {
    // Same names after an upgrade, so ask the server first and use the saved copy offline.
    event.respondWith(newestFirst(OCR_CACHE, request))
  }
})

/** The newest page when online, the saved one when not. */
async function openPage(request, url) {
  try {
    return await fetch(request)
  } catch {
    const cache = await caches.open(APP_CACHE)
    const saved = await cache.match(url.pathname, { ignoreVary: true })
    const fallback = url.pathname.startsWith('/auth/') ? '/auth/sign-in' : '/'
    return saved || (await cache.match(fallback, { ignoreVary: true })) || Response.error()
  }
}

async function newestFirst(name, request) {
  const cache = await caches.open(name)
  try {
    const response = await fetch(request)
    if (response.ok) await cache.put(request, response.clone())
    return response
  } catch {
    return (await cache.match(request, { ignoreVary: true })) || Response.error()
  }
}

/** For files whose contents never change under the same name. */
async function savedFirst(name, request) {
  const cache = await caches.open(name)
  const saved = await cache.match(request, { ignoreVary: true })
  if (saved) return saved
  const response = await fetch(request)
  if (response.ok) await cache.put(request, response.clone())
  return response
}
