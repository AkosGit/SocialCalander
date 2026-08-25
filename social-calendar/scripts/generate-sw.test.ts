// @vitest-environment node
//
// Node, not the project-wide jsdom default: esbuild refuses to start under jsdom, whose
// TextEncoder returns a Uint8Array from a different realm, so esbuild's own
// `new TextEncoder().encode("") instanceof Uint8Array` invariant is false. This file only reads
// the filesystem and runs the generator, so it needs no DOM. Set per-file rather than by editing
// vitest.config.ts, which this milestone is barred from touching.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { buildServiceWorker } from './generate-sw'

const swPath = fileURLToPath(new URL('../public/sw.js', import.meta.url))

describe('the generated service worker', () => {
  // THE DRIFT ORACLE. public/sw.js is generated and committed so the app works without a
  // build step, which means it can go stale or be hand-edited. Either fails here rather
  // than shipping a worker that does not match the policy the suite proved.
  it('matches what the generator emits from current source', () => {
    expect(readFileSync(swPath, 'utf8')).toBe(buildServiceWorker())
  })

  // Not a tautology against the oracle above: this asserts the POLICY actually reached the
  // bundle. A generator that emitted an empty file would satisfy the equality check alone.
  it('carries the policy, not just a shell', () => {
    const sw = readFileSync(swPath, 'utf8')
    expect(sw).toContain('manifest.webmanifest')
    expect(sw).toContain('_rsc')
    expect(sw).toContain('social-calendar-shell-')
  })

  // D-PWA-1: no bare specifiers survive bundling. A worker cannot resolve them, and an
  // unbundled import would fail at registration time, in the browser, silently.
  it('has no bare import specifiers left in it', () => {
    const sw = readFileSync(swPath, 'utf8')
    expect(sw).not.toMatch(/^\s*import\s/m)
    expect(sw).not.toMatch(/\brequire\(/)
  })

  // D-PWA-5: skipWaiting would let a new worker claim a page still running old chunks.
  it('does not call skipWaiting', () => {
    expect(readFileSync(swPath, 'utf8')).not.toContain('skipWaiting')
  })

  // The version must change when behaviour changes, or activate would never prune.
  it('stamps a 16-hex cache version and builds the cache name from the shared prefix', () => {
    const sw = readFileSync(swPath, 'utf8')
    // esbuild does not fold the template literal, so the emitted form is
    // `${SHELL_CACHE_PREFIX}${"<hash>"}` and no contiguous 'social-calendar-shell-<hash>'
    // string exists in the bundle. Assert both halves instead of the concatenation.
    expect(sw).toMatch(/"[0-9a-f]{16}"/)
    expect(sw).toMatch(/CACHE_NAME = `\$\{SHELL_CACHE_PREFIX\}/)
  })
})
