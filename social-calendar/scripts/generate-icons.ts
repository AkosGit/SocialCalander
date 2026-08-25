import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import { tokens } from '../src/design/tokens'

export interface IconSpec {
  file: string
  /** Rendered pixel size, square. */
  size: number
  /** Corner radius of the ground, in the icon's own units. 0 is full-bleed. */
  corner: number
  /** How much of the icon the mark occupies, 0..1. */
  scale: number
}

function round(n: number): number {
  // Fixed precision keeps the emitted text byte-identical across platforms, which is what lets
  // the drift oracle compare it as a string.
  return Math.round(n * 100) / 100
}

/**
 * D-PWA-6. No icon or logo is specified anywhere in WORKFLOWS.md or the repo, so the mark is
 * derived from the palette: three overlapping circles — people — on the app's own ground.
 * Deliberately pure geometry with no text: SVG text would need a font, and the font available to
 * sharp differs by machine, which would make the output non-deterministic.
 *
 * Placeholder quality by construction, and recorded as R-PWA-2 for the M17.2 QA pass.
 */
export function iconSvg({ size, corner, scale }: Pick<IconSpec, 'size' | 'corner' | 'scale'>): string {
  const c = size / 2
  const r = size * 0.14 * (scale / 0.78)
  const spread = size * 0.115 * (scale / 0.78)
  const circle = (cx: number, cy: number, fill: string) =>
    `<circle cx="${round(cx)}" cy="${round(cy)}" r="${round(r)}" fill="${fill}"/>`
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">`,
    `<rect width="${size}" height="${size}" rx="${round(corner)}" fill="${tokens.surface.base}"/>`,
    circle(c, c - spread * 1.15, tokens.accent.indigo),
    circle(c - spread * 1.3, c + spread * 0.85, tokens.accent.teal),
    circle(c + spread * 1.3, c + spread * 0.85, tokens.accent.amber),
    '</svg>',
    '',
  ].join('\n')
}

export const ICON_FILES: IconSpec[] = [
  { file: 'icon.svg', size: 512, corner: 112, scale: 0.78 },
  { file: 'icon-192.png', size: 192, corner: 42, scale: 0.78 },
  { file: 'icon-512.png', size: 512, corner: 112, scale: 0.78 },
  // Full-bleed ground and a smaller mark: Android crops a maskable icon to an arbitrary shape
  // and keeps only the inner ~80%.
  { file: 'icon-maskable-512.png', size: 512, corner: 0, scale: 0.58 },
]

const dir = fileURLToPath(new URL('../public/icons/', import.meta.url))

// Write only when this file is the process entry point, so the test can import iconSvg and
// ICON_FILES without the import itself rewriting the very files it is about to check.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  // Wrapped in an async IIFE rather than using top-level await: tsx transforms this file to CJS,
  // where top-level await is a hard error ("Top-level await is currently not supported with the
  // \"cjs\" output format"). Changing the module format for one script is not worth it.
  void (async () => {
    mkdirSync(dir, { recursive: true })
    for (const spec of ICON_FILES) {
      const svg = iconSvg(spec)
      if (spec.file.endsWith('.svg')) {
        writeFileSync(dir + spec.file, svg)
        continue
      }
      writeFileSync(dir + spec.file, await sharp(Buffer.from(svg)).png().toBuffer())
    }
    console.log(`wrote ${ICON_FILES.length} files to ${dir}`)
  })()
}
