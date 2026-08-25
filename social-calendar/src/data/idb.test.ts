import { describe, it, expect } from 'vitest'
import { openDb, CACHE_DB_NAME, VIEWS_STORE, WRITES_STORE, CACHE_DB_VERSION } from './idb'

describe('openDb', () => {
  it('opens the cache database and creates the views store', async () => {
    const db = await openDb()
    expect(db).not.toBeNull()
    expect(db?.name).toBe(CACHE_DB_NAME)
    expect(db?.objectStoreNames.contains(VIEWS_STORE)).toBe(true)
    db?.close()
  })

  it('resolves null rather than throwing when IndexedDB refuses the open', async () => {
    // Object.defineProperty rather than a second vi.spyOn on the same method — a second spy on
    // one method recurses infinitely in this repo's setup.
    const original = indexedDB.open
    Object.defineProperty(indexedDB, 'open', {
      configurable: true,
      value: () => { throw new Error('refused') },
    })
    try {
      expect(await openDb()).toBeNull()
    } finally {
      Object.defineProperty(indexedDB, 'open', { configurable: true, value: original })
    }
  })
})

describe('the writes store (spec D-Q-3)', () => {
  it('exists alongside the views store', async () => {
    const db = await openDb()
    expect(db?.objectStoreNames.contains(WRITES_STORE)).toBe(true)
    expect(db?.objectStoreNames.contains(VIEWS_STORE)).toBe(true)
    db?.close()
  })

  it('auto-increments its keys, which is what makes replay order FIFO', async () => {
    const db = await openDb()
    const keys = await new Promise<IDBValidKey[]>((resolve) => {
      const tx = db!.transaction(WRITES_STORE, 'readwrite')
      const store = tx.objectStore(WRITES_STORE)
      store.clear()
      const first = store.add({ action: 'updateTask' })
      const second = store.add({ action: 'updateEvent' })
      tx.oncomplete = () => resolve([first.result, second.result])
    })
    expect(keys[0]).toBe(1)
    expect(keys[1]).toBe(2)
    db?.close()
  })

  it('preserves existing views records across the version 1 to 2 upgrade', async () => {
    // Open the database AT VERSION 1 with only the views store, write a record, close, then let
    // openDb perform the upgrade. This is the oracle for "the bump does not wipe the read cache".
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase(CACHE_DB_NAME)
      req.onsuccess = () => resolve()
      req.onerror = () => resolve()
      req.onblocked = () => resolve()
    })
    await new Promise<void>((resolve) => {
      const req = indexedDB.open(CACHE_DB_NAME, 1)
      req.onupgradeneeded = () => { req.result.createObjectStore(VIEWS_STORE, { keyPath: 'key' }) }
      req.onsuccess = () => {
        const db = req.result
        const tx = db.transaction(VIEWS_STORE, 'readwrite')
        tx.objectStore(VIEWS_STORE).put({ key: 'scope', payload: { people: [] }, cachedAt: 'x' })
        tx.oncomplete = () => { db.close(); resolve() }
      }
    })

    const upgraded = await openDb()
    expect(upgraded?.version).toBe(2)
    const survivor = await new Promise<unknown>((resolve) => {
      const tx = upgraded!.transaction(VIEWS_STORE, 'readonly')
      const get = tx.objectStore(VIEWS_STORE).get('scope')
      get.onsuccess = () => resolve(get.result)
    })
    expect(survivor).toEqual({ key: 'scope', payload: { people: [] }, cachedAt: 'x' })
    expect(upgraded?.objectStoreNames.contains(WRITES_STORE)).toBe(true)
    upgraded?.close()
  })

  it('declares version 2', () => {
    expect(CACHE_DB_VERSION).toBe(2)
  })
})
