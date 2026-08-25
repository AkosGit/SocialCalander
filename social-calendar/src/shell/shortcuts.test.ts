import { describe, it, expect } from 'vitest'
import { resolveShortcut } from './shortcuts'

describe('resolveShortcut', () => {
  it('maps navigation keys to routes (prototype mapping)', () => {
    expect(resolveShortcut('c', { typing: false, modifier: false })).toBe('/capture')
    expect(resolveShortcut('e', { typing: false, modifier: false })).toBe('/calendar')
    expect(resolveShortcut('t', { typing: false, modifier: false })).toBe('/tasks')
    expect(resolveShortcut('m', { typing: false, modifier: false })).toBe('/map')
    expect(resolveShortcut('d', { typing: false, modifier: false })).toBe('/digest')
    expect(resolveShortcut('i', { typing: false, modifier: false })).toBe('/insights')
    expect(resolveShortcut('/', { typing: false, modifier: false })).toBe('/search')
  })
  it('maps L to the log-interaction intent', () => {
    expect(resolveShortcut('l', { typing: false, modifier: false })).toBe('intent:log')
  })
  it('is inert while typing or with a modifier held, and for unknown keys', () => {
    expect(resolveShortcut('c', { typing: true, modifier: false })).toBeNull()
    expect(resolveShortcut('c', { typing: false, modifier: true })).toBeNull()
    expect(resolveShortcut('z', { typing: false, modifier: false })).toBeNull()
  })
  it('resolves an uppercase key the same as its lowercase form', () => {
    expect(resolveShortcut('E', { typing: false, modifier: false })).toBe('/calendar')
  })
})
