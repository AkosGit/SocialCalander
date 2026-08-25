import { describe, it, expect, vi } from 'vitest'
import { Query, type Databases } from 'node-appwrite'
import { sectionsRepo } from './sectionsRepo'
import type { SectionCreate, SectionPatch } from './sectionsRepo'
import { DB_ID, COLLECTIONS } from '../schema'
import type { SectionDoc, SectionInput } from '../schema'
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

const baseSectionCreate: SectionCreate = {
  personId: 'p1',
  title: 'Likes',
  description: 'Things they enjoy',
  sensitive: false,
  order: 0,
  inputs: [{ type: 'tags', label: 'Likes', value: ['coffee', 'hiking'] }],
}

function rawSection(overrides: Record<string, unknown> = {}) {
  return {
    $id: 's1',
    personId: 'p1',
    title: 'Likes',
    description: 'Things they enjoy',
    sensitive: false,
    order: 0,
    payload: JSON.stringify([{ type: 'tags', label: 'Likes', value: ['coffee', 'hiking'] }]),
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

describe('sectionsRepo.create', () => {
  it('sets owner permissions from ownerPermissions(userId)', async () => {
    const createDocument = vi.fn<CreateDocument>(async () => rawSection())
    const databases = { createDocument } as unknown as Databases

    await sectionsRepo.create(databases, 'u42', baseSectionCreate)

    expect(createDocument.mock.calls[0][4]).toEqual(ownerPermissions('u42'))
  })

  it('serializes inputs into a payload JSON string and writes no inputs key', async () => {
    const createDocument = vi.fn<CreateDocument>(async () => rawSection())
    const databases = { createDocument } as unknown as Databases

    await sectionsRepo.create(databases, 'u42', baseSectionCreate)

    const data = createDocument.mock.calls[0][3] as Record<string, unknown>
    expect(data.payload).toBe(JSON.stringify(baseSectionCreate.inputs))
    expect(typeof data.payload).toBe('string')
    expect(data.inputs).toBeUndefined()
  })

  it('writes updatedAt using the injected clock', async () => {
    const createDocument = vi.fn<CreateDocument>(async () => rawSection())
    const databases = { createDocument } as unknown as Databases

    await sectionsRepo.create(databases, 'u42', baseSectionCreate, () => '2026-07-24T00:00:00.000Z')

    const data = createDocument.mock.calls[0][3] as Record<string, unknown>
    expect(data.updatedAt).toBe('2026-07-24T00:00:00.000Z')
  })

  it('targets the sections collection in DB_ID and maps the returned row back to SectionDoc', async () => {
    const createDocument = vi.fn<CreateDocument>(async () => rawSection())
    const databases = { createDocument } as unknown as Databases

    const result = await sectionsRepo.create(databases, 'u42', baseSectionCreate)

    expect(createDocument.mock.calls[0][0]).toBe(DB_ID)
    expect(createDocument.mock.calls[0][1]).toBe(COLLECTIONS.sections)
    expect(result.$id).toBe('s1')
    expect(result.inputs).toEqual(baseSectionCreate.inputs)
  })

  it('round-trips every tricky input variant through the payload JSON boundary (choice/rating/date-recurring/location/fields)', async () => {
    const trickyInputs: SectionInput[] = [
      { type: 'choice', label: 'Coffee order', value: 'Oat latte', options: ['Oat latte', 'Black', 'Tea'] },
      { type: 'rating', label: 'Closeness', value: 4, max: 5 },
      { type: 'date', label: 'Anniversary', value: '2020-06-14', recurring: true },
      { type: 'location', label: 'Home', value: { place: 'Vienna', lat: 48.2, lng: 16.37 } },
      { type: 'fields', label: 'Details', value: [{ k: 'Job', v: 'Engineer' }, { k: 'School', v: 'TU Wien' }] },
      { type: 'tags', label: 'Interests', value: ['ceramics', 'chess'] },
    ]
    const input: SectionCreate = { ...baseSectionCreate, inputs: trickyInputs }
    let storedPayload = ''
    const createDocument = vi.fn<CreateDocument>(async (_db, _coll, _id, data) => {
      storedPayload = (data as Record<string, unknown>).payload as string
      return rawSection({ payload: storedPayload })
    })
    const databases = { createDocument, getDocument: vi.fn() } as unknown as Databases

    await sectionsRepo.create(databases, 'u42', input)

    // Feed the stringified payload back through a mocked getDocument/get to prove the round trip.
    const getDocument = vi.fn<GetDocument>(async () => rawSection({ payload: storedPayload }))
    const readBackDatabases = { getDocument } as unknown as Databases
    const readBack = await sectionsRepo.get(readBackDatabases, 's1')

    expect(readBack.inputs).toEqual(trickyInputs)
  })
})

describe('sectionsRepo.listByPerson', () => {
  it('queries by personId ordered by order with page-limit 100, targets the sections collection, maps payload to inputs, and makes exactly one call for a single short page', async () => {
    const listDocuments = vi.fn<ListDocuments>(async () => ({ documents: [rawSection()] }))
    const databases = { listDocuments } as unknown as Databases

    const result = await sectionsRepo.listByPerson(databases, 'p1')

    expect(listDocuments).toHaveBeenCalledTimes(1)
    expect(listDocuments.mock.calls[0][0]).toBe(DB_ID)
    expect(listDocuments.mock.calls[0][1]).toBe(COLLECTIONS.sections)
    expect(listDocuments.mock.calls[0][2]).toEqual([
      Query.equal('personId', 'p1'), Query.orderAsc('order'), Query.limit(100),
    ])
    expect(result).toEqual<SectionDoc[]>([
      {
        $id: 's1',
        personId: 'p1',
        title: 'Likes',
        description: 'Things they enjoy',
        sensitive: false,
        order: 0,
        inputs: [{ type: 'tags', label: 'Likes', value: ['coffee', 'hiking'] }],
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ])
  })

  // T3.5 review: the zero-row path through the cursor loop was only exercised transitively.
  it('returns [] after a single call when the person has no sections', async () => {
    const listDocuments = vi.fn<ListDocuments>(async () => ({ documents: [] }))
    const databases = { listDocuments } as unknown as Databases

    expect(await sectionsRepo.listByPerson(databases, 'p1')).toEqual([])
    expect(listDocuments).toHaveBeenCalledTimes(1)
  })

  it('paginates a full first page of 100 rows to exhaustion, carrying personId + order on the second page', async () => {
    const page1 = Array.from({ length: 100 }, (_, i) => rawSection({ $id: `s${i}` }))
    const page2 = [rawSection({ $id: 's100' })]
    const listDocuments = vi
      .fn<ListDocuments>()
      .mockResolvedValueOnce({ documents: page1 })
      .mockResolvedValueOnce({ documents: page2 })
    const databases = { listDocuments } as unknown as Databases

    const result = await sectionsRepo.listByPerson(databases, 'p1')

    expect(listDocuments).toHaveBeenCalledTimes(2)
    expect(listDocuments.mock.calls[0][2]).toEqual([
      Query.equal('personId', 'p1'), Query.orderAsc('order'), Query.limit(100),
    ])
    expect(listDocuments.mock.calls[1][2]).toEqual([
      Query.equal('personId', 'p1'), Query.orderAsc('order'), Query.limit(100), Query.cursorAfter('s99'),
    ])
    expect(result).toHaveLength(101)
    expect(result[result.length - 1].$id).toBe('s100')
  })

  it('terminates after a full page followed by an empty page (no third call)', async () => {
    const page1 = Array.from({ length: 100 }, (_, i) => rawSection({ $id: `s${i}` }))
    const listDocuments = vi
      .fn<ListDocuments>()
      .mockResolvedValueOnce({ documents: page1 })
      .mockResolvedValueOnce({ documents: [] })
    const databases = { listDocuments } as unknown as Databases

    const result = await sectionsRepo.listByPerson(databases, 'p1')

    expect(listDocuments).toHaveBeenCalledTimes(2)
    expect(result).toHaveLength(100)
  })
})

describe('sectionsRepo.get', () => {
  it('fetches by id from the sections collection and maps the raw row to SectionDoc', async () => {
    const getDocument = vi.fn<GetDocument>(async () => rawSection({ $id: 's2', title: 'Dislikes' }))
    const databases = { getDocument } as unknown as Databases

    const result = await sectionsRepo.get(databases, 's2')

    expect(getDocument.mock.calls[0]).toEqual([DB_ID, COLLECTIONS.sections, 's2'])
    expect(result.$id).toBe('s2')
    expect(result.title).toBe('Dislikes')
  })
})

describe('sectionsRepo.update', () => {
  it('writes a payload key and bumps updatedAt when the patch carries inputs', async () => {
    const newInputs: SectionInput[] = [{ type: 'text', label: 'Note', value: 'Loves jazz' }]
    const updateDocument = vi.fn<UpdateDocument>(async () => rawSection({ payload: JSON.stringify(newInputs) }))
    const databases = { updateDocument } as unknown as Databases

    const patch: SectionPatch = { inputs: newInputs }
    await sectionsRepo.update(databases, 's1', patch, () => '2026-07-24T00:00:00.000Z')

    const data = updateDocument.mock.calls[0][3] as Record<string, unknown>
    expect(data.payload).toBe(JSON.stringify(newInputs))
    expect(data.inputs).toBeUndefined()
    expect(data.updatedAt).toBe('2026-07-24T00:00:00.000Z')
  })

  it('writes no payload key when the patch does not carry inputs', async () => {
    const updateDocument = vi.fn<UpdateDocument>(async () => rawSection({ title: 'Renamed' }))
    const databases = { updateDocument } as unknown as Databases

    await sectionsRepo.update(databases, 's1', { title: 'Renamed' })

    const data = updateDocument.mock.calls[0][3] as Record<string, unknown>
    expect('payload' in data).toBe(false)
    expect(data.title).toBe('Renamed')
  })

  it('targets the given id in the sections collection and maps the result back', async () => {
    const updateDocument = vi.fn<UpdateDocument>(async () => rawSection({ title: 'Renamed' }))
    const databases = { updateDocument } as unknown as Databases

    const result = await sectionsRepo.update(databases, 's1', { title: 'Renamed' })

    expect(updateDocument.mock.calls[0][0]).toBe(DB_ID)
    expect(updateDocument.mock.calls[0][1]).toBe(COLLECTIONS.sections)
    expect(updateDocument.mock.calls[0][2]).toBe('s1')
    expect(result.title).toBe('Renamed')
  })
})

describe('sectionsRepo.remove', () => {
  it('calls deleteDocument with (DB_ID, COLLECTIONS.sections, id)', async () => {
    const deleteDocument = vi.fn<DeleteDocument>(async () => ({}))
    const databases = { deleteDocument } as unknown as Databases

    await sectionsRepo.remove(databases, 's1')

    expect(deleteDocument.mock.calls[0]).toEqual([DB_ID, COLLECTIONS.sections, 's1'])
  })
})

describe('sectionsRepo.listAll', () => {
  it('queries with only Query.limit(100), targets the sections collection, and maps payload to inputs', async () => {
    const listDocuments = vi.fn<ListDocuments>(async () => ({ documents: [rawSection()] }))
    const databases = { listDocuments } as unknown as Databases

    const result = await sectionsRepo.listAll(databases)

    expect(listDocuments.mock.calls[0][0]).toBe(DB_ID)
    expect(listDocuments.mock.calls[0][1]).toBe(COLLECTIONS.sections)
    expect(listDocuments.mock.calls[0][2]).toEqual([Query.limit(100)])
    expect(result).toEqual<SectionDoc[]>([
      {
        $id: 's1',
        personId: 'p1',
        title: 'Likes',
        description: 'Things they enjoy',
        sensitive: false,
        order: 0,
        inputs: [{ type: 'tags', label: 'Likes', value: ['coffee', 'hiking'] }],
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ])
  })

  it('paginates a full first page to exhaustion via cursorAfter', async () => {
    const page1 = Array.from({ length: 100 }, (_, i) => rawSection({ $id: `s${i}` }))
    const page2 = [rawSection({ $id: 's100' })]
    const listDocuments = vi
      .fn<ListDocuments>()
      .mockResolvedValueOnce({ documents: page1 })
      .mockResolvedValueOnce({ documents: page2 })
    const databases = { listDocuments } as unknown as Databases

    const result = await sectionsRepo.listAll(databases)

    expect(listDocuments).toHaveBeenCalledTimes(2)
    expect(listDocuments.mock.calls[0][2]).toEqual([Query.limit(100)])
    expect(listDocuments.mock.calls[1][2]).toEqual([Query.limit(100), Query.cursorAfter('s99')])
    expect(result).toHaveLength(101)
    expect(result[result.length - 1].$id).toBe('s100')
  })
})
