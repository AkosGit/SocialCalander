// @vitest-environment node
//
// jsdom (this project's default vitest environment) does not give a spec-faithful `Request`/
// `Response` — this route is a real Next.js Route Handler tested with real Web `Request`/`Response`
// objects (per the brief), so this file opts into the `node` environment instead.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { Query } from 'node-appwrite'
import { COLLECTIONS } from '@/src/data/schema'
import type { AiProposal } from '@/src/data/schema'
import { createFakeGeminiClient } from '@/src/data/gemini'
import type { GeminiClient } from '@/src/data/gemini'
import type { ProposalRequest } from '@/src/domain/aiFiling'

// M10 T4 (D-M10-3, D-M10-4, D-M10-14). This route is the server side of "the proposal is inert
// until a click": the client posts one note id and nothing else, and every input Gemini ever sees
// is loaded server-side from the session's own database. The gate ladder is ORDERED (D-M10-14 §1)
// — 401 → 400 → 403 → 404 → 200 — and the order itself is the contract under test below, not just
// each status code in isolation.

type ListDocuments = (databaseId: string, collectionId: string, queries?: string[]) => Promise<{ documents: object[] }>
type GetDocument = (databaseId: string, collectionId: string, documentId: string) => Promise<object>
type UpdateDocument = (databaseId: string, collectionId: string, documentId: string, data?: object) => Promise<object>

// ---------------------------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------------------------

