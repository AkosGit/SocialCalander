import { describe, it, expect } from 'vitest'
import { MAP_STYLE_URL, MAP_ATTRIBUTION } from './mapStyle'

describe('mapStyle', () => {
  it('pins the exact Carto dark-matter style URL over https', () => {
    expect(MAP_STYLE_URL).toBe('https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json')
    expect(MAP_STYLE_URL.startsWith('https:')).toBe(true)
  })

  // T0 review: `toContain('CARTO')` still passes on a constant that has lost its © glyphs, and the
  // glyphs are the legally-displayed characters. Pin the exact string instead.
  it('is exactly the © attribution line both tile providers require', () => {
    expect(MAP_ATTRIBUTION).toBe('© OpenStreetMap contributors © CARTO')
  })
})
