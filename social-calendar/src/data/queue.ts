import { openDb, WRITES_STORE } from './idb'
import {
  coalesce, MAX_ATTEMPTS, WRITE_LOST, type QueuedOp, type QueuedRecord,
} from '@/src/domain/queuePolicy'

/**
 * The offline write queue's IndexedDB I/O. Every decision lives in
 * `src/domain/queuePolicy.ts`; this file holds none.
 *
 * Unlike the read cache next door, this module does NOT degrade silently. A read cache that
 * cannot store anything costs a cache hit; a write queue that cannot store anything loses the
 * user's edit, and reporting that as queued is exactly the kind of untrue statement M16.0 exists
 * to prevent (design spec D-Q-3). `enqueue` therefore returns false rather than swallowing a
 * failure.
 */

export interface QueueCounts { pending: number; blocked: number }

type QueueListener = (counts: QueueCounts) => void
let queueListener: QueueListener = () => {}

/**
 * Lets `src/state/queueStore.ts` learn the counts without this module importing UI state — the
 * same arrangement `setStaleListener` uses in `src/data/cache.ts`, and for the same reason.
 */
export function setQueueListener(listener: QueueListener): void {
  queueListener = listener
}

/**
 * Publishes after every operation that can change the queue. Never throws: a listener that
 * explodes must not break the write path, exactly as `endLoad` in cache.ts must not break a load
 * the cache satisfied.
 */
async function publishCounts(): Promise<void> {
  const records = await listQueued()
  const blocked = records.filter((r) => r.attempts >= MAX_ATTEMPTS).length
  try {
    queueListener({ pending: records.length - blocked, blocked })
  } catch {
    // See above.
  }
}

function readAll(db: IDBDatabase): Promise<QueuedRecord[]> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(WRITES_STORE, 'readonly')
      // getAll returns records in ascending key order, and the keys auto-increment — so this IS
      // the order the writes were made (spec D-Q-5's FIFO requirement).
      const request = tx.objectStore(WRITES_STORE).getAll()
      request.onsuccess = () => resolve((request.result ?? []) as QueuedRecord[])
      request.onerror = () => resolve([])
    } catch {
      resolve([])
    }
  })
}

function runWrite(db: IDBDatabase, work: (store: IDBObjectStore) => void): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(WRITES_STORE, 'readwrite')
      work(tx.objectStore(WRITES_STORE))
      tx.oncomplete = () => resolve(true)
      tx.onerror = () => resolve(false)
      tx.onabort = () => resolve(false)
    } catch {
      resolve(false)
    }
  })
}

/**
 * Adds a write, or merges it into the one already queued for the same action and document.
 *
 * A coalesced record keeps the earlier record's key — its FIFO position — because the user's
 * first edit to that document is when the change entered the queue. `attempts` resets to 0: the
 * argument has changed, so a previous refusal says nothing about the merged write.
 *
 * Returns false when the device could not hold the write.
 */
export async function enqueue(op: QueuedOp): Promise<boolean> {
  const db = await openDb()
  if (db === null) return false
  const existing = (await readAll(db)).find(
    (record) => record.action === op.action && record.docId === op.docId,
  )
  const merged: QueuedRecord = existing === undefined
    ? { ...op, attempts: 0 }
    : { ...coalesce(existing, op), id: existing.id, attempts: 0 }
  const stored = await runWrite(db, (store) => { store.put(merged) })
  db.close()
  await publishCounts()
  return stored
}

export async function listQueued(): Promise<QueuedRecord[]> {
  const db = await openDb()
  if (db === null) return []
  const records = await readAll(db)
  db.close()
  return records
}

export async function removeQueued(id: number): Promise<void> {
  const db = await openDb()
  if (db === null) return
  await runWrite(db, (store) => { store.delete(id) })
  db.close()
  await publishCounts()
}

/** Records one refusal WITHOUT deleting the write (spec D-Q-5). */
export async function bumpAttempts(record: QueuedRecord): Promise<void> {
  const db = await openDb()
  if (db === null) return
  await runWrite(db, (store) => { store.put({ ...record, attempts: record.attempts + 1 }) })
  db.close()
  await publishCounts()
}

/** Emptied on logout beside the read cache and the shell caches (spec D-Q-8, residual R-Q-2). */
export async function clearQueue(): Promise<void> {
  const db = await openDb()
  if (db === null) return
  await runWrite(db, (store) => { store.clear() })
  db.close()
  await publishCounts()
}

/** The three things a queueable write can turn into. */
export type WriteOutcome = { ok: true } | { error: string } | { queued: true }

/**
 * The mutation-path mirror of `cacheRead` (spec D-Q-3).
 *
 * A RESOLVED `{ error }` passes straight through and is never queued, for cacheRead's reason
 * verbatim: server actions resolve `{ error }` for conditions like "not logged in", and replaying
 * one of those on reconnect would apply a write the server already refused. Only a REJECTED
 * promise — a transport failure, i.e. offline — enqueues.
 *
 * When the device cannot hold the write, this returns an ERROR rather than `{ queued: true }`.
 * The read cache degrades silently in the same position; this must not, because the difference
 * between the two cases is whether the user's edit still exists anywhere.
 */
export async function cacheWrite(
  op: QueuedOp,
  invoke: () => Promise<{ ok: true } | { error: string }>,
): Promise<WriteOutcome> {
  try {
    return await invoke()
  } catch {
    const stored = await enqueue(op)
    return stored ? { queued: true } : { error: WRITE_LOST }
  }
}

export type Dispatch = (record: QueuedRecord) => Promise<{ ok: true } | { error: string }>

// Module-level, so a drain triggered by mount and a drain triggered by an `online` event cannot
// both walk the queue and apply one record twice (spec D-Q-6).
let draining = false

/**
 * Drains the queue one write at a time, oldest first (spec D-Q-5).
 *
 * Serial, because two patches to one document that failed to coalesce must still land in the
 * order the user made them, and parallel dispatch would not guarantee that.
 *
 * - resolved `{ ok: true }` — the write landed; delete it and continue.
 * - REJECTED — still offline; stop, and leave this write and every later one queued.
 * - resolved `{ error }` — the server refused; count the attempt, KEEP the write, and stop rather
 *   than spinning through a queue that is going to be refused the same way. At `MAX_ATTEMPTS` the
 *   write is reported blocked, and is not dispatched again.
 *
 * Nothing is ever auto-deleted on failure. Discarding an edit the user made, to tidy a queue, is
 * the one outcome worse than a stuck queue.
 */
export async function replayQueue(dispatch: Dispatch): Promise<{ replayed: number; blocked: number }> {
  if (draining) return { replayed: 0, blocked: 0 }
  draining = true
  let replayed = 0
  let blocked = 0
  try {
    for (const record of await listQueued()) {
      if (record.attempts >= MAX_ATTEMPTS) { blocked += 1; continue }
      let outcome: { ok: true } | { error: string }
      try {
        outcome = await dispatch(record)
      } catch {
        break
      }
      if ('error' in outcome) {
        await bumpAttempts(record)
        if (record.attempts + 1 >= MAX_ATTEMPTS) blocked += 1
        break
      }
      if (record.id !== undefined) await removeQueued(record.id)
      replayed += 1
    }
  } finally {
    draining = false
  }
  await publishCounts()
  return { replayed, blocked }
}
