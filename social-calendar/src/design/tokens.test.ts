import { describe, it, expect } from 'vitest'
import { tokens, type RaisedSize, type InsetSize } from './tokens'

describe('tokens', () => {
  it('exposes the surface + accent palette from the prototype', () => {
    expect(tokens.surface.base).toBe('#262932')
    expect(tokens.surface.inset).toBe('#23262c')
    expect(tokens.accent.indigo).toBe('#8F9CFF')
    expect(tokens.accent.teal).toBe('#5FC6C0')
    expect(tokens.accent.amber).toBe('#E8A76B')
    expect(tokens.accent.coral).toBe('#E8837F')
    expect(tokens.accent.pink).toBe('#E284B3')
  })
  it('builds a raised shadow that differs from inset', () => {
    expect(tokens.shadow('raised', 'card')).toContain('rgba(0,0,0')
    expect(tokens.shadow('inset', 'input')).toContain('inset')
    expect(tokens.shadow('raised', 'card')).not.toContain('inset')
  })
  it('returns a distinct recipe for every size each kind declares', () => {
    // The two tables define different sizes; a size that belongs to the other
    // kind no longer compiles, so there is no silent fallback left to hit.
    const raised: RaisedSize[] = ['chip', 'button', 'cta', 'avatar', 'card', 'cardL', 'cardXL', 'dropdown', 'modal']
    const inset: InsetSize[] = ['chip', 'input', 'navActive', 'track']
    const raisedShadows = raised.map((s) => tokens.shadow('raised', s))
    const insetShadows = inset.map((s) => tokens.shadow('inset', s))
    expect(new Set(raisedShadows).size).toBe(raised.length)
    expect(new Set(insetShadows).size).toBe(inset.length)
    expect(raisedShadows.every((s) => !s.includes('inset'))).toBe(true)
    expect(insetShadows.every((s) => s.startsWith('inset'))).toBe(true)
  })
  it('builds an avatar gradient for a hue', () => {
    expect(tokens.avatarGradient(248)).toBe(
      'linear-gradient(145deg,hsl(248,30%,40%),hsl(248,34%,26%))',
    )
  })
})
