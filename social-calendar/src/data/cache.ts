import { sanitizeForCache } from '@/src/domain/cacheSanitize'
import { openDb, VIEWS_STORE } from './idb'

/**
 * M16.1's offline read cache. One database, one object store, one record per view key.
 *
 * Ruling (a), design spec 2026-08-19: sensitive-section content is NEVER written here. Every
 * payload passes through `sanitizeForCache` on the way in. Without encryption this store is
 * plaintext on disk, and app-lock (M16.2) does not protect it — app-lock gates the screen while
 * IndexedDB sits underneath it.
 *
 * Every operation degrades silently to a no-op if IndexedDB is missing (private browsing) or
 * refuses the request (quota). A cache failure must never break a load the network satisfied.
 */

/** Shown when the network failed and this view has never been cached. Claims nothing about security. */
export const OFFLINE_COLD_MISS = "You're offline, and this view hasn't been saved for offline use yet."

export interface CachedRecord {
  key: string
  payload: unknown
  cachedAt: string
}

type StaleListener = (stale: boolean) => void
let staleListener: StaleListener = () => {}

/**
 * Lets `src/state/offlineStore.ts` learn about staleness without this module importing UI state.
 * Keeps the data layer free of a dependency on the state layer.
 */
export function setStaleListener(listener: StaleListener): void {
  staleListener = listener
}

/**
 * Staleness is a property of a BATCH of overlapping loads, not of one call.
 *
 * F2, final whole-branch review 2026-08-20: `app/(app)/profile/[id]/page.tsx:48-52` issues three
 * cacheReads in one `Promise.all`. Publishing per call made whichever settled LAST win, so a fresh
 * sibling silently cancelled a stale one — measured: a cached profile beside a fresh scope load
 * left the flag false and the user saw a saved copy with no banner. That is the unsafe direction:
 * stale data presented as fresh.
 *
 * `inFlight` counts cacheReads that have started and not yet finished. Because a cacheRead runs
 * synchronously up to its first `await`, calls issued together in one `Promise.all` all register
 * before any of them settles, which is what makes "the same batch" a real boundary rather than a
 * guess about timing. Staleness ORs across the batch and is published once, when the last member
 * settles — so the banner never flickers off mid-batch, and a later all-fresh batch clears it.
 */
let inFlight = 0
let batchStale = false

function beginLoad(): void {
  inFlight += 1
}

/**
 * Ends one member of the current batch, and publishes when the batch empties.
 *
 * Never throws. A listener that throws must not break a load the CACHE satisfied, for the same
 * reason it must not break one the network satisfied (see the file header) — on the fallback path
 * the cached copy has already been read and is about to be returned.
 */
function endLoad(stale: boolean): void {
  if (stale) batchStale = true
  inFlight -= 1
  if (inFlight > 0) return
  const settled = batchStale
  batchStale = false
  try {
    staleListener(settled)
  } catch {
    // See above.
  }
}

function runWrite(db: IDBDatabase, work: (store: IDBObjectStore) => void): Promise<void> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(VIEWS_STORE, 'readwrite')
      work(tx.objectStore(VIEWS_STORE))
      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
      tx.onabort = () => resolve()
    } catch {
      resolve()
    }
  })
}

export async function writeCached(key: string, payload: unknown): Promise<void> {
  const db = await openDb()
  if (db === null) return
  const record: CachedRecord = { key, payload, cachedAt: new Date().toISOString() }
  await runWrite(db, (store) => { store.put(record) })
  db.close()
}

export async function readCached<T>(key: string): Promise<T | null> {
  const db = await openDb()
  if (db === null) return null
  const payload = await new Promise<T | null>((resolve) => {
    try {
      const tx = db.transaction(VIEWS_STORE, 'readonly')
      const request = tx.objectStore(VIEWS_STORE).get(key)
      request.onsuccess = () => {
        const record = request.result as CachedRecord | undefined
        resolve(record === undefined ? null : (record.payload as T))
      }
      request.onerror = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
  db.close()
  return payload
}

export async function clearCache(): Promise<void> {
  const db = await openDb()
  if (db === null) return
  await runWrite(db, (store) => { store.clear() })
  db.close()
}

/**
 * Network-first with a cache fallback (design spec D3).
 *
 * A RESOLVED `{ error }` passes straight through and is never cached: server actions return
 * `{ error }` for conditions like "not logged in" (Rule #8), and serving a stale copy over an
 * auth error would be wrong. Only a REJECTED promise — a transport failure, i.e. offline —
 * falls back to the cache.
 */
export async function cacheRead<T extends object>(
  key: string,
  loader: () => Promise<T | { error: string }>,
): Promise<T | { error: string }> {
  beginLoad()
  let fresh: T | { error: string }
  try {
    fresh = await loader()
  } catch {
    const cached = await readCached<T>(key)
    // A cold miss shows the offline ERROR surface, not a saved copy, so it contributes `false`:
    // the banner's sentence ("showing a saved copy") would be untrue of this view.
    if (cached === null) { endLoad(false); return { error: OFFLINE_COLD_MISS } }
    endLoad(true)
    return cached
  }
  // A resolved `{ error }` shows an error surface rather than cached content, so it too
  // contributes `false` rather than leaving the batch's staleness untouched.
  if ('error' in fresh) { endLoad(false); return fresh }
  try {
    await writeCached(key, sanitizeForCache(fresh))
  } catch {
    // Cache-side work (sanitize, write) failing here must never change what cacheRead returns to
    // the caller, and must never be reinterpreted as "offline" — the network load already
    // succeeded. See file header: "A cache failure must never break a load the network
    // satisfied." The stale-notify sits OUTSIDE this try because `endLoad` never throws.
  }
  endLoad(false)
  return fresh
}
