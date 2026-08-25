/**
 * The single owner of the offline database's identity: its name, its version, and the names of
 * its object stores.
 *
 * Single-sourced because two modules opening one database at two different versions is a runtime
 * `VersionError`, not a type error — `src/data/cache.ts` (the M16.1 read cache) and
 * `src/data/queue.ts` (the write queue) share this database and must agree about it by
 * construction rather than by discipline. Same reasoning as `SHELL_CACHE_PREFIX` in
 * `src/domain/swPolicy.ts`, which the worker and `shellCache.ts` import rather than restate.
 */
export const CACHE_DB_NAME = 'social-calendar-cache'
export const VIEWS_STORE = 'views'
/** The offline write queue (spec D-Q-3). Auto-incrementing keys ARE the FIFO replay order. */
export const WRITES_STORE = 'writes'
// 1 -> 2 adds WRITES_STORE. The upgrade handler creates each store only if absent, so an existing
// database keeps every record already in `views`; `src/data/idb.test.ts` pins that.
export const CACHE_DB_VERSION = 2

/**
 * Resolves `null` instead of rejecting whenever IndexedDB is unavailable (private browsing) or
 * refuses the request (quota). Callers decide what an absent database means for them.
 */
export function openDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    let request: IDBOpenDBRequest
    try {
      request = indexedDB.open(CACHE_DB_NAME, CACHE_DB_VERSION)
    } catch {
      resolve(null)
      return
    }
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(VIEWS_STORE)) {
        db.createObjectStore(VIEWS_STORE, { keyPath: 'key' })
      }
      if (!db.objectStoreNames.contains(WRITES_STORE)) {
        db.createObjectStore(WRITES_STORE, { keyPath: 'id', autoIncrement: true })
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => resolve(null)
    request.onblocked = () => resolve(null)
  })
}
