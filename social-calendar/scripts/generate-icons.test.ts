// @vitest-environment node
//
// Node, not the project-wide jsdom default: this file imports the generator, which loads sharp's
// native binding, and it only reads the filesystem — no DOM is involved. Same reasoning as
// generate-sw.test.ts. Set per-file rather than by editing vitest.config.ts, which this milestone
// is barred from touching.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { iconSvg, ICON_FILES } from './generate-icons'
import { tokens } from '@/src/design/tokens'

const dir = new URL('../public/icons/', import.meta.url)
const read = (name: string) => readFileSync(fileURLToPath(new URL(name, dir)))

/**
 * A PNG's IHDR is the first chunk and its width/height are big-endian uint32s at byte offsets
 * 16 and 20. Reading them directly keeps this oracle free of any image dependency — and free of
 * sharp's platform-dependent output, which is why the PNGs are checked for shape, not bytes.
 */
function pngSize(bytes: Buffer): { width: number; height: number } {
  expect(bytes.subarray(1, 4).toString('ascii')).toBe('PNG')
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) }
}

describe('the generated icons', () => {
  // THE DRIFT ORACLE, on the deterministic artefact.
  it('the committed SVG matches what the generator emits from current source', () => {
    const spec = ICON_FILES.find((f) => f.file === 'icon.svg')
    expect(spec).toBeDefined()
    expect(read('icon.svg').toString('utf8')).toBe(iconSvg(spec!))
  })

  it('every declared PNG exists at its declared size', () => {
    for (const spec of ICON_FILES.filter((f) => f.file.endsWith('.png'))) {
      expect(pngSize(read(spec.file))).toEqual({ width: spec.size, height: spec.size })
    }
  })

  it('declares exactly the three PNGs the manifest needs, plus the SVG source', () => {
    expect(ICON_FILES.map((f) => f.file).sort()).toEqual(
      ['icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'icon.svg'],
    )
  })

  // D-PWA-6: the artwork is derived from the palette, not hand-picked. If the palette moves and
  // the icons are not regenerated, this fails rather than letting the app ship two identities.
  it('draws from the design tokens', () => {
    const svg = read('icon.svg').toString('utf8')
    expect(svg).toContain(tokens.surface.base)
    expect(svg).toContain(tokens.accent.indigo)
  })

  // Android crops a maskable icon to an arbitrary shape and keeps only the inner ~80%. A mark
  // drawn at full scale loses its edges; a full-bleed ground stops the crop showing through.
  it('the maskable variant is full-bleed and draws its mark inside the safe zone', () => {
    const maskable = ICON_FILES.find((f) => f.file === 'icon-maskable-512.png')!
    const plain = ICON_FILES.find((f) => f.file === 'icon-512.png')!
    expect(maskable.corner).toBe(0)
    expect(maskable.scale).toBeLessThan(plain.scale)
  })
})
