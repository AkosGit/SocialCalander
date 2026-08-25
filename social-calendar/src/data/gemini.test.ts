import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  GEMINI_MODEL,
  GEMINI_TIMEOUT_MS,
  geminiUrl,
  buildGeminiBody,
  createGeminiClient,
  createFakeGeminiClient,
} from './gemini'
import type { ProposalRequest } from '@/src/domain/aiFiling'

// social-calendar/ — this file lives at social-calendar/src/data/gemini.test.ts. NOTE: this must
// be `fileURLToPath(import.meta.url)` first, then plain path math — NOT `new URL('../..',
// import.meta.url)`. Vite specially rewrites the `new URL(relative, import.meta.url)` syntactic
// pattern (its "asset URL" feature) into a dev-server `/@fs/...` URL, which then makes
// `fileURLToPath` throw ("The URL must be of scheme file") because it is no longer a file: URL.
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')

function request(overrides: Partial<ProposalRequest> = {}): ProposalRequest {
  return {
    noteText: 'Priya moved to Loop Studio',
    personName: 'Priya Nair',
    sections: [
      {
        id: 's0',
        title: 'Personal Info',
        inputs: [{ label: 'Personal Info', type: 'fields', keys: ['Employer'] }],
      },
    ],
    ...overrides,
  }
}

function okJsonResponse(payload: unknown) {
  return { ok: true, json: vi.fn(async () => payload) }
}

function geminiEnvelope(text: string) {
  return { candidates: [{ content: { parts: [{ text }] } }] }
}

// The body here is a well-formed envelope wrapping a VALID proposal JSON — i.e. a body that would
// otherwise succeed if the `!res.ok` guard were removed. A body of `{}` would still resolve null
// via the empty-envelope branch even with the guard deleted, silently observing the wrong branch
// (F1 in the T3 review).
function notOkResponse(status = 429) {
  return {
    ok: false,
    status,
    json: vi.fn(async () =>
      geminiEnvelope(
        JSON.stringify({
          sectionId: 's0', sectionTitle: 'Personal Info', label: 'Personal Info', key: 'Employer',
          value: 'Loop Studio', summary: 'New job → Loop Studio',
        }),
      ),
    ),
  }
}

// `createGeminiClient().proposeFiling` is the only thing in this file (and — per the D-M10-6 risk
// guard tests below — in the whole repo) that calls `fetch`. Stubbed globally so no test ever
// touches the network, following `app/(app)/actions.test.ts`'s pattern for `setPersonAddress`'s
// Nominatim call.
const fetchMock = vi.fn()
vi.stubGlobal('fetch', fetchMock)

const ORIGINAL_KEY = process.env.GEMINI_API_KEY

beforeEach(() => {
  fetchMock.mockReset()
  // A key that would obviously stand out in a failing assertion if it ever leaked into a URL,
  // header, or returned value.
  process.env.GEMINI_API_KEY = 'test-key-do-not-leak'
})

afterEach(() => {
  if (ORIGINAL_KEY === undefined) delete process.env.GEMINI_API_KEY
  else process.env.GEMINI_API_KEY = ORIGINAL_KEY
})

// -------------------------------------------------------------------------------------------
// GEMINI_MODEL
// -------------------------------------------------------------------------------------------

describe('GEMINI_MODEL', () => {
  it('is pinned to gemini-3.1-flash-lite — a rename here must break this test', () => {
    expect(GEMINI_MODEL).toBe('gemini-3.1-flash-lite')
  })
})

// -------------------------------------------------------------------------------------------
// geminiUrl
// -------------------------------------------------------------------------------------------

describe('geminiUrl', () => {
  it('builds the v1beta generateContent URL for the given model', () => {
    expect(geminiUrl(GEMINI_MODEL)).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent',
    )
  })

  it('contains no key material — the key belongs in a header, never the URL', () => {
    const url = geminiUrl(GEMINI_MODEL)
    expect(url).not.toContain('key=')
    expect(url).not.toContain(process.env.GEMINI_API_KEY!)
  })
})

// -------------------------------------------------------------------------------------------
// buildGeminiBody
// -------------------------------------------------------------------------------------------

