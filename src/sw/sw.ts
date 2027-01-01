import { chooseStrategy, entryPageRedirect } from './routing.ts'
import { isOldAppCache } from './precache.ts'
import { REMINDER_CACHE, reminderKey, reminderText, type SavedReminder } from './reminder.ts'

declare const self: ServiceWorkerGlobalScope
declare const __PRECACHE__: string[]
declare const __VERSION__: string

const PRECACHE = 'vividhanzi-' + __VERSION__
const RUNTIME = 'vividhanzi-runtime'
const precached = new Set(__PRECACHE__)
const scope = self.registration.scope

self.addEventListener('install', (event) => {
  // No skipWaiting: the page asks for it. A failed addAll fails the install; the old worker keeps running.
  event.waitUntil(
    caches.open(PRECACHE).then((cache) => cache.addAll(__PRECACHE__.map((p) => new URL(p, scope).href))),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => isOldAppCache(k, PRECACHE, RUNTIME))
            .map((k) => caches.delete(k)),
        ),
      ),
  )
})

self.addEventListener('message', (event) => {
  if ((event.data as { type?: string } | null)?.type === 'SKIP_WAITING') void self.skipWaiting()
})

// The daily reminder: the push has no text, the app left the words here
self.addEventListener('push', (event) => {
  event.waitUntil(
    savedReminder().then((saved) => {
      const { title, body } = reminderText(saved, new Date())
      // One at a time in the tray, but heard each day: without renotify it silently takes the place of one not opened
      const options: NotificationOptions & { renotify: boolean } = { body, icon: new URL('icons/icon-192.png', scope).href, tag: 'study', renotify: true }
      return self.registration.showNotification(title, options)
    }),
  )
})

async function savedReminder(): Promise<SavedReminder | undefined> {
  try {
    const response = await (await caches.open(REMINDER_CACHE)).match(reminderKey(scope))
    return response && ((await response.json()) as SavedReminder)
  } catch {
    return undefined
  }
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((open) => {
      const app = open.find((client) => client.url.startsWith(scope))
      return app ? app.focus() : self.clients.openWindow(scope)
    }),
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  const strategy = chooseStrategy(
    { url: request.url, method: request.method, navigate: request.mode === 'navigate' },
    scope,
    precached,
  )
  if (strategy === 'passthrough') return
  const entryPage = strategy === 'page' ? entryPageRedirect(request.url, scope) : null
  if (entryPage) return event.respondWith(Response.redirect(entryPage))
  event.respondWith(respond(event, strategy))
})

async function respond(
  event: FetchEvent,
  strategy: 'page' | 'cache-first' | 'cache-and-store',
): Promise<Response> {
  const { request } = event
  if (strategy === 'page') {
    try {
      return await fetch(request)
    } catch (err) {
      const fallback = await caches.match(new URL('index.html', scope).href, { cacheName: PRECACHE, ignoreVary: true })
      if (fallback) return fallback
      throw err
    }
  }
  if (strategy === 'cache-first') {
    // ignoreVary: addAll stored these without an Origin header, but crossorigin scripts and CSS send one,
    // so a host answering `Vary: Origin` (vite preview) would never match and the app went blank offline
    return (await caches.match(request, { cacheName: PRECACHE, ignoreVary: true })) ?? fetch(request)
  }
  // Stale while revalidate: examples/ has no hash in its name, so a cached copy is refreshed in the background
  const cache = await caches.open(RUNTIME)
  const hit = await cache.match(request, { ignoreVary: true })
  const refresh = fetch(request).then((response) => {
    // A full cache must not fail a request the network answered.
    if (response.ok) event.waitUntil(cache.put(request, response.clone()).catch(() => {}))
    return response
  })
  if (hit) {
    event.waitUntil(refresh.catch(() => {}))
    return hit
  }
  return refresh
}
