import { describe, it, expect } from 'vitest'
import { cachePolicyFor, SHELL_CACHE_PREFIX, type CachePolicy } from './swPolicy'

const ORIGIN = 'https://app.example'

function req(url: string, over: { method?: string; navigate?: boolean } = {}) {
  return { method: over.method ?? 'GET', url, navigate: over.navigate ?? false }
}

describe('cachePolicyFor', () => {
  const cases: [string, ReturnType<typeof req>, CachePolicy][] = [
    // Non-GET is never cached. Server actions are POSTs to ROUTE paths, not to /api, so this
    // rule — not the /api rule — is what keeps mutations and their responses off disk.
    ['a server action POST to a route path', req(`${ORIGIN}/calendar`, { method: 'POST', navigate: true }), 'never'],
    ['a PUT', req(`${ORIGIN}/_next/static/chunk.js`, { method: 'PUT' }), 'never'],
    // Route handlers.
    ['an /api GET', req(`${ORIGIN}/api/whatever`), 'never'],
    // Load-bearing, and it took a mutation to prove it: a non-navigating /api GET already falls
    // through to 'never' on its own, so the /api guard only earns its place against a top-level
    // NAVIGATION to a route handler — which is exactly what opening the webcal feed URL in a
    // browser will be. Without this case, deleting the guard passes the whole suite.
    ['an /api navigation, e.g. a feed URL opened directly', req(`${ORIGIN}/api/calendar/some-token`, { navigate: true }), 'never'],
    // RSC payloads: when one fails offline Next falls back to a hard navigation, which the
    // worker serves from the navigation cache. Caching them risks a payload mismatched to a
    // cached shell.
    ['an _rsc payload request', req(`${ORIGIN}/calendar?_rsc=abc123`, { navigate: false }), 'never'],
    ['an _rsc payload request that also claims to navigate', req(`${ORIGIN}/calendar?_rsc=abc123`, { navigate: true }), 'never'],
    // Cross-origin. The worker intercepts every fetch in scope, including maplibre-gl's tiles.
    ['a cross-origin tile', req('https://tiles.example/1/2/3.png'), 'never'],
    ['a cross-origin navigation', req('https://elsewhere.example/', { navigate: true }), 'never'],
    // Immutable, content-hashed or static.
    ['a build asset', req(`${ORIGIN}/_next/static/chunks/main-abc.js`), 'cache-first'],
    ['an icon', req(`${ORIGIN}/icons/icon-192.png`), 'cache-first'],
    ['the manifest', req(`${ORIGIN}/manifest.webmanifest`), 'cache-first'],
    ['the favicon', req(`${ORIGIN}/favicon.ico`), 'cache-first'],
    // Navigations.
    ['an app navigation', req(`${ORIGIN}/calendar`, { navigate: true }), 'network-first'],
    ['a login navigation', req(`${ORIGIN}/login`, { navigate: true }), 'network-first'],
    ['the offline fallback itself', req(`${ORIGIN}/offline`, { navigate: true }), 'network-first'],
    // A same-origin GET that is neither a static asset nor a navigation has no reason to be
    // stored, so the default is to leave it alone.
    ['a same-origin non-navigation GET to a route path', req(`${ORIGIN}/calendar`), 'never'],
    ['a malformed URL', req('not-a-url'), 'never'],
  ]

  it.each(cases)('returns %s → %s', (_name, request, expected) => {
    expect(cachePolicyFor(request, ORIGIN)).toBe(expected)
  })

  // Guards a prefix implemented as a bare `includes`: a path that merely CONTAINS the prefix
  // somewhere else must not inherit cache-first.
  it('matches the cache-first prefixes at the START of the path, not anywhere in it', () => {
    expect(cachePolicyFor(req(`${ORIGIN}/profile/_next/static/x.js`), ORIGIN)).toBe('never')
    expect(cachePolicyFor(req(`${ORIGIN}/profile/icons/x.png`), ORIGIN)).toBe('never')
  })

  // Guards the exact list implemented as a prefix: a longer path starting with the exact
  // name is a different resource.
  it('matches the cache-first exact paths exactly', () => {
    expect(cachePolicyFor(req(`${ORIGIN}/favicon.ico.map`), ORIGIN)).toBe('never')
  })
})

describe('SHELL_CACHE_PREFIX', () => {
  // Task 2's worker names its cache with this, and Task 8's logout clear finds it with this.
  // One definition, so the two cannot drift apart.
  it('is a non-empty, app-scoped prefix', () => {
    expect(SHELL_CACHE_PREFIX).toBe('social-calendar-shell-')
  })
})
