// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { QUEUEABLE_ACTIONS, EXCLUDED_OK_ACTIONS } from '@/src/domain/queuePolicy'

// node:path, never `new URL(x, import.meta.url)` — Vite statically rewrites that form as an asset
// reference and a dynamic argument evaluates to the string "undefined".
const SOURCE = readFileSync(join(process.cwd(), 'app', '(app)', 'actions.ts'), 'utf8')

/**
 * Every exported action declared to return `Promise<{ ok: true } | { error: string }>` — the
 * signature of a write that reports success without handing back a document.
 */
function okActions(): string[] {
  const names: string[] = []
  // Split first, THEN read each declaration's own return type. A single regex spanning the
  // parameter list with `[\s\S]*?` silently pairs one function's NAME with a LATER function's
  // return type, and still produces a plausible count — measured while writing this test.
  for (const chunk of SOURCE.split('export async function ').slice(1)) {
    const name = /^(\w+)/.exec(chunk)?.[1]
    if (name === undefined) continue
    const returnType = /^[\s\S]*?\): (.*?) \{$/m.exec(chunk)?.[1]
    if (returnType === 'Promise<{ ok: true } | { error: string }>') names.push(name)
  }
  return names
}

describe('the queue registry cannot silently drift (spec D-Q-2)', () => {
  it('finds the fifteen ok-shaped actions the spec measured', () => {
    expect(okActions()).toHaveLength(15)
  })

  it('adjudicates every one of them exactly once', () => {
    const queueable = new Set<string>(QUEUEABLE_ACTIONS)
    const excluded = new Set(EXCLUDED_OK_ACTIONS.map((e) => e.action))
    const unadjudicated = okActions().filter((n) => !queueable.has(n) && !excluded.has(n))
    expect(unadjudicated).toEqual([])
  })

  it('names no action that does not exist in actions.ts', () => {
    const found = new Set(okActions())
    const phantom = [...QUEUEABLE_ACTIONS, ...EXCLUDED_OK_ACTIONS.map((e) => e.action)]
      .filter((n) => !found.has(n))
    expect(phantom).toEqual([])
  })
})
