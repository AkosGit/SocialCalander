import { describe, it, expect, beforeEach, vi } from 'vitest'
import {
  cacheRead, readCached, writeCached, clearCache, setStaleListener,
  OFFLINE_COLD_MISS,
} from './cache'

beforeEach(async () => {
  await clearCache()
  setStaleListener(() => {})
})

describe('writeCached / readCached', () => {
  it('round-trips a payload under its key', async () => {
    await writeCached('map', { people: [{ $id: 'p1' }] })
    expect(await readCached('map')).toEqual({ people: [{ $id: 'p1' }] })
  })

  it('returns null for a key that was never written', async () => {
    expect(await readCached('never-written')).toBeNull()
  })

  it('keys are independent — writing one does not disturb another', async () => {
    await writeCached('map', { a: 1 })
    await writeCached('tasks', { b: 2 })
    expect(await readCached('map')).toEqual({ a: 1 })
    expect(await readCached('tasks')).toEqual({ b: 2 })
  })

  it('a second write to the same key replaces the first', async () => {
    await writeCached('map', { a: 1 })
    await writeCached('map', { a: 2 })
    expect(await readCached('map')).toEqual({ a: 2 })
  })
})

describe('clearCache', () => {
  it('empties every key', async () => {
    await writeCached('map', { a: 1 })
    await writeCached('tasks', { b: 2 })
    await clearCache()
    expect(await readCached('map')).toBeNull()
    expect(await readCached('tasks')).toBeNull()
  })
})

describe('cacheRead — network succeeds', () => {
  it('returns the FRESH payload, not a cached one', async () => {
    await writeCached('map', { people: ['stale'] })
    const result = await cacheRead('map', async () => ({ people: ['fresh'] }))
    expect(result).toEqual({ people: ['fresh'] })
  })

  it('writes the fresh payload to the cache', async () => {
    await cacheRead('map', async () => ({ people: ['fresh'] }))
    expect(await readCached('map')).toEqual({ people: ['fresh'] })
  })

  it('writes the SANITIZED payload, not the raw one', async () => {
    await cacheRead('profile', async () => ({
      sections: [{ $id: 's1', personId: 'p1', title: 'Therapy', description: 'd', sensitive: true, order: 0, inputs: [{ type: 'text', label: 'L', value: 'secret-value' }], updatedAt: 't' }],
    }))
    const cached = await readCached<{ sections: { title: string; inputs: unknown[] }[] }>('profile')
    expect(cached!.sections[0].title).toBe('')
    expect(cached!.sections[0].inputs).toEqual([])
  })

  it('returns the UNSANITIZED payload to the caller — the live view still shows sensitive content', async () => {
    const result = await cacheRead('profile', async () => ({
      sections: [{ $id: 's1', personId: 'p1', title: 'Therapy', description: 'd', sensitive: true, order: 0, inputs: [], updatedAt: 't' }],
    }))
    expect((result as { sections: { title: string }[] }).sections[0].title).toBe('Therapy')
  })

  it('clears the stale flag', async () => {
    const onStale = vi.fn()
    setStaleListener(onStale)
    await cacheRead('map', async () => ({ people: [] }))
    expect(onStale).toHaveBeenCalledWith(false)
  })

  it('a throwing staleListener does not cause a stale-cache fallback — the network load already succeeded', async () => {
    await writeCached('map', { people: ['stale-seeded'] })
    setStaleListener(() => { throw new Error('listener boom') })
    const result = await cacheRead('map', async () => ({ people: ['fresh-from-network'] }))
    expect(result).toEqual({ people: ['fresh-from-network'] })
  })
})

describe('cacheRead — loader resolves an error', () => {
  it('passes the error through and does NOT serve a cached copy', async () => {
    await writeCached('map', { people: ['stale'] })
    const result = await cacheRead('map', async () => ({ error: 'You need to be logged in.' }))
    expect(result).toEqual({ error: 'You need to be logged in.' })
  })

  it('does not overwrite the cache with the error', async () => {
    await writeCached('map', { people: ['stale'] })
    await cacheRead('map', async () => ({ error: 'You need to be logged in.' }))
    expect(await readCached('map')).toEqual({ people: ['stale'] })
  })
})

describe('cacheRead — loader rejects (offline)', () => {
  it('serves the cached copy', async () => {
    await writeCached('map', { people: ['cached'] })
    const result = await cacheRead('map', async () => { throw new TypeError('Failed to fetch') })
    expect(result).toEqual({ people: ['cached'] })
  })

  it('raises the stale flag', async () => {
    const onStale = vi.fn()
    await writeCached('map', { people: ['cached'] })
    setStaleListener(onStale)
    await cacheRead('map', async () => { throw new TypeError('Failed to fetch') })
    expect(onStale).toHaveBeenCalledWith(true)
  })

  it('returns an error on a cold miss rather than hanging or throwing', async () => {
    const result = await cacheRead('never-cached', async () => { throw new TypeError('Failed to fetch') })
    expect(result).toEqual({ error: OFFLINE_COLD_MISS })
  })

  it('the cold-miss message claims nothing untrue — it says saved-copy, never encrypted or secure', async () => {
    expect(OFFLINE_COLD_MISS).not.toMatch(/encrypt|secure|protected/i)
    expect(OFFLINE_COLD_MISS).toMatch(/offline/i)
  })
})

