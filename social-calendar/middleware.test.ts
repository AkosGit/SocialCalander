import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
import { NextRequest } from 'next/server'
import { config, middleware } from './middleware'
import { SESSION_COOKIE } from '@/src/data/session'

// N14 (whole-branch M10 review): `middleware.ts` had NO test file at all. Two facts about it were
// pinned only by a hand comment, and the review found a second one nobody had recorded:
//
// 1. Its `'sc_session'` literal is a DELIBERATE duplicate of `SESSION_COOKIE`
//    (src/data/session.ts) — that module can't be imported here because it pulls in
//    node-appwrite, which the Edge runtime bundle can't carry (D-M10-9 amendment). Nothing
//    mechanically checked the two stayed in sync.
// 2. D-M10-14 §5 asserts "`/api/*` is excluded from `middleware.ts`'s matcher, so the route's own
//    401 is reachable" — an unauthenticated request must not be redirected to `/login` before the
//    propose route's own handler runs. Widening `config.matcher` to cover `/api` would silently
//    void that 401 rung, with every OTHER gate green, because nothing composed the matcher with a
//    real pathname anywhere in the suite.

const HERE = dirname(fileURLToPath(import.meta.url))

describe("middleware.ts's config.matcher", () => {
  // Compiles each matcher SOURCE string through Next's OWN path-to-regexp — the exact module
  // `next/dist/lib/try-to-parse-path.js` uses internally to turn a `config.matcher` entry into the
  // regexp the dev/prod server tests every request pathname against — rather than re-deriving the
  // pattern's meaning by hand and risking a home-grown misreading of the negative lookahead.
  // `createRequire` (not a static `import`) sidesteps `next/dist/compiled/path-to-regexp` shipping
  // no type declarations for this internal module.
  const require = createRequire(import.meta.url)
  const { parse, tokensToRegexp } = require('next/dist/compiled/path-to-regexp') as {
    parse: (source: string) => unknown
    tokensToRegexp: (tokens: unknown) => RegExp
  }

  function isMatched(pathname: string): boolean {
    return config.matcher.some((source) => tokensToRegexp(parse(source)).test(pathname))
  }

  it('does not match /api/ai/propose — an unauthenticated POST reaches the route\'s own gate ladder rather than being redirected to /login first (D-M10-14 §5)', () => {
    expect(isMatched('/api/ai/propose')).toBe(false)
  })

  it('still matches an ordinary app route, so the auth redirect stays live everywhere else', () => {
    expect(isMatched('/capture')).toBe(true)
  })

  // D-PWA-7. /sw.js is the one that matters most: the worker script is fetched WITHOUT a session
  // on a first visit, so a redirect to /login would break registration silently, in the browser,
  // where nothing in this suite would ever see it. /offline must stay reachable regardless of
  // session state, because it is what the worker serves when there is no network to check a
  // session against.
  it('does not match /sw.js, so the worker script is fetchable without a session', () => {
    expect(isMatched('/sw.js')).toBe(false)
  })

  it('does not match /offline, so the fallback is reachable regardless of session state', () => {
    expect(isMatched('/offline')).toBe(false)
  })

  // Pre-existing exclusions the PWA work depends on. Pinned here so a later edit to this matcher
  // cannot quietly drop them while the two cases above stay green.
  it('does not match the manifest or the icons the manifest declares', () => {
    expect(isMatched('/manifest.webmanifest')).toBe(false)
    expect(isMatched('/icons/icon-192.png')).toBe(false)
    expect(isMatched('/favicon.ico')).toBe(false)
  })
})

describe("middleware.ts's 'sc_session' literal", () => {
  // Two oracles, because the source-text one alone is defeatable — the M10 re-review proved it:
  // with `middleware.ts` reading `'sc_session_drifted'` and one stale mention of the real name left
  // in a comment, the containment check below stays green while every authenticated user is
  // redirected to /login. Its earlier comment also claimed "a behavioural test can't drive this
  // (the Edge runtime is why the literal exists at all)", and that claim was FALSE: the Edge
  // runtime is why `middleware.ts` may not IMPORT node-appwrite, not why it can't be CALLED — this
  // file already imports the module for `config`, and `NextRequest` constructs fine under vitest.
  // A comment that claims more than the code does, in the file added to fix exactly that defect.
  //
  // The behavioural pair below is the real pin: it composes the LIVE `SESSION_COOKIE` value with
  // the real `middleware` function and the real `gate`, so a middleware reading any other cookie
  // name fails regardless of what its source text happens to mention. The containment check stays
  // as the cheaper first signal — it names the drift directly when the cause is a plain rename.
  it('keeps its literal in sync with SESSION_COOKIE (src/data/session.ts)', () => {
    const source = readFileSync(join(HERE, 'middleware.ts'), 'utf8')
    expect(source).toContain(`'${SESSION_COOKIE}'`)
  })

  it('reads the cookie SESSION_COOKIE actually names: a request carrying it is not redirected', () => {
    const req = new NextRequest(new URL('http://localhost:3000/capture'))
    req.cookies.set(SESSION_COOKIE, 'a-session-secret')
    expect(middleware(req).headers.get('location')).toBeNull()
  })

  it('redirects a request that carries no SESSION_COOKIE, so the test above is not vacuous', () => {
    const req = new NextRequest(new URL('http://localhost:3000/capture'))
    expect(middleware(req).headers.get('location')).toContain('/login')
  })
})
