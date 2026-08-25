import { SHELL_CACHE_PREFIX } from '@/src/domain/swPolicy'

/**
 * Empties the service worker's shell caches (D-PWA-4). The read cache in `./cache.ts` covers
 * IndexedDB; this covers the second on-disk surface the worker introduces.
 *
 * Degrades silently, exactly as the read cache does: jsdom has no CacheStorage, nor does a
 * browser in a non-secure context, and a failure here must never break a logout. Residual R1
 * still applies to both surfaces — a session that ends without an explicit logout leaves them.
 */
export async function clearShellCaches(): Promise<void> {
  try {
    // No `typeof caches === 'undefined'` guard: the try already wraps the first reference, so an
    // absent CacheStorage lands in the catch below either way. Mutation testing proved such a
    // guard behaviourally dead — deleting it failed no test — and `openDb` in ./cache.ts sets the
    // precedent in this same layer, wrapping `indexedDB.open` with no typeof check.
    const keys = await caches.keys()
    // Only caches this app owns. Deleting one it did not create is not this function's business.
    await Promise.all(
      keys.filter((key) => key.startsWith(SHELL_CACHE_PREFIX)).map((key) => caches.delete(key)),
    )
  } catch {
    // See above.
  }
}
