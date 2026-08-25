import { buildSync } from 'esbuild'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const entry = fileURLToPath(new URL('../src/sw/entry.ts', import.meta.url))
const policy = fileURLToPath(new URL('../src/domain/swPolicy.ts', import.meta.url))
const out = fileURLToPath(new URL('../public/sw.js', import.meta.url))
const tsconfig = fileURLToPath(new URL('../tsconfig.json', import.meta.url))

/**
 * D-PWA-5: the version is a hash of the generator's INPUTS, not of its output. Hashing the
 * emitted body would be circular, because the body carries the version.
 */
function cacheVersion(): string {
  return createHash('sha256')
    .update(readFileSync(entry))
    .update(readFileSync(policy))
    .digest('hex')
    .slice(0, 16)
}

/**
 * Returns the worker bundle as text without writing it, so `generate-sw.test.ts` can compare it
 * against the committed `public/sw.js` — the drift oracle. `format: 'iife'` and `bundle: true`
 * are load-bearing: a worker cannot resolve bare specifiers or ES module imports here.
 */
export function buildServiceWorker(): string {
  const result = buildSync({
    entryPoints: [entry],
    bundle: true,
    format: 'iife',
    target: 'es2022',
    platform: 'browser',
    tsconfig,
    define: { __CACHE_VERSION__: JSON.stringify(cacheVersion()) },
    write: false,
    legalComments: 'none',
  })
  return result.outputFiles[0].text
}

// Write only when this file is the process entry point, so `generate-sw.test.ts` can import
// `buildServiceWorker` without the import itself overwriting public/sw.js — which would make the
// drift oracle self-fulfilling and therefore worthless.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  writeFileSync(out, buildServiceWorker())
  console.log(`wrote ${out}`)
}
