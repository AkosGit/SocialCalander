import { describe, it, expect, beforeEach, vi } from 'vitest'
import { readOpenState, writeOpenState } from './sectionOpenState'
import { installWorkingLocalStorageIfBroken } from '@/src/test/localStorage'

// This Node runtime ships an experimental global `localStorage` (on by default, see `node
// --help`'s `--localstorage-file`) that is a non-functional stub unless a backing file path is
// configured, and it shadows jsdom's own working Storage implementation. Feature-detected: a
// no-op wherever localStorage already works (a properly configured environment or a real
// browser); installs a minimal in-memory polyfill only when the native one is broken, so this
// file's `beforeEach(() => localStorage.clear())` — required by the T5 brief's test harness
// section — behaves as documented.
installWorkingLocalStorageIfBroken()

beforeEach(() => {
  localStorage.clear()
})

describe('sectionOpenState', () => {
  it('returns null when the key is absent', () => {
    expect(readOpenState('person1', 'sec1')).toBeNull()
  })

  it('round-trips true under the exact key format', () => {
    writeOpenState('person1', 'sec1', true)
    expect(localStorage.getItem('sc:sec-open:person1:sec1')).not.toBeNull()
    expect(readOpenState('person1', 'sec1')).toBe(true)
  })

  it('round-trips false under the exact key format', () => {
    writeOpenState('person1', 'sec1', false)
    expect(readOpenState('person1', 'sec1')).toBe(false)
  })

  it('keys are distinct per person and per section', () => {
    writeOpenState('personA', 'secX', true)
    expect(readOpenState('personB', 'secX')).toBeNull()
    expect(readOpenState('personA', 'secY')).toBeNull()
    expect(readOpenState('personA', 'secX')).toBe(true)
  })

  it('readOpenState returns null instead of throwing when localStorage.getItem throws', () => {
    const spy = vi.spyOn(localStorage, 'getItem').mockImplementation(() => {
      throw new Error('unavailable')
    })
    expect(readOpenState('person1', 'sec1')).toBeNull()
    spy.mockRestore()
  })

  it('writeOpenState is a no-op instead of throwing when localStorage.setItem throws', () => {
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('unavailable')
    })
    expect(() => writeOpenState('person1', 'sec1', true)).not.toThrow()
    spy.mockRestore()
  })
})
