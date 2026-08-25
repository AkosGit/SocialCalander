import { cachePolicyFor, SHELL_CACHE_PREFIX } from '@/src/domain/swPolicy'

// tsconfig's `lib` has no "webworker", and adding it would conflict with the DOM lib across the
// whole program. These structural types describe exactly the surface this file touches, so
// `tsc --noEmit` stays clean without a lib change. Request/Response/fetch/caches ARE in lib.dom.
interface ExtendableEventLike {
  waitUntil(work: Promise<unknown>): void
}
interface FetchEventLike extends ExtendableEventLike {
  request: Request
  respondWith(response: Promise<Response> | Response): void
}
interface WorkerScope {
  location: { origin: string }
  addEventListener(type: 'install' | 'activate', handler: (event: ExtendableEventLike) => void): void
  addEventListener(type: 'fetch', handler: (event: FetchEventLike) => void): void
}

const worker = self as unknown as WorkerScope

// Replaced at bundle time by scripts/generate-sw.ts with a hash of this file plus swPolicy.ts.
declare const __CACHE_VERSION__: string
const CACHE_NAME = `${SHELL_CACHE_PREFIX}${__CACHE_VERSION__}`
const OFFLINE_URL = '/offline'

worker.addEventListener('install', (event) => {
  // Only the offline fallback is precached. Everything else is populated as the user visits it:
  // Next's asset names are content-hashed and unknown at author time, so a fixed precache list
  // would be stale the moment the app is rebuilt.
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll([OFFLINE_URL])))
})

worker.addEventListener('activate', (event) => {
  // D-PWA-5: no skipWaiting. This worker takes over on the next cold load, so it can never
  // serve assets to a page still running the previous build's chunks.
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key.startsWith(SHELL_CACHE_PREFIX) && key !== CACHE_NAME)
          .map((key) => caches.delete(key)),
      ),
    ),
  )
})

worker.addEventListener('fetch', (event) => {
  const policy = cachePolicyFor(
    {
      method: event.request.method,
      url: event.request.url,
      navigate: event.request.mode === 'navigate',
    },
    worker.location.origin,
  )
  // Returning without respondWith leaves the request entirely to the browser — no interception,
  // no cache entry, nothing on disk.
  if (policy === 'never') return
  event.respondWith(policy === 'cache-first' ? cacheFirst(event.request) : networkFirst(event.request))
})

async function cacheFirst(request: Request): Promise<Response> {
  const cache = await caches.open(CACHE_NAME)
  const hit = await cache.match(request)
  if (hit) return hit
  const response = await fetch(request)
  // Only successful responses. Caching a 404 or a 500 would pin the failure until the version
  // changes.
  if (response.ok) await cache.put(request, response.clone())
  return response
}

async function networkFirst(request: Request): Promise<Response> {
  const cache = await caches.open(CACHE_NAME)
  try {
    const response = await fetch(request)
    if (response.ok) await cache.put(request, response.clone())
    return response
  } catch {
    const hit = await cache.match(request)
    if (hit) return hit
    const offline = await cache.match(OFFLINE_URL)
    if (offline) return offline
    // Nothing cached and no network: let the browser show its own error rather than invent one.
    throw new Error('offline, and nothing cached for this request')
  }
}