function rawPerson(overrides: Record<string, unknown> = {}) {
  return {
    $id: 'p1', name: 'Priya Nair', circleId: 'c1', city: '', country: '', hue: 200,
    cadenceEvery: 2, cadenceUnit: 'weeks', lastContactAt: '2026-07-01T00:00:00.000Z',
    addr: '', lat: null, lng: null, bday: '', tz: null, archived: false,
    snoozedUntil: '',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

// One eligible `fields` input (Employer, empty) and one already-filled pair (Home city) that must
// stay untouched — mirrors the seed's own Personal Info section (design doc Reachability §T0).
function rawEligibleSection(overrides: Record<string, unknown> = {}) {
  return {
    $id: 's1', personId: 'p1', title: 'Personal Info', description: '', sensitive: false, order: 0,
    payload: JSON.stringify([
      { type: 'fields', label: 'Details', value: [{ k: 'Employer', v: '' }, { k: 'Home city', v: 'Vienna' }] },
    ]),
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

function rawSensitiveSection(overrides: Record<string, unknown> = {}) {
  return {
    $id: 's2', personId: 'p1', title: 'Health', description: '', sensitive: true, order: 1,
    payload: JSON.stringify([{ type: 'bullets', label: 'Notes', value: [] }]),
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

// A section belonging to a DIFFERENT person — used to prove a foreign section never leaks into
// what gets offered to Gemini for THIS person, even if the mocked listDocuments call (unlike real
// Appwrite) hands it back anyway.
function rawForeignSection(overrides: Record<string, unknown> = {}) {
  return {
    $id: 'sX', personId: 'p2', title: 'Someone Else Section', description: '', sensitive: false, order: 0,
    payload: JSON.stringify([{ type: 'text', label: 'Someone Else Label', value: '' }]),
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

const SAMPLE_PROPOSAL: AiProposal = {
  sectionId: 's1', sectionTitle: 'Personal Info', label: 'Details', key: 'Employer',
  value: 'Loop Studio', summary: 'New job → Loop Studio',
}

function rawCaptureNote(overrides: Record<string, unknown> = {}) {
  return {
    $id: 'cn1', text: 'Priya moved to Loop Studio', personId: 'p1', state: 'pending', source: 'text',
    durationSec: 0, capturedAt: '2026-07-01T00:00:00.000Z', proposal: '',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

function rawSettings(overrides: Record<string, unknown> = {}) {
  return {
    $id: 'set1', appLock: false, e2eSync: false, hideSensitive: false, ai: true,
    userTimezone: 'Europe/Vienna', digestDay: 'Sunday', digestTime: '09:00',
    digestDates: true, digestOverdue: true, digestLife: true, digestThreads: true,
    ...overrides,
  }
}

/** What the response's `note` should look like for a raw captureNotes row, mirroring
 *  captureNotesRepo's own toCaptureNoteDoc mapping (the '' <-> null proposal boundary included). */
function expectedNoteDoc(raw: Record<string, unknown>): Record<string, unknown> {
  const { proposal, ...rest } = raw
  return { ...rest, proposal: proposal === '' ? null : JSON.parse(proposal as string) }
}

const VALID_REPLY = {
  sectionId: 's1', sectionTitle: 'Personal Info', label: 'Details', key: 'Employer',
  value: 'Loop Studio', summary: 'New job → Loop Studio',
}

// ---------------------------------------------------------------------------------------------
// Mock scaffold — mirrors app/(app)/actions.test.ts §L190-250: vi.hoisted doubles for the cookie
// jar and createSessionClient, `vi.mock('next/headers')`, `vi.mock('@/src/data/appwrite')`. The
// Gemini client is substituted the same way actions.test.ts substitutes `@/src/data/seed`: spread
// the REAL module (so the real `createFakeGeminiClient` — T3's own instrument for "prove a call
// did NOT happen" — comes through) and override only `createGeminiClient`. `aiFiling.ts` is never
// mocked: the real domain module runs, because the whole point of this route is that IT decides
// nothing about eligibility.
// ---------------------------------------------------------------------------------------------

const appwrite = vi.hoisted(() => ({
  listDocuments: vi.fn<ListDocuments>(async () => { throw new Error('listDocuments not configured for this test') }),
  getDocument: vi.fn<GetDocument>(async () => { throw new Error('getDocument not configured for this test') }),
  updateDocument: vi.fn<UpdateDocument>(async () => { throw new Error('updateDocument not configured for this test') }),
}))

const jar = vi.hoisted(() => ({
  get: vi.fn<() => { value: string } | undefined>(() => ({ value: 'sess' })),
}))

const createSessionClientMock = vi.hoisted(() => vi.fn(() => ({
  account: {},
  databases: {
    listDocuments: appwrite.listDocuments,
    getDocument: appwrite.getDocument,
    updateDocument: appwrite.updateDocument,
  },
})))

const cookiesMock = vi.hoisted(() => vi.fn(async () => jar))

vi.mock('@/src/data/appwrite', () => ({ createSessionClient: createSessionClientMock }))
vi.mock('next/headers', () => ({ cookies: cookiesMock }))

const geminiMock = vi.hoisted(() => ({ client: null as unknown as GeminiClient & { calls: ProposalRequest[] } }))

vi.mock('@/src/data/gemini', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/src/data/gemini')>()
  return { ...actual, createGeminiClient: () => geminiMock.client }
})

const { POST } = await import('./route')

function setFakeReply(reply: unknown | ((request: ProposalRequest) => unknown)) {
  const fake = createFakeGeminiClient(reply)
  geminiMock.client = fake
  return fake
}

/** Wires appwrite's three methods to a coherent scenario, routing on collection id — the same
 *  underlying `databases.getDocument`/`listDocuments` serve multiple repos (captureNotes vs.
 *  people vs. sections vs. settings), so each double must dispatch on collection, not just return
 *  one canned value. `note === null` / `person === null` simulate a rejecting `getDocument` (the
 *  house shape captureNotesRepo.get / peopleRepo.get propagate, never a `| null` return).
 *  `updateDocument` merges its patch onto the stored note, mirroring what a real Appwrite update
 *  does, so the response body reflects exactly what was written. */
function mockDatabase(opts: {
  settings?: Record<string, unknown> | null
  sections?: Record<string, unknown>[]
  note?: Record<string, unknown> | null
  person?: Record<string, unknown> | null
} = {}) {
  const { settings = rawSettings(), sections = [], note = rawCaptureNote(), person = rawPerson() } = opts

  appwrite.listDocuments.mockImplementation(async (_db: string, collection: string) => {
    if (collection === COLLECTIONS.settings) return { documents: settings ? [settings] : [] }
    if (collection === COLLECTIONS.sections) return { documents: sections }
    throw new Error(`unexpected listDocuments collection ${collection}`)
  })

  appwrite.getDocument.mockImplementation(async (_db: string, collection: string) => {
    if (collection === COLLECTIONS.captureNotes) {
      if (note === null) throw new Error('Document not found')
      return note
    }
    if (collection === COLLECTIONS.people) {
      if (person === null) throw new Error('Document not found')
      return person
    }
    throw new Error(`unexpected getDocument collection ${collection}`)
  })

  appwrite.updateDocument.mockImplementation(async (_db: string, _collection: string, _id: string, data?: object) => (
    { ...(note ?? rawCaptureNote()), ...(data as Record<string, unknown>) }
  ))

  return { settings, sections, note, person }
}

function jsonRequest(body: unknown): Request {
  return new Request('http://localhost/api/ai/propose', { method: 'POST', body: JSON.stringify(body) })
}

function rawBodyRequest(body: string): Request {
  return new Request('http://localhost/api/ai/propose', { method: 'POST', body })
}

beforeEach(() => {
  vi.clearAllMocks()
  jar.get.mockImplementation(() => ({ value: 'sess' }))
  appwrite.listDocuments.mockImplementation(async () => { throw new Error('listDocuments not configured for this test') })
  appwrite.getDocument.mockImplementation(async () => { throw new Error('getDocument not configured for this test') })
  appwrite.updateDocument.mockImplementation(async () => { throw new Error('updateDocument not configured for this test') })
  geminiMock.client = createFakeGeminiClient(null)
})

// ---------------------------------------------------------------------------------------------
// 1-2: 401, and 401 beats 400
// ---------------------------------------------------------------------------------------------

describe('the 401 gate (no session)', () => {
  it('401s with no cookie, and makes no Appwrite call of any kind', async () => {
    jar.get.mockImplementation(() => undefined)

    const res = await POST(jsonRequest({ noteId: 'cn1' }))

    expect(res.status).toBe(401)
    const body = await res.json()
    // I3 (T4 review): pin the actual copy, not merely its type — a blanked or leaked message would
    // still satisfy `typeof body.error === 'string'`.
    expect(body.error).toBe('You need to be logged in to request an AI proposal.')
    expect(createSessionClientMock).not.toHaveBeenCalled()
    expect(appwrite.listDocuments).not.toHaveBeenCalled()
    expect(appwrite.getDocument).not.toHaveBeenCalled()
    expect(appwrite.updateDocument).not.toHaveBeenCalled()
  })

  it('401 beats 400: no cookie AND a malformed body still resolves 401, not 400', async () => {
    jar.get.mockImplementation(() => undefined)

    const res = await POST(rawBodyRequest('not json'))

    expect(res.status).toBe(401)
  })
})

// ---------------------------------------------------------------------------------------------
// 3: 400 for every malformed body shape
// ---------------------------------------------------------------------------------------------

describe('the 400 gate (malformed body)', () => {
  it('400s for a non-JSON body', async () => {
    const res = await POST(rawBodyRequest('not json'))
    expect(res.status).toBe(400)
  })

  it('400s for a JSON array', async () => {
    const res = await POST(rawBodyRequest('[]'))
    expect(res.status).toBe(400)
  })

  it('400s for a top-level JSON string', async () => {
    const res = await POST(rawBodyRequest('"hello"'))
    expect(res.status).toBe(400)
  })

  it('400s for a top-level JSON number', async () => {
    const res = await POST(rawBodyRequest('42'))
    expect(res.status).toBe(400)
  })

  it('400s for {}', async () => {
    const res = await POST(jsonRequest({}))
    expect(res.status).toBe(400)
  })

  it('400s for { noteId: 42 } — noteId must be a string', async () => {
    const res = await POST(jsonRequest({ noteId: 42 }))
    expect(res.status).toBe(400)
  })

  it("400s for { noteId: '' } — must be non-empty", async () => {
    const res = await POST(jsonRequest({ noteId: '' }))
    expect(res.status).toBe(400)
  })

  it("400s for { noteId: '  ' } — whitespace-only is not non-empty", async () => {
    const res = await POST(jsonRequest({ noteId: '  ' }))
    expect(res.status).toBe(400)
  })

  // N1 (T4 re-review): a top-level JSON `null` was never posted. `typeof null === 'object'`, so
  // without route.ts:57's `body === null` clause this reaches `Object.keys(body as ...)` and THROWS
  // (TypeError, outside parseNoteId's narrow request.json() catch) — the request escapes to the
  // outer handler and answers 500 with the raw TypeError echoed, not the ladder's 400.
  it('400s for a top-level JSON null', async () => {
    const res = await POST(rawBodyRequest('null'))

    expect(res.status).toBe(400)
    const body = await res.json()
    expect(body.error).toBe('That request is not valid.')
  })

  // I2 (T4 review) + N1 (T4 re-review): the default `sections: []` would make buildProposalRequest
  // return null on EVERY path regardless of whether the strict-key guard exists, so the "no Gemini
  // call / no write" half would pass even with the guard deleted — give the person a genuinely
  // eligible section so a narrowing that let the extra key through produces a real call this test
  // would catch (brief §5 rule 2, "when you fix a guard, enumerate every path").
  //
  // N1: round 2 closed exactly the two literal names a reviewer had written down (`text`, then
  // `meta`) — a guard narrowed to a WIDENED ALLOWLIST under any THIRD name (e.g.
  // `k === 'noteId' || k === 'payload'`) still passes both. The durable oracle is "the key set is
  // exactly ['noteId']", not "these particular names are refused". `it.each` over several unrelated
  // names, including one generated at run time that no implementation could have special-cased in
  // advance, so a widened allowlist under any name fails at least one case rather than exactly the
  // two names on record.
  // N3 (whole-branch review): the fifth case used to be a run-time-generated
  // `unpredictable-${Math.random()...}` name. It could not collide and could not fail
  // non-reproducibly EITHER (the guard rejects on key-set CARDINALITY before it ever reads a name),
  // so its marginal discrimination over the four named cases was zero — and the cost was a test
  // title that changes every run, so a CI failure names a key `-t` cannot reproduce. A fixed
  // literal keeps the same "any third name" intent without either downside.
  it.each([
    'text',
    'meta',
    'payload',
    'extraField',
    'unrecognizedKey',
  ])('400s for an extra body key named %s, and makes no Gemini call and no write (the body carries ONLY noteId)', async (key) => {
    mockDatabase({ sections: [rawEligibleSection()] })
    const fake = setFakeReply(VALID_REPLY)

    const res = await POST(jsonRequest({ noteId: 'cn1', [key]: 'anything' }))

    expect(res.status).toBe(400)
    expect(fake.calls).toEqual([])
    expect(appwrite.updateDocument).not.toHaveBeenCalled()
    const body = await res.json()
    expect(body.error).toBe('That request is not valid.')
  })
})

// ---------------------------------------------------------------------------------------------
// M2 (T4 review): noteId is trimmed for the validity check AND for the value the route then uses
// (D-M10-14 §2 clarification, 2026-07-31) — '  cn1  ' must resolve the note whose id is 'cn1', not
// 404 against a note that exists because the padding rode along into the getDocument call.
// ---------------------------------------------------------------------------------------------

describe('noteId is trimmed before use (M2)', () => {
  it("a padded noteId like '  cn1  ' resolves via the TRIMMED id — composes with I1's documentId anchor", async () => {
    mockDatabase({ sections: [rawEligibleSection()] })
    setFakeReply(VALID_REPLY)

    const res = await POST(jsonRequest({ noteId: '  cn1  ' }))

    expect(res.status).toBe(200)
    const noteCall = appwrite.getDocument.mock.calls.find(([, collection]) => collection === COLLECTIONS.captureNotes)
    expect(noteCall).toBeDefined()
    expect(noteCall![2]).toBe('cn1')
  })
})

// ---------------------------------------------------------------------------------------------
// 4-7: the 403 (ai off) gate
// ---------------------------------------------------------------------------------------------

describe('the 403 gate (ai off)', () => {
  it('403s with ai: false and a well-formed body naming a note that WOULD produce a proposal, and never calls Gemini', async () => {
    mockDatabase({ settings: rawSettings({ ai: false }), sections: [rawEligibleSection()] })
    const fake = setFakeReply(VALID_REPLY)

    const res = await POST(jsonRequest({ noteId: 'cn1' }))

    expect(res.status).toBe(403)
    // D-M10-4's hard requirement: the 403 alone would pass even if the call were made first —
    // fake.calls is the instrument that actually proves it wasn't.
    expect(fake.calls).toEqual([])
    expect(appwrite.updateDocument).not.toHaveBeenCalled()
    // I3 (T4 review): pin the actual copy, not merely its type.
    const body = await res.json()
    expect(body.error).toBe('AI auto-filing is turned off.')
  })

  it('403s when settingsRepo.get finds no row at all', async () => {
    mockDatabase({ settings: null })

    const res = await POST(jsonRequest({ noteId: 'cn1' }))

    expect(res.status).toBe(403)
  })

  it('403 beats 404: ai: false + a noteId whose getDocument rejects still 403s, and getDocument is never called', async () => {
    mockDatabase({ settings: rawSettings({ ai: false }), note: null })

    const res = await POST(jsonRequest({ noteId: 'does-not-exist' }))

    expect(res.status).toBe(403)
    expect(appwrite.getDocument).not.toHaveBeenCalled()
  })

  it('re-reads the ai gate on every request: settings flipping ai true -> false between two sequential requests gives 200 then 403', async () => {
    const settings = rawSettings({ ai: true })
    mockDatabase({ settings, note: rawCaptureNote({ state: 'processed' }) })

    const first = await POST(jsonRequest({ noteId: 'cn1' }))
    expect(first.status).toBe(200)

    settings.ai = false
    const second = await POST(jsonRequest({ noteId: 'cn1' }))
    expect(second.status).toBe(403)
  })
})

// ---------------------------------------------------------------------------------------------
// 8: 404
// ---------------------------------------------------------------------------------------------

describe('the 404 gate (note not readable)', () => {
  it('404s when getDocument rejects for the note — a response, not a throw', async () => {
    mockDatabase({ note: null })

    const res = await POST(jsonRequest({ noteId: 'does-not-exist' }))

    expect(res.status).toBe(404)
    const body = await res.json()
    // I3 (T4 review): pin the actual copy, not merely its type.
    expect(body.error).toBe('Could not find this note. Please try again.')
  })
})

// ---------------------------------------------------------------------------------------------
// 9: no proposal, no call — the five idempotency / eligibility short-circuits
// ---------------------------------------------------------------------------------------------

describe('no proposal, no call (the note is not eligible)', () => {
  it.each([
    ['processed', rawCaptureNote({ state: 'processed' })],
    ['filed', rawCaptureNote({ state: 'filed' })],
    ['dismissed', rawCaptureNote({ state: 'dismissed' })],
  ])('state: %s — no Gemini call, no write, returns the note unchanged', async (_label, note) => {
    mockDatabase({ note, sections: [rawEligibleSection()] })
    const fake = setFakeReply(VALID_REPLY)

    const res = await POST(jsonRequest({ noteId: 'cn1' }))

    expect(res.status).toBe(200)
    expect(fake.calls).toEqual([])
    expect(appwrite.updateDocument).not.toHaveBeenCalled()
    const body = await res.json()
    expect(body.note).toEqual(expectedNoteDoc(note))
    // I3 (T4 review): the closed success shape holds on a no-proposal path too, not just the happy
    // path — `{ note, raw, prompt }` would still make `body.note` match here.
    expect(Object.keys(body)).toEqual(['note'])
  })

  it("personId '' (unmatched note) — no Gemini call, no write", async () => {
    const note = rawCaptureNote({ personId: '' })
    // Sections deliberately ELIGIBLE (not the empty default) — self-audit (brief §5): the mocked
    // listDocuments double doesn't filter by the query's personId, so if `personId === ''` were
    // NOT short-circuited, peopleRepo.get('') and sectionsRepo.listByPerson('') would still resolve
    // to a person + an eligible section here, buildProposalRequest would return a real request, and
    // Gemini WOULD be called. Without this, an empty `sections: []` default would make the test
    // pass vacuously for the wrong reason (nothing eligible) even with the guard deleted.
    mockDatabase({ note, sections: [rawEligibleSection()] })
    const fake = setFakeReply(VALID_REPLY)

    const res = await POST(jsonRequest({ noteId: 'cn1' }))

    expect(res.status).toBe(200)
    expect(fake.calls).toEqual([])
    expect(appwrite.updateDocument).not.toHaveBeenCalled()
    const body = await res.json()
    expect(body.note).toEqual(expectedNoteDoc(note))
  })

  it('a note that already has a proposal — no Gemini call, no write, and the STORED proposal comes back', async () => {
    const note = rawCaptureNote({ proposal: JSON.stringify(SAMPLE_PROPOSAL) })
    mockDatabase({ note, sections: [rawEligibleSection()] })
    const fake = setFakeReply(VALID_REPLY)

    const res = await POST(jsonRequest({ noteId: 'cn1' }))

    expect(res.status).toBe(200)
    expect(fake.calls).toEqual([])
    expect(appwrite.updateDocument).not.toHaveBeenCalled()
    const body = await res.json()
    expect(body.note.proposal).toEqual(SAMPLE_PROPOSAL)
  })
})

// ---------------------------------------------------------------------------------------------
// 10: buildProposalRequest -> null -> no call
// ---------------------------------------------------------------------------------------------

describe('buildProposalRequest returning null makes no Gemini call', () => {
  it("a person whose only section is sensitive — nothing eligible, no call", async () => {
    mockDatabase({ sections: [rawSensitiveSection()] })
    const fake = setFakeReply(VALID_REPLY)

    const res = await POST(jsonRequest({ noteId: 'cn1' }))

    expect(res.status).toBe(200)
    expect(fake.calls).toEqual([])
    expect(appwrite.updateDocument).not.toHaveBeenCalled()
    // I1 (T4 re-review): route.ts:111 (buildProposalRequest -> null) has the raw UNFILTERED
    // `sections` (sensitive rows included) and `person` in lexical scope — the one branch where the
    // closed-shape leak would be worst. Pin it here, not just on the happy path.
    const body = await res.json()
    expect(Object.keys(body)).toEqual(['note'])
    // I1 (T4 re-review round 2): the key-set pin above says nothing about what's INSIDE `note` — a
    // `note: null` or a `note: { ...note, sections, person }` (the nested form of the leak) both
    // satisfy `Object.keys(body)).toEqual(['note'])`. Pin the exact value too: the note as the
    // server holds it, unchanged, and nothing else riding along inside it.
    expect(body.note).toEqual(expectedNoteDoc(rawCaptureNote()))
  })

  it('a person whose only section has nothing empty to fill — no call', async () => {
    const fullSection = {
      $id: 's1', personId: 'p1', title: 'Personal Info', description: '', sensitive: false, order: 0,
      payload: JSON.stringify([{ type: 'text', label: 'Notes', value: 'already filled' }]),
      updatedAt: '2026-01-01T00:00:00.000Z',
    }
    mockDatabase({ sections: [fullSection] })
    const fake = setFakeReply(VALID_REPLY)

    const res = await POST(jsonRequest({ noteId: 'cn1' }))

    expect(res.status).toBe(200)
    expect(fake.calls).toEqual([])
    expect(appwrite.updateDocument).not.toHaveBeenCalled()
  })
})

// ---------------------------------------------------------------------------------------------
// 11-12: the request Gemini receives is built from the SERVER's data
// ---------------------------------------------------------------------------------------------

describe('the ProposalRequest is built from server-loaded data only', () => {
  it("carries the stored note's text, the loaded person's name, and only THIS person's sections — a foreign section never leaks in, and the sections query is scoped by personId", async () => {
    mockDatabase({ sections: [rawEligibleSection(), rawForeignSection()] })
    const fake = setFakeReply(VALID_REPLY)

    await POST(jsonRequest({ noteId: 'cn1' }))

    expect(fake.calls).toHaveLength(1)
    const sent = fake.calls[0]
    expect(sent.noteText).toBe('Priya moved to Loop Studio')
    expect(sent.personName).toBe('Priya Nair')
    // Positive control (self-audit, brief §5): asserting the foreign section is ABSENT is an
    // aggregate a narrower implementation trivially satisfies too — a route bug that sent NO
    // sections at all (e.g. `sections: []` always) would pass every "not.toContain" check below
    // for the wrong reason. Pinning that the ELIGIBLE section is actually present rules that out.
    expect(sent.sections.some((s) => s.title === 'Personal Info')).toBe(true)
    const offeredSection = sent.sections.find((s) => s.title === 'Personal Info')
    expect(offeredSection?.inputs.some((i) => i.label === 'Details' && i.keys?.includes('Employer'))).toBe(true)
    // M4 (T4 review): these two negative assertions are domain re-tests, not route oracles — the
    // foreign-section exclusion is enforced by buildProposalRequest's `section.personId !== person.$id`
    // filter in aiFiling.ts (T1, closed, 100%-gated) and cannot fail for any narrowing of THIS file.
    // The `Query.equal('personId', 'p1')` assertion below is the one that does real route work.
    expect(sent.sections.some((s) => s.title === 'Someone Else Section')).toBe(false)
    expect(JSON.stringify(sent.sections)).not.toContain('Someone Else Label')

    const sectionsCall = appwrite.listDocuments.mock.calls.find(([, collection]) => collection === COLLECTIONS.sections)
    expect(sectionsCall).toBeDefined()
    expect(sectionsCall![2]).toEqual(expect.arrayContaining([Query.equal('personId', 'p1')]))

    // I1 (T4 review): the sections read above is anchored by the Query.equal assertion, but the
    // person and note reads were not — mockDatabase's getDocument double dispatches on collection id
    // only and discards `documentId`, so a route that loaded the WRONG person or note would still
    // return rawPerson()/the stored note and pass every other assertion in this test. Anchor both
    // reads directly against the documentId the route actually passed.
    const peopleCall = appwrite.getDocument.mock.calls.find(([, collection]) => collection === COLLECTIONS.people)
    expect(peopleCall).toBeDefined()
    expect(peopleCall![2]).toBe('p1')

    const noteCall = appwrite.getDocument.mock.calls.find(([, collection]) => collection === COLLECTIONS.captureNotes)
    expect(noteCall).toBeDefined()
    expect(noteCall![2]).toBe('cn1')
  })

  it('a sensitive section is never offered, even when the person also has an eligible one', async () => {
    mockDatabase({ sections: [rawEligibleSection(), rawSensitiveSection()] })
    const fake = setFakeReply(VALID_REPLY)

    await POST(jsonRequest({ noteId: 'cn1' }))

    expect(fake.calls).toHaveLength(1)
    // Positive control (self-audit, brief §5) — see the identical rationale two tests above: the
    // eligible section must actually be offered, not merely "the sensitive one is absent" (which an
    // always-empty `sections` would satisfy too).
    expect(fake.calls[0].sections.some((s) => s.title === 'Personal Info')).toBe(true)
    // M4 (T4 review): these two negative assertions are domain re-tests, not route oracles — the
    // sensitive-section exclusion is enforced by `readableContentFor('ai', …)` in aiFiling.ts (T1,
    // closed, 100%-gated) and cannot fail for any narrowing of THIS file. The personId-scoped query
    // assertion in the test above is the one that does real route work.
    const json = JSON.stringify(fake.calls[0].sections)
    expect(json).not.toContain('Health')
    expect(json).not.toContain('Notes')
  })
})

// ---------------------------------------------------------------------------------------------
// 13-16: the write is validateProposal's output, exactly once
// ---------------------------------------------------------------------------------------------

describe('the stored proposal is validateProposal\'s output, not the model\'s raw reply', () => {
  it('a reply with a lying sectionTitle and a padded value is stored with the REAL section title and a trimmed value', async () => {
    mockDatabase({ sections: [rawEligibleSection()] })
    setFakeReply({
      sectionId: 's1', sectionTitle: 'Not This Section', label: 'Details', key: 'Employer',
      value: '  Loop Studio  ', summary: '  New job → Loop Studio  ',
    })

    const res = await POST(jsonRequest({ noteId: 'cn1' }))

    expect(res.status).toBe(200)
    expect(appwrite.updateDocument).toHaveBeenCalledTimes(1)
    const data = appwrite.updateDocument.mock.calls[0][3] as Record<string, unknown>
    const written = JSON.parse(data.proposal as string) as AiProposal
    expect(written.sectionTitle).toBe('Personal Info')
    expect(written.value).toBe('Loop Studio')

    const body = await res.json()
    // I1 (T4 re-review round 2): `body.note.proposal).toEqual(written)` alone pins one field of the
    // response. D-M10-14 §3 says the happy path returns "the note as the server now holds it" —
    // that includes `updatedAt`, which `captureNotesRepo.update` re-stamps on every write (see the
    // `Object.keys(data).sort()).toEqual(['proposal', 'updatedAt'])` pin below). `data` here is
    // exactly what was passed to `databases.updateDocument` (proposal + the fresh stamp) — merging
    // it onto the base fixture reconstructs exactly what the mocked write returns, so this fails a
    // "reconstruct the note locally instead of using the repo's return value" refactor that would
    // otherwise ship a stale `updatedAt` in the response while the stored row carries a fresh one.
    expect(body.note).toEqual(expectedNoteDoc({ ...rawCaptureNote(), ...data }))
  })
})

describe('a reply that fails validateProposal writes nothing', () => {
  it.each<[string, unknown]>([
    ['null', null],
    ['a non-object', 'nonsense'],
    ['a section that does not exist', {
      sectionId: 'does-not-exist', sectionTitle: 'X', label: 'Details', key: 'Employer',
      value: 'Loop Studio', summary: 'x',
    }],
    ['a field that is already filled', {
      sectionId: 's1', sectionTitle: 'Personal Info', label: 'Details', key: 'Home city',
      value: 'Vienna', summary: 'x',
    }],
  ])('%s — 200, proposal still null, no write', async (_label, reply) => {
    mockDatabase({ sections: [rawEligibleSection()] })
    setFakeReply(reply)

    const res = await POST(jsonRequest({ noteId: 'cn1' }))

    expect(res.status).toBe(200)
    expect(appwrite.updateDocument).not.toHaveBeenCalled()
    const body = await res.json()
    expect(body.note.proposal).toBeNull()
    // I1 (T4 re-review): route.ts:122 (validateProposal -> null) has `proposalRequest` (every
    // offered section title + input label + the note text) and `raw` (the model's reply) in
    // lexical scope — the most common model-declined path. Pin the closed shape here too.
    expect(Object.keys(body)).toEqual(['note'])
    // I1 (T4 re-review round 2): same "value half" gap as the sensitive-section test above — pin
    // the note's exact content, not just that a lone `proposal` field is null inside it.
    expect(body.note).toEqual(expectedNoteDoc(rawCaptureNote()))
  })
})

describe('exactly one write and one Gemini call on the happy path', () => {
  it('updateDocument is called once with ONLY proposal + updatedAt in the patch (never state)', async () => {
    mockDatabase({ sections: [rawEligibleSection()] })
    setFakeReply(VALID_REPLY)

    const res = await POST(jsonRequest({ noteId: 'cn1' }))

    expect(res.status).toBe(200)
    expect(appwrite.updateDocument).toHaveBeenCalledTimes(1)
    const [dbId, collection, id, data] = appwrite.updateDocument.mock.calls[0]
    expect(dbId).toBeDefined()
    expect(collection).toBe(COLLECTIONS.captureNotes)
    expect(id).toBe('cn1')
    expect(Object.keys(data as object).sort()).toEqual(['proposal', 'updatedAt'])
    // I3 (T4 review): D-M10-14 §3's success shape is CLOSED — `200 { note }` and nothing else.
    // Reading `body.note` and stopping (as every other test in this file does) cannot detect an
    // extra key such as `raw` or `prompt` riding along.
    const body = await res.json()
    expect(Object.keys(body)).toEqual(['note'])
  })

  it('calls the Gemini client exactly once on the happy path', async () => {
    mockDatabase({ sections: [rawEligibleSection()] })
    const fake = setFakeReply(VALID_REPLY)

    await POST(jsonRequest({ noteId: 'cn1' }))

    expect(fake.calls).toHaveLength(1)
  })
})

// ---------------------------------------------------------------------------------------------
// 17: 500, not a throw
// ---------------------------------------------------------------------------------------------

describe('500s (not throws) on an unexpected failure', () => {
  it('500s when updateDocument rejects', async () => {
    mockDatabase({ sections: [rawEligibleSection()] })
    setFakeReply(VALID_REPLY)
    appwrite.updateDocument.mockRejectedValue(new Error('appwrite is down'))

    const res = await POST(jsonRequest({ noteId: 'cn1' }))

    expect(res.status).toBe(500)
    const body = await res.json()
    // N3 (T4 re-review): pin the echoed message against the actual thrown text, not merely its
    // type — `String(e)` (e.g. "Error: appwrite is down"), a serialized object, or any other
    // internal string would equally satisfy `typeof body.error === 'string'`.
    expect(body.error).toBe('appwrite is down')
    // N2 (whole-branch review): the failure body's KEY SET was unpinned on every error response —
    // `errorResponse` is a module-level helper, not a local, so widening it to
    // `{ error, debug: { cwd: process.cwd(), env: Object.keys(process.env) } }` passed every test
    // in this file (41/41), leaking every env var NAME (including GEMINI_API_KEY's) through a
    // channel D-M10-14 §3 never anticipated.
    expect(Object.keys(body)).toEqual(['error'])
  })

  it('500s when the sections listDocuments call rejects', async () => {
    mockDatabase()
    appwrite.listDocuments.mockImplementation(async (_db: string, collection: string) => {
      if (collection === COLLECTIONS.settings) return { documents: [rawSettings()] }
      if (collection === COLLECTIONS.sections) throw new Error('sections read failed')
      throw new Error(`unexpected listDocuments collection ${collection}`)
    })

    const res = await POST(jsonRequest({ noteId: 'cn1' }))

    expect(res.status).toBe(500)
    const body = await res.json()
    // N3 (T4 re-review): same pin — the sections read's own thrown message, not just its type.
    expect(body.error).toBe('sections read failed')
    expect(Object.keys(body)).toEqual(['error']) // N2 (whole-branch review)
  })

  // M1 (T4 review, recorded — not a defect): `messageFor` echoes the raw exception message when one
  // exists, and that IS the house pattern (`app/(app)/actions.ts`'s `messageFor(e, fallback)` does
  // the same). The untested half was the fallback branch itself — this pins that a message-less
  // throw actually reaches `messages.fail`, so that branch is not dead code.
  it('500s with the fallback copy when the thrown error has no message', async () => {
    mockDatabase({ sections: [rawEligibleSection()] })
    setFakeReply(VALID_REPLY)
    appwrite.updateDocument.mockRejectedValue(new Error(''))

    const res = await POST(jsonRequest({ noteId: 'cn1' }))

    expect(res.status).toBe(500)
    const body = await res.json()
    expect(body.error).toBe('Could not create this proposal. Please try again.')
    expect(Object.keys(body)).toEqual(['error']) // N2 (whole-branch review)
  })
})
