import { describe, it, expect, vi } from 'vitest'
import { Query, type Databases } from 'node-appwrite'
import { captureNotesRepo } from './captureNotesRepo'
import type { CaptureNotePatch } from './captureNotesRepo'
import { DB_ID, COLLECTIONS } from '../schema'
import type { AiProposal, CaptureNoteCreate, CaptureNoteDoc } from '../schema'
import { ownerPermissions } from '../seed'

type CreateDocument = (
  databaseId: string, collectionId: string, documentId: string, data: object, permissions?: string[],
) => Promise<object>
type ListDocuments = (
  databaseId: string, collectionId: string, queries?: string[],
) => Promise<{ documents: object[] }>
type GetDocument = (databaseId: string, collectionId: string, documentId: string) => Promise<object>
type UpdateDocument = (
  databaseId: string, collectionId: string, documentId: string, data?: object,
) => Promise<object>
type DeleteDocument = (databaseId: string, collectionId: string, documentId: string) => Promise<object>

const baseCaptureNoteCreate: CaptureNoteCreate = {
  text: 'Priya got a raise',
  personId: 'p1',
  state: 'pending',
  source: 'text',
  durationSec: 0,
  capturedAt: '2026-07-01T00:00:00.000Z',
  proposal: null,
}

const SAMPLE_PROPOSAL: AiProposal = {
  sectionId: 'sec1', sectionTitle: 'Personal Info', label: 'Details', key: 'Employer',
  value: 'Loop Studio', summary: 'New job → Loop Studio',
}

