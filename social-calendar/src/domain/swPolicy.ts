/**
 * Every caching decision the service worker makes (D-PWA-2). Pure, no I/O, no worker globals —
 * `src/sw/entry.ts` wires events to this and holds no decisions of its own, because a bundled
 * worker is unreachable from the test suite and this module is gated at 100%.
 */
export type CachePolicy = 'cache-first' | 'network-first' | 'never'

export interface PolicyRequest {
  method: string
  /** Absolute URL. A service worker's Request.url always is one. */
  url: string
  /** `Request.mode === 'navigate'` — a top-level document load. */
  navigate: boolean
}

/**
 * Names every cache this app owns. The logout clear finds them by this prefix, and the worker's
 * `activate` prunes by it. Defined here, once, so the worker and the clear cannot drift apart —
 * the hand-maintained-duplicate class this repo already carries as R2 and R2b.
 */
export const SHELL_CACHE_PREFIX = 'social-calendar-shell-'

/** Immutable or static: safe to serve from cache without asking the network first. */
const CACHE_FIRST_EXACT = ['/manifest.webmanifest', '/favicon.ico']
const CACHE_FIRST_PREFIXES = ['/_next/static/', '/icons/']

export function cachePolicyFor(request: PolicyRequest, scopeOrigin: string): CachePolicy {
  // Non-GET first, and before anything else. Server actions are POSTs to ROUTE paths, so no
  // path-based rule would catch them; this one does.
  if (request.method !== 'GET') return 'never'

  let url: URL
  try {
    url = new URL(request.url)
  } catch {
    return 'never'
  }

  // The worker intercepts every fetch in its scope, which includes maplibre-gl's third-party
  // tile requests. Nothing from another origin belongs in this app's cache.
  if (url.origin !== scopeOrigin) return 'never'
  if (url.pathname.startsWith('/api/')) return 'never'
  // See the test: an _rsc failure offline degrades to a hard navigation, which the worker
  // serves from the navigation cache.
  if (url.searchParams.has('_rsc')) return 'never'

  if (CACHE_FIRST_EXACT.includes(url.pathname)) return 'cache-first'
  if (CACHE_FIRST_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))) return 'cache-first'

  return request.navigate ? 'network-first' : 'never'
}