describe('buildGeminiBody', () => {
  it('sets generationConfig.temperature to 0', () => {
    const body = buildGeminiBody(request()) as { generationConfig: { temperature: number } }
    expect(body.generationConfig.temperature).toBe(0)
  })

  it('sets generationConfig.responseMimeType to application/json', () => {
    const body = buildGeminiBody(request()) as { generationConfig: { responseMimeType: string } }
    expect(body.generationConfig.responseMimeType).toBe('application/json')
  })

  it('sets a responseSchema whose properties are exactly the six AiProposal keys, all required', () => {
    const body = buildGeminiBody(request()) as {
      generationConfig: { responseSchema: { properties: Record<string, { type: string }>; required: string[] } }
    }
    const schema = body.generationConfig.responseSchema
    const expectedKeys = ['sectionId', 'sectionTitle', 'label', 'key', 'value', 'summary']
    expect(Object.keys(schema.properties).sort()).toEqual([...expectedKeys].sort())
    expect([...schema.required].sort()).toEqual([...expectedKeys].sort())
    for (const key of expectedKeys) {
      expect(schema.properties[key].type).toBe('STRING')
    }
  })

  it('includes the note text and the offered section title, input label and fields keys', () => {
    const req = request()
    const json = JSON.stringify(buildGeminiBody(req))
    expect(json).toContain(req.noteText)
    expect(json).toContain('Personal Info')
    expect(json).toContain('Employer')
  })

  it('does not include a section title that was not offered in the ProposalRequest', () => {
    const json = JSON.stringify(buildGeminiBody(request()))
    expect(json).not.toContain('Health')
  })

  it('does not include an input label that was not offered in the ProposalRequest', () => {
    const json = JSON.stringify(buildGeminiBody(request()))
    expect(json).not.toContain('Triggers')
  })

  it('describes a non-fields input (e.g. text) by label and type, with no keys list', () => {
    const req = request({
      sections: [{ id: 's1', title: 'Likes', inputs: [{ label: 'Notes', type: 'text' }] }],
    })
    const json = JSON.stringify(buildGeminiBody(req))
    expect(json).toContain('Notes')
    expect(json).toContain('Likes')
    expect(json).toContain('text')
  })
})

// -------------------------------------------------------------------------------------------
// createGeminiClient().proposeFiling
// -------------------------------------------------------------------------------------------

