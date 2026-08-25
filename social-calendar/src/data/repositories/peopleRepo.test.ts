import { describe, it, expect, vi } from 'vitest'
import { Query, type Databases } from 'node-appwrite'
import { peopleRepo } from './peopleRepo'
import type { PersonInput } from './peopleRepo'
import { DB_ID, COLLECTIONS } from '../schema'
import type { PersonDoc } from '../schema'
import { ownerPermissions } from '../seed'
import { avatarHue } from '../../domain/people'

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

const basePersonInput: PersonInput = {
  name: 'Sam',
  circleId: 'circle1',
  city: '',
  country: '',
  hue: 200,
  cadence: { every: 2, unit: 'months' },
  lastContactAt: '2026-01-01T00:00:00.000Z',
  addr: '',
  lat: null,
  lng: null,
  bday: '',
  tz: null,
  archived: false,
  snoozedUntil: '',
}

function rawPerson(overrides: Record<string, unknown> = {}) {
  return {
    $id: 'p1',
    name: 'Sam',
    circleId: 'circle1',
    city: '',
    country: '',
    hue: 200,
    cadenceEvery: 2,
    cadenceUnit: 'months',
    lastContactAt: '2026-01-01T00:00:00.000Z',
    addr: '',
    lat: null,
    lng: null,
    bday: '',
    tz: null,
    archived: false,
    snoozedUntil: '',
    $createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

describe('peopleRepo.create', () => {
  it('sets owner permissions from ownerPermissions(userId)', async () => {
    const createDocument = vi.fn<CreateDocument>(async () => rawPerson())
    const databases = { createDocument } as unknown as Databases

    await peopleRepo.create(databases, 'u42', basePersonInput)

    expect(createDocument.mock.calls[0][4]).toEqual(ownerPermissions('u42'))
  })

  it('flattens cadence into cadenceEvery/cadenceUnit instead of a nested cadence object', async () => {
    const createDocument = vi.fn<CreateDocument>(async () => rawPerson())
    const databases = { createDocument } as unknown as Databases

    await peopleRepo.create(databases, 'u42', basePersonInput)

    const data = createDocument.mock.calls[0][3] as Record<string, unknown>
    expect(data.cadenceEvery).toBe(2)
    expect(data.cadenceUnit).toBe('months')
    expect(data.cadence).toBeUndefined()
  })

  it('writes updatedAt using the injected clock', async () => {
    const createDocument = vi.fn<CreateDocument>(async () => rawPerson())
    const databases = { createDocument } as unknown as Databases

    await peopleRepo.create(databases, 'u42', basePersonInput, () => '2026-07-24T00:00:00.000Z')

    const data = createDocument.mock.calls[0][3] as Record<string, unknown>
    expect(data.updatedAt).toBe('2026-07-24T00:00:00.000Z')
  })

  it('targets the people collection in DB_ID and maps the returned row back to PersonDoc', async () => {
    const createDocument = vi.fn<CreateDocument>(async () => rawPerson())
    const databases = { createDocument } as unknown as Databases

    const result = await peopleRepo.create(databases, 'u42', basePersonInput)

    expect(createDocument.mock.calls[0][0]).toBe(DB_ID)
    expect(createDocument.mock.calls[0][1]).toBe(COLLECTIONS.people)
    expect(result.cadence).toEqual({ every: 2, unit: 'months' })
    expect(result.$id).toBe('p1')
  })
})

describe('peopleRepo.list', () => {
  it('queries the people collection and maps rows to PersonDoc with nested cadence', async () => {
    const listDocuments = vi.fn<ListDocuments>(async () => ({ documents: [rawPerson()] }))
    const databases = { listDocuments } as unknown as Databases

    const result = await peopleRepo.list(databases)

    expect(listDocuments.mock.calls[0][0]).toBe(DB_ID)
    expect(listDocuments.mock.calls[0][1]).toBe(COLLECTIONS.people)
    expect(result).toEqual<PersonDoc[]>([
      {
        $id: 'p1',
        name: 'Sam',
        circleId: 'circle1',
        city: '',
        country: '',
        hue: 200,
        cadence: { every: 2, unit: 'months' },
        lastContactAt: '2026-01-01T00:00:00.000Z',
        addr: '',
        lat: null,
        lng: null,
        bday: '',
        tz: null,
        archived: false,
        snoozedUntil: '',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ])
  })

  it('preserves optional viaId/met when present on the raw row', async () => {
    const listDocuments = vi.fn<ListDocuments>(async () => ({
      documents: [rawPerson({ viaId: 'p0', met: 'birthday party' })],
    }))
    const databases = { listDocuments } as unknown as Databases

    const [result] = await peopleRepo.list(databases)

    expect(result.viaId).toBe('p0')
    expect(result.met).toBe('birthday party')
  })

  it('makes exactly one listDocuments call for a single short page', async () => {
    const listDocuments = vi.fn<ListDocuments>(async () => ({ documents: [rawPerson()] }))
    const databases = { listDocuments } as unknown as Databases

    await peopleRepo.list(databases)

    expect(listDocuments).toHaveBeenCalledTimes(1)
    expect(listDocuments.mock.calls[0][2]).toEqual([Query.limit(100)])
  })

  // T3.5 review: the zero-row path through the cursor loop was only exercised transitively.
  it('returns [] after a single call when the collection is empty', async () => {
    const listDocuments = vi.fn<ListDocuments>(async () => ({ documents: [] }))
    const databases = { listDocuments } as unknown as Databases

    expect(await peopleRepo.list(databases)).toEqual([])
    expect(listDocuments).toHaveBeenCalledTimes(1)
  })

  it('paginates a full first page of 100 rows to exhaustion via cursorAfter', async () => {
    const page1 = Array.from({ length: 100 }, (_, i) => rawPerson({ $id: `p${i}` }))
    const page2 = [rawPerson({ $id: 'p100' })]
    const listDocuments = vi
      .fn<ListDocuments>()
      .mockResolvedValueOnce({ documents: page1 })
      .mockResolvedValueOnce({ documents: page2 })
    const databases = { listDocuments } as unknown as Databases

    const result = await peopleRepo.list(databases)

    expect(listDocuments).toHaveBeenCalledTimes(2)
    expect(listDocuments.mock.calls[0][2]).toEqual([Query.limit(100)])
    expect(listDocuments.mock.calls[1][2]).toEqual([Query.limit(100), Query.cursorAfter('p99')])
    expect(result).toHaveLength(101)
    expect(result[0].$id).toBe('p0')
    expect(result[result.length - 1].$id).toBe('p100')
  })

  it('terminates after a full page followed by an empty page (no third call)', async () => {
    const page1 = Array.from({ length: 100 }, (_, i) => rawPerson({ $id: `p${i}` }))
    const listDocuments = vi
      .fn<ListDocuments>()
      .mockResolvedValueOnce({ documents: page1 })
      .mockResolvedValueOnce({ documents: [] })
    const databases = { listDocuments } as unknown as Databases

    const result = await peopleRepo.list(databases)

    expect(listDocuments).toHaveBeenCalledTimes(2)
    expect(result).toHaveLength(100)
  })
})

describe('peopleRepo.get', () => {
  it('fetches by id and maps the raw row to PersonDoc', async () => {
    const getDocument = vi.fn<GetDocument>(async () => rawPerson({ $id: 'p2', name: 'Jamie' }))
    const databases = { getDocument } as unknown as Databases

    const result = await peopleRepo.get(databases, 'p2')

    expect(getDocument.mock.calls[0]).toEqual([DB_ID, COLLECTIONS.people, 'p2'])
    expect(result.$id).toBe('p2')
    expect(result.name).toBe('Jamie')
  })
})

describe('peopleRepo.update', () => {
  it('bumps updatedAt to the injected clock value (a mutation dropping the write fails this)', async () => {
    const updateDocument = vi.fn<UpdateDocument>(async () => rawPerson({ updatedAt: '2026-07-24T00:00:00.000Z' }))
    const databases = { updateDocument } as unknown as Databases

    await peopleRepo.update(databases, 'p1', { name: 'Sammy' }, () => '2026-07-24T00:00:00.000Z')

    const data = updateDocument.mock.calls[0][3] as Record<string, unknown>
    expect(data.updatedAt).toBe('2026-07-24T00:00:00.000Z')
  })

  it('flattens cadence into cadenceEvery/cadenceUnit when the patch carries it', async () => {
    const updateDocument = vi.fn<UpdateDocument>(async () => rawPerson())
    const databases = { updateDocument } as unknown as Databases

    await peopleRepo.update(databases, 'p1', { cadence: { every: 3, unit: 'weeks' } })

    const data = updateDocument.mock.calls[0][3] as Record<string, unknown>
    expect(data.cadenceEvery).toBe(3)
    expect(data.cadenceUnit).toBe('weeks')
    expect(data.cadence).toBeUndefined()
  })

  it('omits cadence fields entirely when the patch does not carry cadence', async () => {
    const updateDocument = vi.fn<UpdateDocument>(async () => rawPerson())
    const databases = { updateDocument } as unknown as Databases

    await peopleRepo.update(databases, 'p1', { name: 'Sammy' })

    const data = updateDocument.mock.calls[0][3] as Record<string, unknown>
    expect('cadenceEvery' in data).toBe(false)
    expect('cadenceUnit' in data).toBe(false)
  })

  it('targets the given id in the people collection and maps the result back', async () => {
    const updateDocument = vi.fn<UpdateDocument>(async () => rawPerson({ name: 'Sammy' }))
    const databases = { updateDocument } as unknown as Databases

    const result = await peopleRepo.update(databases, 'p1', { name: 'Sammy' })

    expect(updateDocument.mock.calls[0][0]).toBe(DB_ID)
    expect(updateDocument.mock.calls[0][1]).toBe(COLLECTIONS.people)
    expect(updateDocument.mock.calls[0][2]).toBe('p1')
    expect(result.name).toBe('Sammy')
  })
})

describe('peopleRepo.createPerson', () => {
  it('fills the new-person defaults: 2-week cadence, empty location/bday fields, null lat/lng/tz, not archived, no viaId/met, not snoozed', async () => {
    const createDocument = vi.fn<CreateDocument>(async () => rawPerson({ name: 'Priya Shah' }))
    const databases = { createDocument } as unknown as Databases

    await peopleRepo.createPerson(databases, 'u42', { name: 'Priya Shah', circleId: 'circle-cf' })

    const data = createDocument.mock.calls[0][3] as Record<string, unknown>
    expect(data.cadenceEvery).toBe(2)
    expect(data.cadenceUnit).toBe('weeks')
    expect(data.hue).toBe(avatarHue('Priya Shah'))
    expect(data.archived).toBe(false)
    expect(data.city).toBe('')
    expect(data.country).toBe('')
    expect(data.addr).toBe('')
    expect(data.bday).toBe('')
    expect(data.lat).toBeNull()
    expect(data.lng).toBeNull()
    expect(data.tz).toBeNull()
    expect(data.snoozedUntil).toBe('')
    expect(data.cadence).toBeUndefined()
    expect('viaId' in data).toBe(false)
    expect('met' in data).toBe(false)
  })

  it('sets lastContactAt and updatedAt to the same injected-clock value (a clock ignored in either spot fails this)', async () => {
    const createDocument = vi.fn<CreateDocument>(async () => rawPerson())
    const databases = { createDocument } as unknown as Databases

    await peopleRepo.createPerson(
      databases, 'u42', { name: 'Priya Shah', circleId: 'circle-cf' }, () => 'FIXED_ISO',
    )

    const data = createDocument.mock.calls[0][3] as Record<string, unknown>
    expect(data.lastContactAt).toBe('FIXED_ISO')
    expect(data.updatedAt).toBe('FIXED_ISO')
  })

  it('sets owner permissions from ownerPermissions(userId)', async () => {
    const createDocument = vi.fn<CreateDocument>(async () => rawPerson())
    const databases = { createDocument } as unknown as Databases

    await peopleRepo.createPerson(databases, 'u42', { name: 'Priya Shah', circleId: 'circle-cf' })

    expect(createDocument.mock.calls[0][4]).toEqual(ownerPermissions('u42'))
  })

  it('returns a PersonDoc with nested cadence and the $id from the raw row', async () => {
    const createDocument = vi.fn<CreateDocument>(async () => rawPerson({
      $id: 'p9', name: 'Priya Shah', cadenceEvery: 2, cadenceUnit: 'weeks',
    }))
    const databases = { createDocument } as unknown as Databases

    const result = await peopleRepo.createPerson(databases, 'u42', { name: 'Priya Shah', circleId: 'circle-cf' })

    expect(result.$id).toBe('p9')
    expect(result.cadence).toEqual({ every: 2, unit: 'weeks' })
  })
})

// M11 D-M11-5: snoozedUntil is a required PersonDoc field, mapped through the same flatten/create
// round trip every other field goes through. The FIRST test below is the one that discriminates a
// dropped toPersonDoc mapping: it asserts both on flattenInput's output reaching createDocument
// (`data.snoozedUntil`) and on toPersonDoc's explicit mapping back (`result.snoozedUntil`).
// Corrected 2026-07-31, T0 re-review G4 — dropping the `snoozedUntil: raw.snoozedUntil ?? '',` line
// outright is primarily a `tsc` error (`PersonDoc` requires the field, so `toPersonDoc`'s return no
// longer type-checks), which the previous wording did not say; and because `vitest` transpiles
// without type-checking, that same edit also fails at runtime — verified it fails THREE tests, not
// one: this FIRST test (`result.snoozedUntil` goes `undefined`), the exact-equality `peopleRepo.list`
// mapping test above, and the absent-direction coalesce test below (both of which also assert
// `result.snoozedUntil`). The SECOND test proves something different: that `update`'s patch reaches
// updateDocument's actual payload (flattenPatch / PersonRow carrying the field) — it asserts only on
// the payload the mock RECEIVED, never on the value update() returns, so it does NOT by itself catch
// a dropped toPersonDoc mapping (update() still calls toPersonDoc, but this test never looks at the
// result). Corrected 2026-07-31, T0 re-review G3 — there is exactly ONE test below that covers the
// `?? ''` coalesce (T0 fix wave, F2), not two: it proves an absent raw value maps to '', and is the
// other half of the two-direction oracle whose preserve direction (a stored value passed through
// unchanged) the FIRST test above already carries.
describe('peopleRepo — snoozedUntil (M11 D-M11-5)', () => {
  it('carries snoozedUntil through a create round trip: flattenInput sends it to createDocument, and toPersonDoc maps it back out', async () => {
    const createDocument = vi.fn<CreateDocument>(async () => rawPerson({ snoozedUntil: '2026-08-07' }))
    const databases = { createDocument } as unknown as Databases

    const result = await peopleRepo.create(databases, 'u42', { ...basePersonInput, snoozedUntil: '2026-08-07' })

    const data = createDocument.mock.calls[0][3] as Record<string, unknown>
    expect(data.snoozedUntil).toBe('2026-08-07')
    expect(result.snoozedUntil).toBe('2026-08-07')
  })

  it('reaches databases.updateDocument\'s payload with snoozedUntil when the patch carries it', async () => {
    const updateDocument = vi.fn<UpdateDocument>(async () => rawPerson({ snoozedUntil: '2026-08-07' }))
    const databases = { updateDocument } as unknown as Databases

    await peopleRepo.update(databases, 'p1', { snoozedUntil: '2026-08-07' })

    const data = updateDocument.mock.calls[0][3] as Record<string, unknown>
    expect(data.snoozedUntil).toBe('2026-08-07')
  })

  it('maps an absent snoozedUntil (a pre-M11 row on a live instance, read back as null) to \'\', not null or undefined', async () => {
    const raw = rawPerson()
    delete (raw as Record<string, unknown>).snoozedUntil
    const createDocument = vi.fn<CreateDocument>(async () => raw)
    const databases = { createDocument } as unknown as Databases

    const result = await peopleRepo.create(databases, 'u42', basePersonInput)

    expect(result.snoozedUntil).toBe('')
  })
})

// M12 D-M12-3: PersonDoc.createdAt is mapped read-only from Appwrite's SYSTEM field
// $createdAt (present on every Models.Document, never written by the app). Two-direction
// oracle (the D-M11-5 discipline applied here): the FIRST test proves a present $createdAt
// is carried through unchanged (catches the mapping being dropped, or replaced by a
// hardcoded/wrong literal); the SECOND test proves an absent $createdAt (an untyped
// fixture, mirroring actions.test.ts/route.test.ts) maps to `undefined`, not a coalesced
// fallback (catches a stray `?? ''` or similar being introduced).
describe('peopleRepo — createdAt (M12 D-M12-3)', () => {
  it('maps the system $createdAt onto PersonDoc.createdAt', async () => {
    const getDocument = vi.fn<GetDocument>(async () => rawPerson({ $createdAt: '2025-03-01T12:00:00.000Z' }))
    const databases = { getDocument } as unknown as Databases

    const result = await peopleRepo.get(databases, 'p1')

    expect(result.createdAt).toBe('2025-03-01T12:00:00.000Z')
  })

  it('leaves createdAt undefined when the raw doc has no $createdAt', async () => {
    const raw = rawPerson()
    delete (raw as Record<string, unknown>).$createdAt
    const getDocument = vi.fn<GetDocument>(async () => raw)
    const databases = { getDocument } as unknown as Databases

    const result = await peopleRepo.get(databases, 'p1')

    expect(result.createdAt).toBeUndefined()
  })
})

// M14 T5 (D-M14-16): hardDeletePerson's last cascade step. Mirrors sectionsRepo.remove/
// eventsRepo.remove exactly — a bare deleteDocument call, no read-back.
describe('peopleRepo.remove', () => {
  it('calls deleteDocument with (DB_ID, COLLECTIONS.people, id)', async () => {
    const deleteDocument = vi.fn<DeleteDocument>(async () => ({}))
    const databases = { deleteDocument } as unknown as Databases

    await peopleRepo.remove(databases, 'p1')

    expect(deleteDocument.mock.calls[0]).toEqual([DB_ID, COLLECTIONS.people, 'p1'])
  })
})
