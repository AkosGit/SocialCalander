import { describe, it, expect } from 'vitest'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import manifest from './manifest'
import { tokens } from '@/src/design/tokens'

describe('the web app manifest', () => {
  it('identifies the app and opens standalone at the app root', () => {
    const m = manifest()
    expect(m.name).toBe('Social Calendar')
    expect(m.short_name).toBe('Social Calendar')
    expect(m.display).toBe('standalone')
    // Not '/': that route is a bare redirect, so a standalone launch would cost a round trip.
    expect(m.start_url).toBe('/calendar')
  })

  it('takes its colours from the design tokens so the splash matches the app', () => {
    const m = manifest()
    expect(m.background_color).toBe(tokens.surface.base)
    expect(m.theme_color).toBe(tokens.surface.base)
  })

  // A manifest that names a missing icon is installable and then renders a blank tile. Nothing
  // else in the suite would notice.
  it('every declared icon exists on disk', () => {
    // node:path, NOT `new URL(dynamic, import.meta.url)`. Vite statically rewrites that form as
    // an asset reference, and with a template-literal argument it cannot resolve one, so the
    // expression evaluates to the string "undefined" and every icon looks missing. Measured.
    const publicDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'public')
    for (const icon of manifest().icons ?? []) {
      const file = join(publicDir, icon.src)
      expect(existsSync(file), `${icon.src} is declared but missing at ${file}`).toBe(true)
    }
  })

  it('declares a maskable icon, which Android needs to avoid cropping the mark', () => {
    const purposes = (manifest().icons ?? []).map((i) => i.purpose)
    expect(purposes).toContain('maskable')
    expect(purposes).toContain('any')
  })

  // M16.0's copy discipline reaches install surfaces too.
  it('claims nothing about encryption, security or privacy', () => {
    const m = manifest()
    expect(`${m.name} ${m.short_name} ${m.description ?? ''}`).not.toMatch(/encrypt|secure|private|protected/i)
  })
})