describe('createGeminiClient().proposeFiling', () => {
  it('POSTs to geminiUrl(GEMINI_MODEL) with the key in the x-goog-api-key header and the buildGeminiBody body', async () => {
    const req = request()
    fetchMock.mockResolvedValue(
      okJsonResponse(
        geminiEnvelope(
          JSON.stringify({
            sectionId: 's0', sectionTitle: 'Personal Info', label: 'Personal Info', key: 'Employer',
            value: 'Loop Studio', summary: 'New job → Loop Studio',
          }),
        ),
      ),
    )

    const result = await createGeminiClient().proposeFiling(req)

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe(geminiUrl(GEMINI_MODEL))
    expect(init.method).toBe('POST')
    expect(init.headers['x-goog-api-key']).toBe('test-key-do-not-leak')
    expect(JSON.parse(init.body)).toEqual(buildGeminiBody(req))
    expect(result).toEqual({
      sectionId: 's0', sectionTitle: 'Personal Info', label: 'Personal Info', key: 'Employer',
      value: 'Loop Studio', summary: 'New job → Loop Studio',
    })
  })

  it('resolves the parsed reply AS-IS, even when it is the wrong shape — proving the adapter does not shape-check (that is validateProposal\'s job)', async () => {
    fetchMock.mockResolvedValue(okJsonResponse(geminiEnvelope(JSON.stringify({ nonsense: true, another: 1 }))))
    const result = await createGeminiClient().proposeFiling(request())
    // toStrictEqual, not toEqual: toEqual treats an explicitly-`undefined` property as absent, so
    // a narrowing mutation of the form `{ ...parsed, sectionId: undefined }` — exactly the kind of
    // shape-checking this test exists to rule out — would be invisible to it (Minor in the T3
    // review).
    expect(result).toStrictEqual({ nonsense: true, another: 1 })
  })

  it('resolves null and never calls fetch when GEMINI_API_KEY is unset', async () => {
    delete process.env.GEMINI_API_KEY
    const result = await createGeminiClient().proposeFiling(request())
    expect(result).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('resolves null and never calls fetch when GEMINI_API_KEY is the empty string', async () => {
    process.env.GEMINI_API_KEY = ''
    const result = await createGeminiClient().proposeFiling(request())
    expect(result).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('resolves null on a non-200 response', async () => {
    fetchMock.mockResolvedValue(notOkResponse(429))
    const result = await createGeminiClient().proposeFiling(request())
    expect(result).toBeNull()
  })

  it('bounds the request with AbortSignal.timeout(GEMINI_TIMEOUT_MS) — not an unbounded signal', async () => {
    // Asserting `init.signal instanceof AbortSignal` alone can't tell a bounded timeout signal
    // from `new AbortController().signal`, which never fires — that mutation removes the timeout
    // entirely (the exact hang GEMINI_TIMEOUT_MS's docblock says it prevents) yet still passes
    // (F2 in the T3 review). Spying on AbortSignal.timeout and asserting the call arg pins the
    // real mechanism instead.
    const timeoutSpy = vi.spyOn(AbortSignal, 'timeout')
    try {
      fetchMock.mockResolvedValue(okJsonResponse(geminiEnvelope('{}')))
      await createGeminiClient().proposeFiling(request())
      expect(timeoutSpy).toHaveBeenCalledWith(GEMINI_TIMEOUT_MS)
      // F6 in the T3 re-review: the assertion above only proves the constant is what gets passed to
      // AbortSignal.timeout — it says nothing about the constant's actual magnitude. Changing
      // GEMINI_TIMEOUT_MS to 10_000_000 (defeating the hang protection its docblock at
      // src/data/gemini.ts:27-34 claims) would still pass every test without this line.
      expect(GEMINI_TIMEOUT_MS).toBe(10_000)
      const [, init] = fetchMock.mock.calls[0]
      expect(init.signal).toBeInstanceOf(AbortSignal)
    } finally {
      timeoutSpy.mockRestore()
    }
  })

  it('resolves null when the request times out (fetch rejects with an AbortError, mirroring AbortSignal.timeout\'s real behaviour)', async () => {
    fetchMock.mockRejectedValue(new DOMException('The operation was aborted.', 'TimeoutError'))
    const result = await createGeminiClient().proposeFiling(request())
    expect(result).toBeNull()
  })

  it('resolves null when the response body is not JSON (res.json() rejects)', async () => {
    fetchMock.mockResolvedValue({ ok: true, json: vi.fn(async () => { throw new Error('Unexpected token <') }) })
    const result = await createGeminiClient().proposeFiling(request())
    expect(result).toBeNull()
  })

  it('resolves null when the Gemini envelope has no candidates', async () => {
    fetchMock.mockResolvedValue(okJsonResponse({}))
    const result = await createGeminiClient().proposeFiling(request())
    expect(result).toBeNull()
  })

  it('resolves null when the Gemini envelope has an empty parts array', async () => {
    fetchMock.mockResolvedValue(okJsonResponse({ candidates: [{ content: { parts: [] } }] }))
    const result = await createGeminiClient().proposeFiling(request())
    expect(result).toBeNull()
  })

  it('resolves null when candidates[0] is not an object', async () => {
    fetchMock.mockResolvedValue(okJsonResponse({ candidates: ['not an object'] }))
    const result = await createGeminiClient().proposeFiling(request())
    expect(result).toBeNull()
  })

  it('resolves null when candidates[0].content is missing', async () => {
    fetchMock.mockResolvedValue(okJsonResponse({ candidates: [{}] }))
    const result = await createGeminiClient().proposeFiling(request())
    expect(result).toBeNull()
  })

  it('resolves null when parts[0] is not an object', async () => {
    fetchMock.mockResolvedValue(okJsonResponse({ candidates: [{ content: { parts: ['not an object'] } }] }))
    const result = await createGeminiClient().proposeFiling(request())
    expect(result).toBeNull()
  })

  it('resolves null when parts[0].text is not a string', async () => {
    fetchMock.mockResolvedValue(okJsonResponse({ candidates: [{ content: { parts: [{ text: 42 }] } }] }))
    const result = await createGeminiClient().proposeFiling(request())
    expect(result).toBeNull()
  })

  it('resolves null when the text part is not parseable JSON', async () => {
    fetchMock.mockResolvedValue(okJsonResponse(geminiEnvelope('this is not json')))
    const result = await createGeminiClient().proposeFiling(request())
    expect(result).toBeNull()
  })

  it('never lets the key appear in the resolved value, on success', async () => {
    fetchMock.mockResolvedValue(okJsonResponse(geminiEnvelope(JSON.stringify({ sectionId: 's0' }))))
    const result = await createGeminiClient().proposeFiling(request())
    expect(JSON.stringify(result)).not.toContain('test-key-do-not-leak')
  })

  it('never throws — every failure mode above resolves null instead of rejecting', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'))
    await expect(createGeminiClient().proposeFiling(request())).resolves.toBeNull()
  })
})

// -------------------------------------------------------------------------------------------
// createFakeGeminiClient
// -------------------------------------------------------------------------------------------

describe('createFakeGeminiClient', () => {
  it('records every request in calls and performs no fetch', async () => {
    const fake = createFakeGeminiClient({ ok: true })
    const req = request()
    await fake.proposeFiling(req)
    expect(fake.calls).toEqual([req])
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('accumulates multiple calls in order', async () => {
    const fake = createFakeGeminiClient(null)
    const first = request({ noteText: 'first' })
    const second = request({ noteText: 'second' })
    await fake.proposeFiling(first)
    await fake.proposeFiling(second)
    expect(fake.calls).toEqual([first, second])
  })

  it('resolves the canned reply for a plain (non-function) value', async () => {
    const fake = createFakeGeminiClient({ foo: 'bar' })
    const result = await fake.proposeFiling(request())
    expect(result).toEqual({ foo: 'bar' })
  })

  it('resolves reply(request) when a function is passed, so a test can vary the reply per note', async () => {
    const fake = createFakeGeminiClient((req: ProposalRequest) => ({ echoedNoteText: req.noteText }))
    const req = request({ noteText: 'hello there' })
    const result = await fake.proposeFiling(req)
    expect(result).toEqual({ echoedNoteText: 'hello there' })
  })
})

// -------------------------------------------------------------------------------------------
// D-M10-6's stated risk guard: "A key that leaks client-side. One file reads
// `process.env.GEMINI_API_KEY`, and a test asserts no `'use client'` module imports
// `src/data/gemini.ts`." — built as the TRANSITIVE reverse-import closure from this file, per
// the T3 brief §2, since a `'use client'` module that imports a module that imports gemini.ts
// leaks the key just as surely as a direct import would.
// -------------------------------------------------------------------------------------------

const SCAN_DIRS = ['app', 'src']
const SOURCE_EXTENSIONS = ['.ts', '.tsx']

// Wider than SOURCE_EXTENSIONS (F2 in the T3 re-review): the env-reader scan (listAllRepoSourceFiles)
// doesn't need to resolve TS module specifiers the way the client-import closure does, so it isn't
// limited to what that resolver understands. A GEMINI_API_KEY read in a .js/.mjs/.cjs file is just as
// real a leak — Next.js accepts next.config.mjs as well as next.config.ts, and bundles
// instrumentation-client.js into the client. listSourceFiles() intentionally keeps the narrower
// .ts/.tsx-only list: it feeds the import-closure walker, which only ever resolves TS specifiers.
const ALL_REPO_SOURCE_EXTENSIONS = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs']

// Directories to skip when walking the whole repo root (originally F3 in the T3 review; split in
// two per M1 in the T3 re-review — a single root-only set conflated two different risks):
//
// - ALWAYS_EXCLUDED_DIRS: dependency and VCS-metadata directories that must never be descended
//   into at ANY depth, not just when they are a direct child of ROOT. A future nested workspace
//   layout, a vendored copy, or upward ROOT drift could otherwise send the walk into a nested
//   node_modules (making the walk enormous) or .git (not source at all). Checked at every depth.
// - ROOT_ONLY_EXCLUDED_DIRS: build/coverage output directories these tools happen to place at the
//   repo root today. Deliberately root-only: `listAllRepoSourceFiles`'s `walk` only consults this
//   set when `dir === ROOT`. A future `src/lib/build/` (a source directory that merely shares a
//   name with a build-output directory) must still be walked — keeping this check root-only is
//   what preserves that. M4 in the T3 re-review: reverting the `dir === ROOT` check for this list
//   changes nothing observable in this repo today (no nested directory currently shares one of
//   these names at any depth), so that specific regression has no oracle here without a
//   filesystem fixture; recorded, not fixed.
const ALWAYS_EXCLUDED_DIRS = new Set(['node_modules', '.git'])
const ROOT_ONLY_EXCLUDED_DIRS = new Set(['.next', 'coverage', 'out', 'build', '.vercel'])

function isTestFile(fileName: string): boolean {
  // Widened to ALL_REPO_SOURCE_EXTENSIONS, not SOURCE_EXTENSIONS (M2 in the T3 re-review):
  // listAllRepoSourceFiles scans .js/.jsx/.mjs/.cjs too, so a 'foo.test.mjs' that mentions
  // GEMINI_API_KEY must be excluded the same way 'foo.test.ts' is, or the env-reader scan would
  // misreport a test file as a reader. listSourceFiles is unaffected: it filters to
  // SOURCE_EXTENSIONS (.ts/.tsx) before isTestFile ever sees a filename, so it never encounters
  // the extra extensions this widens for.
  return ALL_REPO_SOURCE_EXTENSIONS.some((ext) => fileName.endsWith(`.test${ext}`))
}

/** Every non-test .ts/.tsx file under app/ and src/ — where 'use client' can even appear. */
function listSourceFiles(): string[] {
  const files: string[] = []
  function walk(dir: string) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name)
      if (entry.isDirectory()) {
        walk(full)
        continue
      }
      if (!SOURCE_EXTENSIONS.some((ext) => entry.name.endsWith(ext))) continue
      if (isTestFile(entry.name)) continue
      files.push(full)
    }
  }
  for (const d of SCAN_DIRS) walk(join(ROOT, d))
  return files
}

/**
 * Every non-test source file anywhere in the repo root, not just SCAN_DIRS — used for the
 * env-reader scan (F3 in the T3 review). `middleware.ts`, `next.config.ts`, `vitest.setup.ts` and
 * `scripts/` all sit outside `app/` and `src/`, and `next.config.ts`'s `env: { … }` key is exactly
 * the kind of place a `NEXT_PUBLIC_`-prefixed alias would inline a leaked key into the client
 * bundle. Excludes node_modules and .git at every depth, and build/coverage output at the repo
 * root (ALWAYS_EXCLUDED_DIRS / ROOT_ONLY_EXCLUDED_DIRS — see their comment for the depth split).
 * Uses ALL_REPO_SOURCE_EXTENSIONS, not SOURCE_EXTENSIONS (F2 in the T3 re-review) — see that
 * constant's comment for why this scan can afford to be wider than the .ts/.tsx-only
 * import-closure walk.
 */
function listAllRepoSourceFiles(): string[] {
  const files: string[] = []
  function walk(dir: string) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (ALWAYS_EXCLUDED_DIRS.has(entry.name)) continue
        // Root-only (F3 in the T3 re-review): only skip a build-output name when it is a direct
        // child of ROOT, not a same-named directory nested arbitrarily deep.
        if (dir === ROOT && ROOT_ONLY_EXCLUDED_DIRS.has(entry.name)) continue
        walk(join(dir, entry.name))
        continue
      }
      if (!ALL_REPO_SOURCE_EXTENSIONS.some((ext) => entry.name.endsWith(ext))) continue
      if (isTestFile(entry.name)) continue
      files.push(join(dir, entry.name))
    }
  }
  walk(ROOT)
  return files
}

