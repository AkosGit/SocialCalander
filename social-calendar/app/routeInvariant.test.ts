import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

// node:path, not `new URL(..., import.meta.url)`: Vite rewrites that form as an asset reference.
const appDir = dirname(fileURLToPath(import.meta.url))

function routeFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) return routeFiles(full)
    return name === 'page.tsx' || name === 'layout.tsx' ? [full] : []
  })
}

/** Server-side data access. If a routed file reaches these, its HTML can carry user content. */
const DATA_IMPORTS = [
  '@/app/(app)/actions',
  '@/src/data/',
  "from '../actions'",
  "from './actions'",
]

/**
 * D-PWA-3. The service worker caches navigation HTML. That is only acceptable because no routed
 * file renders user data — every (app) route is a client component, (app)/page.tsx is a bare
 * redirect, and SeedNotice, the one thing the server layout mounts, is a client component too.
 *
 * Today that is an accident of style. A future server-rendered page that reads user data would
 * write that user's content, possibly sensitive, into Cache Storage in plaintext, defeating
 * M16.1's entire ruling — and nothing else in this suite would notice.
 *
 * R-PWA-4: this is enforced at the level of file TEXT, not types. A sufficiently indirect read —
 * a server route file importing a helper that itself imports the data layer — would pass. It is a
 * guard against the plausible mistake, not a proof.
 */
describe('D-PWA-3: no routed file renders user data', () => {
  const files = routeFiles(appDir)

  // Guards the guard: a walk that silently matched nothing would make every assertion below
  // vacuously true.
  it('finds every route file', () => {
    expect(files.length).toBeGreaterThanOrEqual(14)
    expect(files.some((f) => f.endsWith(join('calendar', 'page.tsx')))).toBe(true)
    expect(files.some((f) => f.endsWith(join('(app)', 'layout.tsx')))).toBe(true)
  })

  it.each(files.map((f) => [f.slice(appDir.length), f]))(
    'app%s is a client component or touches no data layer',
    (label, full) => {
      const source = readFileSync(full, 'utf8')
      if (/^'use client'/m.test(source)) return
      for (const bad of DATA_IMPORTS) {
        expect(source, `${label} is server-rendered and imports ${bad}`).not.toContain(bad)
      }
    },
  )
})
