import { describe, it, expect } from 'vitest'
import { NAV_ITEMS } from './navItems'

describe('NAV_ITEMS', () => {
  it('preserves the prototype routing quirk (Events→/calendar, Capture→/capture)', () => {
    const byLabel = Object.fromEntries(NAV_ITEMS.map((i) => [i.label, i.path]))
    expect(byLabel['Events']).toBe('/calendar')
    expect(byLabel['Capture']).toBe('/capture')
    expect(byLabel['Sections']).toBe('/sections')
    expect(byLabel['Timeline']).toBe('/timeline')
  })
  it('lists the ten always-on rail items', () => {
    expect(NAV_ITEMS.map((i) => i.label)).toEqual(
      ['Sections','Events','Tasks','Map','Capture','Timeline','Digest','Insights','Search','Settings'])
  })
})