/** import/export ... from '...' (static), bare side-effect `import '...'`, and dynamic import('...'). */
function extractImportSpecifiers(source: string): string[] {
  const specs: string[] = []
  const fromRe = /(?:import|export)[^'";]*?\bfrom\s+['"]([^'"]+)['"]/g
  const bareRe = /^\s*import\s+['"]([^'"]+)['"]/gm
  const dynamicRe = /\bimport\(\s*['"]([^'"]+)['"]\s*\)/g
  for (const re of [fromRe, bareRe, dynamicRe]) {
    let m: RegExpExecArray | null
    while ((m = re.exec(source))) specs.push(m[1])
  }
  return specs
}

/** Resolves a relative or `@/`-aliased specifier to an absolute project file, or null (external package / unresolvable). */
function resolveSpecifier(spec: string, fromFile: string): string | null {
  let base: string
  if (spec.startsWith('.')) base = resolve(dirname(fromFile), spec)
  else if (spec.startsWith('@/')) base = resolve(ROOT, spec.slice(2))
  else return null

  const candidates = [base, `${base}.ts`, `${base}.tsx`, join(base, 'index.ts'), join(base, 'index.tsx')]
  for (const candidate of candidates) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate
  }
  return null
}

/** Strips leading blank lines and //, /* *\/ comments so a directive-prologue check doesn't false-positive on a comment that merely mentions 'use client' (see src/capture/CaptureView.tsx's own header comment). */
function stripLeadingComments(source: string): string {
  let i = 0
  for (;;) {
    while (i < source.length && /\s/.test(source[i])) i++
    if (source.startsWith('//', i)) {
      const nl = source.indexOf('\n', i)
      i = nl === -1 ? source.length : nl + 1
      continue
    }
    if (source.startsWith('/*', i)) {
      const end = source.indexOf('*/', i + 2)
      i = end === -1 ? source.length : end + 2
      continue
    }
    break
  }
  return source.slice(i)
}

