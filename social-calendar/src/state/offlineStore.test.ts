import { describe, it, expect, beforeEach } from 'vitest'
import { useOfflineStore } from './offlineStore'
import { cacheRead, clearCache, writeCached } from '@/src/data/cache'

beforeEach(async () => {
  await clearCache()
  useOfflineStore.setState({ stale: false })
})

describe('useOfflineStore', () => {
  it('starts not stale', () => {
    expect(useOfflineStore.getState().stale).toBe(false)
  })

  it('setStale updates the flag', () => {
    useOfflineStore.getState().setStale(true)
    expect(useOfflineStore.getState().stale).toBe(true)
  })

  // The wiring oracle: importing the store must register it with the cache, or the banner would
  // never light up no matter how many loads fell back.
  it('is wired to cacheRead — a cache fallback raises the flag', async () => {
    await writeCached('map', { people: ['cached'] })
    await cacheRead('map', async () => { throw new TypeError('Failed to fetch') })
    expect(useOfflineStore.getState().stale).toBe(true)
  })

  it('a successful load lowers the flag again', async () => {
    useOfflineStore.getState().setStale(true)
    await cacheRead('map', async () => ({ people: ['fresh'] }))
    expect(useOfflineStore.getState().stale).toBe(false)
  })
})