describe('per-person cache keys', () => {
  it('per-person keys do not collide — one person\'s cached profile is never served for another', async () => {
    await cacheRead('profile:p1', async () => ({ person: { $id: 'p1', name: 'Lena' } }))
    await cacheRead('profile:p2', async () => ({ person: { $id: 'p2', name: 'Nadia' } }))
    expect(await readCached('profile:p1')).toEqual({ person: { $id: 'p1', name: 'Lena' } })
    expect(await readCached('profile:p2')).toEqual({ person: { $id: 'p2', name: 'Nadia' } })
  })
})

describe('cacheRead — IndexedDB unavailable', () => {
  it('still returns the fresh payload when the cache cannot be opened', async () => {
    const real = globalThis.indexedDB
    // Cannot vi.spyOn the same method twice without infinite recursion; defineProperty is the
    // house pattern for replacing a global.
    Object.defineProperty(globalThis, 'indexedDB', { value: undefined, configurable: true, writable: true })
    try {
      const result = await cacheRead('map', async () => ({ people: ['fresh'] }))
      expect(result).toEqual({ people: ['fresh'] })
    } finally {
      Object.defineProperty(globalThis, 'indexedDB', { value: real, configurable: true, writable: true })
    }
  })

  it('a cold miss with no IndexedDB returns the offline error, not a crash', async () => {
    const real = globalThis.indexedDB
    Object.defineProperty(globalThis, 'indexedDB', { value: undefined, configurable: true, writable: true })
    try {
      const result = await cacheRead('map', async () => { throw new TypeError('Failed to fetch') })
      expect(result).toEqual({ error: OFFLINE_COLD_MISS })
    } finally {
      Object.defineProperty(globalThis, 'indexedDB', { value: real, configurable: true, writable: true })
    }
  })
})

// F2, final whole-branch review 2026-08-20. `app/(app)/profile/[id]/page.tsx:48-52` issues THREE
// cacheReads in ONE Promise.all, so staleness has to be a property of the whole batch of
// overlapping loads, not of whichever call happens to settle last. Publishing per call made a
// fresh sibling silently cancel a stale one — MEASURED: a cached profile beside a fresh scope load
// left the flag false, so the user saw a saved copy with no banner. That is the unsafe direction.
describe('cacheRead — staleness across a batch of overlapping loads', () => {
  it('a stale fallback wins over a fresh sibling in the same batch', async () => {
    const onStale = vi.fn()
    await writeCached('profile:p1', { person: { $id: 'p1' }, sections: [] })
    setStaleListener(onStale)

    await Promise.all([
      cacheRead('profile:p1', async () => { throw new TypeError('Failed to fetch') }),
      cacheRead('scope', async () => ({ people: [], circles: [] })),
    ])

    expect(onStale).toHaveBeenLastCalledWith(true)
  })

  // Stronger than the last-call check above: a transient false would flicker the banner off and
  // back on, and `toHaveBeenLastCalledWith` alone cannot see that.
  it('never publishes false while a sibling in the same batch fell back', async () => {
    const onStale = vi.fn()
    await writeCached('profile:p1', { person: { $id: 'p1' }, sections: [] })
    setStaleListener(onStale)

    await Promise.all([
      cacheRead('scope', async () => ({ people: [], circles: [] })),
      cacheRead('profile:p1', async () => { throw new TypeError('Failed to fetch') }),
    ])

    expect(onStale).not.toHaveBeenCalledWith(false)
  })

  // The complement: batch staleness must not be permanently sticky, or the banner would never
  // clear after reconnecting.
  it('a later all-fresh batch clears the flag again', async () => {
    await writeCached('profile:p1', { person: { $id: 'p1' }, sections: [] })
    await Promise.all([
      cacheRead('profile:p1', async () => { throw new TypeError('Failed to fetch') }),
      cacheRead('scope', async () => ({ people: [], circles: [] })),
    ])

    const onStale = vi.fn()
    setStaleListener(onStale)
    await Promise.all([
      cacheRead('profile:p1', async () => ({ person: { $id: 'p1' }, sections: [] })),
      cacheRead('scope', async () => ({ people: [], circles: [] })),
    ])

    expect(onStale).toHaveBeenLastCalledWith(false)
  })

  // Mirror of the success-path guarantee already pinned above. A listener that throws while the
  // CACHE satisfied the load must not turn that served copy into a rejected promise.
  it('a throwing staleListener does not break a load the CACHE satisfied', async () => {
    await writeCached('map', { people: ['cached'] })
    setStaleListener(() => { throw new Error('listener boom') })

    const result = await cacheRead('map', async () => { throw new TypeError('Failed to fetch') })

    expect(result).toEqual({ people: ['cached'] })
  })
})