function hasUseClientDirective(source: string): boolean {
  const rest = stripLeadingComments(source)
  return /^(['"])use client\1;?(\s|$)/.test(rest)
}

/** BFS over the reverse import graph: every file that imports `target`, directly or transitively. */
function buildReverseImportClosure(target: string, files: string[]): Set<string> {
  const importsOf = new Map<string, string[]>()
  for (const file of files) {
    const specs = extractImportSpecifiers(readFileSync(file, 'utf8'))
    importsOf.set(file, specs.map((s) => resolveSpecifier(s, file)).filter((r): r is string => r !== null))
  }

  const closure = new Set<string>()
  const queue: string[] = [target]
  while (queue.length > 0) {
    const current = queue.shift()!
    for (const file of files) {
      if (closure.has(file)) continue
      if ((importsOf.get(file) ?? []).includes(current)) {
        closure.add(file)
        queue.push(file)
      }
    }
  }
  return closure
}

describe('isTestFile', () => {
  // M2 in the T3 re-review: listAllRepoSourceFiles scans ALL_REPO_SOURCE_EXTENSIONS
  // ('.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs'), but isTestFile only ever recognised
  // '.test.ts'/'.test.tsx'. A future 'foo.test.mjs' that happens to mention GEMINI_API_KEY would
  // be reported as a reader instead of excluded as a test file. This test pins isTestFile against
  // the full extension set the repo-wide walker actually scans.
  it('recognizes a test file for every extension the repo-wide scan accepts, not just .ts/.tsx', () => {
    // Hardcoded, not derived from ALL_REPO_SOURCE_EXTENSIONS (self-audit in the T3 re-review):
    // iterating that constant directly would pass vacuously if it were ever narrowed or emptied —
    // an independent, fixed expectation of "the full extension set" is what actually pins this.
    for (const ext of ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs']) {
      expect(isTestFile(`foo.test${ext}`), `expected isTestFile('foo.test${ext}') to be true`).toBe(true)
    }
    // And the constant itself must still be exactly this set — otherwise the loop above could
    // silently check fewer extensions than the repo-wide scan actually accepts.
    expect([...ALL_REPO_SOURCE_EXTENSIONS].sort()).toEqual(['.cjs', '.js', '.jsx', '.mjs', '.ts', '.tsx'])
  })

  it('does not treat a non-test file as a test file', () => {
    expect(isTestFile('foo.ts')).toBe(false)
    expect(isTestFile('foo.mjs')).toBe(false)
  })
})

describe("D-M10-6 risk guard: the key can't leak client-side", () => {
  // Positive controls (F4 in the T3 review). `app/api/ai/propose/route.ts` (T4) is now this
  // module's first real consumer, so the offenders guard below is no longer vacuous — see the
  // dedicated non-vacuous test further down, which pins the closure to actually CONTAIN that
  // route rather than merely being non-empty. Nothing proves the walker itself still works on its
  // own, though: if `resolveSpecifier` or `extractImportSpecifiers` silently stopped resolving
  // imports (a new path alias, a changed import style, a directory rename), the guard could
  // degrade back to an empty closure and still report green. These three assertions pin the
  // walker's live behaviour against the real repo, independent of gemini.ts's own closure.
  it('listSourceFiles() finds source files under app/ and src/ (the walker is not silently empty)', () => {
    const files = listSourceFiles()
    // Measured at 116 files on 2026-07-31 (F5 in the T3 re-review). `> 0` alone is satisfied by a
    // walker degraded to app/ only (measured at 20) — likelier than a total collapse to 0. Floored
    // at 80 (~69% of the measured value, well above half) so ordinary growth doesn't trip it but a
    // halving-scale degradation (e.g. losing `src/` from SCAN_DIRS) does.
    expect(files.length).toBeGreaterThan(80)

    // I1 in the T3 re-review: the floor above is satisfied even if `app/` is dropped from
    // SCAN_DIRS entirely — the remaining ~96 src/-only files still clear 80, since a count alone
    // can't distinguish "wide but shrunk a little" from "one whole scanned root silently dropped".
    // Pinning one known path under each root closes that gap: dropping either root fails here
    // directly instead of merely nudging a count. `app/(app)/actions.ts` is nested two levels
    // under app/ (not a bare top-level file), so this also catches a walker that stops recursing
    // into app/'s subdirectories rather than only a walker that skips app/ outright.
    const knownAppFile = join('app', '(app)', 'actions.ts')
    const knownSrcFile = join('src', 'data', 'schema.ts')
    expect(existsSync(join(ROOT, knownAppFile))).toBe(true)
    expect(existsSync(join(ROOT, knownSrcFile))).toBe(true)
    const scanned = files.map((f) => relative(ROOT, f))
    expect(
      scanned,
      `expected listSourceFiles() to include both ${knownAppFile} and ${knownSrcFile} — one of app/ or src/ appears to have been dropped from SCAN_DIRS, or app/'s subdirectories are no longer being walked`,
    ).toEqual(expect.arrayContaining([knownAppFile, knownSrcFile]))
  })

  it("at least one source file under app/ or src/ actually carries a 'use client' directive (the directive detector is not silently vacuous)", () => {
    const files = listSourceFiles()
    const clientFiles = files.filter((f) => hasUseClientDirective(readFileSync(f, 'utf8')))
    // Measured at 46 'use client' files on 2026-07-31 (F5 in the T3 re-review). Floored at 30
    // (~65% of the measured value, well above half) for the same partial-degradation reasoning as
    // listSourceFiles() above.
    expect(clientFiles.length).toBeGreaterThan(30)
  })

  it('buildReverseImportClosure finds a non-empty closure for a module genuinely imported today (proves the walker still resolves real imports)', () => {
    // src/data/schema.ts — chosen because it is the single most widely imported module in the
    // repo today (86 import sites across app/ and src/ at time of writing), so a live resolver
    // regression would be all but certain to zero this closure out.
    const target = join(ROOT, 'src', 'data', 'schema.ts')
    // Positive control, for symmetry with the gemini.ts target below (F4 in the T3 re-review): the
    // `> 0` assertion below already catches a wrong/missing target indirectly (closure.size would be
    // 0), but an explicit existsSync check pins the failure to the real cause instead of a
    // downstream symptom.
    expect(existsSync(target)).toBe(true)
    const files = listSourceFiles()
    const closure = buildReverseImportClosure(target, files)
    // Measured at 77 files on 2026-07-31 (F5 in the T3 re-review). Floored at 50 (~65% of the
    // measured value, well above half) for the same partial-degradation reasoning as above.
    expect(closure.size).toBeGreaterThan(50)
  })

  it('no \'use client\' module imports src/data/gemini.ts, directly or transitively', () => {
    const target = join(ROOT, 'src', 'data', 'gemini.ts')
    // F4 in the T3 re-review: with no existence check, a rename/move of gemini.ts silently empties
    // the closure, `offenders` becomes `[]`, and this guard reports green forever — the same failure
    // shape as F1's unpinned repo-wide scan.
    expect(existsSync(target)).toBe(true)
    const files = listSourceFiles()
    const closure = buildReverseImportClosure(target, files)
    const offenders = [...closure]
      .filter((f) => hasUseClientDirective(readFileSync(f, 'utf8')))
      .map((f) => relative(ROOT, f))
    expect(offenders, `'use client' module(s) importing src/data/gemini.ts (directly or transitively): ${offenders.join(', ')}`).toEqual([])
  })

  // M10 T4 residual (F4 in the T3 review, closed here): the sibling test above only ever asserted
  // `offenders` (the CLIENT-directive-carrying subset of the closure) is empty — an assertion an
  // EMPTY closure satisfies just as well as a correct one, which is exactly what "nothing imports
  // gemini.ts yet" meant before this task. `app/api/ai/propose/route.ts` (T4) is gemini.ts's first
  // real consumer, so this test pins the closure itself to be non-vacuous: it must actually CONTAIN
  // that route, not merely be empty of client offenders. A walker that degraded back to resolving
  // nothing (the exact failure this whole describe block exists to catch) would fail HERE directly,
  // rather than only being silently unable to prove its own guard meant anything.
  it('the reverse-import closure of src/data/gemini.ts actually contains its first real consumer, app/api/ai/propose/route.ts (the offenders guard above is no longer vacuous)', () => {
    const target = join(ROOT, 'src', 'data', 'gemini.ts')
    const routeFile = join(ROOT, 'app', 'api', 'ai', 'propose', 'route.ts')
    expect(existsSync(routeFile)).toBe(true)

    const files = listSourceFiles()
    const closure = buildReverseImportClosure(target, files)
    const closureRelative = [...closure].map((f) => relative(ROOT, f))

    expect(
      closureRelative,
      `expected the reverse-import closure of src/data/gemini.ts to contain app/api/ai/propose/route.ts — got: ${closureRelative.join(', ') || '(empty)'}`,
    ).toContain(relative(ROOT, routeFile))
  })

  it('GEMINI_API_KEY is referenced in exactly one file, repo-wide (src/data/gemini.ts)', () => {
    // Repo-wide, not SCAN_DIRS-scoped (F3 in the T3 review): middleware.ts, next.config.ts,
    // vitest.setup.ts and scripts/ all sit outside app/ and src/, and next.config.ts's `env: { … }`
    // key is the highest-value blind spot — it inlines values into the client bundle. Matches the
    // bare identifier, not only the exact substring `process.env.GEMINI_API_KEY`, so
    // `process.env['GEMINI_API_KEY']` and `const { GEMINI_API_KEY } = process.env` can't evade it.
    const files = listAllRepoSourceFiles()

    // I1/I2 in the T3 re-review: the count floor below (a scan degraded to `src` alone, or with
    // `.mjs` reverted out of ALL_REPO_SOURCE_EXTENSIONS, still totals well above any plausible
    // floor) can't tell "still wide" from "narrowed along exactly one dimension" — only a pinned
    // path can. Measured at 123 files on 2026-07-31: 116 non-test .ts/.tsx under app/+src (per
    // listSourceFiles' own measurement) plus middleware.ts, next.config.ts, vitest.setup.ts,
    // vitest.config.ts, scripts/setup-appwrite.ts and eslint.config.mjs at/near the repo root.
    expect(files.length).toBeGreaterThan(100)

    // Positive control (F1 in the T3 re-review): `expect(readers).toEqual(['src/data/gemini.ts'])`
    // below is satisfied by ANY scan that reaches gemini.ts and nothing else — including a scan
    // narrower than this one (e.g. this call site reverted to listSourceFiles()). Sharing `files`
    // with the readers assertion below means a narrowed call site here fails THIS assertion first,
    // rather than a separately-called control that a call-site swap could slip past undetected.
    // Pinned against the six paths the widening was for: next.config.ts (the fix's whole
    // rationale — its `env: { … }` key inlines values into the client bundle), middleware.ts,
    // vitest.setup.ts, and scripts/setup-appwrite.ts (all outside SCAN_DIRS — F3); plus
    // app/(app)/actions.ts (I1 in the T3 re-review — the only pin here rooted under app/, so
    // dropping app/ from SCAN_DIRS, or adding 'app' to either excluded-dirs set, fails here); and
    // eslint.config.mjs (I2 in the T3 re-review — the only non-.ts/.tsx file
    // ALL_REPO_SOURCE_EXTENSIONS's widening adds today, so reverting that widening, or dropping
    // '.mjs' from it, fails here).
    const pinnedPaths = [
      'next.config.ts',
      'middleware.ts',
      'vitest.setup.ts',
      join('scripts', 'setup-appwrite.ts'),
      join('app', '(app)', 'actions.ts'),
      'eslint.config.mjs',
    ]
    for (const p of pinnedPaths) {
      expect(existsSync(join(ROOT, p)), `expected pinned path ${p} to exist`).toBe(true)
    }
    const scanned = files.map((f) => relative(ROOT, f))
    expect(
      scanned,
      `expected the repo-wide scan to include every one of: ${pinnedPaths.join(', ')} — a narrowed SCAN_DIRS, EXCLUDED_ROOT_DIRS, or ALL_REPO_SOURCE_EXTENSIONS would silently drop one of these`,
    ).toEqual(expect.arrayContaining(pinnedPaths))

    const readers = files
      .filter((f) => readFileSync(f, 'utf8').includes('GEMINI_API_KEY'))
      .map((f) => relative(ROOT, f))
    expect(
      readers,
      `expected exactly one GEMINI_API_KEY reader (src/data/gemini.ts), got: ${readers.join(', ') || '(none)'}`,
    ).toEqual(['src/data/gemini.ts'])
  })
})