// Row shape: `proposal` is a STRING on the wire ('' = null), never the parsed object — the exact
// `inputs ⟷ payload` boundary sectionsRepo uses. Defaults to '' so every existing fixture that
// doesn't care about proposals still round-trips to `proposal: null`.
function rawCaptureNote(overrides: Record<string, unknown> = {}) {
  return {
    $id: 'c1',
    text: 'Priya got a raise',
    personId: 'p1',
    state: 'pending',
    source: 'text',
    durationSec: 0,
    capturedAt: '2026-07-01T00:00:00.000Z',
    proposal: '',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

describe('captureNotesRepo.create', () => {
  it('sets owner permissions from ownerPermissions(userId)', async () => {
    const createDocument = vi.fn<CreateDocument>(async () => rawCaptureNote())
    const databases = { createDocument } as unknown as Databases

    await captureNotesRepo.create(databases, 'u42', baseCaptureNoteCreate)

    expect(createDocument.mock.calls[0][4]).toEqual(ownerPermissions('u42'))
  })

  it('targets DB_ID + COLLECTIONS.captureNotes with a generated id and writes the full row, stamping updatedAt from the clock', async () => {
    const createDocument = vi.fn<CreateDocument>(async () => rawCaptureNote())
    const databases = { createDocument } as unknown as Databases

    const result = await captureNotesRepo.create(
      databases, 'u42', baseCaptureNoteCreate, () => '2026-07-24T00:00:00.000Z',
    )

    expect(createDocument.mock.calls[0][0]).toBe(DB_ID)
    expect(createDocument.mock.calls[0][1]).toBe(COLLECTIONS.captureNotes)
    expect(typeof createDocument.mock.calls[0][2]).toBe('string')
    const data = createDocument.mock.calls[0][3] as Record<string, unknown>
    expect(data).toEqual({
      text: 'Priya got a raise', personId: 'p1', state: 'pending', source: 'text',
      durationSec: 0, capturedAt: '2026-07-01T00:00:00.000Z', proposal: '',
      updatedAt: '2026-07-24T00:00:00.000Z',
    })
    expect(result).toEqual<CaptureNoteDoc>({
      $id: 'c1', text: 'Priya got a raise', personId: 'p1', state: 'pending', source: 'text',
      durationSec: 0, capturedAt: '2026-07-01T00:00:00.000Z', proposal: null,
      updatedAt: '2026-01-01T00:00:00.000Z',
    })
  })

  it('round-trips through the mapper: the returned doc carries the $id Appwrite assigned, not the input\'s', async () => {
    const createDocument = vi.fn<CreateDocument>(async () => rawCaptureNote({ $id: 'server-assigned-id' }))
    const databases = { createDocument } as unknown as Databases

    const result = await captureNotesRepo.create(databases, 'u42', baseCaptureNoteCreate)

    // The input (CaptureNoteCreate) has no $id at all — the returned $id can only have come
    // from the raw server response, never from the caller.
    expect(result.$id).toBe('server-assigned-id')
  })

  // Residual M9-T2-N1: the sibling test's `typeof calls[0][2] === 'string'` is decorative —
  // 'fixed-id', 'u42' (the userId) and even '' all satisfy it, and nothing else in this suite or in
  // actions.test.ts reads that slot, so a constant document id would 409 against a live Appwrite on
  // the SECOND note with the whole suite green. Two creates in one test is the oracle only
  // ID.unique() can pass. (Inherited from giftsRepo.test.ts:59; that template copy has the same
  // weakness and is logged rather than changed here.)
  it('generates a DISTINCT document id per note, never a constant and never the userId', async () => {
    const createDocument = vi.fn<CreateDocument>(async () => rawCaptureNote())
    const databases = { createDocument } as unknown as Databases

    await captureNotesRepo.create(databases, 'u42', baseCaptureNoteCreate)
    await captureNotesRepo.create(databases, 'u42', baseCaptureNoteCreate)

    const firstId = createDocument.mock.calls[0][2]
    const secondId = createDocument.mock.calls[1][2]
    expect(firstId).not.toBe(secondId)
    expect(firstId).not.toBe('')
    expect(firstId).not.toBe('u42')
  })
})

// M10 T4 (D-M10-14 §5): the by-id read the propose route (and T5's applyAiProposal) need. Mirrors
// sectionsRepo.get / peopleRepo.get exactly — a thin getDocument pass-through that maps through
// toCaptureNoteDoc, including the proposal JSON boundary.
describe('captureNotesRepo.get', () => {
  it('fetches by id from the captureNotes collection and maps the raw row to CaptureNoteDoc', async () => {
    const getDocument = vi.fn<GetDocument>(async () => rawCaptureNote({ $id: 'c2', text: 'Priya moved to Loop Studio' }))
    const databases = { getDocument } as unknown as Databases

    const result = await captureNotesRepo.get(databases, 'c2')

    expect(getDocument.mock.calls[0]).toEqual([DB_ID, COLLECTIONS.captureNotes, 'c2'])
    expect(result.$id).toBe('c2')
    expect(result.text).toBe('Priya moved to Loop Studio')
  })

  it('parses a stored proposal JSON string into the AiProposal object, through the same boundary as listAll', async () => {
    const getDocument = vi.fn<GetDocument>(async () => rawCaptureNote({ proposal: JSON.stringify(SAMPLE_PROPOSAL) }))
    const databases = { getDocument } as unknown as Databases

    const result = await captureNotesRepo.get(databases, 'c1')

    expect(result.proposal).toEqual(SAMPLE_PROPOSAL)
  })

  it("parses a stored '' proposal into null", async () => {
    const getDocument = vi.fn<GetDocument>(async () => rawCaptureNote({ proposal: '' }))
    const databases = { getDocument } as unknown as Databases

    const result = await captureNotesRepo.get(databases, 'c1')

    expect(result.proposal).toBeNull()
  })

  // The brief is explicit: `get` THROWS when the row is absent — it does not invent a `| null`
  // return the way settingsRepo.get does for its singleton read. This is what lets the route (T4)
  // and T5's applyAiProposal both answer 404 by catching this one call, rather than having to
  // branch on a sentinel return value.
  it('propagates a rejection when the row does not exist, rather than swallowing it into null', async () => {
    const getDocument = vi.fn<GetDocument>(async () => { throw new Error('Document not found') })
    const databases = { getDocument } as unknown as Databases

    await expect(captureNotesRepo.get(databases, 'missing')).rejects.toThrow('Document not found')
  })
})

describe('captureNotesRepo.listAll', () => {
  it('returns everything in one listDocuments call for a single short page', async () => {
    const listDocuments = vi.fn<ListDocuments>(async () => ({ documents: [rawCaptureNote()] }))
    const databases = { listDocuments } as unknown as Databases

    const result = await captureNotesRepo.listAll(databases)

    expect(listDocuments).toHaveBeenCalledTimes(1)
    expect(listDocuments.mock.calls[0][0]).toBe(DB_ID)
    expect(listDocuments.mock.calls[0][1]).toBe(COLLECTIONS.captureNotes)
    expect(listDocuments.mock.calls[0][2]).toEqual([Query.limit(100)])
    expect(result).toEqual<CaptureNoteDoc[]>([
      {
        $id: 'c1', text: 'Priya got a raise', personId: 'p1', state: 'pending', source: 'text',
        durationSec: 0, capturedAt: '2026-07-01T00:00:00.000Z', proposal: null,
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ])
  })

  it('pages to exhaustion: a full 100-row first page then a short second page returns all rows in exactly two calls', async () => {
    const page1 = Array.from({ length: 100 }, (_, i) => rawCaptureNote({ $id: `c${i}` }))
    const page2 = [rawCaptureNote({ $id: 'c100' })]
    const listDocuments = vi
      .fn<ListDocuments>()
      .mockResolvedValueOnce({ documents: page1 })
      .mockResolvedValueOnce({ documents: page2 })
    const databases = { listDocuments } as unknown as Databases

    const result = await captureNotesRepo.listAll(databases)

    expect(listDocuments).toHaveBeenCalledTimes(2)
    expect(result).toHaveLength(101)
    expect(result[result.length - 1].$id).toBe('c100')
  })

  it("seeds the second page's cursor from the LAST row of the first page, not the first", async () => {
    const page1 = Array.from({ length: 100 }, (_, i) => rawCaptureNote({ $id: `c${i}` }))
    const page2 = [rawCaptureNote({ $id: 'c100' })]
    const listDocuments = vi
      .fn<ListDocuments>()
      .mockResolvedValueOnce({ documents: page1 })
      .mockResolvedValueOnce({ documents: page2 })
    const databases = { listDocuments } as unknown as Databases

    await captureNotesRepo.listAll(databases)

    // page1's last row is c99 ($id `c${99}`), NOT c0 (the first row). If the cursor were
    // seeded from the first row instead, this call would have been [Query.limit(100),
    // Query.cursorAfter('c0')] and this assertion would fail.
    expect(listDocuments.mock.calls[1][2]).toEqual([Query.limit(100), Query.cursorAfter('c99')])
  })

  it('terminates after an empty second page: exactly PAGE_SIZE rows followed by an empty page ends in two calls', async () => {
    const page1 = Array.from({ length: 100 }, (_, i) => rawCaptureNote({ $id: `c${i}` }))
    const listDocuments = vi
      .fn<ListDocuments>()
      .mockResolvedValueOnce({ documents: page1 })
      .mockResolvedValueOnce({ documents: [] })
    const databases = { listDocuments } as unknown as Databases

    const result = await captureNotesRepo.listAll(databases)

    expect(listDocuments).toHaveBeenCalledTimes(2)
    expect(result).toHaveLength(100)
  })

  // Residual M9-T2-N2 — the milestone's headline seam risk, guarded where the invariant is
  // DOCUMENTED (captureNotesRepo's own listAll comment: "Ordering is deliberately NOT applied
  // here"). Every other fixture in this file shares one capturedAt, so three of four added-sort
  // mutants passed the whole file; the only thing catching them was one layer up, in
  // actions.test.ts. Three rows with distinct capturedAt values, deliberately handed back out of
  // order, asserted as an exact $id sequence: any sort or reverse introduced in this repo — by
  // capturedAt, by $id, ascending or descending — moves at least one of them.
  it('returns rows in the SERVER\'s order, applying no ordering of its own (no Query.order, no in-memory sort)', async () => {
    const listDocuments = vi.fn<ListDocuments>(async () => ({
      documents: [
        rawCaptureNote({ $id: 'c-mid', capturedAt: '2026-04-01T00:00:00.000Z' }),
        rawCaptureNote({ $id: 'c-new', capturedAt: '2026-07-01T00:00:00.000Z' }),
        rawCaptureNote({ $id: 'c-old', capturedAt: '2026-01-01T00:00:00.000Z' }),
      ],
    }))
    const databases = { listDocuments } as unknown as Databases

    const result = await captureNotesRepo.listAll(databases)

    expect(result.map((r) => r.$id)).toEqual(['c-mid', 'c-new', 'c-old'])
    // …and no ordering query was sent either, which is the other half of the same invariant.
    expect(listDocuments.mock.calls[0][2]).toEqual([Query.limit(100)])
  })

  it('returns [] when the collection is empty', async () => {
    const listDocuments = vi.fn<ListDocuments>(async () => ({ documents: [] }))
    const databases = { listDocuments } as unknown as Databases

    const result = await captureNotesRepo.listAll(databases)

    expect(result).toEqual([])
  })
})

// M10 T0 (D-M10-1): `proposal` is stored as a JSON string on the row ('' = null) and parsed to the
// public `AiProposal | null` shape — the exact `inputs ⟷ payload` boundary sectionsRepo already
// uses for `inputs`, applied here to a single scalar field instead of an array.
describe('captureNotesRepo — proposal JSON boundary (M10 T0)', () => {
  it('parses a stored proposal JSON string into the AiProposal object (listAll)', async () => {
    const listDocuments = vi.fn<ListDocuments>(async () => ({
      documents: [rawCaptureNote({ proposal: JSON.stringify(SAMPLE_PROPOSAL) })],
    }))
    const databases = { listDocuments } as unknown as Databases

    const result = await captureNotesRepo.listAll(databases)

    expect(result[0].proposal).toEqual(SAMPLE_PROPOSAL)
  })

  it("parses a stored '' proposal into null (listAll)", async () => {
    const listDocuments = vi.fn<ListDocuments>(async () => ({
      documents: [rawCaptureNote({ proposal: '' })],
    }))
    const databases = { listDocuments } as unknown as Databases

    const result = await captureNotesRepo.listAll(databases)

    expect(result[0].proposal).toBeNull()
  })

  it('serializes a null proposal to \'\' on create', async () => {
    const createDocument = vi.fn<CreateDocument>(async () => rawCaptureNote())
    const databases = { createDocument } as unknown as Databases

    await captureNotesRepo.create(databases, 'u42', { ...baseCaptureNoteCreate, proposal: null })

    const data = createDocument.mock.calls[0][3] as Record<string, unknown>
    expect(data.proposal).toBe('')
  })

  it('serializes an AiProposal to a JSON string on create', async () => {
    const createDocument = vi.fn<CreateDocument>(async () => rawCaptureNote())
    const databases = { createDocument } as unknown as Databases

    await captureNotesRepo.create(databases, 'u42', { ...baseCaptureNoteCreate, proposal: SAMPLE_PROPOSAL })

    const data = createDocument.mock.calls[0][3] as Record<string, unknown>
    expect(data.proposal).toBe(JSON.stringify(SAMPLE_PROPOSAL))
  })

  it('round-trips create: the doc it returns has the parsed AiProposal back, not the JSON string', async () => {
    const createDocument = vi.fn<CreateDocument>(async () => rawCaptureNote({ proposal: JSON.stringify(SAMPLE_PROPOSAL) }))
    const databases = { createDocument } as unknown as Databases

    const result = await captureNotesRepo.create(databases, 'u42', { ...baseCaptureNoteCreate, proposal: SAMPLE_PROPOSAL })

    expect(result.proposal).toEqual(SAMPLE_PROPOSAL)
  })

  // The brief's explicit requirement: a row whose proposal string does not parse must not crash the
  // inbox — one unreadable proposal loses a strip, it does not take down listAll and with it the
  // user's entire capture view.
  it('resolves malformed stored proposal JSON to null rather than throwing', async () => {
    const listDocuments = vi.fn<ListDocuments>(async () => ({
      documents: [rawCaptureNote({ $id: 'c-bad', proposal: '{not valid json' })],
    }))
    const databases = { listDocuments } as unknown as Databases

    const result = await captureNotesRepo.listAll(databases)

    expect(result[0].proposal).toBeNull()
  })

  // N1 (whole-branch review): a stored `proposal` string can be VALID JSON while not being an
  // `AiProposal` at all — `parseProposal`'s try/catch only guards the JSON.parse THROW, not the
  // shape of what comes back. Each of these resolved to a non-null value before the fix, which
  // NoteCard then rendered as "{Person} → undefined" with a live "Fill out with AI" button — the
  // dangling arrow D-M10-16 §3 forbids — and made the note permanently un-proposable (the route's
  // `proposal !== null` clause never re-fires). `it.each` over every shape the review measured.
  it.each([
    ['a bare number', '5'],
    ['a bare string', '"hello"'],
    ['an empty array', '[]'],
    ['a bare boolean', 'true'],
    ['an empty object missing every key', '{}'],
  ])('resolves a parsed-but-non-AiProposal value (%s) to null, not the raw parsed value', async (_label, json) => {
    const listDocuments = vi.fn<ListDocuments>(async () => ({
      documents: [rawCaptureNote({ $id: 'c-bad-shape', proposal: json })],
    }))
    const databases = { listDocuments } as unknown as Databases

    const result = await captureNotesRepo.listAll(databases)

    expect(result[0].proposal).toBeNull()
  })

  it('a malformed proposal on one row does not prevent the other rows in the same listAll from loading', async () => {
    const listDocuments = vi.fn<ListDocuments>(async () => ({
      documents: [
        rawCaptureNote({ $id: 'c-bad', proposal: '{not valid json' }),
        rawCaptureNote({ $id: 'c-good', proposal: JSON.stringify(SAMPLE_PROPOSAL) }),
      ],
    }))
    const databases = { listDocuments } as unknown as Databases

    const result = await captureNotesRepo.listAll(databases)

    expect(result.map((r) => r.$id)).toEqual(['c-bad', 'c-good'])
    expect(result[0].proposal).toBeNull()
    expect(result[1].proposal).toEqual(SAMPLE_PROPOSAL)
  })

  it('CaptureNotePatch can set proposal alone, serialized to a JSON string, and other keys stay absent', async () => {
    const updateDocument = vi.fn<UpdateDocument>(async () => rawCaptureNote({ proposal: JSON.stringify(SAMPLE_PROPOSAL) }))
    const databases = { updateDocument } as unknown as Databases

    const patch: CaptureNotePatch = { proposal: SAMPLE_PROPOSAL }
    const result = await captureNotesRepo.update(databases, 'c1', patch, () => '2026-07-24T00:00:00.000Z')

    const data = updateDocument.mock.calls[0][3] as Record<string, unknown>
    expect(data).toEqual({ proposal: JSON.stringify(SAMPLE_PROPOSAL), updatedAt: '2026-07-24T00:00:00.000Z' })
    expect('state' in data).toBe(false)
    expect('personId' in data).toBe(false)
    expect(result.proposal).toEqual(SAMPLE_PROPOSAL)
  })

  it('CaptureNotePatch can clear proposal back to null, serialized as \'\' (not omitted)', async () => {
    const updateDocument = vi.fn<UpdateDocument>(async () => rawCaptureNote({ proposal: '' }))
    const databases = { updateDocument } as unknown as Databases

    const patch: CaptureNotePatch = { proposal: null }
    await captureNotesRepo.update(databases, 'c1', patch, () => '2026-07-24T00:00:00.000Z')

    const data = updateDocument.mock.calls[0][3] as Record<string, unknown>
    expect(data).toEqual({ proposal: '', updatedAt: '2026-07-24T00:00:00.000Z' })
  })

  // Review finding F1: `tsconfig.json` does not set `exactOptionalPropertyTypes`, so
  // `{ proposal: undefined }` type-checks as a `CaptureNotePatch` and passes the `in` check inside
  // `flattenPatch`. `undefined` must NOT be coalesced to `null` there — that would serialize to ''
  // and silently erase a stored proposal (and, since M10's propose trigger is `proposal === null`,
  // make the note eligible for a second Gemini call). This is distinct from the test above: `null`
  // is a real clear, `undefined` must be a no-op that sends no `proposal` key at all.
  it('CaptureNotePatch with proposal: undefined is a no-op — it must not send a proposal key at all', async () => {
    const updateDocument = vi.fn<UpdateDocument>(async () => rawCaptureNote())
    const databases = { updateDocument } as unknown as Databases

    const patch: CaptureNotePatch = { proposal: undefined }
    await captureNotesRepo.update(databases, 'c1', patch, () => '2026-07-24T00:00:00.000Z')

    const data = updateDocument.mock.calls[0][3] as Record<string, unknown>
    expect('proposal' in data).toBe(false)
    expect(data).toEqual({ updatedAt: '2026-07-24T00:00:00.000Z' })
  })
})

describe('captureNotesRepo.update', () => {
  it('sends only the patched keys plus updatedAt — an unpatched field is absent, not present-and-undefined', async () => {
    const updateDocument = vi.fn<UpdateDocument>(async () => rawCaptureNote({ personId: 'p2' }))
    const databases = { updateDocument } as unknown as Databases

    const patch: CaptureNotePatch = { personId: 'p2' }
    const result = await captureNotesRepo.update(databases, 'c1', patch, () => '2026-07-24T00:00:00.000Z')

    expect(updateDocument.mock.calls[0][0]).toBe(DB_ID)
    expect(updateDocument.mock.calls[0][1]).toBe(COLLECTIONS.captureNotes)
    expect(updateDocument.mock.calls[0][2]).toBe('c1')
    const data = updateDocument.mock.calls[0][3] as Record<string, unknown>
    expect(data).toEqual({ personId: 'p2', updatedAt: '2026-07-24T00:00:00.000Z' })
    expect('state' in data).toBe(false)
    expect('text' in data).toBe(false)
    expect(result.personId).toBe('p2')
  })

  it('stamps updatedAt even with an empty patch', async () => {
    const updateDocument = vi.fn<UpdateDocument>(async () => rawCaptureNote())
    const databases = { updateDocument } as unknown as Databases

    await captureNotesRepo.update(databases, 'c1', {}, () => '2026-07-24T00:00:00.000Z')

    const data = updateDocument.mock.calls[0][3] as Record<string, unknown>
    expect(data).toEqual({ updatedAt: '2026-07-24T00:00:00.000Z' })
  })

  it('can set state alone (the Dismiss / Mark-as-processed path)', async () => {
    const updateDocument = vi.fn<UpdateDocument>(async () => rawCaptureNote({ state: 'dismissed' }))
    const databases = { updateDocument } as unknown as Databases

    await captureNotesRepo.update(databases, 'c1', { state: 'dismissed' }, () => '2026-07-24T00:00:00.000Z')

    const data = updateDocument.mock.calls[0][3] as Record<string, unknown>
    expect(data).toEqual({ state: 'dismissed', updatedAt: '2026-07-24T00:00:00.000Z' })
  })
})

describe('captureNotesRepo.remove', () => {
  it('calls deleteDocument with (DB_ID, COLLECTIONS.captureNotes, id)', async () => {
    const deleteDocument = vi.fn<DeleteDocument>(async () => ({}))
    const databases = { deleteDocument } as unknown as Databases

    await captureNotesRepo.remove(databases, 'c1')

    expect(deleteDocument.mock.calls[0]).toEqual([DB_ID, COLLECTIONS.captureNotes, 'c1'])
  })
})
