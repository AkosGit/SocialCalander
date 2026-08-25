import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { useAppLockStore } from './appLockStore'
import { installWorkingLocalStorageIfBroken } from '@/src/test/localStorage'
import { CREDENTIAL_KEY } from '@/src/data/appLockDevice'

// Per-file, before anything touches storage: Node's broken global `localStorage` shadows jsdom's.
// This file's persistence oracle reads storage directly, so it needs a working one.
installWorkingLocalStorageIfBroken()

beforeEach(() => {
  localStorage.clear()
  useAppLockStore.setState({ unlocked: false })
})

afterEach(() => { Reflect.deleteProperty(localStorage, 'setItem') })

/**
 * Records every `setItem` key for the duration of a test.
 *
 * NOT `Object.keys(localStorage)`: `installWorkingLocalStorageIfBroken` may install a
 * `MemoryStorage` polyfill backed by a PRIVATE `#store` Map, whose keys are not own properties —
 * so `Object.keys` returns `[]` whatever is stored, and an oracle built on it passes vacuously.
 * That is not hypothetical: the first version of this file used exactly that shape, and a
 * mutation that persisted `unlocked` to storage survived it. Shadowing the method records writes
 * on both the polyfill and jsdom's real Storage, because on each the method lives on a prototype.
 */
function recordWrites(): string[] {
  const writes: string[] = []
  const original = localStorage.setItem.bind(localStorage)
  Object.defineProperty(localStorage, 'setItem', {
    value: (key: string, value: string) => { writes.push(key); original(key, value) },
    configurable: true, writable: true,
  })
  return writes
}

describe('useAppLockStore', () => {
  it('starts locked — a fresh page lifetime has run no ceremony', () => {
    expect(useAppLockStore.getState().unlocked).toBe(false)
  })

  it('setUnlocked updates the flag', () => {
    useAppLockStore.getState().setUnlocked(true)
    expect(useAppLockStore.getState().unlocked).toBe(true)
  })

  it('setUnlocked(false) re-locks', () => {
    useAppLockStore.getState().setUnlocked(true)
    useAppLockStore.getState().setUnlocked(false)
    expect(useAppLockStore.getState().unlocked).toBe(false)
  })

  // D-AL-4, the ruling this store exists to enforce: `unlocked` NEVER reaches storage, so any
  // reload, restored tab or app restart re-locks. Persisting it would need an expiry, and an
  // expiry needs a clock, and a clock needs tests — a second mechanism for no gain. Asserting on
  // the whole of localStorage (not one key) is what makes ANY persistence attempt fail this,
  // including one that invents a new key name.
  it('never writes the unlocked flag to storage (D-AL-4)', () => {
    const writes = recordWrites()
    useAppLockStore.getState().setUnlocked(true)
    useAppLockStore.getState().setUnlocked(false)
    expect(writes).toEqual([])
  })

  it('does not touch the credential key either — that belongs to appLockDevice', () => {
    useAppLockStore.getState().setUnlocked(true)
    expect(localStorage.getItem(CREDENTIAL_KEY)).toBeNull()
  })

  // The INVERSE of offlineStore's and queueStore's wiring oracle. Those two deliberately register
  // a data-layer listener at module init; this one deliberately does NOT, because nothing in the
  // data layer publishes lock state — `AppLockGate` is the only writer. Pinning the absence stops
  // a future edit adding one by pattern-matching the two neighbours.
  it('registers no data-layer listener — importing it changes nothing on its own', async () => {
    const writes = recordWrites()
    const before = useAppLockStore.getState().unlocked
    await import('./appLockStore')
    expect(useAppLockStore.getState().unlocked).toBe(before)
    expect(writes).toEqual([])
  })
})
